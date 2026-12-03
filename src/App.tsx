import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import {
  Menu,
  CheckCircle2,
  AlertCircle,
  Lock,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  getAccessToken,
  googleSignIn,
  handleFirestoreError,
  initAuth,
  logout,
  OperationType,
} from './lib/firebase';
import {
  decryptSensitiveJson,
  encryptSensitiveJson,
  generateSecureInviteCode,
  sha256Hex,
} from './lib/crypto';
import { SEED_ASSESSMENTS, SEED_STUDENTS } from './data/seedData';
import {
  DEFAULT_SITE_CONFIG,
  DEMO_SAMPLE_REGISTRATIONS,
  mergeSiteConfig,
} from './data/siteDefaults';
import {
  Assessment,
  AssessmentCategory,
  ConfirmDialogState,
  RoleInvite,
  SiteConfigData,
  Student,
  StudentPortalOverride,
  StudentRegistration,
  StudentSensitivePii,
  SyncConfig,
  UserAccount,
  UserRole,
} from './types';
import {
  getCompetencyShortLabel,
  isCompetencyCategory,
  isTniOrPolriProgram,
} from './lib/categories';
import {
  computeNextRegistrationOrder,
  formatNid,
  parseRegistrationDate,
  sanitizeNidInput,
} from './lib/nid';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DEMO_ACCOUNTS, LoginScreen } from './components/LoginScreen';
import { matchUnifiedStudentCredential } from './lib/studentCredentials';
import { PublicPortalScreen } from './components/PublicPortalScreen';
import { isInputNavTab, NavTab, Sidebar } from './components/Sidebar';
import { OverviewDashboard } from './components/OverviewDashboard';
import { RapotView } from './components/RapotView';
import { RecapDownloadPanel } from './components/RecapDownloadPanel';
import { GradesManagerPanel } from './components/GradesManagerPanel';
import { SheetsSyncPanel } from './components/SheetsSyncPanel';
import { CalendarPanel } from './components/CalendarPanel';
import { AccessControlPanel } from './components/AccessControlPanel';
import { SiteSettingsPanel } from './components/SiteSettingsPanel';
import { RegistrationsDashboardPanel } from './components/RegistrationsDashboardPanel';
import { ConfirmModal } from './components/ConfirmModal';

const INSTITUTION_CRYPTO_SEED = 'BINTANG-CENDEKIA-2026-SECURE-KEY';
const SEED_STUDENT_MAP = new Map(SEED_STUDENTS.map((s) => [s.id, s]));

function MainApp() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [preAuthView, setPreAuthView] = useState<'profile' | 'register' | 'login'>('profile');
  const [demoEmail, setDemoEmail] = useState('');
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('bc_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [activeRoleView, setActiveRoleView] = useState<UserRole>('admin');
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [rapotFocusStudentId, setRapotFocusStudentId] = useState<string>('');
  const [rapotFocusSection, setRapotFocusSection] = useState<
    'directory' | 'top' | 'grafik'
  >('directory');
  const [rapotFocusNonce, setRapotFocusNonce] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [siteConfig, setSiteConfig] = useState<SiteConfigData>(() => {
    try {
      const saved = localStorage.getItem('bc_site_config_v1');
      return saved ? mergeSiteConfig(JSON.parse(saved) as Partial<SiteConfigData>) : DEFAULT_SITE_CONFIG;
    } catch {
      return DEFAULT_SITE_CONFIG;
    }
  });
  const [registrations, setRegistrations] = useState<StudentRegistration[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [usersList, setUsersList] = useState<UserAccount[]>([]);
  const [invitesList, setInvitesList] = useState<RoleInvite[]>([]);
  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(null);
  const [piiMap, setPiiMap] = useState<Record<string, StudentSensitivePii>>({});
  const [workspaceConnected, setWorkspaceConnected] = useState(false);

  const [portalOverrides, setPortalOverrides] = useState<
    Record<string, StudentPortalOverride>
  >(() => {
    try {
      const saved = localStorage.getItem('bc_portal_overrides_v1');
      return saved ? (JSON.parse(saved) as Record<string, StudentPortalOverride>) : {};
    } catch {
      return {};
    }
  });
  const [disabledDemoUserIds, setDisabledDemoUserIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('bc_disabled_demo_users_v1');
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [demoUserNames, setDemoUserNames] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('bc_demo_user_names_v1');
      return saved ? (JSON.parse(saved) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error';
  } | null>(null);

  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Konfirmasi',
    onConfirm: () => {},
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('bc_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage write error
    }
  }, [isDark]);

  const toggleTheme = () => setIsDark((prev) => !prev);

  const showToast = (message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  // 1. Auth Listener & Public SiteConfig Loader
  useEffect(() => {
    const unsub = initAuth(
      (user, token) => {
        setFirebaseUser(user);
        setWorkspaceConnected(Boolean(token));
        setAuthReady(true);
      },
      () => {
        setFirebaseUser(null);
        setUserAccount(null);
        setWorkspaceConnected(false);
        setAuthReady(true);
      }
    );

    const loadPublicConfig = async () => {
      try {
        const snap = await getDoc(doc(db, 'siteConfig', 'public'));
        if (snap.exists()) {
          const merged = mergeSiteConfig(snap.data() as Partial<SiteConfigData>);
          setSiteConfig(merged);
          try {
            localStorage.setItem('bc_site_config_v1', JSON.stringify(merged));
          } catch {
            // Ignore localStorage quota error
          }
        }
      } catch {
        // Offline or unconfigured fallback uses DEFAULT_SITE_CONFIG / localStorage
      }
    };
    void loadPublicConfig();

    return () => unsub();
  }, []);

  // 2. Bootstrap user account & seed authentic Bintang Cendekia records on first admin login
  useEffect(() => {
    if (!authReady || !firebaseUser || isDemoMode) return;

    const bootstrapUser = async () => {
      const uid = firebaseUser.uid;
      const email = firebaseUser.email || '';
      const isBootAdmin = email === BOOTSTRAP_ADMIN_EMAIL;
      const userRef = doc(db, 'users', uid);

      try {
        const snap = await getDoc(userRef);
        const fingerprint = await sha256Hex(`${uid}:${email}`);

        if (!snap.exists()) {
          const initialRole: UserRole = isBootAdmin ? 'admin' : 'murid';
          const initialStatus = isBootAdmin ? 'active' : 'pending';
          await setDoc(userRef, {
            uid,
            displayName: firebaseUser.displayName || email.split('@')[0] || 'Pengguna',
            role: initialRole,
            linkedStudentIds: [],
            status: initialStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await setDoc(doc(db, 'users', uid, 'private', 'info'), {
            uid,
            email,
            encryptedKeyFingerprint: fingerprint,
            updatedAt: serverTimestamp(),
          });

          if (isBootAdmin) {
            await setDoc(doc(db, 'admins', uid), {
              uid,
              email,
              createdAt: serverTimestamp(),
            });
          }
        } else if (isBootAdmin) {
          const adminMarkerRef = doc(db, 'admins', uid);
          const adminMarker = await getDoc(adminMarkerRef);
          if (!adminMarker.exists()) {
            await setDoc(adminMarkerRef, {
              uid,
              email,
              createdAt: serverTimestamp(),
            });
          }
        }

        const freshSnap = await getDoc(userRef);
        if (freshSnap.exists()) {
          const acc = freshSnap.data() as UserAccount;
          setUserAccount(acc);
          setActiveRoleView(acc.role);

          // If admin, ensure authentic Bintang Cendekia seed data is present
          if (acc.role === 'admin' && acc.status === 'active') {
            const existingStudents = await getDocs(
              query(collection(db, 'students'))
            );
            if (existingStudents.empty) {
              const batch = writeBatch(db);
              for (const stu of SEED_STUDENTS) {
                batch.set(doc(db, 'students', stu.id), {
                  id: stu.id,
                  name: stu.name,
                  nis: stu.nis,
                  nid: stu.nid,
                  registrationOrder: stu.registrationOrder,
                  registeredAtIso: stu.registeredAtIso,
                  gender: stu.gender,
                  program: stu.program,
                  batch: stu.batch,
                  authorizedUids: [uid],
                  createdBy: uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });

                const encrypted = await encryptSensitiveJson<StudentSensitivePii>(
                  {
                    parentName: stu.parentName,
                    parentPhone: stu.parentPhone,
                    address: 'Indonesia',
                    targetAcademy: stu.targetAcademy,
                  },
                  INSTITUTION_CRYPTO_SEED
                );

                batch.set(doc(db, 'students', stu.id, 'private', 'pii'), {
                  studentId: stu.id,
                  encryptedPayload: encrypted.encryptedPayload,
                  iv: encrypted.iv,
                  updatedBy: uid,
                  updatedAt: serverTimestamp(),
                });
              }

              for (const ass of SEED_ASSESSMENTS) {
                batch.set(doc(db, 'assessments', ass.id), {
                  ...ass,
                  authorizedUids: [uid],
                  createdBy: uid,
                  updatedBy: uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }

              batch.set(doc(db, 'registrationCounters', 'global'), {
                totalCount: SEED_STUDENTS.length,
                updatedAt: serverTimestamp(),
              });

              await batch.commit();
            } else {
              const counterRef = doc(db, 'registrationCounters', 'global');
              const counterSnap = await getDoc(counterRef);
              if (!counterSnap.exists()) {
                await setDoc(counterRef, {
                  totalCount: Math.max(SEED_STUDENTS.length, existingStudents.size),
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }
    };

    void bootstrapUser();
  }, [authReady, firebaseUser]);

  // 3. Real-time Firestore listeners once userAccount is active
  useEffect(() => {
    if (
      !authReady ||
      isDemoMode ||
      !firebaseUser ||
      !userAccount ||
      userAccount.status !== 'active'
    ) {
      return;
    }

    const uid = firebaseUser.uid;
    const isAdmin = userAccount.role === 'admin';

    const studentsQuery = isAdmin
      ? collection(db, 'students')
      : query(
          collection(db, 'students'),
          where('authorizedUids', 'array-contains', uid)
        );

    const assessmentsQuery = isAdmin
      ? collection(db, 'assessments')
      : userAccount.role === 'pengajar'
      ? query(
          collection(db, 'assessments'),
          where('authorizedUids', 'array-contains', uid)
        )
      : query(
          collection(db, 'assessments'),
          where('published', '==', true),
          where('authorizedUids', 'array-contains', uid)
        );

    const unsubStudents = onSnapshot(
      studentsQuery,
      async (snapshot) => {
        const list = snapshot.docs.map((d, idx) => {
          const raw = d.data() as Student;
          const seedMatch = SEED_STUDENT_MAP.get(raw.id);
          const fallbackOrder =
            seedMatch?.registrationOrder || raw.registrationOrder || idx + 1;
          const fallbackIso =
            raw.registeredAtIso ||
            seedMatch?.registeredAtIso ||
            parseRegistrationDate(raw.createdAt).toISOString();
          const fallbackNid =
            (raw.nid || '').trim() ||
            seedMatch?.nid ||
            formatNid(fallbackOrder, fallbackIso);
          return {
            ...raw,
            nid: fallbackNid,
            registrationOrder: fallbackOrder,
            registeredAtIso: fallbackIso,
          };
        });
        setStudents(list);

        // Decrypt PII for loaded students (first 24)
        const nextPii: Record<string, StudentSensitivePii> = {};
        await Promise.all(
          list.slice(0, 30).map(async (stu) => {
            try {
              const piiSnap = await getDoc(
                doc(db, 'students', stu.id, 'private', 'pii')
              );
              if (piiSnap.exists()) {
                const raw = piiSnap.data() as {
                  encryptedPayload: string;
                  iv: string;
                };
                const dec = await decryptSensitiveJson<StudentSensitivePii>(
                  raw.encryptedPayload,
                  raw.iv,
                  INSTITUTION_CRYPTO_SEED
                );
                if (dec) nextPii[stu.id] = dec;
              }
            } catch {
              // Ignore individual PII read failure if unauthorized
            }
          })
        );
        setPiiMap(nextPii);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'students')
    );

    const unsubAssessments = onSnapshot(
      assessmentsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as Assessment);
        setAssessments(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'assessments')
    );

    let unsubUsers = () => {};
    let unsubInvites = () => {};
    let unsubSync = () => {};
    let unsubSiteConfig = () => {};
    let unsubRegistrations = () => {};

    unsubSiteConfig = onSnapshot(
      doc(db, 'siteConfig', 'public'),
      (snap) => {
        if (snap.exists()) {
          const merged = mergeSiteConfig(snap.data() as Partial<SiteConfigData>);
          setSiteConfig(merged);
        }
      },
      (error) =>
        handleFirestoreError(error, OperationType.GET, 'siteConfig/public')
    );

    const unsubSelfUser = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const latestAcc = snap.data() as UserAccount;
          setUserAccount((prev) => {
            if (
              prev &&
              prev.status === latestAcc.status &&
              prev.role === latestAcc.role &&
              prev.displayName === latestAcc.displayName &&
              prev.linkedStudentIds.join(',') === latestAcc.linkedStudentIds.join(',')
            ) {
              return prev;
            }
            return latestAcc;
          });
        }
      },
      () => {
        // Ignore transient self-user listener failure
      }
    );

    if (isAdmin) {
      unsubUsers = onSnapshot(
        collection(db, 'users'),
        (snap) => setUsersList(snap.docs.map((d) => d.data() as UserAccount)),
        (error) => handleFirestoreError(error, OperationType.LIST, 'users')
      );

      unsubInvites = onSnapshot(
        collection(db, 'invites'),
        (snap) => setInvitesList(snap.docs.map((d) => d.data() as RoleInvite)),
        (error) => handleFirestoreError(error, OperationType.LIST, 'invites')
      );
    }

    if (isAdmin || userAccount.role === 'pengajar') {
      unsubSync = onSnapshot(
        doc(db, 'syncConfigs', 'main'),
        (snap) => {
          setSyncConfig(snap.exists() ? (snap.data() as SyncConfig) : null);
        },
        (error) =>
          handleFirestoreError(error, OperationType.GET, 'syncConfigs/main')
      );

      const isBootAdmin = firebaseUser.email === BOOTSTRAP_ADMIN_EMAIL;
      const regsQuery = isBootAdmin
        ? collection(db, 'registrations')
        : query(
            collection(db, 'registrations'),
            where('authorizedUids', 'array-contains', uid)
          );
      unsubRegistrations = onSnapshot(
        regsQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as StudentRegistration)
            .sort((a, b) => b.id.localeCompare(a.id));
          setRegistrations(list);
        },
        (error) =>
          handleFirestoreError(error, OperationType.LIST, 'registrations')
      );
    }

    return () => {
      unsubStudents();
      unsubAssessments();
      unsubUsers();
      unsubInvites();
      unsubSync();
      unsubSiteConfig();
      unsubSelfUser();
      unsubRegistrations();
    };
  }, [authReady, firebaseUser, userAccount]);

  const handleDemoLogin = async (username: string, password: string) => {
    setLoginError(null);
    const presetMatch = DEMO_ACCOUNTS.find(
      (acc) =>
        acc.username.toLowerCase() === username.trim().toLowerCase() &&
        acc.password === password
    );

    const unifiedMatch = !presetMatch
      ? matchUnifiedStudentCredential(
          username,
          password,
          SEED_STUDENTS,
          portalOverrides
        )
      : null;

    if (!presetMatch && !unifiedMatch) {
      throw new Error(
        'Username atau password demo salah. Pilih Admin, Pengajar, atau klik nama murid di tab Murid & Ortu.'
      );
    }

    if (presetMatch && disabledDemoUserIds.includes(`demo-${presetMatch.username}`)) {
      throw new Error(
        `Akun ${presetMatch.roleLabel} ini sedang dinonaktifkan oleh Admin.`
      );
    }

    if (unifiedMatch && !unifiedMatch.enabled) {
      throw new Error(
        `Akun ${
          unifiedMatch.role === 'orang_tua' ? 'Orang Tua' : 'Murid'
        } untuk ${unifiedMatch.credential.studentName} sedang dinonaktifkan oleh Admin.`
      );
    }

    const activeAccountConfig = presetMatch
      ? {
          uid: `demo-${presetMatch.username}`,
          role: presetMatch.role,
          displayName:
            demoUserNames[`demo-${presetMatch.username}`] ||
            presetMatch.displayName,
          email: presetMatch.email,
          linkedStudentIds: presetMatch.linkedStudentIds,
          roleLabel: presetMatch.roleLabel,
        }
      : (() => {
          const stu = SEED_STUDENTS.find(
            (s) => s.id === unifiedMatch!.credential.studentId
          );
          const isOrtu = unifiedMatch!.role === 'orang_tua';
          return {
            uid: `demo-${unifiedMatch!.role}-${unifiedMatch!.credential.studentId}`,
            role: unifiedMatch!.role,
            displayName: isOrtu
              ? `${stu?.parentName || 'Wali Murid'} (Wali ${unifiedMatch!.credential.studentName})`
              : unifiedMatch!.credential.studentName,
            email: isOrtu
              ? `${unifiedMatch!.credential.parentUsername}@bintangcendekia.id`
              : `${unifiedMatch!.credential.studentUsername}@bintangcendekia.id`,
            linkedStudentIds: [unifiedMatch!.credential.studentId],
            roleLabel: isOrtu
              ? `Orang Tua (${unifiedMatch!.credential.studentName})`
              : `Murid (${unifiedMatch!.credential.studentName})`,
          };
        })();

    const demoUid = activeAccountConfig.uid;
    const demoStudents: Student[] = SEED_STUDENTS.map((s) => ({
      id: s.id,
      name: s.name,
      nis: s.nis,
      nid: s.nid,
      registrationOrder: s.registrationOrder,
      registeredAtIso: s.registeredAtIso,
      gender: s.gender,
      program: s.program,
      batch: s.batch,
      authorizedUids: [demoUid],
      createdBy: 'demo-admin',
    }));

    const demoAssessments: Assessment[] = SEED_ASSESSMENTS.map((a) => ({
      ...a,
      authorizedUids: [demoUid],
      createdBy: 'demo-admin',
      updatedBy: 'demo-admin',
    }));

    const demoPii: Record<string, StudentSensitivePii> = {};
    SEED_STUDENTS.forEach((s) => {
      demoPii[s.id] = {
        parentName: s.parentName,
        parentPhone: s.parentPhone,
        address: 'Indonesia',
        targetAcademy: s.targetAcademy,
      };
    });

    const demoUsers: UserAccount[] = DEMO_ACCOUNTS.map((d) => {
      const id = `demo-${d.username}`;
      return {
        uid: id,
        displayName: demoUserNames[id] || d.displayName,
        role: d.role,
        linkedStudentIds: d.linkedStudentIds,
        status: disabledDemoUserIds.includes(id) ? 'disabled' : 'active',
      };
    });

    setIsDemoMode(true);
    setPreAuthView('profile');
    setFirebaseUser(null);
    setWorkspaceConnected(false);
    setDemoEmail(activeAccountConfig.email);
    setUserAccount({
      uid: demoUid,
      displayName: activeAccountConfig.displayName,
      role: activeAccountConfig.role,
      linkedStudentIds: activeAccountConfig.linkedStudentIds,
      status: 'active',
    });
    setActiveRoleView(activeAccountConfig.role);
    setActiveTab('overview');
    setStudents(demoStudents);
    setAssessments(demoAssessments);
    setPiiMap(demoPii);
    setUsersList(demoUsers);
    setInvitesList([]);
    try {
      const savedRegs = localStorage.getItem('bc_demo_registrations_v1');
      if (savedRegs) {
        const parsed = JSON.parse(savedRegs) as StudentRegistration[];
        const sampleById = new Map(
          DEMO_SAMPLE_REGISTRATIONS.map((sample) => [sample.id, sample])
        );
        const hydrated = parsed.map((reg) => {
          const sample = sampleById.get(reg.id);
          if (sample && !reg.photoDataUrl && sample.photoDataUrl) {
            return { ...reg, photoDataUrl: sample.photoDataUrl };
          }
          return reg;
        });
        setRegistrations(hydrated);
      } else {
        setRegistrations(DEMO_SAMPLE_REGISTRATIONS);
      }
    } catch {
      setRegistrations(DEMO_SAMPLE_REGISTRATIONS);
    }
    showToast(`Masuk Mode Demo sebagai ${activeAccountConfig.roleLabel}.`, 'success');
  };

  const handleGoogleLogin = async () => {
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setIsDemoMode(false);
        setPreAuthView('profile');
        setDemoEmail('');
        setFirebaseUser(res.user);
        setWorkspaceConnected(true);
      }
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan akun Google. Silakan coba lagi.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    if (!isDemoMode) {
      await logout();
    }
    setIsDemoMode(false);
    setPreAuthView('profile');
    setDemoEmail('');
    setFirebaseUser(null);
    setUserAccount(null);
    setWorkspaceConnected(false);
    setStudents([]);
    setAssessments([]);
    setRegistrations([]);
    setUsersList([]);
    setInvitesList([]);
    setPiiMap({});
  };

  const handleClaimInviteCode = async (code: string) => {
    if (!firebaseUser) return;
    const cleanCode = code.trim();
    const inviteRef = doc(db, 'invites', cleanCode);
    const inviteSnap = await getDoc(inviteRef);
    if (!inviteSnap.exists()) {
      throw new Error('Kode aktivasi tidak ditemukan.');
    }
    const invite = inviteSnap.data() as RoleInvite;
    if (invite.used) {
      throw new Error('Kode aktivasi ini sudah pernah digunakan.');
    }

    const batch = writeBatch(db);
    batch.update(inviteRef, {
      used: true,
      usedByUid: firebaseUser.uid,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', firebaseUser.uid), {
      role: invite.role,
      linkedStudentIds: invite.linkedStudentIds,
      status: 'active',
      claimedInviteCode: cleanCode,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const updatedUserSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
    if (updatedUserSnap.exists()) {
      const acc = updatedUserSnap.data() as UserAccount;
      setUserAccount(acc);
      setActiveRoleView(acc.role);
    }
  };

  const handleSaveTeacherNote = async (assessmentId: string, notes: string) => {
    const trimmed = notes.slice(0, 1500);
    if (isDemoMode) {
      setAssessments((prev) =>
        prev.map((a) =>
          a.id === assessmentId
            ? { ...a, teacherNotes: trimmed, updatedBy: userAccount?.uid || 'demo' }
            : a
        )
      );
      showToast('Catatan pembina berhasil disimpan.', 'success');
      return;
    }

    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'assessments', assessmentId), {
        teacherNotes: trimmed,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `assessments/${assessmentId}`
      );
    }
  };

  const handleSaveAssessment = async (
    payload: Omit<
      Assessment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >
  ) => {
    if (isDemoMode) {
      const demoUid = userAccount?.uid || 'demo-admin';
      setAssessments((prev) => {
        const exists = prev.some((a) => a.id === payload.id);
        const nextItem: Assessment = {
          ...payload,
          authorizedUids: [demoUid],
          createdBy: demoUid,
          updatedBy: demoUid,
        };
        const updatedList = exists
          ? prev.map((a) => (a.id === payload.id ? nextItem : a))
          : [nextItem, ...prev];

        // Recalculate rankings within the same period, category, and gender
        const groupSorted = updatedList
          .filter(
            (a) =>
              a.period === payload.period &&
              a.category === payload.category &&
              (isCompetencyCategory(payload.category) ||
                a.gender === payload.gender)
          )
          .sort((a, b) => b.totalNilai - a.totalNilai);

        const rankMap = new Map<string, number>();
        groupSorted.forEach((item, idx) => rankMap.set(item.id, idx + 1));

        return updatedList.map((a) =>
          rankMap.has(a.id) ? { ...a, ranking: rankMap.get(a.id)! } : a
        );
      });
      showToast(
        'Nilai demo berhasil disimpan. Grafik, ranking & PDF telah diperbarui.',
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    const ref = doc(db, 'assessments', payload.id);
    try {
      const existing = await getDoc(ref);
      const studentDoc = students.find((s) => s.id === payload.studentId);
      const authUids = Array.from(
        new Set([
          ...(studentDoc?.authorizedUids || []),
          firebaseUser.uid,
        ])
      ).slice(0, 50);

      if (existing.exists()) {
        await updateDoc(ref, {
          ...payload,
          authorizedUids: authUids,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...payload,
          authorizedUids: authUids,
          createdBy: firebaseUser.uid,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast('Data nilai berhasil disimpan.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `assessments/${payload.id}`);
    }
  };

  const handleImportAssessmentsBatch = async (
    payloads: Omit<
      Assessment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >[]
  ) => {
    if (payloads.length === 0) return;

    // Sanitize all fields strictly to match firebase-blueprint.json & firestore.rules
    const sanitizedPayloads = payloads.map((p) => ({
      ...p,
      studentName: p.studentName.trim().slice(0, 120) || 'Peserta',
      period: p.period.trim().slice(0, 20) || '2026-12',
      periodLabel: p.periodLabel.trim().slice(0, 60) || 'Desember 2026',
      ...(p.teacherNotes !== undefined
        ? { teacherNotes: p.teacherNotes.slice(0, 1500) }
        : {}),
    }));

    const computeRankings = (list: Assessment[]): Assessment[] => {
      const groupKeys = new Set(
        sanitizedPayloads.map((p) =>
          isCompetencyCategory(p.category)
            ? `${p.period}::${p.category}`
            : `${p.period}::${p.category}::${p.gender}`
        )
      );

      const rankMap = new Map<string, number>();
      groupKeys.forEach((key) => {
        const groupItems = list
          .filter((a) => {
            const k = isCompetencyCategory(a.category)
              ? `${a.period}::${a.category}`
              : `${a.period}::${a.category}::${a.gender}`;
            return k === key;
          })
          .sort((a, b) => b.totalNilai - a.totalNilai);
        groupItems.forEach((item, idx) => rankMap.set(item.id, idx + 1));
      });

      return list.map((a) =>
        rankMap.has(a.id) ? { ...a, ranking: rankMap.get(a.id)! } : a
      );
    };

    if (isDemoMode) {
      const demoUid = userAccount?.uid || 'demo-admin';
      setAssessments((prev) => {
        const payloadMap = new Map(
          sanitizedPayloads.map((p) => [
            p.id,
            {
              ...p,
              authorizedUids: [demoUid],
              createdBy: demoUid,
              updatedBy: demoUid,
            } as Assessment,
          ])
        );
        const merged = [
          ...prev.filter((a) => !payloadMap.has(a.id)),
          ...Array.from(payloadMap.values()),
        ];
        return computeRankings(merged);
      });
      showToast(
        `${sanitizedPayloads.length} data nilai berhasil diimpor dari Excel/PDF. Grafik, ranking & PDF telah diperbarui.`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    try {
      const payloadIds = new Set(sanitizedPayloads.map((p) => p.id));
      const previewItems: Assessment[] = sanitizedPayloads.map((p) => {
        const studentDoc = students.find((s) => s.id === p.studentId);
        return {
          ...p,
          authorizedUids: Array.from(
            new Set([...(studentDoc?.authorizedUids || []), firebaseUser.uid])
          ).slice(0, 50),
          createdBy: firebaseUser.uid,
          updatedBy: firebaseUser.uid,
        };
      });
      const rankedList = computeRankings([
        ...assessments.filter((a) => !payloadIds.has(a.id)),
        ...previewItems,
      ]);
      const rankedMap = new Map(rankedList.map((a) => [a.id, a]));

      // Check doc existence to strictly respect create vs update rules
      const existenceChecks = await Promise.all(
        sanitizedPayloads.map(async (p) => {
          const snap = await getDoc(doc(db, 'assessments', p.id));
          return [p.id, snap.exists()] as const;
        })
      );
      const existsMap = new Map(existenceChecks);

      for (let i = 0; i < sanitizedPayloads.length; i += 350) {
        const chunk = sanitizedPayloads.slice(i, i + 350);
        const batch = writeBatch(db);
        for (const p of chunk) {
          const rankedItem = rankedMap.get(p.id)!;
          const docRef = doc(db, 'assessments', p.id);
          if (existsMap.get(p.id)) {
            const { createdBy: _c, createdAt: _ca, ...updateFields } = rankedItem;
            batch.update(docRef, {
              ...updateFields,
              updatedBy: firebaseUser.uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(docRef, {
              ...rankedItem,
              createdBy: firebaseUser.uid,
              updatedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }

      showToast(
        `${sanitizedPayloads.length} data nilai berhasil diimpor & disimpan ke Firestore.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'assessments/import-batch');
    }
  };

  const handleSeedDemoBatch = async (
    targetCategory: AssessmentCategory,
    kesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN' = 'TNI_POLRI'
  ) => {
    const actorUid = isDemoMode
      ? userAccount?.uid || 'demo-admin'
      : firebaseUser?.uid;
    if (!actorUid) return;

    const randInt = (min: number, max: number) =>
      Math.floor(Math.random() * (max - min + 1)) + min;

    const buildKesamaptaanGroup = (group: Student[]): Assessment[] => {
      const raw = group.map((stu, idx) => {
        const lari = idx === 0 ? randInt(78, 86) : randInt(60, 82);
        const pull = randInt(74, 100);
        const push = randInt(82, 100);
        const sit = randInt(84, 100);
        const shuttle = randInt(58, 92);
        const batA = lari;
        const batB = Number(((pull + push + sit + shuttle) / 4).toFixed(2));
        const total = Number(((batA + batB) / 2).toFixed(3));
        return {
          id: `ass-202612-${stu.id}`,
          studentId: stu.id,
          studentName: stu.name,
          gender: stu.gender,
          period: '2026-12',
          periodLabel: 'Desember 2026',
          category: 'KESAMAPTAAN' as const,
          ranking: 1,
          lari,
          pullUpOrChinning: pull,
          pushUp: push,
          sitUp: sit,
          shuttleRun: shuttle,
          bateraiA: batA,
          bateraiB: batB,
          totalNilai: total,
          teacherNotes:
            'Simulasi evaluasi Desember 2026: peningkatan daya tahan dan kelincahan sangat baik.',
          published: true,
          authorizedUids: Array.from(
            new Set([...(stu.authorizedUids || []), actorUid])
          ).slice(0, 50),
          createdBy: actorUid,
          updatedBy: actorUid,
        };
      });
      return raw
        .sort((a, b) => b.totalNilai - a.totalNilai)
        .map((item, idx) => ({ ...item, ranking: idx + 1 }));
    };

    const buildCompetencyGroup = (
      group: Student[],
      cat: Exclude<AssessmentCategory, 'KESAMAPTAAN'>
    ): Assessment[] => {
      const catLabel = getCompetencyShortLabel(cat);
      const raw = group.map((stu) => {
        const twk = randInt(105, 138);
        const tiu = randInt(120, 160);
        const tkp = randInt(195, 215);
        const skdTotal = twk + tiu + tkp;
        const latestKes = [...assessments]
          .filter((a) => a.studentId === stu.id && a.category === 'KESAMAPTAAN')
          .sort((a, b) => b.period.localeCompare(a.period))[0];
        const kebugaran = latestKes
          ? Number(latestKes.totalNilai.toFixed(2))
          : randInt(74, 90);
        const wawancara = randInt(75, 88);
        const finalScore = Number(
          (
            0.6 * ((skdTotal * 100) / 550) +
            (0.15 * kebugaran + 0.15 * wawancara)
          ).toFixed(3)
        );
        return {
          id: `ass-202612-${cat.toLowerCase()}-${stu.id}`,
          studentId: stu.id,
          studentName: stu.name,
          gender: stu.gender,
          period: '2026-12',
          periodLabel: 'Desember 2026',
          category: cat,
          ranking: 1,
          twk,
          tiu,
          tkp,
          skdTotal,
          kesehatan: 'MS',
          psikotes: 'MS',
          kebugaran,
          wawancara,
          prestasi: 0,
          finalScore,
          totalNilai: finalScore,
          statusKelulusan: 'P/L' as const,
          teacherNotes: latestKes
            ? `Simulasi ${catLabel} Desember 2026: Kebugaran diambil dari Kesamaptaan ${latestKes.periodLabel} (${kebugaran}).`
            : `Simulasi ${catLabel} Desember 2026: memenuhi passing grade SKD & kebugaran.`,
          published: true,
          authorizedUids: Array.from(
            new Set([...(stu.authorizedUids || []), actorUid])
          ).slice(0, 50),
          createdBy: actorUid,
          updatedBy: actorUid,
        };
      });
      return raw
        .sort((a, b) => b.totalNilai - a.totalNilai)
        .map((item, idx) => ({ ...item, ranking: idx + 1 }));
    };

    let generated: Assessment[] = [];
    if (targetCategory === 'KESAMAPTAAN') {
      if (kesamaptaanScope === 'KEDINASAN') {
        const kedinasanPutra = students.filter(
          (s) => !isTniOrPolriProgram(s.program) && s.gender === 'PUTRA'
        );
        const kedinasanPutri = students.filter(
          (s) => !isTniOrPolriProgram(s.program) && s.gender === 'PUTRI'
        );
        generated = [
          ...buildKesamaptaanGroup(kedinasanPutra),
          ...buildKesamaptaanGroup(kedinasanPutri),
        ];
      } else {
        const putraStudents = students
          .filter((s) => isTniOrPolriProgram(s.program) && s.gender === 'PUTRA')
          .slice(0, 6);
        const putriStudents = students
          .filter((s) => isTniOrPolriProgram(s.program) && s.gender === 'PUTRI')
          .slice(0, 4);
        generated = [
          ...buildKesamaptaanGroup(putraStudents),
          ...buildKesamaptaanGroup(putriStudents),
        ];
      }
    } else {
      const matchingStudents = students.filter(
        (s) => s.program === targetCategory
      );
      const fallbackStudents =
        matchingStudents.length > 0 ? matchingStudents : students.slice(0, 2);
      generated = buildCompetencyGroup(fallbackStudents, targetCategory);
    }

    if (generated.length === 0) {
      showToast('Data siswa belum tersedia untuk simulasi batch.', 'error');
      return;
    }

    const catDisplay =
      targetCategory === 'KESAMAPTAAN'
        ? kesamaptaanScope === 'KEDINASAN'
          ? 'Samaptaan Kebugaran Kedinasan'
          : 'Kesamaptaan TNI/POLRI'
        : getCompetencyShortLabel(targetCategory);

    if (isDemoMode) {
      const generatedIds = new Set(generated.map((g) => g.id));
      setAssessments((prev) => [
        ...prev.filter((a) => !generatedIds.has(a.id)),
        ...generated,
      ]);
      showToast(
        `Simulasi batch ${catDisplay} Desember 2026 (${generated.length} nilai siswa) berhasil dibuat!`,
        'success'
      );
      return;
    }

    try {
      const batch = writeBatch(db);
      for (const item of generated) {
        batch.set(doc(db, 'assessments', item.id), {
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast(
        `Simulasi batch ${catDisplay} Desember 2026 (${generated.length} nilai) disimpan ke Firestore.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'assessments/batch-202612');
    }
  };

  const handlePullRowsFromSheet = async (rows: string[][]): Promise<number> => {
    if (!firebaseUser || rows.length <= 1) return 0;
    const batch = writeBatch(db);
    let updatedCount = 0;

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const id = (r[0] || '').trim();
      const studentId = (r[1] || '').trim();
      const studentName = (r[2] || '').trim();
      if (!id || !studentId || !studentName) continue;
      if (!students.some((s) => s.id === studentId)) continue;

      const gender = r[3] === 'PUTRI' ? 'PUTRI' : 'PUTRA';
      const period = (r[4] || '2026-11').trim();
      const periodLabel = (r[5] || 'November 2026').trim();
      const rawCat = (r[6] || '').trim().toUpperCase();
      const category: AssessmentCategory =
        rawCat === 'KEDINASAN' ||
        rawCat === 'CPNS' ||
        rawCat === 'PPPK' ||
        rawCat === 'BUMN'
          ? rawCat
          : 'KESAMAPTAAN';
      const ranking = Number(r[7]) || 1;
      const lari = r[8] !== '' ? Number(r[8]) : undefined;
      const pullUpOrChinning = r[9] !== '' ? Number(r[9]) : undefined;
      const pushUp = r[10] !== '' ? Number(r[10]) : undefined;
      const sitUp = r[11] !== '' ? Number(r[11]) : undefined;
      const shuttleRun = r[12] !== '' ? Number(r[12]) : undefined;
      const bateraiA = r[13] !== '' ? Number(r[13]) : undefined;
      const bateraiB = r[14] !== '' ? Number(r[14]) : undefined;
      const totalNilai = Number(r[15]) || 0;
      const teacherNotes = (r[16] || '').slice(0, 1500);

      const stu = students.find((s) => s.id === studentId);
      const authUids = Array.from(
        new Set([...(stu?.authorizedUids || []), firebaseUser.uid])
      ).slice(0, 50);

      const existingMatch = assessments.find((a) => a.id === id);
      const docRef = doc(db, 'assessments', id);

      const payload: Record<string, unknown> = {
        id,
        studentId,
        studentName,
        gender,
        period,
        periodLabel,
        category,
        ranking,
        totalNilai,
        published: true,
        authorizedUids: authUids,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      if (lari !== undefined && !Number.isNaN(lari)) payload.lari = lari;
      if (pullUpOrChinning !== undefined && !Number.isNaN(pullUpOrChinning))
        payload.pullUpOrChinning = pullUpOrChinning;
      if (pushUp !== undefined && !Number.isNaN(pushUp)) payload.pushUp = pushUp;
      if (sitUp !== undefined && !Number.isNaN(sitUp)) payload.sitUp = sitUp;
      if (shuttleRun !== undefined && !Number.isNaN(shuttleRun))
        payload.shuttleRun = shuttleRun;
      if (bateraiA !== undefined && !Number.isNaN(bateraiA))
        payload.bateraiA = bateraiA;
      if (bateraiB !== undefined && !Number.isNaN(bateraiB))
        payload.bateraiB = bateraiB;
      if (teacherNotes) payload.teacherNotes = teacherNotes;

      if (existingMatch) {
        batch.update(docRef, payload);
      } else {
        batch.set(docRef, {
          ...payload,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      }
      updatedCount++;
    }

    if (updatedCount > 0) {
      await batch.commit();
    }
    return updatedCount;
  };

  const handleSaveSyncConfig = async (cfg: {
    spreadsheetId: string;
    spreadsheetTitle: string;
    sheetName: string;
    autoSyncEnabled: boolean;
    lastSyncedAt: string;
  }) => {
    if (!firebaseUser) return;
    try {
      await setDoc(doc(db, 'syncConfigs', 'main'), {
        id: 'main',
        ...cfg,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'syncConfigs/main');
    }
  };

  const handleCreateInvite = async (
    role: Exclude<UserRole, 'admin'>,
    label: string,
    linkedStudentIds: string[]
  ): Promise<RoleInvite> => {
    const prefix =
      role === 'pengajar' ? 'GURU' : role === 'orang_tua' ? 'ORTU' : 'MURID';
    const code = generateSecureInviteCode(prefix);

    if (isDemoMode) {
      const demoInvite: RoleInvite = {
        code,
        role,
        linkedStudentIds,
        label,
        used: false,
        createdBy: userAccount?.uid || 'demo-admin',
      };
      setInvitesList((prev) => [demoInvite, ...prev]);
      return demoInvite;
    }

    if (!firebaseUser) throw new Error('Belum terautentikasi');

    const invite: RoleInvite = {
      code,
      role,
      linkedStudentIds,
      label,
      used: false,
      createdBy: firebaseUser.uid,
    };

    try {
      await setDoc(doc(db, 'invites', code), {
        ...invite,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return invite;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `invites/${code}`);
    }
  };

  const handleUpdateUserRole = async (
    uid: string,
    role: UserRole,
    linkedStudentIds: string[]
  ) => {
    if (isDemoMode) {
      setUsersList((prev) =>
        prev.map((u) =>
          u.uid === uid ? { ...u, role, linkedStudentIds, status: 'active' } : u
        )
      );
      showToast('Hak akses peran pengguna demo diperbarui.', 'success');
      return;
    }

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), {
        role,
        linkedStudentIds,
        status: 'active',
        updatedAt: serverTimestamp(),
      });

      // Grant authorizedUids read access on linked students (or all students for pengajar)
      const targetStudentIds =
        role === 'pengajar' || role === 'admin'
          ? students.map((s) => s.id)
          : linkedStudentIds;

      for (const sid of targetStudentIds) {
        batch.update(doc(db, 'students', sid), {
          authorizedUids: arrayUnion(uid),
          updatedAt: serverTimestamp(),
        });
      }
      for (const ass of assessments) {
        if (targetStudentIds.includes(ass.studentId)) {
          batch.update(doc(db, 'assessments', ass.id), {
            authorizedUids: arrayUnion(uid),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      showToast('Hak akses peran pengguna diperbarui.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleSavePortalOverride = (
    studentId: string,
    override: StudentPortalOverride
  ) => {
    setPortalOverrides((prev) => {
      const next = { ...prev, [studentId]: override };
      try {
        localStorage.setItem('bc_portal_overrides_v1', JSON.stringify(next));
      } catch {
        // Ignore storage quota warning
      }
      return next;
    });
  };

  const handleResetPortalOverride = (studentId: string) => {
    setPortalOverrides((prev) => {
      const next = { ...prev };
      delete next[studentId];
      try {
        localStorage.setItem('bc_portal_overrides_v1', JSON.stringify(next));
      } catch {
        // Ignore storage quota warning
      }
      return next;
    });
  };

  const handleUpdateUserDisplayName = async (
    uid: string,
    nextDisplayName: string
  ) => {
    const cleanName = nextDisplayName.trim().slice(0, 120);
    if (!cleanName) return;

    if (isDemoMode) {
      setUsersList((prev) =>
        prev.map((u) => (u.uid === uid ? { ...u, displayName: cleanName } : u))
      );
      setDemoUserNames((prev) => {
        const next = { ...prev, [uid]: cleanName };
        try {
          localStorage.setItem('bc_demo_user_names_v1', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      if (userAccount?.uid === uid) {
        setUserAccount((prev) =>
          prev ? { ...prev, displayName: cleanName } : prev
        );
      }
      showToast('Nama pengguna diperbarui.', 'success');
      return;
    }

    try {
      await updateDoc(doc(db, 'users', uid), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
      showToast('Nama pengguna berhasil diperbarui.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleToggleUserStatus = async (
    uid: string,
    nextStatus: 'active' | 'disabled'
  ) => {
    if (userAccount?.uid === uid && nextStatus === 'disabled') {
      showToast('Akun yang sedang Anda pakai tidak dapat dinonaktifkan.', 'error');
      return;
    }

    if (isDemoMode) {
      setUsersList((prev) =>
        prev.map((u) => (u.uid === uid ? { ...u, status: nextStatus } : u))
      );
      setDisabledDemoUserIds((prev) => {
        const next =
          nextStatus === 'disabled'
            ? Array.from(new Set([...prev, uid]))
            : prev.filter((item) => item !== uid);
        try {
          localStorage.setItem(
            'bc_disabled_demo_users_v1',
            JSON.stringify(next)
          );
        } catch {
          // Ignore storage error
        }
        return next;
      });
      showToast(
        nextStatus === 'disabled'
          ? 'User berhasil dinonaktifkan.'
          : 'User berhasil diaktifkan kembali.',
        'success'
      );
      return;
    }

    const targetUser = usersList.find((u) => u.uid === uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const targetStudentIds =
        targetUser &&
        (targetUser.role === 'pengajar' || targetUser.role === 'admin')
          ? students.map((s) => s.id)
          : targetUser?.linkedStudentIds || [];

      if (nextStatus === 'disabled') {
        for (const s of students) {
          if (s.authorizedUids.includes(uid)) {
            batch.update(doc(db, 'students', s.id), {
              authorizedUids: arrayRemove(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
        for (const ass of assessments) {
          if (ass.authorizedUids.includes(uid)) {
            batch.update(doc(db, 'assessments', ass.id), {
              authorizedUids: arrayRemove(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } else {
        for (const sid of targetStudentIds) {
          batch.update(doc(db, 'students', sid), {
            authorizedUids: arrayUnion(uid),
            updatedAt: serverTimestamp(),
          });
        }
        for (const ass of assessments) {
          if (targetStudentIds.includes(ass.studentId)) {
            batch.update(doc(db, 'assessments', ass.id), {
              authorizedUids: arrayUnion(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      await batch.commit();
      showToast(
        nextStatus === 'disabled'
          ? 'User berhasil dinonaktifkan dan akses datanya dicabut.'
          : 'User berhasil diaktifkan kembali.',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const persistDemoRegistrations = (next: StudentRegistration[]) => {
    try {
      localStorage.setItem('bc_demo_registrations_v1', JSON.stringify(next));
    } catch {
      // Ignore storage quota warning
    }
  };

  const handleSubmitRegistration = async (
    payload: Omit<StudentRegistration, 'createdAt' | 'updatedAt'>
  ): Promise<StudentRegistration> => {
    const nowIso = new Date().toISOString();

    const buildLocalRecord = (): StudentRegistration => {
      let currentDemo: StudentRegistration[] = DEMO_SAMPLE_REGISTRATIONS;
      try {
        const savedRaw = localStorage.getItem('bc_demo_registrations_v1');
        if (savedRaw) {
          currentDemo = JSON.parse(savedRaw) as StudentRegistration[];
        }
      } catch {
        // Ignore storage read error
      }
      const nextOrder = computeNextRegistrationOrder({
        students,
        registrations: [...registrations, ...currentDemo],
        minimumBase: SEED_STUDENTS.length,
      });
      const assignedNid = formatNid(nextOrder, nowIso);
      return {
        ...payload,
        nid: assignedNid,
        registrationOrder: nextOrder,
        registeredAtIso: nowIso,
        createdAt: nowIso,
      };
    };

    if (isDemoMode) {
      const localRecord = buildLocalRecord();
      setRegistrations((prev) => {
        const next = [localRecord, ...prev];
        persistDemoRegistrations(next);
        return next;
      });
      showToast(
        `Formulir pendaftaran berhasil dikirim! NID: ${localRecord.nid}`,
        'success'
      );
      return localRecord;
    }

    try {
      const counterRef = doc(db, 'registrationCounters', 'global');
      const regRef = doc(db, 'registrations', payload.id);

      const assigned = await runTransaction(db, async (tx) => {
        const counterSnap = await tx.get(counterRef);
        let nextOrder = SEED_STUDENTS.length + 1;
        if (counterSnap.exists()) {
          const currentTotal = Number(counterSnap.data().totalCount || 0);
          nextOrder = Math.max(1, currentTotal + 1);
          tx.update(counterRef, {
            totalCount: nextOrder,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(counterRef, {
            totalCount: nextOrder,
            updatedAt: serverTimestamp(),
          });
        }

        const assignedNid = formatNid(nextOrder, nowIso);
        tx.set(regRef, {
          ...payload,
          nid: assignedNid,
          registrationOrder: nextOrder,
          registeredAtIso: nowIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { assignedNid, nextOrder };
      });

      const committedRecord: StudentRegistration = {
        ...payload,
        nid: assigned.assignedNid,
        registrationOrder: assigned.nextOrder,
        registeredAtIso: nowIso,
        createdAt: nowIso,
      };

      // Also mirror into demo local storage so local preview testing works seamlessly
      try {
        const savedRaw = localStorage.getItem('bc_demo_registrations_v1');
        const currentDemo = savedRaw
          ? (JSON.parse(savedRaw) as StudentRegistration[])
          : DEMO_SAMPLE_REGISTRATIONS;
        persistDemoRegistrations([committedRecord, ...currentDemo]);
      } catch {
        // Ignore storage error
      }

      showToast(
        `Formulir pendaftaran berhasil dikirim! NID: ${committedRecord.nid}`,
        'success'
      );
      return committedRecord;
    } catch (err) {
      // If Firebase is offline/uninitialized in sandbox demo, still accept local submission
      if (!firebaseUser) {
        const fallbackRecord = buildLocalRecord();
        try {
          const savedRaw = localStorage.getItem('bc_demo_registrations_v1');
          const currentDemo = savedRaw
            ? (JSON.parse(savedRaw) as StudentRegistration[])
            : DEMO_SAMPLE_REGISTRATIONS;
          persistDemoRegistrations([fallbackRecord, ...currentDemo]);
        } catch {
          // Ignore storage error
        }
        showToast(
          `Formulir pendaftaran tersimpan! NID: ${fallbackRecord.nid}`,
          'success'
        );
        return fallbackRecord;
      }
      handleFirestoreError(err, OperationType.CREATE, `registrations/${payload.id}`);
    }
  };

  const handleSaveSiteConfig = async (nextConfig: SiteConfigData) => {
    const rawLat = nextConfig.profile.latitude;
    const rawLng = nextConfig.profile.longitude;
    const safeLat =
      typeof rawLat === 'number' && Number.isFinite(rawLat)
        ? Math.min(90, Math.max(-90, Number(rawLat.toFixed(6))))
        : DEFAULT_SITE_CONFIG.profile.latitude;
    const safeLng =
      typeof rawLng === 'number' && Number.isFinite(rawLng)
        ? Math.min(180, Math.max(-180, Number(rawLng.toFixed(6))))
        : DEFAULT_SITE_CONFIG.profile.longitude;

    const cleanConfig: SiteConfigData = {
      id: 'public',
      profile: {
        name: nextConfig.profile.name.trim().slice(0, 120) || 'Bintang Cendekia',
        tagline: nextConfig.profile.tagline.trim().slice(0, 200),
        description: nextConfig.profile.description.trim().slice(0, 2500),
        nomorIzin: nextConfig.profile.nomorIzin.trim().slice(0, 80),
        skKemenkumham: nextConfig.profile.skKemenkumham.trim().slice(0, 120),
        address: nextConfig.profile.address.trim().slice(0, 400),
        latitude: safeLat,
        longitude: safeLng,
        locationNotes: (nextConfig.profile.locationNotes || '').trim().slice(0, 300),
        phone: nextConfig.profile.phone.trim().slice(0, 40),
        whatsapp: nextConfig.profile.whatsapp.trim().slice(0, 40),
        email: nextConfig.profile.email.trim().slice(0, 160),
        operatingHours: nextConfig.profile.operatingHours.trim().slice(0, 120),
        heroImageUrl: nextConfig.profile.heroImageUrl.slice(0, 250000),
        programs: nextConfig.profile.programs.slice(0, 12).map((p) => p.slice(0, 120)),
        highlights: nextConfig.profile.highlights.slice(0, 8),
      },
      trainingGallery: nextConfig.trainingGallery.slice(0, 24),
      alumniGallery: nextConfig.alumniGallery.slice(0, 30),
      trainingSchedule: (nextConfig.trainingSchedule || []).slice(0, 30).map((s) => ({
        id: s.id.slice(0, 80),
        dayLabel: s.dayLabel.trim().slice(0, 60),
        timeRange: s.timeRange.trim().slice(0, 60),
        title: s.title.trim().slice(0, 140),
        category: s.category,
        location: s.location.trim().slice(0, 140),
        coachOrNotes: s.coachOrNotes.trim().slice(0, 200),
      })),
      branches: (nextConfig.branches || []).slice(0, 20).map((b) => {
        const bLat =
          typeof b.latitude === 'number' && Number.isFinite(b.latitude)
            ? Math.min(90, Math.max(-90, Number(b.latitude.toFixed(6))))
            : Number(safeLat);
        const bLng =
          typeof b.longitude === 'number' && Number.isFinite(b.longitude)
            ? Math.min(180, Math.max(-180, Number(b.longitude.toFixed(6))))
            : Number(safeLng);
        return {
          id: b.id.slice(0, 80),
          name: b.name.trim().slice(0, 120),
          address: b.address.trim().slice(0, 400),
          latitude: bLat,
          longitude: bLng,
          locationNotes: (b.locationNotes || '').trim().slice(0, 300),
          phone: (b.phone || '').trim().slice(0, 40),
          whatsapp: (b.whatsapp || '').trim().slice(0, 40),
          operatingHours: (b.operatingHours || '').trim().slice(0, 120),
        };
      }),
      formFields: nextConfig.formFields.slice(0, 60),
    };

    setSiteConfig(cleanConfig);
    try {
      localStorage.setItem('bc_site_config_v1', JSON.stringify(cleanConfig));
    } catch {
      // Ignore storage quota warning
    }

    if (isDemoMode || !firebaseUser) {
      return;
    }

    try {
      await setDoc(doc(db, 'siteConfig', 'public'), {
        ...cleanConfig,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'siteConfig/public');
    }
  };

  const handleUpdateRegistration = async (
    id: string,
    updates: Partial<
      Pick<StudentRegistration, 'status' | 'adminNotes' | 'linkedStudentId' | 'nid'>
    >
  ) => {
    const sanitizedUpdates = { ...updates };
    if (typeof updates.nid === 'string') {
      const cleanNid = sanitizeNidInput(updates.nid);
      if (!cleanNid) {
        const msg =
          'NID tidak boleh kosong dan hanya boleh berisi huruf, angka, atau tanda hubung.';
        showToast(msg, 'error');
        throw new Error(msg);
      }
      const duplicateStudent = students.find(
        (s) => (s.nid || '').toLowerCase() === cleanNid.toLowerCase()
      );
      const duplicateReg = registrations.find(
        (r) => r.id !== id && (r.nid || '').toLowerCase() === cleanNid.toLowerCase()
      );
      if (duplicateStudent || duplicateReg) {
        const holder = duplicateStudent?.name || duplicateReg?.fullName || 'siswa lain';
        const msg = `NID ${cleanNid} sudah digunakan oleh ${holder}.`;
        showToast(msg, 'error');
        throw new Error(msg);
      }
      sanitizedUpdates.nid = cleanNid;
    }

    if (isDemoMode) {
      setRegistrations((prev) => {
        const next = prev.map((r) => (r.id === id ? { ...r, ...sanitizedUpdates } : r));
        persistDemoRegistrations(next);
        return next;
      });
      if (sanitizedUpdates.nid) {
        showToast(`NID pendaftar diperbarui menjadi ${sanitizedUpdates.nid}.`, 'success');
      }
      return;
    }

    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'registrations', id), {
        ...sanitizedUpdates,
        updatedAt: serverTimestamp(),
      });
      if (sanitizedUpdates.nid) {
        showToast(`NID pendaftar diperbarui menjadi ${sanitizedUpdates.nid}.`, 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
    }
  };

  const handleDeleteRegistration = async (id: string) => {
    if (isDemoMode) {
      setRegistrations((prev) => {
        const next = prev.filter((r) => r.id !== id);
        persistDemoRegistrations(next);
        return next;
      });
      showToast('Data pendaftaran dihapus.', 'success');
      return;
    }

    if (!firebaseUser) return;
    try {
      await deleteDoc(doc(db, 'registrations', id));
      showToast('Data pendaftaran dihapus.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `registrations/${id}`);
    }
  };

  const handlePromoteToStudent = async (reg: StudentRegistration) => {
    const newStudentId = `stu-${Date.now()}`;
    const regDate = parseRegistrationDate(reg.registeredAtIso || reg.createdAt);
    const regIso = reg.registeredAtIso || regDate.toISOString();
    const order =
      reg.registrationOrder ||
      computeNextRegistrationOrder({
        students,
        registrations: registrations.filter((r) => r.id !== reg.id),
        minimumBase: SEED_STUDENTS.length,
      });
    const finalNid = sanitizeNidInput(reg.nid || '') || formatNid(order, regIso);
    const nis = finalNid;
    const batchLabel = `Gelombang ${regDate.getFullYear()}`;

    if (isDemoMode) {
      const demoUid = userAccount?.uid || 'demo-admin';
      const newStudent: Student = {
        id: newStudentId,
        name: reg.fullName || 'Siswa Baru',
        nis,
        nid: finalNid,
        registrationOrder: order,
        registeredAtIso: regIso,
        gender: reg.gender,
        program: reg.program,
        batch: batchLabel,
        authorizedUids: [demoUid],
        createdBy: demoUid,
      };
      setStudents((prev) => [newStudent, ...prev]);
      setPiiMap((prev) => ({
        ...prev,
        [newStudentId]: {
          parentName: reg.fatherName || reg.motherName || 'Orang Tua',
          parentPhone: reg.parentPhone || reg.phone || '-',
          address: reg.address || 'Indonesia',
          targetAcademy: reg.program,
        },
      }));
      setRegistrations((prev) => {
        const next = prev.map((r) =>
          r.id === reg.id
            ? {
                ...r,
                status: 'DITERIMA' as const,
                linkedStudentId: newStudentId,
                nid: finalNid,
              }
            : r
        );
        persistDemoRegistrations(next);
        return next;
      });
      showToast(
        `${reg.fullName} ditambahkan ke Data Siswa Aktif (NID: ${finalNid}).`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    try {
      const encrypted = await encryptSensitiveJson<StudentSensitivePii>(
        {
          parentName: reg.fatherName || reg.motherName || 'Orang Tua',
          parentPhone: reg.parentPhone || reg.phone || '-',
          address: reg.address || 'Indonesia',
          targetAcademy: reg.program,
        },
        INSTITUTION_CRYPTO_SEED
      );

      const batch = writeBatch(db);
      batch.set(doc(db, 'students', newStudentId), {
        id: newStudentId,
        name: (reg.fullName || 'Siswa Baru').slice(0, 120),
        nis,
        nid: finalNid,
        registrationOrder: order,
        registeredAtIso: regIso,
        gender: reg.gender,
        program: reg.program,
        batch: batchLabel,
        authorizedUids: [firebaseUser.uid],
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'students', newStudentId, 'private', 'pii'), {
        studentId: newStudentId,
        encryptedPayload: encrypted.encryptedPayload,
        iv: encrypted.iv,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'registrations', reg.id), {
        status: 'DITERIMA',
        linkedStudentId: newStudentId,
        nid: finalNid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast(
        `${reg.fullName} resmi masuk ke Daftar Siswa Aktif (NID: ${finalNid}).`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `registrations/${reg.id}/promote`);
    }
  };

  const handleUpdateStudentNid = async (studentId: string, nextNidRaw: string) => {
    const cleanNid = sanitizeNidInput(nextNidRaw);
    if (!cleanNid) {
      const msg =
        'NID tidak boleh kosong dan hanya boleh berisi huruf, angka, atau tanda hubung.';
      showToast(msg, 'error');
      throw new Error(msg);
    }

    const duplicate = students.find(
      (s) =>
        s.id !== studentId &&
        (s.nid || s.nis || '').toLowerCase() === cleanNid.toLowerCase()
    );
    if (duplicate) {
      const msg = `NID ${cleanNid} sudah terdaftar untuk ${duplicate.name}.`;
      showToast(msg, 'error');
      throw new Error(msg);
    }

    if (isDemoMode) {
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, nid: cleanNid } : s))
      );
      showToast(`NID siswa berhasil diperbarui menjadi ${cleanNid}.`, 'success');
      return;
    }

    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'students', studentId), {
        nid: cleanNid,
        updatedAt: serverTimestamp(),
      });
      showToast(`NID siswa berhasil diperbarui menjadi ${cleanNid}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
    }
  };

  const handleSwitchRoleView = (nextRole: UserRole) => {
    setActiveRoleView(nextRole);
    if (
      (nextRole === 'murid' || nextRole === 'orang_tua') &&
      (isInputNavTab(activeTab) ||
        activeTab === 'rekap-download' ||
        activeTab === 'registrations' ||
        activeTab === 'sheets' ||
        activeTab === 'settings-bimbel' ||
        activeTab === 'access')
    ) {
      setActiveTab('overview');
    } else if (
      nextRole === 'pengajar' &&
      (activeTab === 'access' || activeTab === 'settings-bimbel')
    ) {
      setActiveTab('overview');
    }
  };

  const handleNavigate = (
    tab: NavTab,
    studentId?: string,
    section?: 'directory' | 'top' | 'grafik'
  ) => {
    if (studentId) setRapotFocusStudentId(studentId);
    if (tab === 'rapot') {
      const targetSection = section ?? (studentId ? 'top' : 'directory');
      setRapotFocusSection(targetSection);
      setRapotFocusNonce((n) => n + 1);
    }
    setActiveTab(tab);
  };

  const effectiveLinkedIds = useMemo(() => {
    if (!userAccount) return [];
    if (userAccount.linkedStudentIds.length > 0) {
      return userAccount.linkedStudentIds;
    }
    // For Admin previewing Murid/Orang Tua dashboards, default to top student Sadewa M. A.
    return students[0] ? [students[0].id] : [];
  }, [userAccount, students]);

  if (!authReady && !isDemoMode) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex items-center justify-center transition-colors">
        <div className="text-sm text-slate-500 dark:text-slate-400 font-medium">
          Memverifikasi sesi terenkripsi...
        </div>
      </div>
    );
  }

  const openPreAuthView = (nextView: 'profile' | 'register' | 'login') => {
    setPreAuthView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!firebaseUser && !isDemoMode) {
    if (preAuthView === 'login') {
      return (
        <LoginScreen
          onGoogleLogin={handleGoogleLogin}
          onDemoLogin={handleDemoLogin}
          isLoading={loginLoading}
          errorMessage={loginError}
          pendingAccount={userAccount}
          userEmail={null}
          portalOverrides={portalOverrides}
          onClaimInviteCode={handleClaimInviteCode}
          onLogout={handleLogout}
          onBackToPublic={() => openPreAuthView('profile')}
          onGoToRegister={() => openPreAuthView('register')}
          isDark={isDark}
          onToggleTheme={toggleTheme}
        />
      );
    }

    return (
      <>
        <PublicPortalScreen
          siteConfig={siteConfig}
          viewMode={preAuthView}
          onChangeViewMode={(mode) => openPreAuthView(mode)}
          onGoToLogin={() => openPreAuthView('login')}
          onSubmitRegistration={handleSubmitRegistration}
          isDark={isDark}
          onToggleTheme={toggleTheme}
        />
        {toast && (
          <div
            role="status"
            className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium ${
              toast.tone === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/90 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        )}
      </>
    );
  }

  if (
    !userAccount ||
    userAccount.status === 'pending' ||
    userAccount.status === 'disabled'
  ) {
    return (
      <LoginScreen
        onGoogleLogin={handleGoogleLogin}
        onDemoLogin={handleDemoLogin}
        isLoading={loginLoading}
        errorMessage={loginError}
        pendingAccount={userAccount}
        userEmail={firebaseUser?.email}
        portalOverrides={portalOverrides}
        onClaimInviteCode={handleClaimInviteCode}
        onLogout={handleLogout}
        onBackToPublic={handleLogout}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    );
  }

  const tabTitles: Record<NavTab, string> = {
    overview: 'Ringkasan Dashboard',
    rapot: 'Rapot Digital & Grafik PDF',
    'rekap-download': 'Unduh Semua Rekapan Nilai',
    registrations: 'Dashboard Pendaftaran Siswa',
    'input-kesamaptaan': 'Input Nilai Kesamaptaan (TNI & POLRI)',
    'input-kebugaran-kedinasan': 'Input Samaptaan Kebugaran Kedinasan',
    'input-kedinasan': 'Input Nilai Seleksi Kedinasan',
    'input-cpns': 'Input Nilai Seleksi CPNS',
    'input-pppk': 'Input Nilai Seleksi PPPK',
    'input-bumn': 'Input Nilai Seleksi BUMN',
    sheets: 'Sinkronisasi Google Sheets & Drive',
    calendar: 'Jadwal & Google Calendar',
    'settings-bimbel': 'Pengaturan Profil Bimbel & Galeri',
    access: 'Hak Akses Peran & Enkripsi',
  };

  const activeInputMode: AssessmentCategory | null =
    activeTab === 'input-kesamaptaan' || activeTab === 'input-kebugaran-kedinasan'
      ? 'KESAMAPTAAN'
      : activeTab === 'input-kedinasan'
      ? 'KEDINASAN'
      : activeTab === 'input-cpns'
      ? 'CPNS'
      : activeTab === 'input-pppk'
      ? 'PPPK'
      : activeTab === 'input-bumn'
      ? 'BUMN'
      : null;

  const activeKesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN' =
    activeTab === 'input-kebugaran-kedinasan' ? 'KEDINASAN' : 'TNI_POLRI';

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex transition-colors">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        actualRole={userAccount.role}
        activeRoleView={activeRoleView}
        onSwitchRoleView={handleSwitchRoleView}
        displayName={userAccount.displayName}
        email={firebaseUser?.email || demoEmail}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
      />

      <div className="flex-1 flex flex-col min-w-0 h-dvh overflow-hidden">
        {/* Top Bar Contract */}
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 lg:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              className="hidden lg:inline-flex items-center justify-center p-2 -ml-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0 transition-colors"
              aria-label={
                sidebarCollapsed
                  ? 'Tampilkan sidebar'
                  : 'Sembunyikan sidebar'
              }
              title={
                sidebarCollapsed
                  ? 'Tampilkan sidebar'
                  : 'Sembunyikan sidebar'
              }
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                Rapot Bintang Cendikia
              </span>
              <span
                className="hidden sm:inline text-slate-300 dark:text-slate-600 shrink-0"
                aria-hidden="true"
              >
                /
              </span>
              <span className="hidden sm:inline text-slate-600 dark:text-slate-400 truncate">
                {tabTitles[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <div className="hidden xl:flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
              <Lock className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>
                {isDemoMode ? 'Mode Demo · Enkripsi Aktif' : 'Enkripsi Aktif'}
              </span>
            </div>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDark ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
            >
              {isDark ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Terang</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#0F4C81]" />
                  <span className="hidden sm:inline">Gelap</span>
                </>
              )}
            </button>

            {!workspaceConnected && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await handleGoogleLogin();
                    showToast('Token Google Workspace aktif.', 'success');
                  } catch {
                    showToast('Gagal menghubungkan Google Workspace.', 'error');
                  }
                }}
                className="px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
              >
                <span className="sm:hidden">Google</span>
                <span className="hidden sm:inline">Hubungkan Google</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 lg:p-8">
          <div className="max-w-7xl mx-auto">
            {activeTab === 'overview' && (
              <OverviewDashboard
                roleView={activeRoleView}
                students={students}
                assessments={assessments}
                registrations={registrations}
                linkedStudentIds={effectiveLinkedIds}
                onNavigate={handleNavigate}
                lastSyncedAt={syncConfig?.lastSyncedAt}
                isDark={isDark}
              />
            )}

            {activeTab === 'rapot' && (
              <RapotView
                roleView={activeRoleView}
                students={students}
                assessments={assessments}
                linkedStudentIds={effectiveLinkedIds}
                initialStudentId={rapotFocusStudentId}
                focusSection={rapotFocusSection}
                focusNonce={rapotFocusNonce}
                piiMap={piiMap}
                onSaveTeacherNote={handleSaveTeacherNote}
                onUpdateStudentNid={handleUpdateStudentNid}
                onRequestConfirm={setConfirmDialog}
                onStatusToast={showToast}
                isDark={isDark}
              />
            )}

            {activeTab === 'rekap-download' &&
              (activeRoleView === 'admin' || activeRoleView === 'pengajar') && (
                <RecapDownloadPanel
                  students={students}
                  assessments={assessments}
                  onOpenRapot={(sid) => handleNavigate('rapot', sid, 'top')}
                  onStatusToast={showToast}
                />
              )}

            {activeTab === 'registrations' &&
              (activeRoleView === 'admin' || activeRoleView === 'pengajar') && (
                <RegistrationsDashboardPanel
                  roleView={activeRoleView}
                  registrations={registrations}
                  siteConfig={siteConfig}
                  onUpdateRegistration={handleUpdateRegistration}
                  onDeleteRegistration={handleDeleteRegistration}
                  onPromoteToStudent={handlePromoteToStudent}
                  onSaveSiteConfig={handleSaveSiteConfig}
                  onStatusToast={showToast}
                  isDark={isDark}
                />
              )}

            {activeInputMode &&
              (activeRoleView === 'admin' || activeRoleView === 'pengajar') && (
                <GradesManagerPanel
                  key={`${activeInputMode}-${activeKesamaptaanScope}`}
                  mode={activeInputMode}
                  kesamaptaanScope={activeKesamaptaanScope}
                  students={students}
                  assessments={assessments}
                  onOpenRapot={(sid, section = 'top') =>
                    handleNavigate('rapot', sid, section)
                  }
                  onOpenKebugaranInput={
                    activeInputMode !== 'KESAMAPTAAN'
                      ? () => handleNavigate('input-kebugaran-kedinasan')
                      : undefined
                  }
                  onSaveAssessment={handleSaveAssessment}
                  onImportAssessmentsBatch={handleImportAssessmentsBatch}
                  onSeedDemoBatch={handleSeedDemoBatch}
                />
              )}

            {activeTab === 'sheets' &&
              (activeRoleView === 'admin' || activeRoleView === 'pengajar') && (
                <SheetsSyncPanel
                  students={students}
                  assessments={assessments}
                  syncConfig={syncConfig}
                  onSaveSyncConfig={handleSaveSyncConfig}
                  onPullRowsFromSheet={handlePullRowsFromSheet}
                  onRequestConfirm={setConfirmDialog}
                  onStatusToast={showToast}
                />
              )}

            {activeTab === 'calendar' && (
              <CalendarPanel
                roleView={activeRoleView}
                onRequestConfirm={setConfirmDialog}
                onStatusToast={showToast}
              />
            )}

            {activeTab === 'settings-bimbel' && activeRoleView === 'admin' && (
              <SiteSettingsPanel
                siteConfig={siteConfig}
                onSaveSiteConfig={handleSaveSiteConfig}
                onStatusToast={showToast}
              />
            )}

            {activeTab === 'access' && activeRoleView === 'admin' && (
              <AccessControlPanel
                currentUserUid={userAccount.uid}
                users={usersList}
                invites={invitesList}
                students={students}
                piiMap={piiMap}
                portalOverrides={portalOverrides}
                onSavePortalOverride={handleSavePortalOverride}
                onResetPortalOverride={handleResetPortalOverride}
                onCreateInvite={handleCreateInvite}
                onUpdateUserRole={handleUpdateUserRole}
                onUpdateUserDisplayName={handleUpdateUserDisplayName}
                onToggleUserStatus={handleToggleUserStatus}
                onStatusToast={showToast}
              />
            )}
          </div>
        </main>
      </div>

      {/* Confirmation Dialog for Mutating Workspace Actions */}
      <ConfirmModal
        state={confirmDialog}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
      />

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium ${
            toast.tone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/90 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ErrorBoundary>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <MainApp />
    </ErrorBoundary>
  );
}
