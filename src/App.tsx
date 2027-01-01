import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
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
  LayoutDashboard,
  FileBarChart2,
  User as UserIcon,
  KeyRound,
  X,
} from 'lucide-react';
import {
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
import {
  DEFAULT_SITE_CONFIG,
  mergeSiteConfig,
} from './data/siteDefaults';
import { sanitizeLogoUrl, setActiveBrandLogoUrl } from './lib/brandLogo';
import {
  AttendanceLocationMode,
  Assessment,
  AssessmentCategory,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  ConfirmDialogState,
  FinanceAccessLevel,
  PaymentMethod,
  PaymentStatus,
  RoleInvite,
  SiteConfigData,
  Student,
  StudentPayment,
  StudentRegistration,
  StudentSensitivePii,
  SyncConfig,
  TemporaryAccount,
  UserAccount,
  UserRole,
} from './types';
import {
  formatRupiah,
  getDefaultFinanceAccessForRole,
  resolveEffectiveFinanceAccess,
} from './lib/financeAccess';
import {
  computeNextRegistrationOrder,
  formatNid,
  getStudentNid,
  parseRegistrationDate,
  sanitizeNidInput,
} from './lib/nid';
import {
  ATTENDANCE_ROTATION_MINUTES,
  calculateDistanceMeters,
  DEFAULT_ATTENDANCE_CLOSE_TIME,
  DEFAULT_ATTENDANCE_LATE_AFTER_TIME,
  DEFAULT_ATTENDANCE_OPEN_TIME,
  DEFAULT_ATTENDANCE_RADIUS_METERS,
  detectAttendanceDeviceLabel,
  evaluateAttendanceSchedule,
  formatManualStaffDeviceLabel,
  generateAttendanceSalt,
  getCurrentSlotIndex,
  getTodayDateKey,
  isValidClockTime,
  normalizeRotationMinutes,
  resolveAttendanceTargetPoint,
} from './lib/attendance';
import {
  batchWorkspaceAssessments,
  bootstrapTempTeamIt,
  checkInWorkspaceAttendance,
  createTempAccount,
  createTempStudentPair,
  deleteTempAccount,
  deleteWorkspaceAssessment,
  deleteWorkspacePayment,
  deleteWorkspaceRegistration,
  fetchPublicSiteConfig,
  fetchTempAuthStatus,
  fetchTempAccounts,
  fetchTempAccountsExport,
  fetchTempSessionMe,
  fetchWorkspaceBootstrap,
  importWorkspaceNovember2026,
  loginWithTempAccount,
  manualMarkWorkspaceAttendance,
  promoteWorkspaceRegistration,
  recordWorkspaceInstallment,
  resetWorkspaceLaunchData,
  saveWorkspaceAssessment,
  saveWorkspaceAttendanceSession,
  saveWorkspacePayment,
  saveWorkspaceSiteConfig,
  saveWorkspaceSyncConfig,
  saveWorkspaceTeacherNote,
  submitPublicRegistration,
  TempPinChallengeResponse,
  TempSessionUser,
  toggleWorkspaceStudentSelfEdit,
  generateAllStudentAccounts,
  updateOwnTempCredentials,
  updateOwnTempPin,
  updateTempAccount,
  updateWorkspaceRegistration,
  updateWorkspaceStudentBiodata,
  updateWorkspaceStudentNid,
  verifyTempPin,
} from './lib/tempAuthApi';
import {
  buildKesamaptaan2026AssessmentRecord,
  buildKesamaptaan2026DefaultPii,
  buildKesamaptaan2026RegistrationRecord,
  buildKesamaptaan2026StudentRecord,
  computeMissingKesamaptaan2026Plan,
} from './data/kesamaptaan2026Dataset';
import { buildNovember2026RegistrationId } from './data/november2026Students';
import type { StudentBiodataUpdatePayload } from './components/StudentBiodataModal';
import { backupAllWorkspaceDataToSheets } from './lib/workspaceApi';
import {
  buildBranchFilterOptions,
  isCentralBranchId,
  resolveAssessmentBranch,
  resolveBranchSelection,
  resolveRegistrationBranch,
  resolveStudentBranch,
} from './lib/branches';
import { isCompetencyCategory } from './lib/categories';
import {
  getAssessmentRankGroupKey,
  recomputeAllAssessmentRankings,
} from './lib/rankings';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { PublicPortalScreen } from './components/PublicPortalScreen';
import { isInputNavTab, NavTab, Sidebar } from './components/Sidebar';
import { OverviewDashboard } from './components/OverviewDashboard';
import { RapotView } from './components/RapotView';
import { RecapDownloadPanel } from './components/RecapDownloadPanel';
import { GradesManagerPanel } from './components/GradesManagerPanel';
import { SheetsSyncPanel } from './components/SheetsSyncPanel';
import { CalendarPanel } from './components/CalendarPanel';
import { AccessControlPanel } from './components/AccessControlPanel';
import { BranchPermissionsPanel } from './components/BranchPermissionsPanel';
import { SiteSettingsPanel } from './components/SiteSettingsPanel';
import {
  RegistrationsDashboardPanel,
  RegistrationUpdatePayload,
} from './components/RegistrationsDashboardPanel';
import { PaymentsPanel } from './components/PaymentsPanel';
import { AttendancePanel } from './components/AttendancePanel';
import { AttendanceRecapPanel } from './components/AttendanceRecapPanel';
import { StudentProfilePanel } from './components/StudentProfilePanel';
import { TeamItGuidePanel } from './components/TeamItGuidePanel';
import { AccountCredentialsModal } from './components/AccountCredentialsModal';
import { ConfirmModal } from './components/ConfirmModal';

const INSTITUTION_CRYPTO_SEED = 'BINTANG-CENDEKIA-2026-SECURE-KEY';
const DEFAULT_ATTENDANCE_SESSION: AttendanceSession = {
  id: 'main',
  isActive: false,
  sessionTitle: 'Absensi Pembinaan Harian Bintang Cendikia',
  activatedByUid: 'system',
  activatedByName: 'System',
  activatedByRole: 'team_it',
  activatedAtIso: '',
  secretSalt: 'BC2026ATTN',
  rotationMinutes: ATTENDANCE_ROTATION_MINUTES,
  scheduleEnabled: false,
  openTime: DEFAULT_ATTENDANCE_OPEN_TIME,
  closeTime: DEFAULT_ATTENDANCE_CLOSE_TIME,
  lateAfterTime: DEFAULT_ATTENDANCE_LATE_AFTER_TIME,
  requireLocation: true,
  locationMode: 'BRANCH_AUTO',
  maxRadiusMeters: DEFAULT_ATTENDANCE_RADIUS_METERS,
  updatedBy: 'system',
};

async function clearFirestoreOperationalData(
  uid: string,
  onProgress?: (op: OperationType, path: string) => void
): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  onProgress?.(OperationType.LIST, 'students');
  const studentsSnap = await getDocs(query(collection(db, 'students')));
  for (const stuDoc of studentsSnap.docs) {
    ops.push((b) => b.delete(doc(db, 'students', stuDoc.id, 'private', 'pii')));
    ops.push((b) => b.delete(stuDoc.ref));
  }

  for (const colName of [
    'assessments',
    'payments',
    'registrations',
    'attendanceRecords',
  ] as const) {
    onProgress?.(OperationType.LIST, colName);
    const snap = await getDocs(query(collection(db, colName)));
    for (const d of snap.docs) {
      ops.push((b) => b.delete(d.ref));
    }
  }

  onProgress?.(OperationType.LIST, 'users');
  const usersSnap = await getDocs(query(collection(db, 'users')));
  for (const uDoc of usersSnap.docs) {
    const data = uDoc.data() as Partial<UserAccount>;
    if (
      data.role !== 'team_it' &&
      Array.isArray(data.linkedStudentIds) &&
      data.linkedStudentIds.length > 0
    ) {
      ops.push((b) =>
        b.update(uDoc.ref, {
          linkedStudentIds: [],
          updatedAt: serverTimestamp(),
        })
      );
    }
  }

  for (let i = 0; i < ops.length; i += 400) {
    onProgress?.(OperationType.WRITE, 'launch-zero-batch');
    const batch = writeBatch(db);
    for (const applyOp of ops.slice(i, i + 400)) {
      applyOp(batch);
    }
    await batch.commit();
  }

  onProgress?.(OperationType.WRITE, 'registrationCounters/global');
  await setDoc(doc(db, 'registrationCounters', 'global'), {
    totalCount: 0,
    updatedAt: serverTimestamp(),
  });

  const sessRef = doc(db, 'attendanceSessions', 'main');
  onProgress?.(OperationType.GET, 'attendanceSessions/main');
  const sessSnap = await getDoc(sessRef);
  if (sessSnap.exists()) {
    const prev = sessSnap.data() as Partial<AttendanceSession>;
    onProgress?.(OperationType.UPDATE, 'attendanceSessions/main');
    await setDoc(sessRef, {
      ...DEFAULT_ATTENDANCE_SESSION,
      ...prev,
      id: 'main',
      isActive: false,
      activatedAtIso: '',
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  }
}

function MainApp() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [authMode, setAuthMode] = useState<'none' | 'firebase' | 'temp'>('none');
  const [tempToken, setTempToken] = useState<string | null>(null);
  const [tempUsername, setTempUsername] = useState('');
  const [tempAccounts, setTempAccounts] = useState<TemporaryAccount[]>([]);
  const [pendingPinChallenge, setPendingPinChallenge] =
    useState<TempPinChallengeResponse | null>(null);
  const [tempHasTeamItAccount, setTempHasTeamItAccount] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinModalCurrent, setPinModalCurrent] = useState('');
  const [pinModalNew, setPinModalNew] = useState('');
  const [pinModalConfirm, setPinModalConfirm] = useState('');
  const [pinModalSaving, setPinModalSaving] = useState(false);
  const [credentialsModalOpen, setCredentialsModalOpen] = useState(false);
  const [accountNoticeDismissed, setAccountNoticeDismissed] = useState(false);
  const [isParticipantLink, setIsParticipantLink] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const akses = (params.get('akses') || '').toLowerCase();
      const portal = (params.get('portal') || '').toLowerCase();
      const roleParam = (params.get('role') || '').toLowerCase();
      return (
        akses === 'peserta' ||
        portal === 'peserta' ||
        roleParam === 'peserta' ||
        roleParam === 'murid'
      );
    } catch {
      return false;
    }
  });
  const [isTeamItLink, setIsTeamItLink] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const akses = (params.get('akses') || '').toLowerCase();
      const portal = (params.get('portal') || '').toLowerCase();
      const login = (params.get('login') || '').toLowerCase();
      const setup = (params.get('setup') || '').toLowerCase();
      return (
        akses === 'teamit' ||
        portal === 'teamit' ||
        login === 'teamit' ||
        setup === 'teamit'
      );
    } catch {
      return false;
    }
  });
  const [allowTeamItBootstrap, setAllowTeamItBootstrap] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const akses = (params.get('akses') || '').toLowerCase();
      const portal = (params.get('portal') || '').toLowerCase();
      const login = (params.get('login') || '').toLowerCase();
      const setup = (params.get('setup') || '').toLowerCase();
      return (
        akses === 'teamit' ||
        portal === 'teamit' ||
        login === 'teamit' ||
        setup === 'teamit'
      );
    } catch {
      return false;
    }
  });
  const [preAuthView, setPreAuthView] = useState<'profile' | 'register' | 'login'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qView = (params.get('view') || '').toLowerCase();
      const akses = (params.get('akses') || '').toLowerCase();
      const portal = (params.get('portal') || '').toLowerCase();
      const loginParam = (params.get('login') || '').toLowerCase();
      const roleParam = (params.get('role') || '').toLowerCase();
      const setupParam = (params.get('setup') || '').toLowerCase();
      const hash = window.location.hash.replace(/^#/, '').toLowerCase();
      if (
        qView === 'login' ||
        hash === 'login' ||
        akses === 'peserta' ||
        portal === 'peserta' ||
        akses === 'teamit' ||
        portal === 'teamit' ||
        loginParam === 'teamit' ||
        roleParam === 'peserta' ||
        roleParam === 'murid' ||
        setupParam === 'teamit'
      ) {
        return 'login';
      }
      if (qView === 'register' || hash === 'register' || hash === 'daftar') {
        return 'register';
      }
    } catch {
      // Ignore URL parse error
    }
    return 'profile';
  });
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('bc_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [activeRoleView, setActiveRoleView] = useState<UserRole>('murid');
  const [simulatedAdminBranchId, setSimulatedAdminBranchId] = useState<string>('ALL');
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
  const [payments, setPayments] = useState<StudentPayment[]>([]);
  const [attendanceSession, setAttendanceSession] = useState<AttendanceSession>(
    DEFAULT_ATTENDANCE_SESSION
  );
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [usersList, setUsersList] = useState<UserAccount[]>([]);
  const [invitesList, setInvitesList] = useState<RoleInvite[]>([]);
  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(null);
  const [piiMap, setPiiMap] = useState<Record<string, StudentSensitivePii>>({});
  const [workspaceConnected, setWorkspaceConnected] = useState(false);

  const authModeRef = useRef<'none' | 'firebase' | 'temp'>('none');
  useEffect(() => {
    authModeRef.current = authMode;
  }, [authMode]);

  const midnightBackupInFlightRef = useRef(false);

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

  useEffect(() => {
    setActiveBrandLogoUrl(siteConfig.profile.logoUrl);
  }, [siteConfig.profile.logoUrl]);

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
        if (authModeRef.current !== 'temp') {
          setAuthMode('firebase');
          setTempToken(null);
          setTempUsername('');
        }
        setAuthReady(true);
      },
      () => {
        setFirebaseUser(null);
        setWorkspaceConnected(false);
        setAuthMode((prev) => {
          if (prev === 'temp') return 'temp';
          setUserAccount(null);
          return 'none';
        });
        setAuthReady(true);
      }
    );

    const loadPublicConfig = async () => {
      try {
        const serverCfg = await fetchPublicSiteConfig();
        if (serverCfg) {
          const merged = mergeSiteConfig(serverCfg);
          setSiteConfig(merged);
          return;
        }
      } catch {
        // Fallback to Firestore
      }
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
    void fetchTempAuthStatus()
      .then((status) => setTempHasTeamItAccount(Boolean(status.hasTeamItAccount)))
      .catch(() => {
        // Ignore transient status failure
      });

    const restoreTempSession = async () => {
      try {
        const savedToken = sessionStorage.getItem('bc_temp_session_token_v1');
        if (!savedToken) return;
        const { user } = await fetchTempSessionMe(savedToken);
        await hydrateTempSession(savedToken, user, '');
      } catch {
        try {
          sessionStorage.removeItem('bc_temp_session_token_v1');
        } catch {
          // Ignore storage error
        }
      }
    };
    void restoreTempSession();

    return () => unsub();
  }, []);

  // 2. Bootstrap user account & seed authentic Bintang Cendekia records on first admin login
  useEffect(() => {
    if (!authReady || !firebaseUser || authMode === 'temp') return;

    const bootstrapUser = async () => {
      const uid = firebaseUser.uid;
      const email = firebaseUser.email || '';
      const isBootAdmin = email === BOOTSTRAP_ADMIN_EMAIL;
      const userRef = doc(db, 'users', uid);
      let activeOp: OperationType = OperationType.GET;
      let activePath = `users/${uid}`;

      try {
        activeOp = OperationType.GET;
        activePath = `users/${uid}`;
        const snap = await getDoc(userRef);
        const fingerprint = await sha256Hex(`${uid}:${email}`);

        if (!snap.exists()) {
          const initialRole: UserRole = isBootAdmin ? 'team_it' : 'murid';
          const initialStatus = isBootAdmin ? 'active' : 'pending';
          activeOp = OperationType.CREATE;
          activePath = `users/${uid}`;
          await setDoc(userRef, {
            uid,
            displayName: (
              firebaseUser.displayName ||
              email.split('@')[0] ||
              'Pengguna'
            ).slice(0, 120),
            role: initialRole,
            financeAccess: isBootAdmin ? 'manage' : 'none',
            linkedStudentIds: [],
            status: initialStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          activeOp = OperationType.CREATE;
          activePath = `users/${uid}/private/info`;
          await setDoc(doc(db, 'users', uid, 'private', 'info'), {
            uid,
            email,
            encryptedKeyFingerprint: fingerprint,
            updatedAt: serverTimestamp(),
          });

          if (isBootAdmin) {
            activeOp = OperationType.CREATE;
            activePath = `admins/${uid}`;
            await setDoc(doc(db, 'admins', uid), {
              uid,
              email,
              createdAt: serverTimestamp(),
            });
          }
        } else if (isBootAdmin) {
          const rawData = snap.data() as Record<string, unknown>;
          const allowedKeys = new Set([
            'uid',
            'displayName',
            'role',
            'financeAccess',
            'linkedStudentIds',
            'branchId',
            'branchName',
            'canEditBiodata',
            'canEditGrades',
            'status',
            'claimedInviteCode',
            'createdAt',
            'updatedAt',
          ]);
          const hasExtraKeys = Object.keys(rawData).some(
            (k) => !allowedKeys.has(k)
          );
          const needsBootstrapRepair =
            rawData.role !== 'team_it' ||
            rawData.status !== 'active' ||
            rawData.financeAccess !== 'manage' ||
            typeof rawData.displayName !== 'string' ||
            !rawData.displayName.trim() ||
            !Array.isArray(rawData.linkedStudentIds) ||
            !rawData.createdAt ||
            hasExtraKeys;

          if (needsBootstrapRepair) {
            activeOp = OperationType.UPDATE;
            activePath = `users/${uid}`;
            const safeDisplayName =
              typeof rawData.displayName === 'string' &&
              rawData.displayName.trim()
                ? rawData.displayName.trim().slice(0, 120)
                : (
                    firebaseUser.displayName ||
                    email.split('@')[0] ||
                    'Team IT'
                  ).slice(0, 120);
            const safeLinkedIds = Array.isArray(rawData.linkedStudentIds)
              ? rawData.linkedStudentIds
                  .filter((id): id is string => typeof id === 'string')
                  .slice(0, 10)
              : [];
            await setDoc(userRef, {
              uid,
              displayName: safeDisplayName,
              role: 'team_it',
              financeAccess: 'manage',
              linkedStudentIds: safeLinkedIds,
              status: 'active',
              ...(typeof rawData.claimedInviteCode === 'string' &&
              rawData.claimedInviteCode.trim()
                ? { claimedInviteCode: rawData.claimedInviteCode.trim() }
                : {}),
              createdAt: rawData.createdAt || serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          const adminMarkerRef = doc(db, 'admins', uid);
          activeOp = OperationType.GET;
          activePath = `admins/${uid}`;
          const adminMarker = await getDoc(adminMarkerRef);
          if (!adminMarker.exists()) {
            activeOp = OperationType.CREATE;
            activePath = `admins/${uid}`;
            await setDoc(adminMarkerRef, {
              uid,
              email,
              createdAt: serverTimestamp(),
            });
          }
        }

        activeOp = OperationType.GET;
        activePath = `users/${uid}`;
        const freshSnap = await getDoc(userRef);
        if (freshSnap.exists()) {
          const acc = freshSnap.data() as UserAccount;
          setUserAccount(acc);
          setActiveRoleView(acc.role);

          // If Team IT, ensure attendance session exists and run one-time launch zero-out if not yet recorded
          if (acc.role === 'team_it' && acc.status === 'active') {
            const sessRef = doc(db, 'attendanceSessions', 'main');
            activeOp = OperationType.GET;
            activePath = 'attendanceSessions/main';
            const sessSnap = await getDoc(sessRef);
            if (!sessSnap.exists()) {
              activeOp = OperationType.CREATE;
              activePath = 'attendanceSessions/main';
              await setDoc(sessRef, {
                id: 'main',
                isActive: false,
                sessionTitle: 'Absensi Pembinaan Harian Bintang Cendikia',
                activatedByUid: uid,
                activatedByName: (acc.displayName || 'Team IT').slice(0, 120),
                activatedByRole: 'team_it',
                activatedAtIso: '',
                secretSalt: generateAttendanceSalt(),
                rotationMinutes: ATTENDANCE_ROTATION_MINUTES,
                updatedBy: uid,
                updatedAt: serverTimestamp(),
              });
            }

            const launchMarkerRef = doc(db, 'registrationCounters', 'launch_v1');
            activeOp = OperationType.GET;
            activePath = 'registrationCounters/launch_v1';
            const launchSnap = await getDoc(launchMarkerRef);

            if (!launchSnap.exists()) {
              // Protect deployed Firestore data: never wipe operational collections if any records already exist.
              const [existingStuSnap, existingAssSnap, existingRegSnap] =
                await Promise.all([
                  getDocs(query(collection(db, 'students'), limit(1))),
                  getDocs(query(collection(db, 'assessments'), limit(1))),
                  getDocs(query(collection(db, 'registrations'), limit(1))),
                ]);
              if (
                existingStuSnap.empty &&
                existingAssSnap.empty &&
                existingRegSnap.empty
              ) {
                activeOp = OperationType.CREATE;
                activePath = 'registrationCounters/launch_v1';
                await setDoc(launchMarkerRef, {
                  totalCount: 1,
                  updatedAt: serverTimestamp(),
                });
              } else {
                activeOp = OperationType.CREATE;
                activePath = 'registrationCounters/launch_v1';
                await setDoc(launchMarkerRef, {
                  totalCount: 1,
                  preservedExistingData: true,
                  updatedAt: serverTimestamp(),
                });
              }
            } else {
              const counterRef = doc(db, 'registrationCounters', 'global');
              activeOp = OperationType.GET;
              activePath = 'registrationCounters/global';
              const counterSnap = await getDoc(counterRef);
              if (!counterSnap.exists()) {
                activeOp = OperationType.CREATE;
                activePath = 'registrationCounters/global';
                await setDoc(counterRef, {
                  totalCount: 0,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        }
      } catch (err) {
        handleFirestoreError(err, activeOp, activePath);
      }
    };

    void bootstrapUser();
  }, [authReady, firebaseUser]);

  // 3. Real-time Firestore listeners once userAccount is active
  useEffect(() => {
    if (
      !authReady ||
      authMode === 'temp' ||
      !firebaseUser ||
      !userAccount ||
      userAccount.status !== 'active'
    ) {
      return;
    }

    const uid = firebaseUser.uid;
    const isBootOwner = firebaseUser.email === BOOTSTRAP_ADMIN_EMAIL;
    const isTeamIt = userAccount.role === 'team_it';
    const isViewAdmin = userAccount.role === 'admin';
    const isCentralAdminUser =
      isViewAdmin && isCentralBranchId(userAccount.branchId);
    const hasFullReadScope = isBootOwner || isCentralAdminUser;
    const isStaffOperational =
      isTeamIt || isViewAdmin || userAccount.role === 'pengajar';

    const userFinanceLevel =
      isTeamIt || isCentralAdminUser
        ? 'manage'
        : isViewAdmin
        ? 'none'
        : userAccount.role === 'bendahara'
        ? userAccount.financeAccess || 'manage'
        : userAccount.financeAccess ??
          getDefaultFinanceAccessForRole(userAccount.role);
    const canReadPayments =
      isTeamIt ||
      isCentralAdminUser ||
      (!isViewAdmin &&
        userAccount.role !== 'murid' &&
        userAccount.role !== 'orang_tua' &&
        (userAccount.role === 'bendahara' ||
          userFinanceLevel === 'view' ||
          userFinanceLevel === 'manage'));

    const studentsQuery = hasFullReadScope
      ? collection(db, 'students')
      : query(
          collection(db, 'students'),
          where('authorizedUids', 'array-contains', uid)
        );

    const assessmentsQuery = hasFullReadScope
      ? collection(db, 'assessments')
      : isStaffOperational
      ? query(
          collection(db, 'assessments'),
          where('authorizedUids', 'array-contains', uid)
        )
      : query(
          collection(db, 'assessments'),
          where('published', '==', true),
          where('authorizedUids', 'array-contains', uid)
        );

    const paymentsQuery = hasFullReadScope
      ? collection(db, 'payments')
      : query(
          collection(db, 'payments'),
          where('authorizedUids', 'array-contains', uid)
        );

    const attendanceRecordsQuery = hasFullReadScope
      ? collection(db, 'attendanceRecords')
      : userAccount.role === 'murid'
      ? query(
          collection(db, 'attendanceRecords'),
          where('studentUid', '==', uid)
        )
      : query(
          collection(db, 'attendanceRecords'),
          where('authorizedUids', 'array-contains', uid)
        );

    const unsubStudents = onSnapshot(
      studentsQuery,
      async (snapshot) => {
        const list = snapshot.docs.map((d, idx) => {
          const raw = d.data() as Student;
          const fallbackOrder = raw.registrationOrder || idx + 1;
          const fallbackIso =
            raw.registeredAtIso ||
            parseRegistrationDate(raw.createdAt).toISOString();
          const fallbackNid =
            (raw.nid || '').trim() || formatNid(fallbackOrder, fallbackIso);
          const resolvedBranch = resolveStudentBranch(
            {
              branchId: raw.branchId,
              branchName: raw.branchName,
            },
            siteConfig
          );
          return {
            ...raw,
            nid: fallbackNid,
            registrationOrder: fallbackOrder,
            registeredAtIso: fallbackIso,
            branchId: resolvedBranch.branchId,
            branchName: resolvedBranch.branchName,
          };
        });
        setStudents(list);

        // Decrypt PII for loaded students in bounded concurrent batches
        const nextPii: Record<string, StudentSensitivePii> = {};
        for (let i = 0; i < list.length; i += 25) {
          const chunk = list.slice(i, i + 25);
          await Promise.all(
            chunk.map(async (stu) => {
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
        }
        setPiiMap(nextPii);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'students')
    );

    const unsubAssessments = onSnapshot(
      assessmentsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => {
          const raw = d.data() as Assessment;
          const resolved = resolveAssessmentBranch(raw, undefined, siteConfig);
          return {
            ...raw,
            branchId: resolved.branchId,
            branchName: resolved.branchName,
          };
        });
        setAssessments(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'assessments')
    );

    let unsubUsers = () => {};
    let unsubInvites = () => {};
    let unsubSync = () => {};
    let unsubSiteConfig = () => {};
    let unsubRegistrations = () => {};
    let unsubPayments = () => {};
    let unsubAttendanceSession = () => {};
    let unsubAttendanceRecords = () => {};

    if (canReadPayments) {
      unsubPayments = onSnapshot(
        paymentsQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as StudentPayment)
            .sort((a, b) => b.invoiceNo.localeCompare(a.invoiceNo));
          setPayments(list);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'payments')
      );
    } else {
      setPayments([]);
    }

    unsubAttendanceSession = onSnapshot(
      doc(db, 'attendanceSessions', 'main'),
      (snap) => {
        if (snap.exists()) {
          setAttendanceSession(snap.data() as AttendanceSession);
        } else {
          setAttendanceSession(DEFAULT_ATTENDANCE_SESSION);
        }
      },
      () => {
        setAttendanceSession(DEFAULT_ATTENDANCE_SESSION);
      }
    );

    if (isStaffOperational || userAccount.role === 'murid') {
      unsubAttendanceRecords = onSnapshot(
        attendanceRecordsQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as AttendanceRecord)
            .sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso));
          setAttendanceRecords(list);
        },
        (error) =>
          handleFirestoreError(error, OperationType.LIST, 'attendanceRecords')
      );
    } else {
      setAttendanceRecords([]);
    }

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
              prev.financeAccess === latestAcc.financeAccess &&
              prev.displayName === latestAcc.displayName &&
              prev.branchId === latestAcc.branchId &&
              Boolean(prev.canEditBiodata) === Boolean(latestAcc.canEditBiodata) &&
              Boolean(prev.canEditGrades) === Boolean(latestAcc.canEditGrades) &&
              prev.linkedStudentIds.join(',') === latestAcc.linkedStudentIds.join(',')
            ) {
              return prev;
            }
            return latestAcc;
          });
          if (latestAcc.role !== 'team_it') {
            setActiveRoleView(latestAcc.role);
          }
        }
      },
      () => {
        // Ignore transient self-user listener failure
      }
    );

    if (isTeamIt) {
      void firebaseUser
        .getIdToken()
        .then((idTok) => fetchTempAccounts(idTok))
        .then((accs) => setTempAccounts(accs))
        .catch(() => setTempAccounts([]));
    } else {
      setTempAccounts([]);
    }

    if (isBootOwner) {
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
    } else {
      setUsersList([userAccount]);
      setInvitesList([]);
    }

    if (isTeamIt || userAccount.role === 'pengajar') {
      unsubSync = onSnapshot(
        doc(db, 'syncConfigs', 'main'),
        (snap) => {
          setSyncConfig(snap.exists() ? (snap.data() as SyncConfig) : null);
        },
        (error) =>
          handleFirestoreError(error, OperationType.GET, 'syncConfigs/main')
      );
    } else {
      setSyncConfig(null);
    }

    if (isStaffOperational) {
      const regsQuery = hasFullReadScope
        ? collection(db, 'registrations')
        : query(
            collection(db, 'registrations'),
            where('authorizedUids', 'array-contains', uid)
          );
      unsubRegistrations = onSnapshot(
        regsQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => {
              const raw = d.data() as StudentRegistration;
              const resolved = resolveRegistrationBranch(raw, siteConfig);
              return {
                ...raw,
                branchId: resolved.branchId,
                branchName: resolved.branchName,
              };
            })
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
      unsubPayments();
      unsubAttendanceSession();
      unsubAttendanceRecords();
    };
  }, [authReady, firebaseUser, userAccount]);

  const hydrateTempSession = async (
    token: string,
    user: TempSessionUser,
    toastLabel: string
  ) => {
    const boot = await fetchWorkspaceBootstrap(token);
    let tempList: TemporaryAccount[] = [];
    if (user.role === 'team_it') {
      try {
        tempList = await fetchTempAccounts(token);
      } catch {
        tempList = [];
      }
    }

    setTempToken(token);
    setAuthMode('temp');
    try {
      sessionStorage.setItem('bc_temp_session_token_v1', token);
    } catch {
      // Ignore storage error
    }
    setFirebaseUser(null);
    setWorkspaceConnected(false);
    setPendingPinChallenge(null);
    setTempUsername(user.username);
    setAccountNoticeDismissed(false);
    setPreAuthView('profile');
    setUserAccount({
      uid: user.uid,
      displayName: user.displayName,
      role: user.role,
      financeAccess: user.financeAccess,
      linkedStudentIds: user.linkedStudentIds,
      branchId: user.branchId,
      branchName: user.branchName,
      canEditBiodata: Boolean(user.canEditBiodata),
      canEditGrades: Boolean(user.canEditGrades),
      status: 'active',
    });
    if (user.role === 'team_it') {
      setTempHasTeamItAccount(true);
    }
    setSimulatedAdminBranchId('ALL');
    setActiveRoleView(user.role);
    setActiveTab('overview');
    const mergedCfg = boot.siteConfig
      ? mergeSiteConfig(boot.siteConfig)
      : siteConfig;
    const bootStudents = boot.students.map((s) => {
      const resolved = resolveStudentBranch(
        {
          branchId: s.branchId,
          branchName: s.branchName,
        },
        mergedCfg
      );
      return {
        ...s,
        branchId: resolved.branchId,
        branchName: resolved.branchName,
      };
    });
    const bootStuMap = new Map(bootStudents.map((s) => [s.id, s]));
    setStudents(bootStudents);
    setPiiMap(boot.piiMap);
    setAssessments(
      boot.assessments.map((a) => {
        const resolved = resolveAssessmentBranch(
          a,
          bootStuMap.get(a.studentId),
          mergedCfg
        );
        return {
          ...a,
          branchId: resolved.branchId,
          branchName: resolved.branchName,
        };
      })
    );
    setPayments(boot.payments);
    setRegistrations(
      boot.registrations.map((r) => {
        const resolved = resolveRegistrationBranch(r, mergedCfg);
        return {
          ...r,
          branchId: resolved.branchId,
          branchName: resolved.branchName,
        };
      })
    );
    setAttendanceSession(boot.attendanceSession || DEFAULT_ATTENDANCE_SESSION);
    setAttendanceRecords(boot.attendanceRecords);
    if (boot.siteConfig) {
      setSiteConfig(mergedCfg);
    }
    setSyncConfig(boot.syncConfig || null);
    setTempAccounts(tempList);
    setUsersList([]);
    setInvitesList([]);
    if (toastLabel) {
      showToast(toastLabel, 'success');
    }
  };

  const handleTempLogin = async (
    username: string,
    password: string,
    portal?: 'teamit' | 'peserta'
  ) => {
    setLoginError(null);
    const activePortal =
      portal ??
      (isTeamItLink && !isParticipantLink ? 'teamit' : 'peserta');
    const res = await loginWithTempAccount(username, password, activePortal);
    if ('requiresPin' in res && res.requiresPin) {
      setPendingPinChallenge(res);
      return;
    }
    await hydrateTempSession(
      res.token,
      res.user,
      `Masuk sebagai ${res.user.displayName}.`
    );
  };

  const handleVerifyTempPin = async (challengeToken: string, pin: string) => {
    setLoginError(null);
    const { token, user } = await verifyTempPin(challengeToken, pin);
    setPendingPinChallenge(null);
    await hydrateTempSession(
      token,
      user,
      `Verifikasi PIN berhasil. Masuk sebagai ${user.displayName}.`
    );
  };

  const handleTempBootstrap = async (params: {
    username: string;
    password: string;
    pin: string;
    displayName: string;
    durationHours: number | null;
  }) => {
    setLoginError(null);
    const { token, user } = await bootstrapTempTeamIt(params);
    setTempHasTeamItAccount(true);
    await hydrateTempSession(
      token,
      user,
      `Akun Team IT (@${user.username}) berhasil diaktifkan dengan PIN 6 angka.`
    );
  };

  const handleGoogleLogin = async () => {
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setAuthMode('firebase');
        setTempToken(null);
        setPendingPinChallenge(null);
        setTempUsername('');
        setPreAuthView('profile');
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
    if (authMode === 'firebase' || firebaseUser) {
      await logout();
    }
    setAuthMode('none');
    setTempToken(null);
    setPendingPinChallenge(null);
    setPinModalOpen(false);
    try {
      sessionStorage.removeItem('bc_temp_session_token_v1');
    } catch {
      // Ignore storage error
    }
    setTempUsername('');
    setTempAccounts([]);
    setPreAuthView('profile');
    setFirebaseUser(null);
    setUserAccount(null);
    setSimulatedAdminBranchId('ALL');
    setActiveRoleView('murid');
    setActiveTab('overview');
    setWorkspaceConnected(false);
    setStudents([]);
    setAssessments([]);
    setPayments([]);
    setAttendanceSession(DEFAULT_ATTENDANCE_SESSION);
    setAttendanceRecords([]);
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
      ...(invite.financeAccess ? { financeAccess: invite.financeAccess } : {}),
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
    if (authMode === 'temp' && tempToken) {
      const updated = await saveWorkspaceTeacherNote(tempToken, assessmentId, trimmed);
      setAssessments((prev) =>
        prev.map((a) => (a.id === assessmentId ? updated : a))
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
    const studentByIdMap = new Map(students.map((s) => [s.id, s]));
    const studentMatch = studentByIdMap.get(payload.studentId);
    const resolvedBranch = resolveAssessmentBranch(
      payload,
      studentMatch,
      siteConfig
    );
    const normalizedPayload: Omit<
      Assessment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    > = {
      ...payload,
      branchId: resolvedBranch.branchId,
      branchName: resolvedBranch.branchName,
    };

    const existingAssessmentMap = new Map(assessments.map((a) => [a.id, a]));
    const existingTarget = existingAssessmentMap.get(normalizedPayload.id);
    const affectedGroupKeys = new Set<string>([
      getAssessmentRankGroupKey(normalizedPayload, studentMatch),
    ]);

    const buildSyncedCompetency = (
      comp: Assessment,
      kesTotal: number,
      actorUid: string
    ): Assessment => {
      const keb = Number(kesTotal.toFixed(2));
      const skd =
        comp.skdTotal ?? (comp.twk ?? 0) + (comp.tiu ?? 0) + (comp.tkp ?? 0);
      const waw = comp.wawancara ?? 0;
      const newFinal = Number(
        (0.6 * ((skd * 100) / 550) + (0.15 * keb + 0.15 * waw)).toFixed(3)
      );
      return {
        ...comp,
        kebugaran: keb,
        finalScore: newFinal,
        totalNilai: newFinal,
        updatedBy: actorUid,
      };
    };

    const syncedCompMap = new Map<string, Assessment>();

    if (authMode === 'temp' && tempToken) {
      const actorUid = userAccount?.uid || 'temp-staff';
      const candidateItem: Assessment = {
        ...normalizedPayload,
        authorizedUids: existingTarget?.authorizedUids || [actorUid],
        createdBy: existingTarget?.createdBy || actorUid,
        updatedBy: actorUid,
      };
      if (normalizedPayload.category === 'KESAMAPTAAN') {
        for (const a of assessments) {
          if (
            a.studentId === normalizedPayload.studentId &&
            a.period === normalizedPayload.period &&
            isCompetencyCategory(a.category)
          ) {
            const updatedComp = buildSyncedCompetency(
              a,
              normalizedPayload.totalNilai,
              actorUid
            );
            syncedCompMap.set(updatedComp.id, updatedComp);
            affectedGroupKeys.add(
              getAssessmentRankGroupKey(updatedComp, studentMatch)
            );
          }
        }
      }
      const mergedList = [
        candidateItem,
        ...assessments
          .filter((a) => a.id !== normalizedPayload.id)
          .map((a) => syncedCompMap.get(a.id) ?? a),
      ];
      const rankedList = recomputeAllAssessmentRankings(
        mergedList,
        students,
        siteConfig
      );
      const savedTarget =
        rankedList.find((a) => a.id === normalizedPayload.id) || candidateItem;
      const itemsToPersist = rankedList.filter((item) => {
        if (item.id === normalizedPayload.id || syncedCompMap.has(item.id)) {
          return true;
        }
        const prevItem = existingAssessmentMap.get(item.id);
        if (!prevItem) return false;
        const stu = studentByIdMap.get(item.studentId);
        if (!affectedGroupKeys.has(getAssessmentRankGroupKey(item, stu))) {
          return false;
        }
        return (
          prevItem.ranking !== item.ranking ||
          prevItem.branchRanking !== item.branchRanking ||
          prevItem.branchId !== item.branchId ||
          prevItem.branchName !== item.branchName
        );
      });

      await batchWorkspaceAssessments(tempToken, itemsToPersist);
      setAssessments(rankedList);
      showToast(
        syncedCompMap.size > 0
          ? `Data nilai berhasil disimpan & kebugaran ${syncedCompMap.size} data seleksi ikut disinkronkan (Cabang #${savedTarget.branchRanking ?? savedTarget.ranking} · Keseluruhan #${savedTarget.ranking}).`
          : `Data nilai berhasil disimpan (Cabang #${savedTarget.branchRanking ?? savedTarget.ranking} · Keseluruhan #${savedTarget.ranking}).`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    const ref = doc(db, 'assessments', normalizedPayload.id);
    try {
      const existing = await getDoc(ref);
      const authUids = Array.from(
        new Set([
          ...(studentMatch?.authorizedUids || []),
          firebaseUser.uid,
        ])
      ).slice(0, 50);

      const candidateItem: Assessment = {
        ...normalizedPayload,
        authorizedUids: authUids,
        createdBy: existingTarget?.createdBy || firebaseUser.uid,
        updatedBy: firebaseUser.uid,
      };
      if (normalizedPayload.category === 'KESAMAPTAAN') {
        for (const a of assessments) {
          if (
            a.studentId === normalizedPayload.studentId &&
            a.period === normalizedPayload.period &&
            isCompetencyCategory(a.category)
          ) {
            const updatedComp = buildSyncedCompetency(
              a,
              normalizedPayload.totalNilai,
              firebaseUser.uid
            );
            syncedCompMap.set(updatedComp.id, updatedComp);
            affectedGroupKeys.add(
              getAssessmentRankGroupKey(updatedComp, studentMatch)
            );
          }
        }
      }
      const mergedList = [
        candidateItem,
        ...assessments
          .filter((a) => a.id !== normalizedPayload.id)
          .map((a) => syncedCompMap.get(a.id) ?? a),
      ];
      const rankedList = recomputeAllAssessmentRankings(
        mergedList,
        students,
        siteConfig
      );
      const rankedTarget =
        rankedList.find((a) => a.id === normalizedPayload.id) || candidateItem;

      const changedPeers = rankedList.filter((item) => {
        if (item.id === normalizedPayload.id || syncedCompMap.has(item.id)) {
          return false;
        }
        const prevItem = existingAssessmentMap.get(item.id);
        if (!prevItem) return false;
        const stu = studentByIdMap.get(item.studentId);
        if (!affectedGroupKeys.has(getAssessmentRankGroupKey(item, stu))) {
          return false;
        }
        return (
          prevItem.ranking !== item.ranking ||
          prevItem.branchRanking !== item.branchRanking ||
          prevItem.branchId !== item.branchId ||
          prevItem.branchName !== item.branchName
        );
      });

      const batch = writeBatch(db);
      const {
        authorizedUids: _a,
        createdBy: _c,
        updatedBy: _u,
        createdAt: _ca,
        updatedAt: _ua,
        ...rawTargetFields
      } = rankedTarget;
      const targetFields = Object.fromEntries(
        Object.entries(rawTargetFields).filter(([, v]) => v !== undefined)
      );

      if (existing.exists()) {
        const shouldClearKebugaran =
          isCompetencyCategory(rankedTarget.category) &&
          rankedTarget.kebugaran === undefined;
        batch.update(ref, {
          ...targetFields,
          ...(shouldClearKebugaran ? { kebugaran: deleteField() } : {}),
          authorizedUids: authUids,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          ...targetFields,
          authorizedUids: authUids,
          createdBy: firebaseUser.uid,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      for (const compId of syncedCompMap.keys()) {
        const rankedComp = rankedList.find((a) => a.id === compId);
        if (!rankedComp) continue;
        batch.update(doc(db, 'assessments', compId), {
          kebugaran: rankedComp.kebugaran,
          finalScore: rankedComp.finalScore ?? rankedComp.totalNilai,
          totalNilai: rankedComp.totalNilai,
          ranking: rankedComp.ranking,
          branchRanking: rankedComp.branchRanking ?? rankedComp.ranking,
          branchId: rankedComp.branchId || 'pusat',
          branchName: rankedComp.branchName || 'Sekretariat Pusat',
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      for (const peer of changedPeers.slice(0, 340)) {
        batch.update(doc(db, 'assessments', peer.id), {
          ranking: peer.ranking,
          branchRanking: peer.branchRanking ?? peer.ranking,
          branchId: peer.branchId || 'pusat',
          branchName: peer.branchName || 'Sekretariat Pusat',
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      showToast(
        syncedCompMap.size > 0
          ? `Data nilai berhasil disimpan & kebugaran ${syncedCompMap.size} data seleksi ikut disinkronkan (Cabang #${rankedTarget.branchRanking ?? rankedTarget.ranking} · Keseluruhan #${rankedTarget.ranking}).`
          : `Data nilai berhasil disimpan (Cabang #${rankedTarget.branchRanking ?? rankedTarget.ranking} · Keseluruhan #${rankedTarget.ranking}).`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `assessments/${normalizedPayload.id}`
      );
    }
  };

  const handleDeleteAssessment = async (assessmentId: string) => {
    const canDeleteAss =
      userAccount?.role === 'team_it' ||
      (userAccount?.role === 'admin' && isCentralBranchId(userAccount.branchId));
    if (!canDeleteAss) {
      const msg = 'Hanya Team IT atau Admin Pusat yang dapat menghapus data rapot.';
      showToast(msg, 'error');
      throw new Error(msg);
    }

    const existingAssessmentMap = new Map(assessments.map((a) => [a.id, a]));
    const target = existingAssessmentMap.get(assessmentId);
    if (!target) return;

    const studentByIdMap = new Map(students.map((s) => [s.id, s]));
    const targetGroupKey = getAssessmentRankGroupKey(
      target,
      studentByIdMap.get(target.studentId)
    );
    const remaining = assessments.filter((a) => a.id !== assessmentId);
    const rankedRemaining = recomputeAllAssessmentRankings(
      remaining,
      students,
      siteConfig
    );
    const changedPeers = rankedRemaining.filter((item) => {
      const prev = existingAssessmentMap.get(item.id);
      if (!prev) return false;
      const stu = studentByIdMap.get(item.studentId);
      if (getAssessmentRankGroupKey(item, stu) !== targetGroupKey) {
        return false;
      }
      return (
        prev.ranking !== item.ranking ||
        prev.branchRanking !== item.branchRanking
      );
    });

    if (authMode === 'temp' && tempToken) {
      await deleteWorkspaceAssessment(tempToken, assessmentId);
      if (changedPeers.length > 0) {
        await batchWorkspaceAssessments(tempToken, changedPeers);
      }
      setAssessments(rankedRemaining);
      showToast(
        `Data rapot "${target.studentName}" (${target.periodLabel}) berhasil dihapus.`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    try {
      await deleteDoc(doc(db, 'assessments', assessmentId));
      for (let i = 0; i < changedPeers.length; i += 350) {
        const chunk = changedPeers.slice(i, i + 350);
        const batch = writeBatch(db);
        for (const peer of chunk) {
          batch.update(doc(db, 'assessments', peer.id), {
            ranking: peer.ranking,
            branchRanking: peer.branchRanking ?? peer.ranking,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      showToast(
        `Data rapot "${target.studentName}" (${target.periodLabel}) berhasil dihapus.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `assessments/${assessmentId}`
      );
    }
  };

  const handleImportAssessmentsBatch = async (
    payloads: Omit<
      Assessment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >[]
  ) => {
    if (payloads.length === 0) return;

    const studentByIdMap = new Map(students.map((s) => [s.id, s]));
    const existingAssessmentMap = new Map(assessments.map((a) => [a.id, a]));

    // Sanitize all fields strictly to match firebase-blueprint.json & firestore.rules
    const sanitizedPayloads = payloads.map((p) => {
      const studentMatch = studentByIdMap.get(p.studentId);
      const resolvedBranch = resolveAssessmentBranch(p, studentMatch, siteConfig);
      return {
        ...p,
        studentName: p.studentName.trim().slice(0, 120) || 'Peserta',
        period: p.period.trim().slice(0, 20) || '2026-12',
        periodLabel: p.periodLabel.trim().slice(0, 60) || 'Desember 2026',
        branchId: resolvedBranch.branchId.slice(0, 80),
        branchName: resolvedBranch.branchName.slice(0, 120),
        ...(p.teacherNotes !== undefined
          ? { teacherNotes: p.teacherNotes.slice(0, 1500) }
          : {}),
      };
    });

    const affectedGroupKeys = new Set(
      sanitizedPayloads.map((p) =>
        getAssessmentRankGroupKey(p, studentByIdMap.get(p.studentId))
      )
    );

    const importedKesByStudentPeriod = new Map<string, number>();
    for (const p of sanitizedPayloads) {
      if (p.category === 'KESAMAPTAAN') {
        importedKesByStudentPeriod.set(`${p.studentId}::${p.period}`, p.totalNilai);
      }
    }

    const buildSyncedCompFromKes = (
      comp: Assessment,
      kesTotal: number,
      actorUid: string
    ): Assessment => {
      const keb = Number(kesTotal.toFixed(2));
      const skd =
        comp.skdTotal ?? (comp.twk ?? 0) + (comp.tiu ?? 0) + (comp.tkp ?? 0);
      const waw = comp.wawancara ?? 0;
      const newFinal = Number(
        (0.6 * ((skd * 100) / 550) + (0.15 * keb + 0.15 * waw)).toFixed(3)
      );
      return {
        ...comp,
        kebugaran: keb,
        finalScore: newFinal,
        totalNilai: newFinal,
        updatedBy: actorUid,
      };
    };

    if (authMode === 'temp' && tempToken) {
      const actorUid = userAccount?.uid || 'temp-staff';
      const payloadMap = new Map(
        sanitizedPayloads.map((p) => {
          const prev = existingAssessmentMap.get(p.id);
          const baseItem: Assessment = {
            ...p,
            authorizedUids: prev?.authorizedUids || [actorUid],
            createdBy: prev?.createdBy || actorUid,
            updatedBy: actorUid,
          };
          if (
            isCompetencyCategory(baseItem.category) &&
            baseItem.kebugaran === undefined
          ) {
            const matchedKesVal = importedKesByStudentPeriod.get(
              `${baseItem.studentId}::${baseItem.period}`
            );
            if (matchedKesVal !== undefined) {
              return [
                p.id,
                buildSyncedCompFromKes(baseItem, matchedKesVal, actorUid),
              ] as const;
            }
          }
          return [p.id, baseItem] as const;
        })
      );

      const syncedExistingCompIds = new Set<string>();
      const syncedExistingList = assessments
        .filter((a) => !payloadMap.has(a.id))
        .map((a) => {
          if (isCompetencyCategory(a.category)) {
            const matchedKesVal = importedKesByStudentPeriod.get(
              `${a.studentId}::${a.period}`
            );
            if (matchedKesVal !== undefined) {
              syncedExistingCompIds.add(a.id);
              affectedGroupKeys.add(
                getAssessmentRankGroupKey(a, studentByIdMap.get(a.studentId))
              );
              return buildSyncedCompFromKes(a, matchedKesVal, actorUid);
            }
          }
          return a;
        });

      const merged = [
        ...syncedExistingList,
        ...Array.from(payloadMap.values()),
      ];
      const rankedAll = recomputeAllAssessmentRankings(
        merged,
        students,
        siteConfig
      );
      const itemsToSave = rankedAll.filter((a) => {
        if (payloadMap.has(a.id) || syncedExistingCompIds.has(a.id)) return true;
        const prev = existingAssessmentMap.get(a.id);
        if (!prev) return false;
        const stu = studentByIdMap.get(a.studentId);
        if (!affectedGroupKeys.has(getAssessmentRankGroupKey(a, stu))) {
          return false;
        }
        return (
          prev.ranking !== a.ranking ||
          prev.branchRanking !== a.branchRanking ||
          prev.branchId !== a.branchId ||
          prev.branchName !== a.branchName
        );
      });
      await batchWorkspaceAssessments(tempToken, itemsToSave);
      setAssessments(rankedAll);
      showToast(
        `${sanitizedPayloads.length} data nilai berhasil diimpor & disimpan (peringkat cabang & keseluruhan diperbarui).`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    try {
      const payloadIds = new Set(sanitizedPayloads.map((p) => p.id));
      const previewItems: Assessment[] = sanitizedPayloads.map((p) => {
        const studentDoc = studentByIdMap.get(p.studentId);
        const baseItem: Assessment = {
          ...p,
          authorizedUids: Array.from(
            new Set([...(studentDoc?.authorizedUids || []), firebaseUser.uid])
          ).slice(0, 50),
          createdBy: firebaseUser.uid,
          updatedBy: firebaseUser.uid,
        };
        if (
          isCompetencyCategory(baseItem.category) &&
          baseItem.kebugaran === undefined
        ) {
          const matchedKesVal = importedKesByStudentPeriod.get(
            `${baseItem.studentId}::${baseItem.period}`
          );
          if (matchedKesVal !== undefined) {
            return buildSyncedCompFromKes(baseItem, matchedKesVal, firebaseUser.uid);
          }
        }
        return baseItem;
      });

      const syncedExistingCompIds = new Set<string>();
      const nonPayloadUpdated = assessments
        .filter((a) => !payloadIds.has(a.id))
        .map((a) => {
          if (isCompetencyCategory(a.category)) {
            const matchedKesVal = importedKesByStudentPeriod.get(
              `${a.studentId}::${a.period}`
            );
            if (matchedKesVal !== undefined) {
              syncedExistingCompIds.add(a.id);
              affectedGroupKeys.add(
                getAssessmentRankGroupKey(a, studentByIdMap.get(a.studentId))
              );
              return buildSyncedCompFromKes(a, matchedKesVal, firebaseUser.uid);
            }
          }
          return a;
        });

      const rankedList = recomputeAllAssessmentRankings(
        [...nonPayloadUpdated, ...previewItems],
        students,
        siteConfig
      );
      const rankedMap = new Map(rankedList.map((a) => [a.id, a]));
      const changedPeers = rankedList.filter((a) => {
        if (payloadIds.has(a.id) || syncedExistingCompIds.has(a.id)) return false;
        const prev = existingAssessmentMap.get(a.id);
        if (!prev) return false;
        const stu = studentByIdMap.get(a.studentId);
        if (!affectedGroupKeys.has(getAssessmentRankGroupKey(a, stu))) {
          return false;
        }
        return (
          prev.ranking !== a.ranking ||
          prev.branchRanking !== a.branchRanking ||
          prev.branchId !== a.branchId ||
          prev.branchName !== a.branchName
        );
      });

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
          const cleanRankedItem = Object.fromEntries(
            Object.entries(rankedItem).filter(([, v]) => v !== undefined)
          );
          const docRef = doc(db, 'assessments', p.id);
          if (existsMap.get(p.id)) {
            const { createdBy: _c, createdAt: _ca, ...updateFields } = cleanRankedItem;
            const shouldClearKebugaran =
              isCompetencyCategory(rankedItem.category) &&
              rankedItem.kebugaran === undefined;
            batch.update(docRef, {
              ...updateFields,
              ...(shouldClearKebugaran ? { kebugaran: deleteField() } : {}),
              updatedBy: firebaseUser.uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(docRef, {
              ...cleanRankedItem,
              createdBy: firebaseUser.uid,
              updatedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }

      const syncedList = Array.from(syncedExistingCompIds)
        .map((id) => rankedMap.get(id))
        .filter((a): a is Assessment => Boolean(a));
      for (let i = 0; i < syncedList.length; i += 350) {
        const chunk = syncedList.slice(i, i + 350);
        const syncBatch = writeBatch(db);
        for (const comp of chunk) {
          syncBatch.update(doc(db, 'assessments', comp.id), {
            kebugaran: comp.kebugaran,
            finalScore: comp.finalScore ?? comp.totalNilai,
            totalNilai: comp.totalNilai,
            ranking: comp.ranking,
            branchRanking: comp.branchRanking ?? comp.ranking,
            branchId: comp.branchId || 'pusat',
            branchName: comp.branchName || 'Sekretariat Pusat',
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
        await syncBatch.commit();
      }

      for (let i = 0; i < changedPeers.length; i += 350) {
        const chunk = changedPeers.slice(i, i + 350);
        const peerBatch = writeBatch(db);
        for (const peer of chunk) {
          peerBatch.update(doc(db, 'assessments', peer.id), {
            ranking: peer.ranking,
            branchRanking: peer.branchRanking ?? peer.ranking,
            branchId: peer.branchId || 'pusat',
            branchName: peer.branchName || 'Sekretariat Pusat',
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
        await peerBatch.commit();
      }

      showToast(
        `${sanitizedPayloads.length} data nilai berhasil diimpor & disimpan ke Firestore.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'assessments/import-batch');
    }
  };

  const handleResetOperationalData = async () => {
    if (userAccount?.role !== 'team_it') return;

    if (authMode === 'temp' && tempToken) {
      const res = await resetWorkspaceLaunchData(tempToken);
      setStudents([]);
      setPiiMap({});
      setAssessments([]);
      setPayments([]);
      setRegistrations([]);
      setAttendanceRecords([]);
      setAttendanceSession(res.session || DEFAULT_ATTENDANCE_SESSION);
      setTempAccounts((prev) =>
        prev.map((acc) => ({ ...acc, linkedStudentIds: [] }))
      );
      showToast(
        'Seluruh data operasional berhasil di-0-kan untuk peluncuran web.',
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    let resetOp = OperationType.WRITE;
    let resetPath = 'launch-reset';
    try {
      await clearFirestoreOperationalData(firebaseUser.uid, (op, path) => {
        resetOp = op;
        resetPath = path;
      });
      setStudents([]);
      setPiiMap({});
      setAssessments([]);
      setPayments([]);
      setRegistrations([]);
      setAttendanceRecords([]);
      showToast(
        'Seluruh data operasional (siswa, nilai, pembayaran, pendaftar, absensi & NID) berhasil di-0-kan.',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, resetOp, resetPath);
    }
  };

  const handlePullRowsFromSheet = async (rows: string[][]): Promise<number> => {
    if (rows.length <= 1) return 0;
    const actorUid =
      authMode === 'temp'
        ? userAccount?.uid || 'temp-teamit'
        : firebaseUser?.uid;
    if (!actorUid) return 0;

    const studentByIdMap = new Map(students.map((s) => [s.id, s]));
    const existingAssessmentMap = new Map(assessments.map((a) => [a.id, a]));
    const pulledItems: Assessment[] = [];

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const id = (r[0] || '').trim();
      const studentId = (r[1] || '').trim();
      const studentName = (r[2] || '').trim();
      if (!id || !studentId || !studentName) continue;
      const stu = studentByIdMap.get(studentId);
      if (!stu) continue;

      const gender = r[3] === 'PUTRI' ? 'PUTRI' : 'PUTRA';
      const period = (r[4] || '2026-12').trim();
      const periodLabel = (r[5] || '').trim() || period;
      const rawCat = (r[6] || '').trim().toUpperCase();
      const category: AssessmentCategory =
        rawCat === 'PSIKOTES' ||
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
      const stuBranch = resolveStudentBranch(stu, siteConfig);

      const authUids = Array.from(
        new Set([...(stu.authorizedUids || []), actorUid])
      ).slice(0, 50);

      pulledItems.push({
        id,
        studentId,
        studentName,
        gender,
        branchId: stuBranch.branchId,
        branchName: stuBranch.branchName,
        period,
        periodLabel,
        category,
        ranking,
        totalNilai,
        published: true,
        authorizedUids: authUids,
        createdBy: existingAssessmentMap.get(id)?.createdBy || actorUid,
        updatedBy: actorUid,
        ...(lari !== undefined && !Number.isNaN(lari) ? { lari } : {}),
        ...(pullUpOrChinning !== undefined && !Number.isNaN(pullUpOrChinning)
          ? { pullUpOrChinning }
          : {}),
        ...(pushUp !== undefined && !Number.isNaN(pushUp) ? { pushUp } : {}),
        ...(sitUp !== undefined && !Number.isNaN(sitUp) ? { sitUp } : {}),
        ...(shuttleRun !== undefined && !Number.isNaN(shuttleRun)
          ? { shuttleRun }
          : {}),
        ...(bateraiA !== undefined && !Number.isNaN(bateraiA) ? { bateraiA } : {}),
        ...(bateraiB !== undefined && !Number.isNaN(bateraiB) ? { bateraiB } : {}),
        ...(teacherNotes ? { teacherNotes } : {}),
      });
    }

    if (pulledItems.length === 0) return 0;

    const pulledIds = new Set(pulledItems.map((p) => p.id));
    const affectedGroupKeys = new Set(
      pulledItems.map((p) =>
        getAssessmentRankGroupKey(p, studentByIdMap.get(p.studentId))
      )
    );
    const rankedList = recomputeAllAssessmentRankings(
      [...assessments.filter((a) => !pulledIds.has(a.id)), ...pulledItems],
      students,
      siteConfig
    );

    if (authMode === 'temp' && tempToken) {
      const itemsToPersist = rankedList.filter((a) => {
        if (pulledIds.has(a.id)) return true;
        const prev = existingAssessmentMap.get(a.id);
        if (!prev) return false;
        const stu = studentByIdMap.get(a.studentId);
        if (!affectedGroupKeys.has(getAssessmentRankGroupKey(a, stu))) {
          return false;
        }
        return (
          prev.ranking !== a.ranking ||
          prev.branchRanking !== a.branchRanking ||
          prev.branchId !== a.branchId ||
          prev.branchName !== a.branchName
        );
      });
      await batchWorkspaceAssessments(tempToken, itemsToPersist);
      setAssessments(rankedList);
      return pulledItems.length;
    }

    if (!firebaseUser) return 0;
    const rankedMap = new Map(rankedList.map((a) => [a.id, a]));
    const batch = writeBatch(db);

    for (const rawItem of pulledItems) {
      const item = rankedMap.get(rawItem.id) || rawItem;
      const existingMatch = existingAssessmentMap.get(item.id);
      const docRef = doc(db, 'assessments', item.id);
      if (existingMatch) {
        const { createdBy: _c, createdAt: _ca, ...updateFields } = item;
        batch.update(docRef, {
          ...updateFields,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(docRef, {
          ...item,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return pulledItems.length;
  };

  const handleSaveSyncConfig = async (cfg: {
    spreadsheetId: string;
    spreadsheetTitle: string;
    sheetName: string;
    autoSyncEnabled: boolean;
    autoBackupMidnight?: boolean;
    lastAutoBackupDate?: string;
    lastSyncedAt: string;
  }) => {
    try {
      if (cfg.autoBackupMidnight !== undefined) {
        localStorage.setItem(
          'bc_auto_backup_midnight_v1',
          cfg.autoBackupMidnight ? '1' : '0'
        );
      }
      if (cfg.lastAutoBackupDate) {
        localStorage.setItem('bc_sheets_midnight_backup_date_v1', cfg.lastAutoBackupDate);
      }
    } catch {
      // Ignore storage write error
    }

    if (authMode === 'temp' && tempToken) {
      const saved = await saveWorkspaceSyncConfig(tempToken, cfg);
      setSyncConfig(saved);
      return;
    }

    if (!firebaseUser) return;
    try {
      const firestorePayload: {
        id: string;
        spreadsheetId: string;
        spreadsheetTitle: string;
        sheetName: string;
        autoSyncEnabled: boolean;
        lastSyncedAt?: string;
        updatedBy: string;
        updatedAt: ReturnType<typeof serverTimestamp>;
      } = {
        id: 'main',
        spreadsheetId: cfg.spreadsheetId,
        spreadsheetTitle: cfg.spreadsheetTitle,
        sheetName: cfg.sheetName,
        autoSyncEnabled: cfg.autoSyncEnabled,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      if (cfg.lastSyncedAt) {
        firestorePayload.lastSyncedAt = cfg.lastSyncedAt.slice(0, 64);
      }
      await setDoc(doc(db, 'syncConfigs', 'main'), firestorePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'syncConfigs/main');
    }
  };

  const getActiveBearerToken = async (): Promise<string> => {
    if (authMode === 'temp' && tempToken) {
      return tempToken;
    }
    if (firebaseUser) {
      return firebaseUser.getIdToken();
    }
    throw new Error('Belum terautentikasi');
  };

  const handleCreateTempAccount = async (payload: {
    username: string;
    password: string;
    pin?: string;
    displayName: string;
    role: UserRole;
    financeAccess: FinanceAccessLevel;
    linkedStudentIds: string[];
    branchId?: string;
    branchName?: string;
    canEditBiodata?: boolean;
    canEditGrades?: boolean;
    durationHours: number | null;
  }): Promise<TemporaryAccount> => {
    const token = await getActiveBearerToken();
    const created = await createTempAccount(token, payload);
    setTempAccounts((prev) => [created, ...prev]);
    if (created.role === 'team_it') {
      setTempHasTeamItAccount(true);
    }
    showToast(
      `Akun @${created.username} berhasil dibuat.`,
      'success'
    );
    return created;
  };

  const handleCreateTempStudentPair = async (payload: {
    studentId: string;
    studentName: string;
    studentUsername: string;
    studentPassword: string;
    parentUsername: string;
    parentPassword: string;
    financeAccess: FinanceAccessLevel;
    branchId?: string;
    branchName?: string;
    durationHours: number | null;
  }) => {
    const token = await getActiveBearerToken();
    const res = await createTempStudentPair(token, payload);
    const refreshed = await fetchTempAccounts(token);
    setTempAccounts(refreshed);
    showToast(
      `Paket akun ${payload.studentName} berhasil dibuat.`,
      'success'
    );
    return res;
  };

  const handleGenerateAllStudentAccounts = async () => {
    const token = await getActiveBearerToken();
    const res = await generateAllStudentAccounts(token);
    const refreshed = await fetchTempAccounts(token);
    setTempAccounts(refreshed);
    return res;
  };

  const handleUpdateTempAccount = async (
    id: string,
    patch: {
      displayName?: string;
      role?: UserRole;
      financeAccess?: FinanceAccessLevel;
      linkedStudentIds?: string[];
      branchId?: string;
      branchName?: string;
      canEditBiodata?: boolean;
      canEditGrades?: boolean;
      status?: 'active' | 'disabled';
      durationHours?: number | null;
      password?: string;
      pin?: string;
    }
  ): Promise<TemporaryAccount> => {
    const token = await getActiveBearerToken();
    const updated = await updateTempAccount(token, id, patch);
    setTempAccounts((prev) => prev.map((a) => (a.id === id ? updated : a)));
    if (userAccount?.uid === updated.id) {
      setUserAccount((prev) =>
        prev
          ? {
              ...prev,
              displayName: updated.displayName,
              role: updated.role,
              financeAccess: updated.financeAccess,
              linkedStudentIds: updated.linkedStudentIds,
              branchId: updated.branchId,
              branchName: updated.branchName,
              canEditBiodata: Boolean(updated.canEditBiodata),
              canEditGrades: Boolean(updated.canEditGrades),
            }
          : prev
      );
    }
    return updated;
  };

  const handleDeleteTempAccount = async (id: string): Promise<void> => {
    const token = await getActiveBearerToken();
    await deleteTempAccount(token, id);
    setTempAccounts((prev) => prev.filter((a) => a.id !== id));
  };

  const handleCreateInvite = async (
    role: Exclude<UserRole, 'team_it'>,
    label: string,
    linkedStudentIds: string[],
    financeAccess?: FinanceAccessLevel
  ): Promise<RoleInvite> => {
    const prefix =
      role === 'admin'
        ? 'ADM'
        : role === 'bendahara'
        ? 'BEND'
        : role === 'pengajar'
        ? 'GURU'
        : role === 'orang_tua'
        ? 'ORTU'
        : 'MURID';
    const code = generateSecureInviteCode(prefix);

    if (!firebaseUser) {
      throw new Error(
        'Pembuatan Kode Undangan Google memerlukan login Google Team IT.'
      );
    }

    const invite: RoleInvite = {
      code,
      role,
      ...(financeAccess ? { financeAccess } : {}),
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
    if (!firebaseUser) return;

    const targetUser = usersList.find((u) => u.uid === uid);
    const effectiveFinance =
      role === 'team_it' || role === 'bendahara'
        ? 'manage'
        : role === 'admin'
        ? 'none'
        : targetUser?.financeAccess ?? getDefaultFinanceAccessForRole(role);

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), {
        role,
        linkedStudentIds,
        financeAccess: effectiveFinance,
        status: 'active',
        updatedAt: serverTimestamp(),
      });

      const isStaffRole =
        role === 'team_it' ||
        role === 'admin' ||
        role === 'pengajar' ||
        role === 'bendahara';

      const targetStudentIds = isStaffRole
        ? students.map((s) => s.id)
        : linkedStudentIds;

      for (const sid of targetStudentIds) {
        batch.update(doc(db, 'students', sid), {
          authorizedUids: arrayUnion(uid),
          updatedAt: serverTimestamp(),
        });
      }
      if (role !== 'bendahara') {
        for (const ass of assessments) {
          if (targetStudentIds.includes(ass.studentId)) {
            batch.update(doc(db, 'assessments', ass.id), {
              authorizedUids: arrayUnion(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      if (role === 'team_it' || role === 'admin' || role === 'pengajar') {
        for (const reg of registrations) {
          batch.update(doc(db, 'registrations', reg.id), {
            authorizedUids: arrayUnion(uid),
            updatedAt: serverTimestamp(),
          });
        }
        for (const att of attendanceRecords) {
          batch.update(doc(db, 'attendanceRecords', att.id), {
            authorizedUids: arrayUnion(uid),
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const pay of payments) {
        const shouldAccessPayment =
          effectiveFinance !== 'none' && targetStudentIds.includes(pay.studentId);
        if (shouldAccessPayment) {
          batch.update(doc(db, 'payments', pay.id), {
            authorizedUids: arrayUnion(uid),
            updatedAt: serverTimestamp(),
          });
        } else if (pay.authorizedUids.includes(uid)) {
          batch.update(doc(db, 'payments', pay.id), {
            authorizedUids: arrayRemove(uid),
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

  const handleUpdateUserFinanceAccess = async (
    uid: string,
    financeAccess: FinanceAccessLevel
  ) => {
    const targetUser = usersList.find((u) => u.uid === uid);
    if (targetUser?.role === 'team_it') {
      showToast('Team IT selalu memiliki kontrol penuh modul biaya.', 'error');
      return;
    }

    if (!firebaseUser) return;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), {
        financeAccess,
        updatedAt: serverTimestamp(),
      });

      const isStaffFinance =
        targetUser &&
        (targetUser.role === 'pengajar' || targetUser.role === 'bendahara');
      const targetStudentIds = isStaffFinance
        ? students.map((s) => s.id)
        : targetUser?.linkedStudentIds || [];

      if (financeAccess !== 'none') {
        for (const sid of targetStudentIds) {
          batch.update(doc(db, 'students', sid), {
            authorizedUids: arrayUnion(uid),
            updatedAt: serverTimestamp(),
          });
        }
        for (const pay of payments) {
          if (targetStudentIds.includes(pay.studentId)) {
            batch.update(doc(db, 'payments', pay.id), {
              authorizedUids: arrayUnion(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } else {
        for (const pay of payments) {
          if (pay.authorizedUids.includes(uid)) {
            batch.update(doc(db, 'payments', pay.id), {
              authorizedUids: arrayRemove(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      await batch.commit();
      showToast('Hak akses biaya pengguna berhasil diperbarui.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleUpdateUserDisplayName = async (
    uid: string,
    nextDisplayName: string
  ) => {
    const cleanName = nextDisplayName.trim().slice(0, 120);
    if (!cleanName || !firebaseUser) return;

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
    if (!firebaseUser) return;

    const targetUser = usersList.find((u) => u.uid === uid);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const targetStudentIds =
        targetUser &&
        (targetUser.role === 'team_it' ||
          targetUser.role === 'pengajar' ||
          targetUser.role === 'admin' ||
          targetUser.role === 'bendahara')
          ? students.map((s) => s.id)
          : targetUser?.linkedStudentIds || [];

      const userHasFinance =
        targetUser &&
        (targetUser.role === 'team_it' ||
          targetUser.role === 'admin' ||
          targetUser.role === 'bendahara' ||
          (targetUser.financeAccess ??
            getDefaultFinanceAccessForRole(targetUser.role)) !== 'none');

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
        for (const pay of payments) {
          if (pay.authorizedUids.includes(uid)) {
            batch.update(doc(db, 'payments', pay.id), {
              authorizedUids: arrayRemove(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
        for (const reg of registrations) {
          if (reg.authorizedUids.includes(uid)) {
            batch.update(doc(db, 'registrations', reg.id), {
              authorizedUids: arrayRemove(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
        for (const att of attendanceRecords) {
          if (att.authorizedUids.includes(uid)) {
            batch.update(doc(db, 'attendanceRecords', att.id), {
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
        if (targetUser?.role !== 'bendahara') {
          for (const ass of assessments) {
            if (targetStudentIds.includes(ass.studentId)) {
              batch.update(doc(db, 'assessments', ass.id), {
                authorizedUids: arrayUnion(uid),
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
        if (
          targetUser?.role === 'team_it' ||
          targetUser?.role === 'admin' ||
          targetUser?.role === 'pengajar'
        ) {
          for (const reg of registrations) {
            batch.update(doc(db, 'registrations', reg.id), {
              authorizedUids: arrayUnion(uid),
              updatedAt: serverTimestamp(),
            });
          }
          for (const att of attendanceRecords) {
            batch.update(doc(db, 'attendanceRecords', att.id), {
              authorizedUids: arrayUnion(uid),
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (userHasFinance) {
          for (const pay of payments) {
            if (targetStudentIds.includes(pay.studentId)) {
              batch.update(doc(db, 'payments', pay.id), {
                authorizedUids: arrayUnion(uid),
                updatedAt: serverTimestamp(),
              });
            }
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

  const handleToggleUserAdminEditBiodata = async (
    uid: string,
    canEditBiodata: boolean
  ) => {
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'users', uid), {
        canEditBiodata,
        updatedAt: serverTimestamp(),
      });
      showToast(
        canEditBiodata
          ? 'Izin edit biodata Admin Cabang diaktifkan.'
          : 'Izin edit biodata Admin Cabang dicabut (Lihat Saja).',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleToggleUserAdminEditGrades = async (
    uid: string,
    canEditGrades: boolean
  ) => {
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'users', uid), {
        canEditGrades,
        updatedAt: serverTimestamp(),
      });
      showToast(
        canEditGrades
          ? 'Izin edit nilai rapot Admin Cabang diaktifkan.'
          : 'Izin edit nilai rapot Admin Cabang dicabut.',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleToggleStudentSelfEdit = async (
    studentId: string,
    canSelfEditBiodata: boolean
  ) => {
    const targetStudent = students.find((s) => s.id === studentId);
    const label = targetStudent?.name || studentId;

    if (authMode === 'temp' && tempToken) {
      const updated = await toggleWorkspaceStudentSelfEdit(
        tempToken,
        studentId,
        canSelfEditBiodata
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? updated : s))
      );
      showToast(
        canSelfEditBiodata
          ? `Izin ubah biodata diaktifkan untuk ${label}.`
          : `Biodata ${label} dikunci kembali.`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'students', studentId), {
        canSelfEditBiodata,
        updatedAt: serverTimestamp(),
      });
      showToast(
        canSelfEditBiodata
          ? `Izin ubah biodata diaktifkan untuk ${label}.`
          : `Biodata ${label} dikunci kembali.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
    }
  };

  const handleRevokeAllStudentSelfEdit = async () => {
    const allowedStudents = students.filter((s) => s.canSelfEditBiodata);
    if (allowedStudents.length === 0) return;

    if (authMode === 'temp' && tempToken) {
      const updatedMap = new Map<string, Student>();
      for (const stu of allowedStudents) {
        const updated = await toggleWorkspaceStudentSelfEdit(
          tempToken,
          stu.id,
          false
        );
        updatedMap.set(stu.id, updated);
      }
      setStudents((prev) => prev.map((s) => updatedMap.get(s.id) || s));
      showToast(
        `Izin edit mandiri untuk ${allowedStudents.length} peserta telah dikunci kembali.`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    try {
      for (let i = 0; i < allowedStudents.length; i += 350) {
        const batch = writeBatch(db);
        for (const stu of allowedStudents.slice(i, i + 350)) {
          batch.update(doc(db, 'students', stu.id), {
            canSelfEditBiodata: false,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      showToast(
        `Izin edit mandiri untuk ${allowedStudents.length} peserta telah dikunci kembali.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'students');
    }
  };

  const resolvePaymentAuthorizedUids = (
    studentId: string,
    actorUid: string
  ): string[] => {
    const stu = students.find((s) => s.id === studentId);
    const financeUsers = usersList
      .filter((u) => {
        if (u.status !== 'active') return false;
        if (
          u.role === 'team_it' ||
          u.role === 'admin' ||
          u.role === 'bendahara'
        ) {
          return true;
        }
        const level = u.financeAccess ?? getDefaultFinanceAccessForRole(u.role);
        if (level === 'none') return false;
        if (u.role === 'pengajar') return true;
        return u.linkedStudentIds.includes(studentId);
      })
      .map((u) => u.uid);
    return Array.from(
      new Set([...(stu?.authorizedUids || []), ...financeUsers, actorUid])
    ).slice(0, 50);
  };

  const handleSavePayment = async (
    payload: Omit<
      StudentPayment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >
  ) => {
    const safeTotal = Math.max(
      0,
      Math.min(1000000000, Math.round(Number(payload.totalAmount) || 0))
    );
    const safePaid = Math.max(
      0,
      Math.min(safeTotal, Math.round(Number(payload.paidAmount) || 0))
    );
    const safeRemaining = Math.max(0, safeTotal - safePaid);
    const safeStatus: PaymentStatus =
      safeRemaining === 0 && safeTotal > 0
        ? 'LUNAS'
        : safePaid > 0
        ? 'CICILAN'
        : 'BELUM_BAYAR';
    const cleanPaidDate = (payload.paidDate || '').trim().slice(0, 40);
    const cleanNotes = (payload.paymentNotes || '').trim().slice(0, 600);
    const cleanLogs = (payload.installmentLogs || [])
      .slice(0, 20)
      .map((l) => String(l).slice(0, 240));

    const cleanBase = {
      id: payload.id.trim().slice(0, 128),
      invoiceNo: payload.invoiceNo.trim().slice(0, 60) || `INV/BC/${Date.now()}`,
      studentId: payload.studentId,
      studentName: payload.studentName.trim().slice(0, 120) || 'Siswa',
      nid: payload.nid.trim().slice(0, 40) || '000-00-2026',
      program: payload.program,
      category: payload.category,
      title: payload.title.trim().slice(0, 160) || 'Biaya Administrasi',
      period: payload.period.trim().slice(0, 40),
      totalAmount: safeTotal,
      paidAmount: safePaid,
      remainingAmount: safeRemaining,
      status: safeStatus,
      dueDate: payload.dueDate.trim().slice(0, 40),
      ...(cleanPaidDate ? { paidDate: cleanPaidDate } : {}),
      paymentMethod: payload.paymentMethod,
      ...(cleanNotes ? { paymentNotes: cleanNotes } : {}),
      installmentLogs: cleanLogs,
    };

    if (authMode === 'temp' && tempToken) {
      const actorUid = userAccount?.uid || 'temp-finance';
      const saved = await saveWorkspacePayment(tempToken, {
        ...cleanBase,
        authorizedUids: [actorUid],
        createdBy: actorUid,
        updatedBy: actorUid,
      });
      setPayments((prev) => {
        const exists = prev.some((p) => p.id === cleanBase.id);
        return exists
          ? prev.map((p) => (p.id === cleanBase.id ? saved : p))
          : [saved, ...prev];
      });
      showToast('Data tagihan & pembayaran berhasil disimpan.', 'success');
      return;
    }

    if (!firebaseUser) return;
    try {
      const docRef = doc(db, 'payments', cleanBase.id);
      const existingSnap = await getDoc(docRef);
      const authUids = resolvePaymentAuthorizedUids(
        cleanBase.studentId,
        firebaseUser.uid
      );

      if (existingSnap.exists()) {
        await updateDoc(docRef, {
          ...cleanBase,
          authorizedUids: authUids,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          ...cleanBase,
          authorizedUids: authUids,
          createdBy: firebaseUser.uid,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast('Data tagihan & pembayaran disimpan ke Firestore.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `payments/${cleanBase.id}`);
    }
  };

  const handleRecordInstallment = async (params: {
    paymentId: string;
    amount: number;
    paidDate: string;
    paymentMethod: PaymentMethod;
    note: string;
  }) => {
    const target = payments.find((p) => p.id === params.paymentId);
    if (!target) return;

    const addAmount = Math.max(
      0,
      Math.min(target.remainingAmount, Math.round(Number(params.amount) || 0))
    );
    if (addAmount <= 0) {
      showToast('Nominal pembayaran harus lebih dari Rp 0.', 'error');
      return;
    }

    const nextPaid = Math.min(target.totalAmount, target.paidAmount + addAmount);
    const nextRemaining = Math.max(0, target.totalAmount - nextPaid);
    const nextStatus: PaymentStatus =
      nextRemaining === 0 ? 'LUNAS' : nextPaid > 0 ? 'CICILAN' : 'BELUM_BAYAR';

    const methodLabels: Record<PaymentMethod, string> = {
      TRANSFER_BANK: 'Transfer Bank',
      TUNAI: 'Tunai',
      QRIS: 'QRIS',
      VA: 'Virtual Account',
    };
    const dateParsed = new Date(params.paidDate || new Date().toISOString());
    const dateFormatted = Number.isNaN(dateParsed.getTime())
      ? params.paidDate
      : dateParsed.toLocaleDateString('id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
    const noteText = params.note.trim().slice(0, 120) || 'Pembayaran Angsuran';
    const newLog = `${dateFormatted} | ${formatRupiah(addAmount)} | ${
      methodLabels[params.paymentMethod]
    } | ${noteText}`;
    const nextLogs = [...(target.installmentLogs || []), newLog].slice(-20);
    const cleanPaidDate = (params.paidDate || '').trim().slice(0, 40);

    if (authMode === 'temp' && tempToken) {
      const updated = await recordWorkspaceInstallment(tempToken, target.id, {
        amount: addAmount,
        paidDate: cleanPaidDate,
        paymentMethod: params.paymentMethod,
        installmentLog: newLog,
      });
      setPayments((prev) =>
        prev.map((p) => (p.id === target.id ? updated : p))
      );
      showToast(
        nextStatus === 'LUNAS'
          ? `Tagihan ${target.invoiceNo} telah LUNAS!`
          : `Pembayaran ${formatRupiah(addAmount)} berhasil dicatat.`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'payments', target.id), {
        paidAmount: nextPaid,
        remainingAmount: nextRemaining,
        status: nextStatus,
        ...(cleanPaidDate ? { paidDate: cleanPaidDate } : {}),
        paymentMethod: params.paymentMethod,
        installmentLogs: nextLogs,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextStatus === 'LUNAS'
          ? `Tagihan ${target.invoiceNo} telah LUNAS!`
          : `Pembayaran ${formatRupiah(addAmount)} berhasil dicatat.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payments/${target.id}`);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (authMode === 'temp' && tempToken) {
      await deleteWorkspacePayment(tempToken, paymentId);
      setPayments((prev) => prev.filter((p) => p.id !== paymentId));
      showToast('Data tagihan pembayaran dihapus.', 'success');
      return;
    }

    if (!firebaseUser) return;
    try {
      await deleteDoc(doc(db, 'payments', paymentId));
      showToast('Data tagihan pembayaran dihapus.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `payments/${paymentId}`);
    }
  };

  const handleSubmitRegistration = async (
    payload: Omit<StudentRegistration, 'createdAt' | 'updatedAt'>
  ): Promise<StudentRegistration> => {
    const nowIso = new Date().toISOString();

    if (authMode !== 'firebase') {
      const saved = await submitPublicRegistration(payload);
      if (authMode === 'temp') {
        setRegistrations((prev) => [saved, ...prev]);
      }
      showToast(
        `Formulir pendaftaran berhasil dikirim! NID: ${saved.nid}`,
        'success'
      );
      return saved;
    }

    const cleanReferralSource = (payload.referralSource || '').trim().slice(0, 160);
    if (!cleanReferralSource) {
      const msg = 'Kolom "Tahu bimbel ini dari mana?" wajib diisi.';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    const sanitizedPayload: Omit<StudentRegistration, 'createdAt' | 'updatedAt'> = {
      ...payload,
      referralSource: cleanReferralSource,
    };

    try {
      const counterRef = doc(db, 'registrationCounters', 'global');
      const regRef = doc(db, 'registrations', sanitizedPayload.id);

      const assigned = await runTransaction(db, async (tx) => {
        const counterSnap = await tx.get(counterRef);
        let nextOrder = 1;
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
          ...sanitizedPayload,
          nid: assignedNid,
          registrationOrder: nextOrder,
          registeredAtIso: nowIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { assignedNid, nextOrder };
      });

      const committedRecord: StudentRegistration = {
        ...sanitizedPayload,
        nid: assigned.assignedNid,
        registrationOrder: assigned.nextOrder,
        registeredAtIso: nowIso,
        createdAt: nowIso,
      };

      showToast(
        `Formulir pendaftaran berhasil dikirim! NID: ${committedRecord.nid}`,
        'success'
      );
      return committedRecord;
    } catch (err) {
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
        logoUrl: sanitizeLogoUrl(nextConfig.profile.logoUrl) || '',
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

    if (authMode === 'temp' && tempToken) {
      await saveWorkspaceSiteConfig(tempToken, cleanConfig);
      return;
    }

    if (!firebaseUser) {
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
    updates: RegistrationUpdatePayload
  ) => {
    const currentReg = registrations.find((r) => r.id === id);
    const sanitizedUpdates: RegistrationUpdatePayload = { ...updates };
    if (typeof updates.referralSource === 'string') {
      const trimmedRef = updates.referralSource.trim().slice(0, 160);
      if (trimmedRef) {
        sanitizedUpdates.referralSource = trimmedRef;
      } else {
        delete sanitizedUpdates.referralSource;
      }
    }
    if (
      typeof updates.branchId === 'string' ||
      typeof updates.branchName === 'string'
    ) {
      const resolvedBranch = resolveBranchSelection(
        siteConfig,
        updates.branchId,
        updates.branchName
      );
      sanitizedUpdates.branchId = resolvedBranch.branchId.slice(0, 80);
      sanitizedUpdates.branchName = resolvedBranch.branchName.slice(0, 120);
    }
    if (typeof updates.nid === 'string') {
      const cleanNid = sanitizeNidInput(updates.nid);
      if (!cleanNid) {
        const msg =
          'NID tidak boleh kosong dan hanya boleh berisi huruf, angka, atau tanda hubung.';
        showToast(msg, 'error');
        throw new Error(msg);
      }
      const duplicateStudent = students.find(
        (s) =>
          s.id !== currentReg?.linkedStudentId &&
          (s.nid || s.nis || '').toLowerCase() === cleanNid.toLowerCase()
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

    if (authMode === 'temp' && tempToken) {
      const res = await updateWorkspaceRegistration(
        tempToken,
        id,
        sanitizedUpdates
      );
      setRegistrations((prev) =>
        prev.map((r) => (r.id === id ? res.registration : r))
      );
      if (res.updatedStudent) {
        const syncedStu = res.updatedStudent;
        setStudents((prev) =>
          prev.map((s) => (s.id === syncedStu.id ? syncedStu : s))
        );
      }
      if (res.updatedPii && res.registration.linkedStudentId) {
        const linkedId = res.registration.linkedStudentId;
        const syncedPii = res.updatedPii;
        setPiiMap((prev) => ({ ...prev, [linkedId]: syncedPii }));
      }
      if (res.updatedAssessments && res.updatedAssessments.length > 0) {
        const updatedAssMap = new Map(res.updatedAssessments.map((a) => [a.id, a]));
        setAssessments((prev) => prev.map((a) => updatedAssMap.get(a.id) || a));
      }
      if (res.updatedPayments && res.updatedPayments.length > 0) {
        const updatedPayMap = new Map(res.updatedPayments.map((p) => [p.id, p]));
        setPayments((prev) => prev.map((p) => updatedPayMap.get(p.id) || p));
      }
      if (sanitizedUpdates.nid && sanitizedUpdates.nid !== currentReg?.nid) {
        showToast(
          `NID pendaftar diperbarui menjadi ${sanitizedUpdates.nid}.`,
          'success'
        );
      }
      return;
    }

    if (!firebaseUser) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'registrations', id), {
        ...sanitizedUpdates,
        updatedAt: serverTimestamp(),
      });

      const linkedId = sanitizedUpdates.linkedStudentId || currentReg?.linkedStudentId;
      const linkedStu = linkedId ? students.find((s) => s.id === linkedId) : undefined;
      if (linkedStu) {
        const nextStuName = (sanitizedUpdates.fullName || linkedStu.name).slice(0, 120);
        const nextStuNid = (sanitizedUpdates.nid || linkedStu.nid || linkedStu.nis).slice(0, 40);
        const nextStuGender = sanitizedUpdates.gender || linkedStu.gender;
        const nextStuBranchId = (
          sanitizedUpdates.branchId ||
          linkedStu.branchId ||
          'pusat'
        ).slice(0, 80);
        const nextStuBranchName = (
          sanitizedUpdates.branchName ||
          linkedStu.branchName ||
          'Sekretariat Pusat'
        ).slice(0, 120);
        const nextStuProgram =
          linkedStu.program === 'TNI/POLRI' && sanitizedUpdates.program === 'TNI'
            ? linkedStu.program
            : sanitizedUpdates.program || linkedStu.program;

        batch.update(doc(db, 'students', linkedStu.id), {
          name: nextStuName,
          nid: nextStuNid,
          nis: nextStuNid,
          gender: nextStuGender,
          program: nextStuProgram,
          branchId: nextStuBranchId,
          branchName: nextStuBranchName,
          updatedAt: serverTimestamp(),
        });

        const existingPii = piiMap[linkedStu.id];
        const nextPii: StudentSensitivePii = {
          parentName: (
            sanitizedUpdates.fatherName ||
            sanitizedUpdates.motherName ||
            existingPii?.parentName ||
            `Orang Tua / Wali ${nextStuName}`
          ).slice(0, 120),
          parentPhone: (
            sanitizedUpdates.parentPhone ||
            sanitizedUpdates.phone ||
            existingPii?.parentPhone ||
            'Konfirmasi via Admin'
          ).slice(0, 40),
          address: (
            sanitizedUpdates.address ||
            existingPii?.address ||
            'Sekretariat Bintang Cendikia (Dapat diedit)'
          ).slice(0, 300),
          targetAcademy: (
            existingPii?.targetAcademy === 'TNI / POLRI' &&
            sanitizedUpdates.program === 'TNI'
              ? existingPii.targetAcademy
              : sanitizedUpdates.program || existingPii?.targetAcademy || nextStuProgram
          ).slice(0, 120),
        };
        const encrypted = await encryptSensitiveJson<StudentSensitivePii>(
          nextPii,
          INSTITUTION_CRYPTO_SEED
        );
        batch.set(doc(db, 'students', linkedStu.id, 'private', 'pii'), {
          studentId: linkedStu.id,
          encryptedPayload: encrypted.encryptedPayload,
          iv: encrypted.iv,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
        setPiiMap((prev) => ({ ...prev, [linkedStu.id]: nextPii }));
      }

      await batch.commit();
      if (sanitizedUpdates.nid && sanitizedUpdates.nid !== currentReg?.nid) {
        showToast(`NID pendaftar diperbarui menjadi ${sanitizedUpdates.nid}.`, 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
    }
  };

  const handleDeleteRegistration = async (id: string) => {
    if (authMode === 'temp' && tempToken) {
      await deleteWorkspaceRegistration(tempToken, id);
      setRegistrations((prev) => prev.filter((r) => r.id !== id));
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
        minimumBase: 0,
      });
    const finalNid = sanitizeNidInput(reg.nid || '') || formatNid(order, regIso);
    const nis = finalNid;
    const batchLabel = `Gelombang ${regDate.getFullYear()}`;
    const resolvedBranch = resolveRegistrationBranch(reg, siteConfig);

    if (authMode === 'temp' && tempToken) {
      const actorUid = userAccount?.uid || 'temp-staff';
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
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        authorizedUids: [actorUid],
        createdBy: actorUid,
      };
      const newPii: StudentSensitivePii = {
        parentName: reg.fatherName || reg.motherName || 'Orang Tua',
        parentPhone: reg.parentPhone || reg.phone || '-',
        address: reg.address || 'Indonesia',
        targetAcademy: reg.program,
      };
      const result = await promoteWorkspaceRegistration(
        tempToken,
        reg.id,
        newStudent,
        newPii
      );
      setStudents((prev) => [result.student, ...prev]);
      setPiiMap((prev) => ({
        ...prev,
        [result.student.id]: result.pii,
      }));
      setRegistrations((prev) =>
        prev.map((r) => (r.id === reg.id ? result.registration : r))
      );
      showToast(
        `${reg.fullName} ditambahkan ke Data Siswa Aktif (${resolvedBranch.branchName} · NID: ${finalNid}).`,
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
        branchId: resolvedBranch.branchId.slice(0, 80),
        branchName: resolvedBranch.branchName.slice(0, 120),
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
        branchId: resolvedBranch.branchId.slice(0, 80),
        branchName: resolvedBranch.branchName.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast(
        `${reg.fullName} resmi masuk ke Daftar Siswa Aktif (${resolvedBranch.branchName} · NID: ${finalNid}).`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `registrations/${reg.id}/promote`);
    }
  };

  const resolveAttendanceAuthorizedUids = (
    studentId: string,
    actorUid: string
  ): string[] => {
    const stu = students.find((s) => s.id === studentId);
    const staffUids = usersList
      .filter(
        (u) =>
          u.status === 'active' &&
          (u.role === 'team_it' || u.role === 'admin' || u.role === 'pengajar')
      )
      .map((u) => u.uid);
    const linkedStudentUids = usersList
      .filter(
        (u) =>
          u.status === 'active' &&
          u.role === 'murid' &&
          u.linkedStudentIds.includes(studentId)
      )
      .map((u) => u.uid);
    return Array.from(
      new Set([
        ...(stu?.authorizedUids || []),
        ...staffUids,
        ...linkedStudentUids,
        actorUid,
      ])
    ).slice(0, 50);
  };

  const buildCleanAttendanceSessionPayload = (params: {
    base: AttendanceSession;
    isActive: boolean;
    sessionTitle: string;
    actorUid: string;
    actorName: string;
    actorRole: 'team_it' | 'admin' | 'pengajar';
    secretSalt: string;
    locationConfig?: {
      requireLocation: boolean;
      locationMode: AttendanceLocationMode;
      locationLabel?: string;
      targetLatitude?: number;
      targetLongitude?: number;
      maxRadiusMeters: number;
    };
    timeConfig?: {
      rotationMinutes: number;
      scheduleEnabled: boolean;
      openTime: string;
      closeTime: string;
      lateAfterTime?: string;
    };
  }): AttendanceSession => {
    const loc = params.locationConfig;
    const timeCfg = params.timeConfig;
    const requireLocation =
      loc !== undefined
        ? loc.requireLocation
        : params.base.requireLocation ?? true;
    const locationMode: AttendanceLocationMode =
      loc !== undefined
        ? loc.locationMode
        : params.base.locationMode || 'BRANCH_AUTO';
    const rawRadius =
      loc !== undefined
        ? loc.maxRadiusMeters
        : params.base.maxRadiusMeters ?? DEFAULT_ATTENDANCE_RADIUS_METERS;
    const maxRadiusMeters = Math.max(
      20,
      Math.min(5000, Math.round(Number.isFinite(rawRadius) ? rawRadius : DEFAULT_ATTENDANCE_RADIUS_METERS))
    );

    const rotationMinutes = normalizeRotationMinutes(
      timeCfg !== undefined ? timeCfg.rotationMinutes : params.base.rotationMinutes
    );
    const scheduleEnabled =
      timeCfg !== undefined
        ? Boolean(timeCfg.scheduleEnabled)
        : Boolean(params.base.scheduleEnabled);
    const rawOpen =
      timeCfg !== undefined ? timeCfg.openTime : params.base.openTime;
    const rawClose =
      timeCfg !== undefined ? timeCfg.closeTime : params.base.closeTime;
    const rawLate =
      timeCfg !== undefined ? timeCfg.lateAfterTime : params.base.lateAfterTime;
    const openTime = isValidClockTime(rawOpen)
      ? rawOpen!.trim()
      : DEFAULT_ATTENDANCE_OPEN_TIME;
    const closeTime = isValidClockTime(rawClose)
      ? rawClose!.trim()
      : DEFAULT_ATTENDANCE_CLOSE_TIME;
    const lateAfterTime = isValidClockTime(rawLate) ? rawLate!.trim() : '';

    const payload: AttendanceSession = {
      id: 'main',
      isActive: params.isActive,
      sessionTitle:
        params.sessionTitle.trim().slice(0, 160) ||
        'Absensi Pembinaan Harian Bintang Cendikia',
      activatedByUid: params.actorUid.slice(0, 128),
      activatedByName: params.actorName.slice(0, 120),
      activatedByRole: params.actorRole,
      activatedAtIso: new Date().toISOString().slice(0, 40),
      secretSalt: params.secretSalt.slice(0, 64),
      rotationMinutes,
      requireLocation,
      locationMode,
      maxRadiusMeters,
      updatedBy: params.actorUid.slice(0, 128),
    };

    if (scheduleEnabled) {
      payload.scheduleEnabled = true;
      payload.openTime = openTime;
      payload.closeTime = closeTime;
      if (lateAfterTime) {
        payload.lateAfterTime = lateAfterTime;
      }
    }

    const rawLabel =
      loc !== undefined ? loc.locationLabel : params.base.locationLabel;
    if (typeof rawLabel === 'string' && rawLabel.trim()) {
      payload.locationLabel = rawLabel.trim().slice(0, 120);
    }

    const rawLat =
      loc !== undefined ? loc.targetLatitude : params.base.targetLatitude;
    const rawLng =
      loc !== undefined ? loc.targetLongitude : params.base.targetLongitude;
    if (
      locationMode === 'FIXED_POINT' &&
      typeof rawLat === 'number' &&
      Number.isFinite(rawLat) &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      typeof rawLng === 'number' &&
      Number.isFinite(rawLng) &&
      rawLng >= -180 &&
      rawLng <= 180
    ) {
      payload.targetLatitude = Number(rawLat.toFixed(6));
      payload.targetLongitude = Number(rawLng.toFixed(6));
    }

    return payload;
  };

  const handleToggleAttendanceSession = async (
    nextActive: boolean,
    sessionTitle: string,
    locationConfig?: {
      requireLocation: boolean;
      locationMode: AttendanceLocationMode;
      locationLabel?: string;
      targetLatitude?: number;
      targetLongitude?: number;
      maxRadiusMeters: number;
    },
    timeConfig?: {
      rotationMinutes: number;
      scheduleEnabled: boolean;
      openTime: string;
      closeTime: string;
      lateAfterTime?: string;
    }
  ) => {
    const canManage =
      effectiveRoleView === 'team_it' ||
      effectiveRoleView === 'admin' ||
      effectiveRoleView === 'pengajar';
    if (!canManage) {
      showToast(
        'Hanya Team IT, Admin, atau Pengajar yang dapat membuka/menutup absen.',
        'error'
      );
      return;
    }

    const actorUid =
      authMode === 'temp'
        ? userAccount?.uid || 'temp-staff'
        : firebaseUser?.uid;
    if (!actorUid) return;

    const actorName = (userAccount?.displayName || 'Petugas').slice(0, 120);
    const actorRole: 'team_it' | 'admin' | 'pengajar' =
      effectiveRoleView === 'admin'
        ? 'admin'
        : effectiveRoleView === 'pengajar'
        ? 'pengajar'
        : 'team_it';
    const nextSalt = nextActive
      ? generateAttendanceSalt()
      : attendanceSession.secretSalt || generateAttendanceSalt();

    const payload = buildCleanAttendanceSessionPayload({
      base: attendanceSession,
      isActive: nextActive,
      sessionTitle,
      actorUid,
      actorName,
      actorRole,
      secretSalt: nextSalt,
      locationConfig,
      timeConfig,
    });

    if (authMode === 'temp' && tempToken) {
      const saved = await saveWorkspaceAttendanceSession(tempToken, payload);
      setAttendanceSession(saved);
      showToast(
        nextActive
          ? 'Sesi absensi barcode dibuka. Murid kini dapat scan QR sesuai pengaturan waktu & lokasi.'
          : 'Sesi absensi ditutup. Scan barcode murid dinonaktifkan.',
        'success'
      );
      return;
    }

    try {
      await setDoc(doc(db, 'attendanceSessions', 'main'), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextActive
          ? 'Sesi absensi barcode dibuka. Murid kini dapat scan QR sesuai pengaturan waktu & lokasi.'
          : 'Sesi absensi ditutup. Scan barcode murid dinonaktifkan.',
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendanceSessions/main');
    }
  };

  const handleSaveAttendanceLocation = async (
    sessionTitle: string,
    locationConfig: {
      requireLocation: boolean;
      locationMode: AttendanceLocationMode;
      locationLabel?: string;
      targetLatitude?: number;
      targetLongitude?: number;
      maxRadiusMeters: number;
    },
    timeConfig?: {
      rotationMinutes: number;
      scheduleEnabled: boolean;
      openTime: string;
      closeTime: string;
      lateAfterTime?: string;
    }
  ) => {
    const canManage =
      effectiveRoleView === 'team_it' ||
      effectiveRoleView === 'admin' ||
      effectiveRoleView === 'pengajar';
    if (!canManage) return;

    const actorUid =
      authMode === 'temp'
        ? userAccount?.uid || 'temp-staff'
        : firebaseUser?.uid;
    if (!actorUid) return;

    const actorName = (userAccount?.displayName || 'Petugas').slice(0, 120);
    const actorRole: 'team_it' | 'admin' | 'pengajar' =
      effectiveRoleView === 'admin'
        ? 'admin'
        : effectiveRoleView === 'pengajar'
        ? 'pengajar'
        : 'team_it';

    const payload = buildCleanAttendanceSessionPayload({
      base: attendanceSession,
      isActive: attendanceSession.isActive,
      sessionTitle,
      actorUid,
      actorName,
      actorRole,
      secretSalt: attendanceSession.secretSalt || generateAttendanceSalt(),
      locationConfig,
      timeConfig,
    });

    if (authMode === 'temp' && tempToken) {
      const saved = await saveWorkspaceAttendanceSession(tempToken, payload);
      setAttendanceSession(saved);
      showToast('Pengaturan waktu, jadwal & lokasi absensi disimpan.', 'success');
      return;
    }

    try {
      await setDoc(doc(db, 'attendanceSessions', 'main'), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      showToast('Pengaturan waktu, jadwal & lokasi absensi disimpan.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendanceSessions/main');
    }
  };

  const handleRotateAttendanceSalt = async () => {
    const canManage =
      effectiveRoleView === 'team_it' ||
      effectiveRoleView === 'admin' ||
      effectiveRoleView === 'pengajar';
    if (!canManage) return;

    const actorUid =
      authMode === 'temp'
        ? userAccount?.uid || 'temp-staff'
        : firebaseUser?.uid;
    if (!actorUid) return;

    const actorName = (userAccount?.displayName || 'Petugas').slice(0, 120);
    const actorRole: 'team_it' | 'admin' | 'pengajar' =
      effectiveRoleView === 'admin'
        ? 'admin'
        : effectiveRoleView === 'pengajar'
        ? 'pengajar'
        : 'team_it';
    const nextSalt = generateAttendanceSalt();

    const payload = buildCleanAttendanceSessionPayload({
      base: attendanceSession,
      isActive: attendanceSession.isActive,
      sessionTitle: attendanceSession.sessionTitle,
      actorUid,
      actorName,
      actorRole,
      secretSalt: nextSalt,
    });

    if (authMode === 'temp' && tempToken) {
      const saved = await saveWorkspaceAttendanceSession(tempToken, payload);
      setAttendanceSession(saved);
      showToast('Token keamanan barcode berhasil diperbarui.', 'success');
      return;
    }

    try {
      await setDoc(doc(db, 'attendanceSessions', 'main'), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      showToast('Token keamanan barcode berhasil diperbarui.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendanceSessions/main');
    }
  };

  const handleStudentCheckIn = async (params: {
    student: Student;
    slotIndex: number;
    tokenUsed: string;
    latitude?: number;
    longitude?: number;
    gpsAccuracyMeters?: number;
    deviceInfo?: string;
  }) => {
    if (!attendanceSession.isActive) {
      showToast(
        'Sesi absen belum diaktifkan oleh Admin, Pengajar, atau Team IT.',
        'error'
      );
      return;
    }

    const scheduleCheck = evaluateAttendanceSchedule(attendanceSession, Date.now());
    if (!scheduleCheck.canCheckIn) {
      const msg =
        scheduleCheck.reason ||
        'Di luar jadwal waktu absensi yang telah ditetapkan.';
      showToast(msg, 'error');
      throw new Error(msg);
    }

    const actorUid =
      authMode === 'temp'
        ? userAccount?.uid || `temp-murid-${params.student.id}`
        : firebaseUser?.uid;
    if (!actorUid) return;

    const requireLocation = Boolean(attendanceSession.requireLocation);
    const targetPoint = resolveAttendanceTargetPoint(
      attendanceSession,
      params.student,
      siteConfig
    );
    const hasCoords =
      typeof params.latitude === 'number' &&
      Number.isFinite(params.latitude) &&
      typeof params.longitude === 'number' &&
      Number.isFinite(params.longitude);

    if (requireLocation && !hasCoords) {
      const msg =
        'Titik koordinat GPS siswa wajib aktif untuk melakukan absensi (anti-curang).';
      showToast(msg, 'error');
      throw new Error(msg);
    }

    let distanceMeters: number | undefined;
    let locationVerified: boolean | undefined;
    if (hasCoords && params.latitude !== undefined && params.longitude !== undefined) {
      distanceMeters = calculateDistanceMeters(
        params.latitude,
        params.longitude,
        targetPoint.latitude,
        targetPoint.longitude
      );
      locationVerified = distanceMeters <= targetPoint.maxRadiusMeters;
      if (requireLocation && !locationVerified) {
        const msg = `Lokasi Anda berjarak ${distanceMeters} m dari ${targetPoint.label} (maksimal ${targetPoint.maxRadiusMeters} m). Absen ditolak karena di luar area bimbel.`;
        showToast(msg, 'error');
        throw new Error(msg);
      }
    }

    const dateKey = getTodayDateKey();
    const recordId = `att-${dateKey}-${params.student.id}`.slice(0, 128);
    const alreadyExists = attendanceRecords.some((r) => r.id === recordId);
    if (alreadyExists) {
      showToast(
        `${params.student.name} sudah tercatat absen untuk hari ini (${dateKey}).`,
        'success'
      );
      return;
    }

    const nowIso = new Date().toISOString().slice(0, 40);
    const authUids = resolveAttendanceAuthorizedUids(params.student.id, actorUid);
    const resolvedDeviceInfo = (
      params.deviceInfo?.trim() || detectAttendanceDeviceLabel()
    ).slice(0, 160);
    const cleanRecord: AttendanceRecord = {
      id: recordId,
      sessionId: 'main',
      dateKey,
      studentId: params.student.id,
      studentName: params.student.name.slice(0, 120) || 'Siswa',
      nid: getStudentNid(params.student).slice(0, 40) || '000-00-2026',
      program: params.student.program,
      studentUid: actorUid.slice(0, 128),
      status: 'HADIR',
      slotIndex: Math.max(0, Math.floor(params.slotIndex)),
      tokenUsed: params.tokenUsed.trim().slice(0, 120) || 'QR_TOKEN',
      checkedInAtIso: nowIso,
      method: 'QR_SCAN',
      verifiedByName: attendanceSession.activatedByName.slice(0, 120),
      deviceInfo: resolvedDeviceInfo,
      authorizedUids: authUids,
      createdBy: actorUid.slice(0, 128),
    };

    if (
      attendanceSession.scheduleEnabled &&
      isValidClockTime(attendanceSession.lateAfterTime)
    ) {
      cleanRecord.isLate = scheduleCheck.isLateNow;
      cleanRecord.lateMinutes = scheduleCheck.lateMinutes;
    }

    if (hasCoords && params.latitude !== undefined && params.longitude !== undefined) {
      cleanRecord.latitude = Number(params.latitude.toFixed(6));
      cleanRecord.longitude = Number(params.longitude.toFixed(6));
      if (
        typeof params.gpsAccuracyMeters === 'number' &&
        Number.isFinite(params.gpsAccuracyMeters) &&
        params.gpsAccuracyMeters >= 0
      ) {
        cleanRecord.gpsAccuracyMeters = Math.min(
          100000,
          Math.round(params.gpsAccuracyMeters)
        );
      }
      if (distanceMeters !== undefined) {
        cleanRecord.distanceMeters = Math.min(20000000, Math.round(distanceMeters));
      }
      if (locationVerified !== undefined) {
        cleanRecord.locationVerified = locationVerified;
      }
      cleanRecord.locationLabel = targetPoint.label.slice(0, 120);
    }

    const lateSuffix = cleanRecord.isLate
      ? ` · Terlambat ${cleanRecord.lateMinutes || 1} menit`
      : '';

    if (authMode === 'temp' && tempToken) {
      const saved = await checkInWorkspaceAttendance(tempToken, cleanRecord);
      setAttendanceRecords((prev) => [
        saved,
        ...prev.filter((r) => r.id !== recordId),
      ]);
      showToast(
        distanceMeters !== undefined
          ? `Absen HADIR tercatat untuk ${params.student.name} (${distanceMeters} m dari ${targetPoint.label}${lateSuffix})!`
          : `Absen HADIR tercatat untuk ${params.student.name}${lateSuffix}!`,
        'success'
      );
      return;
    }

    try {
      await setDoc(doc(db, 'attendanceRecords', recordId), {
        ...cleanRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(
        distanceMeters !== undefined
          ? `Absen HADIR tercatat untuk ${params.student.name} (${distanceMeters} m dari ${targetPoint.label}${lateSuffix})!`
          : `Absen HADIR tercatat untuk ${params.student.name}${lateSuffix}!`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `attendanceRecords/${recordId}`
      );
    }
  };

  const handleManualMarkAttendance = async (params: {
    student: Student;
    dateKey: string;
    status: AttendanceStatus;
  }) => {
    const canManage =
      effectiveRoleView === 'team_it' ||
      effectiveRoleView === 'admin' ||
      effectiveRoleView === 'pengajar';
    if (!canManage) return;

    const actorUid =
      authMode === 'temp'
        ? userAccount?.uid || 'temp-staff'
        : firebaseUser?.uid;
    if (!actorUid) return;

    const cleanDateKey = params.dateKey.trim().slice(0, 20) || getTodayDateKey();
    const recordId = `att-${cleanDateKey}-${params.student.id}`.slice(0, 128);
    const linkedStudentUser = usersList.find(
      (u) =>
        u.status === 'active' &&
        u.role === 'murid' &&
        u.linkedStudentIds.includes(params.student.id)
    );
    const resolvedStudentUid = (
      linkedStudentUser?.uid || `manual-${params.student.id}`
    ).slice(0, 128);
    const authUids = resolveAttendanceAuthorizedUids(params.student.id, actorUid);
    const nowIso = new Date().toISOString().slice(0, 40);
    const verifierName = (userAccount?.displayName || 'Petugas').slice(0, 120);

    const existing = attendanceRecords.find((r) => r.id === recordId);
    const manualDeviceInfo = formatManualStaffDeviceLabel();
    const cleanRecord: AttendanceRecord = {
      id: recordId,
      sessionId: 'main',
      dateKey: cleanDateKey,
      studentId: params.student.id,
      studentName: params.student.name.slice(0, 120) || 'Siswa',
      nid: getStudentNid(params.student).slice(0, 40) || '000-00-2026',
      program: params.student.program,
      studentUid: existing?.studentUid || resolvedStudentUid,
      status: params.status,
      slotIndex: getCurrentSlotIndex(
        Date.now(),
        normalizeRotationMinutes(attendanceSession.rotationMinutes)
      ),
      tokenUsed: 'MANUAL_STAFF',
      checkedInAtIso: nowIso,
      method: 'MANUAL',
      verifiedByName: verifierName,
      deviceInfo: manualDeviceInfo,
      authorizedUids: authUids,
      createdBy: existing?.createdBy || actorUid.slice(0, 128),
    };

    if (authMode === 'temp' && tempToken) {
      const saved = await manualMarkWorkspaceAttendance(tempToken, cleanRecord);
      setAttendanceRecords((prev) => [
        saved,
        ...prev.filter((r) => r.id !== recordId),
      ]);
      showToast(
        `Status ${params.status} tercatat untuk ${params.student.name}.`,
        'success'
      );
      return;
    }

    try {
      const docRef = doc(db, 'attendanceRecords', recordId);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        await updateDoc(docRef, {
          status: cleanRecord.status,
          slotIndex: cleanRecord.slotIndex,
          tokenUsed: cleanRecord.tokenUsed,
          checkedInAtIso: cleanRecord.checkedInAtIso,
          method: cleanRecord.method,
          verifiedByName: cleanRecord.verifiedByName,
          deviceInfo: cleanRecord.deviceInfo,
          authorizedUids: cleanRecord.authorizedUids,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          ...cleanRecord,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(
        `Status ${params.status} tercatat untuk ${params.student.name}.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `attendanceRecords/${recordId}`
      );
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

    if (authMode === 'temp' && tempToken) {
      const updatedStu = await updateWorkspaceStudentNid(
        tempToken,
        studentId,
        cleanNid
      );
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? updatedStu : s))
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

  const handleUpdateStudentBiodata = async (
    studentId: string,
    payload: StudentBiodataUpdatePayload
  ) => {
    const cleanName = payload.name.trim().slice(0, 120);
    const cleanNid = sanitizeNidInput(payload.nid);
    if (!cleanName) {
      const msg = 'Nama siswa tidak boleh kosong.';
      showToast(msg, 'error');
      throw new Error(msg);
    }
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

    const cleanNis = (payload.nis.trim() || cleanNid).slice(0, 40);
    const cleanBatch = payload.batch.trim().slice(0, 40) || 'Gelombang I 2026';
    const cleanBranchId = payload.branchId.trim().slice(0, 80) || 'pusat';
    const cleanBranchName =
      payload.branchName.trim().slice(0, 120) || 'Sekretariat Pusat';

    if (authMode === 'temp' && tempToken) {
      const res = await updateWorkspaceStudentBiodata(tempToken, studentId, {
        name: cleanName,
        nis: cleanNis,
        nid: cleanNid,
        gender: payload.gender,
        program: payload.program,
        batch: cleanBatch,
        branchId: cleanBranchId,
        branchName: cleanBranchName,
        pii: payload.pii,
      });
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? res.student : s))
      );
      setPiiMap((prev) => ({
        ...prev,
        [studentId]: res.pii,
      }));
      if (res.updatedAssessments.length > 0) {
        const updatedAssMap = new Map(
          res.updatedAssessments.map((a) => [a.id, a])
        );
        setAssessments((prev) =>
          prev.map((a) => updatedAssMap.get(a.id) || a)
        );
      }
      if (res.updatedPayments.length > 0) {
        const updatedPayMap = new Map(res.updatedPayments.map((p) => [p.id, p]));
        setPayments((prev) => prev.map((p) => updatedPayMap.get(p.id) || p));
      }
      if (res.updatedRegistration) {
        const syncedReg = res.updatedRegistration;
        setRegistrations((prev) =>
          prev.map((r) => (r.id === syncedReg.id ? syncedReg : r))
        );
      }
      showToast(`Biodata ${cleanName} berhasil diperbarui.`, 'success');
      return;
    }

    if (!firebaseUser) return;
    try {
      const encrypted = await encryptSensitiveJson<StudentSensitivePii>(
        payload.pii,
        INSTITUTION_CRYPTO_SEED
      );
      const isLearnerRole =
        userAccount?.role === 'murid' || userAccount?.role === 'orang_tua';

      if (isLearnerRole) {
        const batch = writeBatch(db);
        batch.update(doc(db, 'students', studentId), {
          name: cleanName,
          gender: payload.gender,
          program: payload.program,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'students', studentId, 'private', 'pii'), {
          studentId,
          encryptedPayload: encrypted.encryptedPayload,
          iv: encrypted.iv,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        setPiiMap((prev) => ({
          ...prev,
          [studentId]: payload.pii,
        }));
        showToast(`Biodata ${cleanName} berhasil diperbarui.`, 'success');
        return;
      }

      const matchingAssessments = assessments.filter(
        (a) => a.studentId === studentId
      );
      const canTouchPayments =
        userAccount?.role === 'team_it' ||
        userAccount?.financeAccess === 'manage';
      const matchingPayments = canTouchPayments
        ? payments.filter((p) => p.studentId === studentId)
        : [];
      const fallbackRegId = buildNovember2026RegistrationId(studentId);
      const linkedReg = registrations.find(
        (r) => r.linkedStudentId === studentId || r.id === fallbackRegId
      );

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      ops.push((b) =>
        b.update(doc(db, 'students', studentId), {
          name: cleanName,
          nis: cleanNis,
          nid: cleanNid,
          gender: payload.gender,
          program: payload.program,
          batch: cleanBatch,
          branchId: cleanBranchId,
          branchName: cleanBranchName,
          updatedAt: serverTimestamp(),
        })
      );
      ops.push((b) =>
        b.set(doc(db, 'students', studentId, 'private', 'pii'), {
          studentId,
          encryptedPayload: encrypted.encryptedPayload,
          iv: encrypted.iv,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        })
      );
      if (linkedReg) {
        if (
          userAccount?.role === 'team_it' ||
          (userAccount?.role === 'admin' && isCentralBranchId(userAccount.branchId))
        ) {
          const nextRegProgram =
            payload.program !== 'TNI/POLRI' ? payload.program : linkedReg.program;
          ops.push((b) =>
            b.update(doc(db, 'registrations', linkedReg.id), {
              fullName: cleanName,
              nid: cleanNid,
              gender: payload.gender,
              program: nextRegProgram,
              branchId: cleanBranchId,
              branchName: cleanBranchName,
              parentPhone: payload.pii.parentPhone.slice(0, 32),
              address: payload.pii.address.slice(0, 400),
              fatherName: payload.pii.parentName.slice(0, 120),
              linkedStudentId: studentId,
              updatedAt: serverTimestamp(),
            })
          );
        } else {
          ops.push((b) =>
            b.update(doc(db, 'registrations', linkedReg.id), {
              nid: cleanNid,
              branchId: cleanBranchId,
              branchName: cleanBranchName,
              linkedStudentId: studentId,
              updatedAt: serverTimestamp(),
            })
          );
        }
      }
      for (const ass of matchingAssessments) {
        ops.push((b) =>
          b.update(doc(db, 'assessments', ass.id), {
            studentName: cleanName,
            gender: payload.gender,
            branchId: cleanBranchId,
            branchName: cleanBranchName,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          })
        );
      }
      for (const pay of matchingPayments) {
        ops.push((b) =>
          b.update(doc(db, 'payments', pay.id), {
            studentName: cleanName,
            nid: cleanNid,
            program: payload.program,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          })
        );
      }

      for (let i = 0; i < ops.length; i += 350) {
        const batch = writeBatch(db);
        for (const applyOp of ops.slice(i, i + 350)) {
          applyOp(batch);
        }
        await batch.commit();
      }
      setPiiMap((prev) => ({
        ...prev,
        [studentId]: payload.pii,
      }));
      showToast(`Biodata ${cleanName} berhasil diperbarui.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
    }
  };

  const handleImportNovember2026Roster = async () => {
    if (authMode === 'temp' && tempToken) {
      const res = await importWorkspaceNovember2026(tempToken);
      const boot = await fetchWorkspaceBootstrap(tempToken);
      const bootStudents = boot.students.map((s) => {
        const resolved = resolveStudentBranch(
          { branchId: s.branchId, branchName: s.branchName },
          siteConfig
        );
        return {
          ...s,
          branchId: resolved.branchId,
          branchName: resolved.branchName,
        };
      });
      const bootStuMap = new Map(bootStudents.map((s) => [s.id, s]));
      setStudents(bootStudents);
      setPiiMap(boot.piiMap);
      setAssessments(
        boot.assessments.map((a) => {
          const resolved = resolveAssessmentBranch(
            a,
            bootStuMap.get(a.studentId),
            siteConfig
          );
          return {
            ...a,
            branchId: resolved.branchId,
            branchName: resolved.branchName,
          };
        })
      );
      setRegistrations(
        boot.registrations.map((r) => {
          const resolved = resolveRegistrationBranch(r, siteConfig);
          return {
            ...r,
            branchId: resolved.branchId,
            branchName: resolved.branchName,
          };
        })
      );
      showToast(
        `${res.addedStudents} siswa baru, ${res.addedAssessments} nilai & ${res.addedRegistrations} biodata Sep–Des 2026 berhasil dimasukkan.`,
        'success'
      );
      return;
    }

    if (!firebaseUser) return;
    try {
      const staffAuthUids = Array.from(
        new Set([
          firebaseUser.uid,
          ...usersList
            .filter(
              (u) =>
                u.status === 'active' &&
                (u.role === 'team_it' ||
                  u.role === 'admin' ||
                  u.role === 'pengajar')
            )
            .map((u) => u.uid),
        ])
      ).slice(0, 50);

      const plan = computeMissingKesamaptaan2026Plan({
        students,
        assessments,
        registrations,
      });

      const createOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      const finalizeRegOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      const newStudentsList: Student[] = [];

      for (const meta of plan.studentsToCreate) {
        const stu = buildKesamaptaan2026StudentRecord(meta, firebaseUser.uid);
        const pii = buildKesamaptaan2026DefaultPii(meta);
        const encrypted = await encryptSensitiveJson<StudentSensitivePii>(
          pii,
          INSTITUTION_CRYPTO_SEED
        );
        newStudentsList.push(stu);
        createOps.push((b) =>
          b.set(doc(db, 'students', stu.id), {
            ...stu,
            authorizedUids: staffAuthUids,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        createOps.push((b) =>
          b.set(doc(db, 'students', stu.id, 'private', 'pii'), {
            studentId: stu.id,
            encryptedPayload: encrypted.encryptedPayload,
            iv: encrypted.iv,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          })
        );
      }

      for (const regItem of plan.registrationsToCreate) {
        const reg = buildKesamaptaan2026RegistrationRecord(regItem.meta, []);
        const { adminNotes, linkedStudentId: _omitLinked, ...createPayload } = reg;
        createOps.push((b) =>
          b.set(doc(db, 'registrations', reg.id), {
            ...createPayload,
            status: 'BARU',
            authorizedUids: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        finalizeRegOps.push((b) =>
          b.update(doc(db, 'registrations', reg.id), {
            status: 'DITERIMA',
            linkedStudentId: regItem.linkedStudentId,
            authorizedUids: staffAuthUids,
            adminNotes: adminNotes || '',
            updatedAt: serverTimestamp(),
          })
        );
      }

      const newAssessments = plan.assessmentsToCreate.map((item) => {
        const built = buildKesamaptaan2026AssessmentRecord(
          item.grade,
          firebaseUser.uid,
          item.resolvedStudent
        );
        return {
          ...built,
          authorizedUids: staffAuthUids,
          createdBy: firebaseUser.uid,
          updatedBy: firebaseUser.uid,
        };
      });
      const newAssIdSet = new Set(newAssessments.map((a) => a.id));
      const kesTotalByStuPeriod = new Map(
        newAssessments.map((a) => [`${a.studentId}::${a.period}`, a.totalNilai])
      );

      const syncedExistingAssessments = assessments.map((a) => {
        if (!isCompetencyCategory(a.category) || a.kebugaran !== undefined) return a;
        const kesTotal = kesTotalByStuPeriod.get(`${a.studentId}::${a.period}`);
        if (kesTotal === undefined) return a;
        const keb = Number(kesTotal.toFixed(2));
        const skd = a.skdTotal ?? (a.twk ?? 0) + (a.tiu ?? 0) + (a.tkp ?? 0);
        const waw = a.wawancara ?? 0;
        const newFinal = Number(
          (0.6 * ((skd * 100) / 550) + (0.15 * keb + 0.15 * waw)).toFixed(3)
        );
        return {
          ...a,
          kebugaran: keb,
          finalScore: newFinal,
          totalNilai: newFinal,
          updatedBy: firebaseUser.uid,
        };
      });

      const rankedList = recomputeAllAssessmentRankings(
        [...syncedExistingAssessments, ...newAssessments],
        [...students, ...newStudentsList],
        siteConfig
      );
      const prevAssById = new Map(assessments.map((a) => [a.id, a]));
      const updateAssOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

      for (const ass of rankedList) {
        if (newAssIdSet.has(ass.id)) {
          createOps.push((b) =>
            b.set(doc(db, 'assessments', ass.id), {
              ...ass,
              authorizedUids: staffAuthUids,
              createdBy: firebaseUser.uid,
              updatedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          continue;
        }
        const prev = prevAssById.get(ass.id);
        if (
          prev &&
          (prev.ranking !== ass.ranking ||
            prev.branchRanking !== ass.branchRanking ||
            prev.kebugaran !== ass.kebugaran ||
            prev.totalNilai !== ass.totalNilai)
        ) {
          updateAssOps.push((b) =>
            b.update(doc(db, 'assessments', ass.id), {
              ranking: ass.ranking,
              branchRanking: ass.branchRanking ?? ass.ranking,
              ...(ass.kebugaran !== undefined ? { kebugaran: ass.kebugaran } : {}),
              ...(ass.finalScore !== undefined ? { finalScore: ass.finalScore } : {}),
              totalNilai: ass.totalNilai,
              updatedBy: firebaseUser.uid,
              updatedAt: serverTimestamp(),
            })
          );
        }
      }

      for (let i = 0; i < createOps.length; i += 300) {
        const batch = writeBatch(db);
        for (const applyOp of createOps.slice(i, i + 300)) {
          applyOp(batch);
        }
        await batch.commit();
      }
      for (let i = 0; i < finalizeRegOps.length; i += 300) {
        const batch = writeBatch(db);
        for (const applyOp of finalizeRegOps.slice(i, i + 300)) {
          applyOp(batch);
        }
        await batch.commit();
      }
      for (let i = 0; i < updateAssOps.length; i += 300) {
        const batch = writeBatch(db);
        for (const applyOp of updateAssOps.slice(i, i + 300)) {
          applyOp(batch);
        }
        await batch.commit();
      }

      showToast(
        `${plan.studentsToCreate.length} peserta, ${plan.assessmentsToCreate.length} nilai & ${plan.registrationsToCreate.length} biodata Sep–Des 2026 berhasil dimasukkan ke cloud.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'students/import-kesamaptaan-2026');
    }
  };

  const effectiveLinkedIds = useMemo(() => {
    if (!userAccount) return [];
    if (userAccount.linkedStudentIds.length > 0) {
      return userAccount.linkedStudentIds;
    }
    // For Team IT previewing Murid/Orang Tua dashboards, default to top student Sadewa M. A.
    return students[0] ? [students[0].id] : [];
  }, [userAccount, students]);

  // Role simulation is strictly restricted to Team IT accounts.
  const effectiveRoleView: UserRole =
    userAccount?.role === 'team_it'
      ? activeRoleView
      : userAccount?.role || 'murid';

  useEffect(() => {
    if (
      userAccount &&
      userAccount.role !== 'team_it' &&
      activeRoleView !== userAccount.role
    ) {
      setActiveRoleView(userAccount.role);
    }
  }, [userAccount, activeRoleView]);

  const isSimulatingRole = Boolean(
    userAccount &&
      userAccount.role === 'team_it' &&
      effectiveRoleView !== userAccount.role
  );

  const isCentralAdmin =
    effectiveRoleView === 'admin' &&
    (userAccount?.role === 'team_it'
      ? simulatedAdminBranchId === 'ALL' ||
        isCentralBranchId(simulatedAdminBranchId)
      : isCentralBranchId(userAccount?.branchId));

  const effectiveFinanceAccess = useMemo(
    () =>
      resolveEffectiveFinanceAccess({
        roleView: effectiveRoleView,
        actualUser: userAccount,
        isSimulatingRole,
        isCentralAdmin,
      }),
    [effectiveRoleView, userAccount, isSimulatingRole, isCentralAdmin]
  );

  const canViewFinance = effectiveFinanceAccess !== 'none';

  const canAdminEditBiodata =
    effectiveRoleView === 'team_it' || isCentralAdmin
      ? true
      : effectiveRoleView === 'admin'
      ? userAccount?.role === 'admin'
        ? Boolean(userAccount.canEditBiodata)
        : false
      : false;

  const canAdminEditGrades =
    effectiveRoleView === 'team_it' || isCentralAdmin
      ? true
      : effectiveRoleView === 'admin'
      ? userAccount?.role === 'admin'
        ? Boolean(userAccount.canEditGrades)
        : false
      : false;

  const hasFullAssessmentDataset =
    userAccount?.role === 'team_it' ||
    userAccount?.role === 'pengajar' ||
    Boolean(
      userAccount?.role === 'admin' && isCentralBranchId(userAccount.branchId)
    );

  const assessmentsWithRanks = useMemo(() => {
    if (!hasFullAssessmentDataset) return assessments;
    return recomputeAllAssessmentRankings(assessments, students, siteConfig);
  }, [hasFullAssessmentDataset, assessments, students, siteConfig]);

  const branchOptionsForSwitch = useMemo(
    () => buildBranchFilterOptions(siteConfig, students),
    [siteConfig, students]
  );

  const effectiveAdminBranch = useMemo(() => {
    if (userAccount?.role === 'admin') {
      if (isCentralBranchId(userAccount.branchId)) {
        return null;
      }
      return resolveBranchSelection(
        siteConfig,
        userAccount.branchId,
        userAccount.branchName
      );
    }
    if (
      effectiveRoleView === 'admin' &&
      simulatedAdminBranchId !== 'ALL' &&
      !isCentralBranchId(simulatedAdminBranchId)
    ) {
      return resolveBranchSelection(siteConfig, simulatedAdminBranchId);
    }
    return null;
  }, [userAccount, effectiveRoleView, simulatedAdminBranchId, siteConfig]);

  const effectiveAdminBranchId = effectiveAdminBranch?.branchId;
  const effectiveAdminBranchName = effectiveAdminBranch?.branchName;

  const branchFilteredRegistrations = useMemo(() => {
    if (!effectiveAdminBranchId) return registrations;
    return registrations.filter(
      (r) =>
        resolveRegistrationBranch(r, siteConfig).branchId ===
        effectiveAdminBranchId
    );
  }, [registrations, effectiveAdminBranchId, siteConfig]);

  const branchFilteredStudents = useMemo(() => {
    if (!effectiveAdminBranchId) return students;
    const regLinkedIds = new Set(
      branchFilteredRegistrations
        .map((r) => r.linkedStudentId)
        .filter((id): id is string => Boolean(id))
    );
    return students.filter(
      (s) =>
        resolveStudentBranch(s, siteConfig).branchId ===
          effectiveAdminBranchId || regLinkedIds.has(s.id)
    );
  }, [students, branchFilteredRegistrations, effectiveAdminBranchId, siteConfig]);

  const branchStudentIdSet = useMemo(
    () => new Set(branchFilteredStudents.map((s) => s.id)),
    [branchFilteredStudents]
  );

  const branchFilteredAssessments = useMemo(() => {
    if (!effectiveAdminBranchId) return assessmentsWithRanks;
    return assessmentsWithRanks.filter((a) =>
      branchStudentIdSet.has(a.studentId)
    );
  }, [assessmentsWithRanks, effectiveAdminBranchId, branchStudentIdSet]);

  const branchFilteredPayments = useMemo(() => {
    if (!effectiveAdminBranchId) return payments;
    return payments.filter((p) => branchStudentIdSet.has(p.studentId));
  }, [payments, effectiveAdminBranchId, branchStudentIdSet]);

  const branchFilteredAttendance = useMemo(() => {
    if (!effectiveAdminBranchId) return attendanceRecords;
    return attendanceRecords.filter((r) => branchStudentIdSet.has(r.studentId));
  }, [attendanceRecords, effectiveAdminBranchId, branchStudentIdSet]);

  useEffect(() => {
    if (isInputNavTab(activeTab) && effectiveRoleView !== 'team_it' && !isCentralAdmin) {
      setActiveTab('overview');
      return;
    }
    if (
      (activeTab === 'payments' || activeTab === 'payment-table') &&
      !canViewFinance
    ) {
      setActiveTab('overview');
      return;
    }
    if (
      (activeTab === 'access' ||
        activeTab === 'branch-permissions' ||
        activeTab === 'teamit-guide') &&
      effectiveRoleView !== 'team_it'
    ) {
      setActiveTab('overview');
      return;
    }
    if (
      effectiveRoleView === 'admin' &&
      (activeTab === 'sheets' ||
        activeTab === 'calendar' ||
        activeTab === 'settings-bimbel')
    ) {
      setActiveTab('overview');
      return;
    }
    if (
      activeTab === 'student-profile' &&
      effectiveRoleView === 'bendahara'
    ) {
      setActiveTab('overview');
      return;
    }
    if (
      activeTab === 'attendance' &&
      effectiveRoleView !== 'team_it' &&
      effectiveRoleView !== 'admin' &&
      effectiveRoleView !== 'pengajar' &&
      effectiveRoleView !== 'murid'
    ) {
      setActiveTab('overview');
      return;
    }
    if (
      activeTab === 'attendance-recap' &&
      effectiveRoleView !== 'team_it' &&
      effectiveRoleView !== 'admin' &&
      effectiveRoleView !== 'pengajar'
    ) {
      setActiveTab('overview');
    }
  }, [activeTab, effectiveRoleView, isCentralAdmin, canViewFinance]);

  // Silent daily 00:00 WIB automatic full-data backup to Google Spreadsheets (no notification)
  useEffect(() => {
    if (effectiveRoleView !== 'team_it' && effectiveRoleView !== 'pengajar') {
      return;
    }
    if (!syncConfig?.spreadsheetId) return;

    let prefEnabled = syncConfig.autoBackupMidnight ?? true;
    try {
      const savedPref = localStorage.getItem('bc_auto_backup_midnight_v1');
      if (savedPref === '0') prefEnabled = false;
    } catch {
      // Ignore storage error
    }
    if (!prefEnabled) return;

    const runSilentMidnightBackup = async () => {
      if (midnightBackupInFlightRef.current) return;
      const now = new Date();
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);

      const getPart = (type: string) =>
        parts.find((p) => p.type === type)?.value || '';
      const hour = getPart('hour');
      const minute = Number(getPart('minute') || '99');
      const dateKey = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;

      if (hour !== '00' || minute > 5) return;

      let alreadyBackedToday = syncConfig.lastAutoBackupDate === dateKey;
      try {
        if (localStorage.getItem('bc_sheets_midnight_backup_date_v1') === dateKey) {
          alreadyBackedToday = true;
        }
      } catch {
        // Ignore storage error
      }
      if (alreadyBackedToday) return;

      const token = await getAccessToken();
      if (!token) return;

      midnightBackupInFlightRef.current = true;
      try {
        await backupAllWorkspaceDataToSheets({
          accessToken: token,
          spreadsheetId: syncConfig.spreadsheetId,
          primarySheetName: syncConfig.sheetName,
          students,
          piiMap,
          assessments: assessmentsWithRanks,
          payments,
          registrations,
          attendanceRecords,
        });
        try {
          localStorage.setItem('bc_sheets_midnight_backup_date_v1', dateKey);
        } catch {
          // Ignore storage error
        }
        await handleSaveSyncConfig({
          spreadsheetId: syncConfig.spreadsheetId,
          spreadsheetTitle: syncConfig.spreadsheetTitle,
          sheetName: syncConfig.sheetName,
          autoSyncEnabled: syncConfig.autoSyncEnabled,
          autoBackupMidnight: true,
          lastAutoBackupDate: dateKey,
          lastSyncedAt: `00:00 WIB · ${dateKey}`,
        });
      } catch {
        // Silent automatic retry on next interval without showing notifications
      } finally {
        midnightBackupInFlightRef.current = false;
      }
    };

    void runSilentMidnightBackup();
    const intervalId = setInterval(() => {
      void runSilentMidnightBackup();
    }, 30000);
    return () => clearInterval(intervalId);
  }, [
    effectiveRoleView,
    syncConfig,
    students,
    piiMap,
    assessments,
    payments,
    registrations,
    attendanceRecords,
  ]);

  const handleSwitchRoleView = (nextRole: UserRole) => {
    if (userAccount?.role !== 'team_it') {
      return;
    }
    setActiveRoleView(nextRole);
    const nextIsCentralAdmin =
      nextRole === 'admin' &&
      (simulatedAdminBranchId === 'ALL' ||
        isCentralBranchId(simulatedAdminBranchId));
    const nextFinance = resolveEffectiveFinanceAccess({
      roleView: nextRole,
      actualUser: userAccount,
      isSimulatingRole: Boolean(userAccount && nextRole !== userAccount.role),
      isCentralAdmin: nextIsCentralAdmin,
    });

    const isFinanceTab =
      activeTab === 'payments' || activeTab === 'payment-table';

    if (nextRole === 'admin') {
      if (
        (!nextIsCentralAdmin && (isInputNavTab(activeTab) || isFinanceTab)) ||
        activeTab === 'access' ||
        activeTab === 'branch-permissions' ||
        activeTab === 'teamit-guide' ||
        activeTab === 'sheets' ||
        activeTab === 'calendar' ||
        activeTab === 'settings-bimbel'
      ) {
        setActiveTab('overview');
      }
      return;
    }

    if (nextRole === 'bendahara') {
      if (
        activeTab !== 'overview' &&
        !isFinanceTab &&
        activeTab !== 'calendar'
      ) {
        setActiveTab('overview');
      }
      return;
    }

    if (nextRole === 'orang_tua') {
      if (
        activeTab !== 'overview' &&
        activeTab !== 'student-profile' &&
        activeTab !== 'rapot' &&
        activeTab !== 'calendar'
      ) {
        setActiveTab('overview');
      }
      return;
    }

    if (nextRole === 'murid') {
      if (
        isInputNavTab(activeTab) ||
        activeTab === 'rekap-download' ||
        activeTab === 'registrations' ||
        activeTab === 'sheets' ||
        activeTab === 'settings-bimbel' ||
        activeTab === 'access' ||
        activeTab === 'branch-permissions' ||
        activeTab === 'teamit-guide' ||
        isFinanceTab
      ) {
        setActiveTab('overview');
      }
      return;
    }

    if (
      nextRole === 'pengajar' &&
      (isInputNavTab(activeTab) ||
        activeTab === 'access' ||
        activeTab === 'branch-permissions' ||
        activeTab === 'teamit-guide' ||
        activeTab === 'settings-bimbel' ||
        (isFinanceTab && nextFinance === 'none'))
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

  if (!authReady && authMode !== 'temp') {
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

  if (!firebaseUser && authMode !== 'temp') {
    if (preAuthView === 'login') {
      return (
        <LoginScreen
          onGoogleLogin={handleGoogleLogin}
          onTempLogin={handleTempLogin}
          onTempBootstrap={handleTempBootstrap}
          pendingPinChallenge={pendingPinChallenge}
          onVerifyTempPin={handleVerifyTempPin}
          onCancelPinChallenge={() => setPendingPinChallenge(null)}
          isLoading={loginLoading}
          errorMessage={loginError}
          pendingAccount={userAccount}
          userEmail={null}
          onClaimInviteCode={handleClaimInviteCode}
          onLogout={handleLogout}
          onBackToPublic={() => {
            setPendingPinChallenge(null);
            setIsParticipantLink(false);
            setIsTeamItLink(false);
            setAllowTeamItBootstrap(false);
            try {
              window.history.replaceState(null, '', '/');
            } catch {
              // Ignore history API error
            }
            openPreAuthView('profile');
          }}
          onGoToRegister={() => {
            setIsParticipantLink(false);
            setIsTeamItLink(false);
            setAllowTeamItBootstrap(false);
            try {
              window.history.replaceState(null, '', '/?view=register');
            } catch {
              // Ignore history API error
            }
            openPreAuthView('register');
          }}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          logoUrl={siteConfig.profile.logoUrl}
          participantOnly={isParticipantLink}
          teamItOnly={isTeamItLink && !isParticipantLink}
          allowTeamItBootstrap={allowTeamItBootstrap && isTeamItLink && !isParticipantLink}
        />
      );
    }

    return (
      <>
        <PublicPortalScreen
          siteConfig={siteConfig}
          viewMode={preAuthView}
          onChangeViewMode={(mode) => openPreAuthView(mode)}
          onGoToLogin={() => {
            setIsTeamItLink(false);
            setAllowTeamItBootstrap(false);
            openPreAuthView('login');
          }}
          onGoToTeamItLogin={() => {
            setPendingPinChallenge(null);
            setIsParticipantLink(false);
            setIsTeamItLink(true);
            setAllowTeamItBootstrap(true);
            openPreAuthView('login');
          }}
          onGoToParticipantLogin={() => {
            setPendingPinChallenge(null);
            setIsTeamItLink(false);
            setAllowTeamItBootstrap(false);
            setIsParticipantLink(true);
            try {
              window.history.replaceState(null, '', '/?akses=peserta');
            } catch {
              // Ignore history API error
            }
            openPreAuthView('login');
          }}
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
        onTempLogin={handleTempLogin}
        onTempBootstrap={handleTempBootstrap}
        pendingPinChallenge={pendingPinChallenge}
        onVerifyTempPin={handleVerifyTempPin}
        onCancelPinChallenge={() => setPendingPinChallenge(null)}
        isLoading={loginLoading}
        errorMessage={loginError}
        pendingAccount={userAccount}
        userEmail={firebaseUser?.email}
        onClaimInviteCode={handleClaimInviteCode}
        onLogout={handleLogout}
        onBackToPublic={handleLogout}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        logoUrl={siteConfig.profile.logoUrl}
        participantOnly={isParticipantLink}
        teamItOnly={isTeamItLink && !isParticipantLink}
        allowTeamItBootstrap={false}
      />
    );
  }

  const tabTitles: Record<NavTab, string> = {
    overview: 'Ringkasan Dashboard',
    'student-profile': 'Profil & Biodata Siswa',
    attendance: 'Absensi Barcode & Jadwal',
    'attendance-recap': 'Rekap Kehadiran Cabang & Kategori',
    rapot: 'Rapot Digital & Grafik PDF',
    'rekap-download': 'Unduh Semua Rekapan Nilai',
    registrations: 'Dashboard Pendaftaran Siswa',
    payments: 'Administrasi & Pembayaran Biaya',
    'payment-table': 'Tabel Pembayaran & Tagihan Siswa',
    'input-kesamaptaan': 'Kesamaptaan Jasmani & Psikotes (TNI & POLRI)',
    'input-psikotes-tni-polri': 'Kesamaptaan Jasmani & Psikotes (TNI & POLRI)',
    'input-kebugaran-kedinasan': 'Input Samaptaan Kebugaran Kedinasan',
    'input-kedinasan': 'Input Nilai Seleksi Kedinasan',
    'input-cpns': 'Input Nilai Seleksi CPNS',
    'input-pppk': 'Input Nilai Seleksi PPPK',
    'input-bumn': 'Input Nilai Seleksi BUMN',
    sheets: 'Sinkronisasi Google Sheets & Drive',
    calendar: 'Jadwal & Google Calendar',
    'settings-bimbel': 'Pengaturan Logo, Profil & Galeri',
    access: 'Hak Akses Peran & Enkripsi',
    'branch-permissions': 'Izin Admin Cabang & Edit Peserta',
    'teamit-guide': 'Panduan Operasional Team IT',
  };

  const activeInputMode: AssessmentCategory | null =
    activeTab === 'input-kesamaptaan' || activeTab === 'input-kebugaran-kedinasan'
      ? 'KESAMAPTAAN'
      : activeTab === 'input-psikotes-tni-polri'
      ? 'PSIKOTES'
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

  const handleOpenPinModal = () => {
    setPinModalCurrent('');
    setPinModalNew('');
    setPinModalConfirm('');
    setPinModalOpen(true);
  };

  const handleSaveOwnPinModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempToken) return;
    const cleanNew = pinModalNew.trim();
    if (!/^\d{6}$/.test(cleanNew)) {
      showToast('PIN baru harus berupa tepat 6 angka (0–9).', 'error');
      return;
    }
    if (cleanNew !== pinModalConfirm.trim()) {
      showToast('Konfirmasi PIN 6 angka tidak cocok.', 'error');
      return;
    }
    if (!pinModalCurrent.trim()) {
      showToast('Masukkan password atau PIN saat ini untuk verifikasi.', 'error');
      return;
    }
    setPinModalSaving(true);
    try {
      const currentVal = pinModalCurrent.trim();
      await updateOwnTempPin(
        tempToken,
        /^\d{6}$/.test(currentVal)
          ? { currentPin: currentVal, newPin: cleanNew }
          : { currentPassword: currentVal, newPin: cleanNew }
      );
      setPinModalOpen(false);
      setPinModalCurrent('');
      setPinModalNew('');
      setPinModalConfirm('');
      showToast('PIN pengaman 6 angka berhasil diperbarui.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal memperbarui PIN 6 angka.',
        'error'
      );
    } finally {
      setPinModalSaving(false);
    }
  };

  const handleSaveOwnCredentials = async (payload: {
    currentPassword: string;
    newUsername: string;
    newPassword: string;
  }) => {
    if (!tempToken) {
      throw new Error('Sesi login tidak aktif. Silakan masuk ulang.');
    }
    const res = await updateOwnTempCredentials(tempToken, payload);
    setTempToken(res.token);
    try {
      sessionStorage.setItem('bc_temp_session_token_v1', res.token);
    } catch {
      // Ignore storage error
    }
    setTempUsername(res.user.username);
    setUserAccount((prev) =>
      prev
        ? {
            ...prev,
            displayName: res.user.displayName,
            role: res.user.role,
          }
        : prev
    );
    setCredentialsModalOpen(false);
    setAccountNoticeDismissed(true);
    showToast(
      res.unchanged
        ? 'Username dan password saat ini tetap digunakan.'
        : `Akun berhasil diperbarui. Username aktif: ${res.user.username}`,
      'success'
    );
  };

  const handleKeepOwnCredentials = () => {
    setCredentialsModalOpen(false);
    setAccountNoticeDismissed(true);
    showToast('Username dan password saat ini tetap digunakan.', 'success');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex transition-colors">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        actualRole={userAccount.role}
        activeRoleView={effectiveRoleView}
        isCentralAdmin={isCentralAdmin}
        canViewFinance={canViewFinance}
        activeBranchName={effectiveAdminBranchName}
        simulatedBranchId={simulatedAdminBranchId}
        branchOptions={branchOptionsForSwitch}
        onChangeSimulatedBranch={
          userAccount.role === 'team_it' ? setSimulatedAdminBranchId : undefined
        }
        onSwitchRoleView={
          userAccount.role === 'team_it' ? handleSwitchRoleView : undefined
        }
        authMode={authMode === 'temp' ? 'temp' : 'google'}
        onOpenPinModal={
          authMode === 'temp' && userAccount.role === 'team_it'
            ? handleOpenPinModal
            : undefined
        }
        onOpenCredentialsModal={
          authMode === 'temp' && userAccount.role !== 'team_it'
            ? () => setCredentialsModalOpen(true)
            : undefined
        }
        displayName={userAccount.displayName}
        email={firebaseUser?.email || tempUsername}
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
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 -ml-1 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-lg shrink-0 whitespace-nowrap"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-4 h-4" />
              <span className="text-xs font-semibold">Menu</span>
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
                {authMode === 'temp'
                  ? 'Sesi Terenkripsi'
                  : 'Enkripsi Aktif'}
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
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 xl:p-8">
          <div className="max-w-7xl mx-auto">
            {activeTab === 'overview' &&
              authMode === 'temp' &&
              (effectiveRoleView === 'murid' ||
                effectiveRoleView === 'orang_tua') &&
              !accountNoticeDismissed && (
                <div className="mb-4 sm:mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/40">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <KeyRound className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      Akun login Anda aktif (
                      <strong className="font-mono text-[#0F4C81] dark:text-sky-300">
                        {tempUsername.replace(/^@/, '')}
                      </strong>
                      ). Anda dapat tetap menggunakan akun ini atau mengganti username &amp; password sendiri.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCredentialsModalOpen(true)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] whitespace-nowrap"
                    >
                      Ganti Akun
                    </button>
                    <button
                      type="button"
                      onClick={handleKeepOwnCredentials}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                    >
                      Tetap Pakai
                    </button>
                  </div>
                </div>
              )}

            {activeTab === 'overview' && (
              <OverviewDashboard
                roleView={effectiveRoleView}
                isCentralAdmin={isCentralAdmin}
                students={branchFilteredStudents}
                assessments={branchFilteredAssessments}
                siteConfig={siteConfig}
                registrations={branchFilteredRegistrations}
                payments={branchFilteredPayments}
                canViewFinance={canViewFinance}
                attendanceActive={attendanceSession.isActive}
                lockedBranchId={effectiveAdminBranchId}
                activeBranchName={effectiveAdminBranchName}
                linkedStudentIds={effectiveLinkedIds}
                onNavigate={handleNavigate}
                onStatusToast={showToast}
                lastSyncedAt={syncConfig?.lastSyncedAt}
                isDark={isDark}
              />
            )}

            {activeTab === 'attendance' &&
              (effectiveRoleView === 'team_it' ||
                effectiveRoleView === 'admin' ||
                effectiveRoleView === 'pengajar' ||
                effectiveRoleView === 'murid') && (
                <AttendancePanel
                  roleView={effectiveRoleView}
                  currentUid={userAccount.uid}
                  currentUserName={userAccount.displayName}
                  session={attendanceSession}
                  records={branchFilteredAttendance}
                  students={branchFilteredStudents}
                  siteConfig={siteConfig}
                  linkedStudentIds={effectiveLinkedIds}
                  onToggleSession={handleToggleAttendanceSession}
                  onSaveLocationSettings={handleSaveAttendanceLocation}
                  onRotateSalt={handleRotateAttendanceSalt}
                  onStudentCheckIn={handleStudentCheckIn}
                  onManualMarkAttendance={handleManualMarkAttendance}
                  onStatusToast={showToast}
                />
              )}

            {activeTab === 'attendance-recap' &&
              (effectiveRoleView === 'team_it' ||
                effectiveRoleView === 'admin' ||
                effectiveRoleView === 'pengajar') && (
                <AttendanceRecapPanel
                  roleView={effectiveRoleView}
                  students={branchFilteredStudents}
                  records={branchFilteredAttendance}
                  siteConfig={siteConfig}
                  lockedBranchId={effectiveAdminBranchId}
                  onNavigate={handleNavigate}
                  onStatusToast={showToast}
                />
              )}

            {(activeTab === 'payments' || activeTab === 'payment-table') &&
              canViewFinance && (
                <PaymentsPanel
                  viewMode={activeTab === 'payment-table' ? 'table' : 'overview'}
                  onSwitchView={(target) =>
                    handleNavigate(target === 'table' ? 'payment-table' : 'payments')
                  }
                  roleView={effectiveRoleView}
                  financeAccess={effectiveFinanceAccess}
                  students={branchFilteredStudents}
                  payments={branchFilteredPayments}
                  linkedStudentIds={effectiveLinkedIds}
                  onSavePayment={handleSavePayment}
                  onRecordInstallment={handleRecordInstallment}
                  onDeletePayment={handleDeletePayment}
                  onStatusToast={showToast}
                  onOpenAccessSettings={
                    effectiveRoleView === 'team_it'
                      ? () => handleNavigate('access')
                      : undefined
                  }
                  isDark={isDark}
                />
              )}

            {activeTab === 'student-profile' &&
              effectiveRoleView !== 'bendahara' && (
                <StudentProfilePanel
                  roleView={effectiveRoleView}
                  authMode={authMode}
                  students={branchFilteredStudents}
                  piiMap={piiMap}
                  registrations={branchFilteredRegistrations}
                  siteConfig={siteConfig}
                  linkedStudentIds={effectiveLinkedIds}
                  lockedBranchId={effectiveAdminBranchId}
                  canViewFinance={canViewFinance}
                  isCentralAdmin={isCentralAdmin}
                  canAdminEditBiodata={canAdminEditBiodata}
                  initialStudentId={rapotFocusStudentId}
                  authUsername={tempUsername.replace(/^@/, '')}
                  onOpenCredentialsModal={
                    authMode === 'temp' && userAccount.role !== 'team_it'
                      ? () => setCredentialsModalOpen(true)
                      : undefined
                  }
                  onUpdateStudentBiodata={handleUpdateStudentBiodata}
                  onNavigate={handleNavigate}
                />
              )}

            {activeTab === 'rapot' && (
              <RapotView
                roleView={effectiveRoleView}
                authMode={authMode}
                isCentralAdmin={isCentralAdmin}
                canAdminEditBiodata={canAdminEditBiodata}
                canAdminEditGrades={canAdminEditGrades}
                students={branchFilteredStudents}
                assessments={branchFilteredAssessments}
                siteConfig={siteConfig}
                linkedStudentIds={effectiveLinkedIds}
                lockedBranchId={effectiveAdminBranchId}
                activeBranchName={effectiveAdminBranchName}
                initialStudentId={rapotFocusStudentId}
                focusSection={rapotFocusSection}
                focusNonce={rapotFocusNonce}
                piiMap={piiMap}
                onSaveTeacherNote={handleSaveTeacherNote}
                onUpdateStudentNid={handleUpdateStudentNid}
                onUpdateStudentBiodata={handleUpdateStudentBiodata}
                onSaveAssessment={
                  userAccount.role === 'team_it' ||
                  isCentralAdmin ||
                  canAdminEditGrades
                    ? handleSaveAssessment
                    : undefined
                }
                onDeleteAssessment={
                  userAccount.role === 'team_it' || isCentralAdmin
                    ? handleDeleteAssessment
                    : undefined
                }
                onImportNovember2026Roster={handleImportNovember2026Roster}
                onRequestConfirm={setConfirmDialog}
                onStatusToast={showToast}
                isDark={isDark}
              />
            )}

            {activeTab === 'rekap-download' &&
              (effectiveRoleView === 'team_it' ||
                effectiveRoleView === 'admin' ||
                effectiveRoleView === 'pengajar') && (
                <RecapDownloadPanel
                  students={branchFilteredStudents}
                  assessments={branchFilteredAssessments}
                  siteConfig={siteConfig}
                  lockedBranchId={effectiveAdminBranchId}
                  activeBranchName={effectiveAdminBranchName}
                  onOpenRapot={(sid) => handleNavigate('rapot', sid, 'top')}
                  onStatusToast={showToast}
                />
              )}

            {activeTab === 'registrations' &&
              (effectiveRoleView === 'team_it' ||
                effectiveRoleView === 'admin' ||
                effectiveRoleView === 'pengajar') && (
                <RegistrationsDashboardPanel
                  roleView={effectiveRoleView}
                  authMode={authMode}
                  isCentralAdmin={isCentralAdmin}
                  canAdminEditBiodata={canAdminEditBiodata}
                  registrations={branchFilteredRegistrations}
                  students={branchFilteredStudents}
                  siteConfig={siteConfig}
                  lockedBranchId={effectiveAdminBranchId}
                  activeBranchName={effectiveAdminBranchName}
                  onUpdateRegistration={handleUpdateRegistration}
                  onDeleteRegistration={handleDeleteRegistration}
                  onPromoteToStudent={handlePromoteToStudent}
                  onImportNovember2026Roster={handleImportNovember2026Roster}
                  onSaveSiteConfig={handleSaveSiteConfig}
                  onStatusToast={showToast}
                  isDark={isDark}
                />
              )}

            {activeInputMode &&
              (effectiveRoleView === 'team_it' || isCentralAdmin) && (
                <GradesManagerPanel
                  key={`${activeInputMode}-${activeKesamaptaanScope}`}
                  mode={activeInputMode}
                  kesamaptaanScope={activeKesamaptaanScope}
                  students={branchFilteredStudents}
                  assessments={branchFilteredAssessments}
                  siteConfig={siteConfig}
                  readOnly={false}
                  onOpenRapot={(sid, section = 'top') =>
                    handleNavigate('rapot', sid, section)
                  }
                  onOpenKebugaranInput={
                    activeInputMode !== 'KESAMAPTAAN' &&
                    activeInputMode !== 'PSIKOTES'
                      ? () => handleNavigate('input-kebugaran-kedinasan')
                      : undefined
                  }
                  onSaveAssessment={handleSaveAssessment}
                  onDeleteAssessment={handleDeleteAssessment}
                  onRequestConfirm={setConfirmDialog}
                  onImportAssessmentsBatch={handleImportAssessmentsBatch}
                />
              )}

            {activeTab === 'sheets' &&
              (effectiveRoleView === 'team_it' ||
                effectiveRoleView === 'pengajar') && (
                <SheetsSyncPanel
                  students={students}
                  piiMap={piiMap}
                  assessments={assessmentsWithRanks}
                  payments={payments}
                  registrations={registrations}
                  attendanceRecords={attendanceRecords}
                  syncConfig={syncConfig}
                  readOnly={false}
                  authMode={authMode === 'temp' ? 'temp' : 'google'}
                  workspaceConnected={workspaceConnected}
                  onSaveSyncConfig={handleSaveSyncConfig}
                  onPullRowsFromSheet={handlePullRowsFromSheet}
                  onRequestConfirm={setConfirmDialog}
                  onStatusToast={showToast}
                />
              )}

            {activeTab === 'calendar' && effectiveRoleView !== 'admin' && (
              <CalendarPanel
                roleView={effectiveRoleView}
                onRequestConfirm={setConfirmDialog}
                onStatusToast={showToast}
              />
            )}

            {activeTab === 'settings-bimbel' &&
              effectiveRoleView === 'team_it' && (
                <SiteSettingsPanel
                  siteConfig={siteConfig}
                  readOnly={false}
                  operationalCounts={{
                    students: students.length,
                    assessments: assessments.length,
                    payments: payments.length,
                    registrations: registrations.length,
                    attendanceRecords: attendanceRecords.length,
                  }}
                  onSaveSiteConfig={handleSaveSiteConfig}
                  onResetOperationalData={handleResetOperationalData}
                  onRequestConfirm={setConfirmDialog}
                  onStatusToast={showToast}
                />
              )}

            {activeTab === 'access' && effectiveRoleView === 'team_it' && (
              <AccessControlPanel
                currentUserUid={userAccount.uid}
                hasEnvTeamIt={tempHasTeamItAccount}
                users={usersList}
                invites={invitesList}
                tempAccounts={tempAccounts}
                students={students}
                piiMap={piiMap}
                registrations={registrations}
                siteConfig={siteConfig}
                readOnly={false}
                onCreateTempAccount={handleCreateTempAccount}
                onCreateTempStudentPair={handleCreateTempStudentPair}
                onGenerateAllStudentAccounts={handleGenerateAllStudentAccounts}
                onUpdateTempAccount={handleUpdateTempAccount}
                onDeleteTempAccount={handleDeleteTempAccount}
                onFetchTempAccountCredentials={async (branchId?: string) => {
                  const token = await getActiveBearerToken();
                  return fetchTempAccountsExport(token, branchId);
                }}
                onCreateInvite={handleCreateInvite}
                onUpdateUserRole={handleUpdateUserRole}
                onUpdateUserFinanceAccess={handleUpdateUserFinanceAccess}
                onUpdateUserDisplayName={handleUpdateUserDisplayName}
                onToggleUserStatus={handleToggleUserStatus}
                onStatusToast={showToast}
              />
            )}

            {activeTab === 'branch-permissions' &&
              effectiveRoleView === 'team_it' && (
                <BranchPermissionsPanel
                  tempAccounts={tempAccounts}
                  users={usersList}
                  students={students}
                  siteConfig={siteConfig}
                  onToggleTempAdminEditBiodata={async (
                    accountId,
                    canEditBiodata
                  ) => {
                    await handleUpdateTempAccount(accountId, {
                      canEditBiodata,
                    });
                  }}
                  onToggleUserAdminEditBiodata={
                    handleToggleUserAdminEditBiodata
                  }
                  onToggleTempAdminEditGrades={async (
                    accountId,
                    canEditGrades
                  ) => {
                    await handleUpdateTempAccount(accountId, {
                      canEditGrades,
                    });
                  }}
                  onToggleUserAdminEditGrades={handleToggleUserAdminEditGrades}
                  onToggleStudentSelfEdit={handleToggleStudentSelfEdit}
                  onRevokeAllStudentSelfEdit={handleRevokeAllStudentSelfEdit}
                  onStatusToast={showToast}
                />
              )}

            {activeTab === 'teamit-guide' && effectiveRoleView === 'team_it' && (
              <TeamItGuidePanel onStatusToast={showToast} />
            )}
          </div>
        </main>

        {/* Mobile Bottom Quick Bar (ensures Murid, Orang Tua & Staff always have visible navigation on mobile/tablet) */}
        <nav
          aria-label="Navigasi cepat mobile"
          className="lg:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-2 py-1.5 flex items-center justify-around gap-1 shrink-0"
        >
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
              activeTab === 'overview'
                ? 'text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>Beranda</span>
          </button>

          {effectiveRoleView !== 'bendahara' && (
            <>
              <button
                type="button"
                onClick={() => handleNavigate('student-profile')}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'student-profile'
                    ? 'text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <UserIcon className="w-4 h-4" />
                <span>Profil</span>
              </button>

              <button
                type="button"
                onClick={() => handleNavigate('rapot')}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'rapot'
                    ? 'text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <FileBarChart2 className="w-4 h-4" />
                <span>Rapot</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
          >
            <Menu className="w-4 h-4" />
            <span>Menu</span>
          </button>
        </nav>
      </div>

      {/* Confirmation Dialog for Mutating Workspace Actions */}
      <ConfirmModal
        state={confirmDialog}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
      />

      {/* Second-layer 6-Digit PIN Management Modal for Temp Accounts */}
      {pinModalOpen && authMode === 'temp' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/75 p-4">
          <form
            onSubmit={handleSaveOwnPinModal}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-[#0F4C81] dark:text-sky-400">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Ubah PIN Pengaman 6 Angka
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pengaman lapis ke-2 untuk akun {tempUsername || userAccount.displayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Tutup modal PIN"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Password atau PIN Saat Ini
                </label>
                <input
                  type="password"
                  value={pinModalCurrent}
                  onChange={(e) => setPinModalCurrent(e.target.value)}
                  placeholder="Masukkan password akun atau PIN 6 angka lama"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  PIN Baru (Tepat 6 Angka)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinModalNew}
                  onChange={(e) =>
                    setPinModalNew(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm font-mono tracking-[0.35em] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Konfirmasi PIN Baru
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinModalConfirm}
                  onChange={(e) =>
                    setPinModalConfirm(
                      e.target.value.replace(/\D/g, '').slice(0, 6)
                    )
                  }
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm font-mono tracking-[0.35em] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={pinModalSaving}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] disabled:opacity-60"
              >
                {pinModalSaving ? 'Menyimpan...' : 'Simpan PIN 6 Angka'}
              </button>
            </div>
          </form>
        </div>
      )}

      {authMode === 'temp' && userAccount.role !== 'team_it' && (
        <AccountCredentialsModal
          open={credentialsModalOpen}
          currentUsername={tempUsername.replace(/^@/, '')}
          displayName={userAccount.displayName}
          roleLabel={
            userAccount.role === 'murid'
              ? 'Peserta Didik'
              : userAccount.role === 'orang_tua'
              ? 'Orang Tua / Wali'
              : undefined
          }
          onClose={() => setCredentialsModalOpen(false)}
          onKeepCurrent={handleKeepOwnCredentials}
          onSave={handleSaveOwnCredentials}
        />
      )}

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
