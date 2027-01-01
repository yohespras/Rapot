import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  Copy,
  Check,
  Lock,
  Search,
  Pencil,
  UserX,
  UserCheck,
  Save,
  X,
  Clock,
  Sparkles,
  Trash2,
  RefreshCw,
  UserPlus,
  MessageCircle,
  Download,
  FileSpreadsheet,
  FileText,
  Building2,
  Eye,
  EyeOff,
  Table2,
  Globe,
  ExternalLink,
} from 'lucide-react';
import { FIREBASE_CONNECTION_INFO } from '../lib/firebase';
import {
  FinanceAccessLevel,
  RoleInvite,
  SiteConfigData,
  Student,
  StudentRegistration,
  StudentSensitivePii,
  TemporaryAccount,
  TemporaryAccountCredentialExport,
  UserAccount,
  UserRole,
} from '../types';
import { getStudentNid } from '../lib/nid';
import {
  generateCryptoTempPassword,
  generateEasyStudentPassword,
  sanitizeUsernameInput,
  suggestStudentPairUsernames,
} from '../lib/studentCredentials';
import {
  FINANCE_ACCESS_LABELS,
  getDefaultFinanceAccessForRole,
} from '../lib/financeAccess';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import {
  buildBranchFilterOptions,
  isCentralBranchId,
  PRIMARY_BRANCH_ID,
  resolveBranchSelection,
  resolveStudentBranch,
} from '../lib/branches';
import {
  exportTempCredentialsToExcel,
  exportTempCredentialsToPdf,
  resolveTempAccountBranch,
} from '../lib/credentialsExport';

interface AccessControlPanelProps {
  currentUserUid?: string;
  hasEnvTeamIt?: boolean;
  users: UserAccount[];
  invites: RoleInvite[];
  tempAccounts: TemporaryAccount[];
  students: Student[];
  piiMap: Record<string, StudentSensitivePii>;
  registrations?: StudentRegistration[];
  siteConfig?: SiteConfigData;
  onFetchTempAccountCredentials: (
    branchId?: string
  ) => Promise<TemporaryAccountCredentialExport[]>;
  onCreateTempAccount: (payload: {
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
  }) => Promise<TemporaryAccount>;
  onCreateTempStudentPair: (payload: {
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
  }) => Promise<{
    studentAccount: TemporaryAccount;
    parentAccount: TemporaryAccount;
  }>;
  onGenerateAllStudentAccounts?: () => Promise<{
    createdCount: number;
    normalizedCount: number;
    skippedCount: number;
    totalStudents: number;
  }>;
  onUpdateTempAccount: (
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
  ) => Promise<TemporaryAccount>;
  onDeleteTempAccount: (id: string) => Promise<void>;
  onCreateInvite: (
    role: Exclude<UserRole, 'team_it'>,
    label: string,
    linkedStudentIds: string[],
    financeAccess?: FinanceAccessLevel
  ) => Promise<RoleInvite>;
  onUpdateUserRole: (
    uid: string,
    role: UserRole,
    linkedStudentIds: string[]
  ) => Promise<void>;
  onUpdateUserFinanceAccess: (
    uid: string,
    financeAccess: FinanceAccessLevel
  ) => Promise<void>;
  onUpdateUserDisplayName: (uid: string, displayName: string) => Promise<void>;
  onToggleUserStatus: (
    uid: string,
    nextStatus: 'active' | 'disabled'
  ) => Promise<void>;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
  readOnly?: boolean;
}

type TempTargetRole = 'murid_ortu' | UserRole;
type InviteTargetRole = 'murid_ortu' | Exclude<UserRole, 'team_it'>;

interface IssuedCredentialBanner {
  title: string;
  expiresLabel: string;
  entries: Array<{
    roleLabel: string;
    displayName: string;
    username: string;
    password: string;
    whatsappPhone?: string;
    loginUrl: string;
  }>;
}

const ROLE_LABELS: Record<UserRole, string> = {
  team_it: 'Team IT (Kontrol Penuh)',
  admin: 'Admin (Lihat + Absen)',
  bendahara: 'Bendahara (Biaya)',
  pengajar: 'Pengajar',
  murid: 'Murid',
  orang_tua: 'Orang Tua',
};

function formatDurationLabel(durationHours: number | null): string {
  if (!durationHours || durationHours <= 0) return 'Tanpa Batas';
  if (durationHours === 24) return '24 Jam';
  if (durationHours === 72) return '3 Hari';
  if (durationHours === 24 * 7) return '7 Hari';
  if (durationHours === 24 * 30) return '30 Hari';
  return `${durationHours} Jam`;
}

function formatExpiryBadge(expiresAt: string | null): {
  label: string;
  expired: boolean;
} {
  if (!expiresAt) return { label: 'Tanpa Batas', expired: false };
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) return { label: 'Tanpa Batas', expired: false };
  const diff = ms - Date.now();
  if (diff <= 0) {
    return { label: 'Kedaluwarsa', expired: true };
  }
  const hours = Math.ceil(diff / (60 * 60 * 1000));
  if (hours < 24) return { label: `Sisa ${hours} jam`, expired: false };
  const days = Math.ceil(hours / 24);
  return { label: `Sisa ${days} hari`, expired: false };
}

export const AccessControlPanel: React.FC<AccessControlPanelProps> = ({
  currentUserUid,
  hasEnvTeamIt = false,
  users,
  invites,
  tempAccounts,
  students,
  piiMap,
  registrations = [],
  siteConfig,
  onFetchTempAccountCredentials,
  onCreateTempAccount,
  onCreateTempStudentPair,
  onGenerateAllStudentAccounts,
  onUpdateTempAccount,
  onDeleteTempAccount,
  onCreateInvite,
  onUpdateUserRole,
  onUpdateUserFinanceAccess,
  onUpdateUserDisplayName,
  onToggleUserStatus,
  onStatusToast,
  readOnly = false,
}) => {
  // --- 1. Temporary Account Creator State ---
  const firstStudent = students[0] || null;
  const initialPair = firstStudent
    ? suggestStudentPairUsernames(firstStudent, 0)
    : { studentUsername: 'siswa001', parentUsername: 'ortusiswa001' };

  const [tempRole, setTempRole] = useState<TempTargetRole>('murid_ortu');
  const [tempStudentId, setTempStudentId] = useState(firstStudent?.id || '');
  const [tempStaffBranchId, setTempStaffBranchId] = useState<string>(PRIMARY_BRANCH_ID);
  const [tempDisplayName, setTempDisplayName] = useState('');
  const [tempUsername, setTempUsername] = useState('');
  const [tempPassword, setTempPassword] = useState(() =>
    generateCryptoTempPassword(8)
  );
  const [tempPin, setTempPin] = useState('');
  const [tempStudentUser, setTempStudentUser] = useState(
    initialPair.studentUsername
  );
  const [tempStudentPass, setTempStudentPass] = useState(() =>
    generateEasyStudentPassword(firstStudent, 'murid', 0)
  );
  const [tempParentUser, setTempParentUser] = useState(
    initialPair.parentUsername
  );
  const [tempParentPass, setTempParentPass] = useState(() =>
    generateEasyStudentPassword(firstStudent, 'orang_tua', 0)
  );
  const [tempFinanceAccess, setTempFinanceAccess] =
    useState<FinanceAccessLevel>('none');
  const [tempCanEditBiodata, setTempCanEditBiodata] = useState(false);
  const [tempCanEditGrades, setTempCanEditGrades] = useState(false);
  const [tempDurationHours, setTempDurationHours] = useState<number>(0);
  const [tempManualWhatsapp, setTempManualWhatsapp] = useState('');
  const [creatingTemp, setCreatingTemp] = useState(false);
  const [issuedBanner, setIssuedBanner] =
    useState<IssuedCredentialBanner | null>(null);

  // --- 2. Temporary Accounts List Filter, Credential Table & Edit State ---
  const [tempSearch, setTempSearch] = useState('');
  const [tempBranchFilter, setTempBranchFilter] = useState<string>('ALL');
  const [credRoleFilter, setCredRoleFilter] = useState<
    'ALL' | 'murid' | 'orang_tua' | 'staff'
  >('ALL');
  const [credentialRows, setCredentialRows] = useState<
    TemporaryAccountCredentialExport[]
  >([]);
  const [loadingCredTable, setLoadingCredTable] = useState(false);
  const [bulkGenerating, setBulkGenerating] = useState(false);
  const [showCredPasswords, setShowCredPasswords] = useState(true);
  const [copiedRowKey, setCopiedRowKey] = useState<string | null>(null);
  const [exportingCreds, setExportingCreds] = useState<string | null>(null);
  const [busyTempId, setBusyTempId] = useState<string | null>(null);
  const [resetPassTarget, setResetPassTarget] = useState<TemporaryAccount | null>(
    null
  );
  const [resetPassValue, setResetPassValue] = useState('');
  const [resetPinValue, setResetPinValue] = useState('');
  const [editingTempId, setEditingTempId] = useState<string | null>(null);
  const [editTempDisplayName, setEditTempDisplayName] = useState('');

  const hasTempTeamIt = useMemo(
    () =>
      tempAccounts.some((acc) => acc.role === 'team_it') ||
      Boolean(hasEnvTeamIt),
    [tempAccounts, hasEnvTeamIt]
  );

  const hasFirebaseTeamIt = useMemo(
    () => users.some((u) => u.role === 'team_it'),
    [users]
  );

  useEffect(() => {
    if (hasTempTeamIt && tempRole === 'team_it') {
      setTempRole('admin');
      setTempFinanceAccess('none');
    }
  }, [hasTempTeamIt, tempRole]);

  // --- 3. Google Invites & Users State ---
  const [inviteRole, setInviteRole] = useState<InviteTargetRole>('murid_ortu');
  const [inviteFinanceAccess, setInviteFinanceAccess] =
    useState<FinanceAccessLevel>('none');
  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteStudentId, setInviteStudentId] = useState(students[0]?.id || '');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const [editingUserUid, setEditingUserUid] = useState<string | null>(null);
  const [editUserDisplayName, setEditUserDisplayName] = useState('');
  const [busyUserUid, setBusyUserUid] = useState<string | null>(null);

  const studentNameMap = useMemo(
    () => new Map(students.map((s) => [s.id, s.name])),
    [students]
  );

  const studentByIdMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );

  const branchOptions = useMemo(() => {
    const discovered = [
      ...students.map((s) => ({ branchId: s.branchId, branchName: s.branchName })),
      ...tempAccounts.map((a) => ({ branchId: a.branchId, branchName: a.branchName })),
    ];
    return buildBranchFilterOptions(siteConfig, discovered);
  }, [siteConfig, students, tempAccounts]);

  const tempBranchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    tempAccounts.forEach((acc) => {
      const resolved = resolveTempAccountBranch(acc, studentByIdMap, siteConfig);
      counts.set(resolved.branchId, (counts.get(resolved.branchId) || 0) + 1);
    });
    return counts;
  }, [tempAccounts, studentByIdMap, siteConfig]);

  const studentContactMap = useMemo(() => {
    const map = new Map<string, { studentPhone: string; parentPhone: string }>();
    const regByStudentId = new Map<string, StudentRegistration>();
    const regByNid = new Map<string, StudentRegistration>();
    for (const r of registrations) {
      if (r.linkedStudentId) regByStudentId.set(r.linkedStudentId, r);
      if (r.nid) regByNid.set(r.nid, r);
    }
    for (const s of students) {
      const reg = regByStudentId.get(s.id) || (s.nid ? regByNid.get(s.nid) : undefined);
      const pii = piiMap[s.id];
      const studentPhone = reg?.phone?.trim() || pii?.parentPhone?.trim() || '';
      const parentPhone = pii?.parentPhone?.trim() || reg?.parentPhone?.trim() || '';
      map.set(s.id, { studentPhone, parentPhone });
    }
    return map;
  }, [students, piiMap, registrations]);

  const loadCredentialTable = useCallback(async () => {
    if (readOnly) {
      setCredentialRows([]);
      return;
    }
    setLoadingCredTable(true);
    try {
      const rows = await onFetchTempAccountCredentials();
      setCredentialRows(rows);
    } catch {
      // Fallback gracefully to tempAccounts metadata
    } finally {
      setLoadingCredTable(false);
    }
  }, [onFetchTempAccountCredentials, readOnly]);

  useEffect(() => {
    void loadCredentialTable();
  }, [loadCredentialTable, tempAccounts]);

  const credentialByIdMap = useMemo(
    () => new Map(credentialRows.map((c) => [c.id, c])),
    [credentialRows]
  );

  const filteredTempAccounts = useMemo(() => {
    const q = tempSearch.trim().toLowerCase();
    return tempAccounts.filter((acc) => {
      const resolvedBranch = resolveTempAccountBranch(
        acc,
        studentByIdMap,
        siteConfig
      );
      if (
        tempBranchFilter !== 'ALL' &&
        resolvedBranch.branchId !== tempBranchFilter
      ) {
        return false;
      }
      if (!q) return true;
      const stuName =
        acc.linkedStudentIds[0] && studentNameMap.get(acc.linkedStudentIds[0]);
      return (
        acc.username.toLowerCase().includes(q) ||
        acc.displayName.toLowerCase().includes(q) ||
        ROLE_LABELS[acc.role].toLowerCase().includes(q) ||
        resolvedBranch.branchName.toLowerCase().includes(q) ||
        (stuName ? stuName.toLowerCase().includes(q) : false)
      );
    });
  }, [tempAccounts, tempSearch, tempBranchFilter, studentNameMap, studentByIdMap, siteConfig]);

  const credentialTableEntries = useMemo(() => {
    return filteredTempAccounts
      .filter((acc) => {
        if (credRoleFilter === 'murid') return acc.role === 'murid';
        if (credRoleFilter === 'orang_tua') return acc.role === 'orang_tua';
        if (credRoleFilter === 'staff') {
          return acc.role !== 'murid' && acc.role !== 'orang_tua';
        }
        return true;
      })
      .map((acc) => {
        const exp = credentialByIdMap.get(acc.id);
        const branch = resolveTempAccountBranch(acc, studentByIdMap, siteConfig);
        const linkedStuId = acc.linkedStudentIds[0] || '';
        const linkedStu = linkedStuId ? studentByIdMap.get(linkedStuId) : undefined;
        const contact = linkedStuId ? studentContactMap.get(linkedStuId) : undefined;
        const whatsappPhone =
          acc.role === 'orang_tua'
            ? contact?.parentPhone || contact?.studentPhone || ''
            : acc.role === 'murid'
            ? contact?.studentPhone || contact?.parentPhone || ''
            : '';
        return {
          account: acc,
          branchName: branch.branchName,
          linkedStudentName: linkedStu?.name || '',
          linkedStudentNid: linkedStu ? getStudentNid(linkedStu) : '',
          password: exp?.hasStoredPassword && exp.password ? exp.password : '',
          hasStoredPassword: Boolean(exp?.hasStoredPassword && exp.password),
          whatsappPhone,
        };
      });
  }, [
    filteredTempAccounts,
    credRoleFilter,
    credentialByIdMap,
    studentByIdMap,
    siteConfig,
    studentContactMap,
  ]);

  const handleSelectTempStudent = (studentId: string) => {
    setTempStudentId(studentId);
    const idx = students.findIndex((s) => s.id === studentId);
    const stu = idx >= 0 ? students[idx] : null;
    if (stu) {
      const pair = suggestStudentPairUsernames(stu, idx);
      const easyStudentPass = generateEasyStudentPassword(stu, 'murid', idx);
      const easyParentPass = generateEasyStudentPassword(stu, 'orang_tua', idx);
      setTempStudentUser(pair.studentUsername);
      setTempParentUser(pair.parentUsername);
      setTempStudentPass(easyStudentPass);
      setTempParentPass(easyParentPass);
      if (tempRole === 'murid') {
        setTempUsername(pair.studentUsername);
        setTempDisplayName(stu.name);
        setTempPassword(easyStudentPass);
      } else if (tempRole === 'orang_tua') {
        setTempUsername(pair.parentUsername);
        setTempDisplayName(`Wali ${stu.name}`);
        setTempPassword(easyParentPass);
      }
    }
  };

  const handleTempRoleChange = (nextRole: TempTargetRole) => {
    if (nextRole === 'team_it' && hasTempTeamIt) {
      onStatusToast(
        'Akun Team IT hanya dapat dibuat 1 kali. Gunakan Reset Password / PIN pada akun Team IT yang sudah ada.',
        'error'
      );
      return;
    }
    setTempRole(nextRole);
    if (nextRole !== 'admin') {
      setTempCanEditBiodata(false);
      setTempCanEditGrades(false);
    }
    if (nextRole === 'team_it' || nextRole === 'bendahara') {
      setTempFinanceAccess('manage');
    } else {
      setTempFinanceAccess('none');
    }
    if (nextRole !== 'team_it') {
      setTempPin('');
    }

    const idx = students.findIndex((s) => s.id === tempStudentId);
    const stu = idx >= 0 ? students[idx] : students[0];
    if (stu) {
      const pair = suggestStudentPairUsernames(stu, Math.max(0, idx));
      if (nextRole === 'murid') {
        setTempUsername(pair.studentUsername);
        setTempDisplayName(stu.name);
        setTempPassword(generateEasyStudentPassword(stu, 'murid', Math.max(0, idx)));
      } else if (nextRole === 'orang_tua') {
        setTempUsername(pair.parentUsername);
        setTempDisplayName(`Wali ${stu.name}`);
        setTempPassword(generateEasyStudentPassword(stu, 'orang_tua', Math.max(0, idx)));
      } else if (nextRole !== 'murid_ortu') {
        setTempDisplayName('');
        setTempUsername('');
        setTempPassword(generateCryptoTempPassword(8));
      }
    }
  };

  const handleCreateTempSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;

    if (tempRole === 'team_it' && hasTempTeamIt) {
      onStatusToast(
        'Akun Team IT hanya dapat dibuat 1 kali. Silakan ubah password atau PIN akun Team IT yang sudah ada.',
        'error'
      );
      return;
    }

    const cleanPin = tempRole === 'team_it' ? tempPin.trim() : '';
    if (tempRole === 'team_it' && cleanPin && !/^\d{6}$/.test(cleanPin)) {
      onStatusToast(
        'PIN keamanan Team IT harus berupa tepat 6 angka (0–9) atau kosongkan jika diatur saat login pertama.',
        'error'
      );
      return;
    }

    const duration = tempDurationHours === 0 ? null : tempDurationHours;
    setCreatingTemp(true);
    try {
      if (tempRole === 'murid_ortu') {
        const stu = students.find((s) => s.id === tempStudentId);
        if (!stu) {
          onStatusToast('Pilih siswa terlebih dahulu.', 'error');
          return;
        }
        const sUser = sanitizeUsernameInput(tempStudentUser);
        const pUser = sanitizeUsernameInput(tempParentUser);
        const sPass = tempStudentPass.trim();
        const pPass = tempParentPass.trim();

        const stuBranch = resolveStudentBranch(stu, siteConfig);
        const res = await onCreateTempStudentPair({
          studentId: stu.id,
          studentName: stu.name,
          studentUsername: sUser,
          studentPassword: sPass,
          parentUsername: pUser,
          parentPassword: pPass,
          financeAccess: 'none',
          branchId: stuBranch.branchId,
          branchName: stuBranch.branchName,
          durationHours: duration,
        });

        const contact = studentContactMap.get(stu.id);
        setIssuedBanner({
          title: `Paket Akun Murid & Orang Tua (${stu.name})`,
          expiresLabel: formatDurationLabel(duration),
          entries: [
            {
              roleLabel: 'Akun Murid',
              displayName: stu.name,
              username: res.studentAccount.username,
              password: sPass || '(tidak diubah)',
              whatsappPhone: contact?.studentPhone || '',
              loginUrl: participantLoginUrl,
            },
            {
              roleLabel: 'Akun Orang Tua',
              displayName: `Wali ${stu.name}`,
              username: res.parentAccount.username,
              password: pPass || '(tidak diubah)',
              whatsappPhone: contact?.parentPhone || contact?.studentPhone || '',
              loginUrl: participantLoginUrl,
            },
          ],
        });
        const nextIdx = students.findIndex((s) => s.id === stu.id);
        setTempStudentPass(
          generateEasyStudentPassword(stu, 'murid', Math.max(0, nextIdx))
        );
        setTempParentPass(
          generateEasyStudentPassword(stu, 'orang_tua', Math.max(0, nextIdx))
        );
      } else {
        const cleanUser = sanitizeUsernameInput(tempUsername);
        const cleanPass = tempPassword.trim();
        const linked =
          tempRole === 'murid' || tempRole === 'orang_tua'
            ? tempStudentId
              ? [tempStudentId]
              : []
            : [];
        const resolvedName =
          tempDisplayName.trim() ||
          (linked[0]
            ? `${tempRole === 'orang_tua' ? 'Wali ' : ''}${
                studentNameMap.get(linked[0]) || cleanUser
              }`
            : cleanUser);

        const resolvedBranch =
          linked[0] && studentByIdMap.get(linked[0])
            ? resolveStudentBranch(studentByIdMap.get(linked[0]), siteConfig)
            : resolveBranchSelection(siteConfig, tempStaffBranchId);

        const created = await onCreateTempAccount({
          username: cleanUser,
          password: cleanPass,
          ...(cleanPin ? { pin: cleanPin } : {}),
          displayName: resolvedName,
          role: tempRole,
          financeAccess:
            tempRole === 'team_it'
              ? 'manage'
              : tempRole === 'admin'
              ? isCentralBranchId(resolvedBranch.branchId)
                ? 'manage'
                : 'none'
              : tempRole === 'murid' || tempRole === 'orang_tua'
              ? 'none'
              : tempFinanceAccess,
          linkedStudentIds: linked,
          branchId: resolvedBranch.branchId,
          branchName: resolvedBranch.branchName,
          ...(tempRole === 'admin'
            ? {
                canEditBiodata: tempCanEditBiodata,
                canEditGrades: tempCanEditGrades,
              }
            : {}),
          durationHours: duration,
        });

        const contact = linked[0] ? studentContactMap.get(linked[0]) : undefined;
        const resolvedWa =
          tempManualWhatsapp.trim() ||
          (created.role === 'orang_tua'
            ? contact?.parentPhone || contact?.studentPhone || ''
            : created.role === 'murid'
            ? contact?.studentPhone || contact?.parentPhone || ''
            : '');
        const targetUrl =
          created.role === 'team_it' ? teamItLoginUrl : participantLoginUrl;

        setIssuedBanner({
          title: `Akun ${ROLE_LABELS[created.role]} (${created.displayName})`,
          expiresLabel: formatDurationLabel(duration),
          entries: [
            {
              roleLabel: ROLE_LABELS[created.role],
              displayName: created.displayName,
              username: created.username,
              password: cleanPass,
              whatsappPhone: resolvedWa,
              loginUrl: targetUrl,
            },
          ],
        });
        setTempUsername('');
        setTempDisplayName('');
        setTempManualWhatsapp('');
        setTempPin('');
        setTempCanEditBiodata(false);
        setTempCanEditGrades(false);
        setTempPassword(generateCryptoTempPassword(8));
      }
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? err.message
          : 'Gagal membuat username & password.',
        'error'
      );
    } finally {
      setCreatingTemp(false);
    }
  };

  const openResetPasswordModal = (acc: TemporaryAccount) => {
    setResetPassTarget(acc);
    setResetPassValue('');
    setResetPinValue('');
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPassTarget) return;
    const cleanPass = resetPassValue.trim();
    const cleanPin = resetPinValue.trim();
    if (!cleanPass && !cleanPin) {
      onStatusToast(
        'Isi password baru (min. 6 karakter) dan/atau PIN baru 6 angka.',
        'error'
      );
      return;
    }
    if (cleanPass && cleanPass.length < 6) {
      onStatusToast('Password minimal 6 karakter.', 'error');
      return;
    }
    if (cleanPin && !/^\d{6}$/.test(cleanPin)) {
      onStatusToast('PIN keamanan harus berupa tepat 6 angka (0–9).', 'error');
      return;
    }
    setBusyTempId(resetPassTarget.id);
    try {
      const updated = await onUpdateTempAccount(resetPassTarget.id, {
        ...(cleanPass ? { password: cleanPass } : {}),
        ...(cleanPin ? { pin: cleanPin } : {}),
        status: 'active',
      });
      if (cleanPass) {
        const linkedStuId = updated.linkedStudentIds[0];
        const contact = linkedStuId ? studentContactMap.get(linkedStuId) : undefined;
        const resolvedWa =
          updated.role === 'orang_tua'
            ? contact?.parentPhone || contact?.studentPhone || ''
            : updated.role === 'murid'
            ? contact?.studentPhone || contact?.parentPhone || ''
            : '';
        const targetUrl =
          updated.role === 'team_it' ? teamItLoginUrl : participantLoginUrl;
        setIssuedBanner({
          title: cleanPin
            ? `Password & PIN Baru Diterbitkan (${updated.displayName})`
            : `Password Baru Diterbitkan (${updated.displayName})`,
          expiresLabel: formatExpiryBadge(updated.expiresAt).label,
          entries: [
            {
              roleLabel: ROLE_LABELS[updated.role],
              displayName: updated.displayName,
              username: updated.username,
              password: cleanPass,
              whatsappPhone: resolvedWa,
              loginUrl: targetUrl,
            },
          ],
        });
      } else {
        onStatusToast(
          `PIN 6 angka untuk @${updated.username} berhasil diperbarui.`,
          'success'
        );
      }
      setResetPassTarget(null);
      setResetPassValue('');
      setResetPinValue('');
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? err.message
          : 'Gagal memperbarui password / PIN.',
        'error'
      );
    } finally {
      setBusyTempId(null);
    }
  };

  const handleExtendTempAccount = async (
    acc: TemporaryAccount,
    hours: number | null
  ) => {
    setBusyTempId(acc.id);
    try {
      await onUpdateTempAccount(acc.id, {
        durationHours: hours,
        status: 'active',
      });
      onStatusToast(
        `Masa berlaku akun ${acc.username} diperbarui (${formatDurationLabel(
          hours
        )}).`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperpanjang akun.',
        'error'
      );
    } finally {
      setBusyTempId(null);
    }
  };

  const handleToggleTempStatus = async (acc: TemporaryAccount) => {
    const nextStatus = acc.status === 'disabled' ? 'active' : 'disabled';
    setBusyTempId(acc.id);
    try {
      await onUpdateTempAccount(acc.id, { status: nextStatus });
      onStatusToast(
        `Akun ${acc.username} ${
          nextStatus === 'active' ? 'diaktifkan' : 'dinonaktifkan'
        }.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal mengubah status akun.',
        'error'
      );
    } finally {
      setBusyTempId(null);
    }
  };

  const handleDeleteTemp = async (acc: TemporaryAccount) => {
    setBusyTempId(acc.id);
    try {
      await onDeleteTempAccount(acc.id);
      onStatusToast(`Akun ${acc.username} dihapus.`, 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal menghapus akun.',
        'error'
      );
    } finally {
      setBusyTempId(null);
    }
  };

  const handleSaveTempName = async (acc: TemporaryAccount) => {
    const clean = editTempDisplayName.trim();
    if (!clean) {
      onStatusToast('Nama akun tidak boleh kosong.', 'error');
      return;
    }
    setBusyTempId(acc.id);
    try {
      await onUpdateTempAccount(acc.id, { displayName: clean.slice(0, 120) });
      setEditingTempId(null);
      onStatusToast('Nama akun diperbarui.', 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui nama.',
        'error'
      );
    } finally {
      setBusyTempId(null);
    }
  };

  const handleGenerateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const targetStudent = students.find((s) => s.id === inviteStudentId);
      const baseLabel =
        inviteLabel.trim() ||
        (targetStudent ? targetStudent.name : `Akses ${inviteRole.toUpperCase()}`);

      if (inviteRole === 'murid_ortu') {
        const linked = inviteStudentId ? [inviteStudentId] : [];
        const muridInvite = await onCreateInvite(
          'murid',
          `Murid · ${baseLabel}`,
          linked,
          inviteFinanceAccess
        );
        const ortuInvite = await onCreateInvite(
          'orang_tua',
          `Orang Tua · ${baseLabel}`,
          linked,
          inviteFinanceAccess
        );
        setInviteLabel('');
        onStatusToast(
          `Kode 1 paket berhasil dibuat: Murid (${muridInvite.code}) & Ortu (${ortuInvite.code}).`,
          'success'
        );
      } else {
        const linked =
          inviteRole === 'pengajar' ||
          inviteRole === 'bendahara' ||
          inviteRole === 'admin'
            ? []
            : inviteStudentId
            ? [inviteStudentId]
            : [];
        const created = await onCreateInvite(
          inviteRole,
          baseLabel,
          linked,
          inviteFinanceAccess
        );
        setInviteLabel('');
        onStatusToast(
          `Kode undangan ${created.code} berhasil dibuat.`,
          'success'
        );
      }
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal membuat kode undangan.',
        'error'
      );
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleSaveUserDisplayName = async (uid: string) => {
    const trimmed = editUserDisplayName.trim();
    if (!trimmed) {
      onStatusToast('Nama pengguna tidak boleh kosong.', 'error');
      return;
    }
    setBusyUserUid(uid);
    try {
      await onUpdateUserDisplayName(uid, trimmed.slice(0, 120));
      setEditingUserUid(null);
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui nama pengguna.',
        'error'
      );
    } finally {
      setBusyUserUid(null);
    }
  };

  const handleToggleAccountStatus = async (u: UserAccount) => {
    const nextStatus = u.status === 'disabled' ? 'active' : 'disabled';
    setBusyUserUid(u.uid);
    try {
      await onToggleUserStatus(u.uid, nextStatus);
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal mengubah status user.',
        'error'
      );
    } finally {
      setBusyUserUid(null);
    }
  };

  const copyText = async (text: string, rowKey?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
      if (rowKey) {
        setCopiedRowKey(rowKey);
        setTimeout(() => {
          setCopiedRowKey((prev) => (prev === rowKey ? null : prev));
        }, 1600);
      }
      setTimeout(() => setCopiedText(null), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const participantLoginUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?akses=peserta`
      : '/?akses=peserta';

  const teamItLoginUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?akses=teamit`
      : '/?akses=teamit';

  const formatBannerCopyText = (banner: IssuedCredentialBanner): string => {
    const primaryUrl = banner.entries[0]?.loginUrl || participantLoginUrl;
    const lines = [
      `Rapot Bintang Cendikia - ${banner.title}`,
      `Link Login: ${primaryUrl}`,
      `Masa Berlaku: ${banner.expiresLabel}`,
      ...banner.entries.map(
        (e) => `${e.roleLabel} -> Username: ${e.username} | Password: ${e.password}`
      ),
    ];
    return lines.join('\n');
  };

  const buildEntryWhatsappUrl = (
    entry: IssuedCredentialBanner['entries'][number],
    expiresLabel: string
  ): string | null => {
    const message = [
      `Halo ${entry.displayName}, berikut informasi akun Portal Rapot Bintang Cendikia (${entry.roleLabel}):`,
      `Link Login: ${entry.loginUrl}`,
      `Username: ${entry.username}`,
      `Password: ${entry.password}`,
      `Masa Berlaku: ${expiresLabel}`,
      '',
      'Mohon simpan pesan ini dan segera login melalui link di atas. Terima kasih.',
    ].join('\n');
    return buildWhatsAppUrl(entry.whatsappPhone, message);
  };

  const updateIssuedEntryPhone = (username: string, nextPhone: string) => {
    setIssuedBanner((prev) =>
      prev
        ? {
            ...prev,
            entries: prev.entries.map((item) =>
              item.username === username
                ? { ...item, whatsappPhone: nextPhone }
                : item
            ),
          }
        : null
    );
  };

  const handleExportCredentials = async (
    format: 'excel' | 'pdf',
    branchScope: string
  ) => {
    if (readOnly) return;
    const jobKey = `${format}:${branchScope}`;
    setExportingCreds(jobKey);
    try {
      const exportRows = await onFetchTempAccountCredentials();
      const count =
        format === 'excel'
          ? exportTempCredentialsToExcel({
              accounts: exportRows,
              students,
              siteConfig,
              branchFilter: branchScope,
              portalLoginUrl: participantLoginUrl,
            })
          : await exportTempCredentialsToPdf({
              accounts: exportRows,
              students,
              siteConfig,
              branchFilter: branchScope,
              portalLoginUrl: participantLoginUrl,
              teamItLoginUrl,
            });
      const scopeDesc =
        branchScope === 'ALL'
          ? 'Keseluruhan (Semua Cabang)'
          : resolveBranchSelection(siteConfig, branchScope).branchName;
      onStatusToast(
        `${count} akun (${scopeDesc}) berhasil diunduh ke ${
          format === 'excel' ? 'Excel' : 'PDF'
        }.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? err.message
          : 'Gagal mengunduh daftar username & password.',
        'error'
      );
    } finally {
      setExportingCreds(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Akun Login, Hak Akses Peran &amp; Biaya
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Terbitkan username &amp; password dengan masa berlaku tanpa batas
          untuk Team IT, Admin (Lihat + Absen), Bendahara, Pengajar, Murid, dan
          Orang Tua, serta salin kredensial dari tabel siap salin.
        </p>
      </div>

      {/* Dedicated Team IT & Participant Login Link Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {!readOnly && (
          <div className="bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-teal-800 dark:text-teal-300">
                Link Khusus Login Team IT
              </p>
              <p className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate mt-1">
                {teamItLoginUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText(teamItLoginUrl)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedText === teamItLoginUrl ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Link Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Link Team IT</span>
                </>
              )}
            </button>
          </div>
        )}

        <div className="bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#0F4C81] dark:text-sky-300">
              Link Khusus Login Peserta (Tanpa Akses Buat Akun Team IT)
            </p>
            <p className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate mt-1">
              {participantLoginUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyText(participantLoginUrl)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
          >
            {copiedText === participantLoginUrl ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Link Disalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Link Peserta</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Firebase Connected Domains & Copy Helper Card */}
      {(() => {
        const currentHostname =
          typeof window !== 'undefined' ? window.location.hostname : '';
        const currentOrigin =
          typeof window !== 'undefined' ? window.location.origin : '';
        const derivedDevHost = currentHostname.startsWith('ais-pre-')
          ? currentHostname.replace(/^ais-pre-/, 'ais-dev-')
          : currentHostname.startsWith('ais-dev-')
          ? currentHostname
          : 'ais-dev-bhyl7ckj3v4rm4j4s3jhu5-1016724764385.asia-southeast1.run.app';
        const derivedPreHost = currentHostname.startsWith('ais-dev-')
          ? currentHostname.replace(/^ais-dev-/, 'ais-pre-')
          : currentHostname.startsWith('ais-pre-')
          ? currentHostname
          : 'ais-pre-bhyl7ckj3v4rm4j4s3jhu5-1016724764385.asia-southeast1.run.app';

        const domainRows: Array<{
          key: string;
          label: string;
          value: string;
          badge?: string;
        }> = [];
        const seenValues = new Set<string>();
        const pushRow = (
          key: string,
          label: string,
          value: string,
          badge?: string
        ) => {
          const trimmed = value.trim();
          if (!trimmed || seenValues.has(trimmed)) return;
          seenValues.add(trimmed);
          domainRows.push({ key, label, value: trimmed, badge });
        };

        if (currentHostname) {
          pushRow(
            'dom-current',
            'Domain Aktif Browser Saat Ini',
            currentHostname,
            'Aktif'
          );
        }
        pushRow(
          'dom-dev',
          'Domain Dev AI Studio',
          derivedDevHost,
          currentHostname === derivedDevHost ? 'Aktif' : undefined
        );
        pushRow(
          'dom-pre',
          'Domain Shared Preview',
          derivedPreHost,
          currentHostname === derivedPreHost ? 'Aktif' : undefined
        );
        pushRow(
          'dom-auth',
          'Firebase Auth Domain (authDomain)',
          FIREBASE_CONNECTION_INFO.authDomain
        );

        const allDomainsText = domainRows
          .filter((d) => d.key !== 'dom-auth')
          .map((d) => d.value)
          .join('\n');
        const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${FIREBASE_CONNECTION_INFO.projectId}/authentication/settings`;

        return (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-base">
                  <Globe className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                  <h2>Domain Terhubung ke Firebase &amp; Google Sign-In</h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Salin domain di bawah ini dan pastikan sudah terdaftar di{' '}
                  <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>{' '}
                  agar login Google &amp; sinkronisasi Google Sheets berjalan tanpa error{' '}
                  <span className="font-mono">auth/unauthorized-domain</span>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyText(allDomainsText, 'dom-copy-all')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors whitespace-nowrap"
                >
                  {copiedRowKey === 'dom-copy-all' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>Semua Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Semua Domain</span>
                    </>
                  )}
                </button>
                <a
                  href={firebaseAuthSettingsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka Firebase Console</span>
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {domainRows.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {item.label}
                      </p>
                      {item.badge && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-mono text-[#0F4C81] dark:text-sky-300 truncate mt-0.5 select-all">
                      {item.value}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(item.value, item.key)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedRowKey === item.key ? (
                      <>
                        <Check className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                        <span>Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Salin Domain</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Project ID:{' '}
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        FIREBASE_CONNECTION_INFO.projectId,
                        'dom-project-id'
                      )
                    }
                    className="font-mono font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0F4C81] dark:hover:text-sky-400 underline-offset-2 hover:underline"
                    title="Klik untuk menyalin Project ID"
                  >
                    {FIREBASE_CONNECTION_INFO.projectId}
                    {copiedRowKey === 'dom-project-id' ? ' (Disalin)' : ''}
                  </button>
                </span>
                {currentOrigin && (
                  <span>
                    URL Lengkap:{' '}
                    <button
                      type="button"
                      onClick={() => void copyText(currentOrigin, 'dom-origin')}
                      className="font-mono text-slate-700 dark:text-slate-200 hover:text-[#0F4C81] dark:hover:text-sky-400 underline-offset-2 hover:underline"
                      title="Klik untuk menyalin URL lengkap"
                    >
                      {currentOrigin}
                      {copiedRowKey === 'dom-origin' ? ' (Disalin)' : ''}
                    </button>
                  </span>
                )}
              </div>
              <span className="font-mono">
                DB: {FIREBASE_CONNECTION_INFO.firestoreDatabaseId}
              </span>
            </div>
          </div>
        );
      })()}

      {readOnly && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          Mode Lihat Saja (Admin): Anda dapat melihat daftar akun,
          peran, dan kode undangan. Penerbitan username/password,
          reset password, pengubahan peran, serta penonaktifan akun hanya dapat
          dikontrol oleh Team IT.
        </div>
      )}

      {/* One-time credential reveal banner */}
      {issuedBanner && (
        <div className="bg-teal-50 dark:bg-teal-950/40 border border-teal-300 dark:border-teal-800 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-teal-900 dark:text-teal-200">
                {issuedBanner.title}
              </p>
              <p className="text-xs text-teal-800 dark:text-teal-300 mt-0.5">
                Kirim langsung melalui nomor WhatsApp atau salin sekarang —
                password dienkripsi satu arah (Scrypt) di server dan tidak
                ditampilkan ulang. Masa berlaku:{' '}
                <strong>{issuedBanner.expiresLabel}</strong>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void copyText(formatBannerCopyText(issuedBanner))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-colors"
              >
                {copiedText === formatBannerCopyText(issuedBanner) ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Semua</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setIssuedBanner(null)}
                className="p-1.5 text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900 rounded-lg"
                aria-label="Tutup ringkasan kredensial"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {issuedBanner.entries.map((item) => {
              const waUrl = buildEntryWhatsappUrl(item, issuedBanner.expiresLabel);
              return (
                <div
                  key={item.username}
                  className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-lg p-3.5 space-y-2.5"
                >
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                      {item.roleLabel}
                    </p>
                    <p className="text-xs font-mono text-slate-700 dark:text-slate-200 mt-1">
                      Username: <strong>{item.username}</strong>
                    </p>
                    <p className="text-xs font-mono text-slate-700 dark:text-slate-200 mt-0.5">
                      Password: <strong>{item.password}</strong>
                    </p>
                  </div>

                  <div className="pt-2 border-t border-teal-100 dark:border-teal-900/70 space-y-2">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      No. WhatsApp Tujuan
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="tel"
                        value={item.whatsappPhone || ''}
                        onChange={(e) =>
                          updateIssuedEntryPhone(item.username, e.target.value)
                        }
                        placeholder="08xxxxxxxxxx"
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                      />
                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Kirim WhatsApp</span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center justify-center px-2.5 py-1.5 text-[11px] text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 rounded-md whitespace-nowrap">
                          Isi No. WA dulu
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create & Manage Temporary Accounts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Form: Buat Username & Password */}
        <form
          onSubmit={handleCreateTempSubmit}
          className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-base">
            <UserPlus className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <h2>Buat Username &amp; Password</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Gunakan paket <strong>Murid &amp; Orang Tua</strong> untuk menerbitkan
            akun siswa dan wali dalam 1 langkah, atau pilih peran staf
            (Team IT, Admin, Pengajar, Bendahara).
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Peran Akun
              </label>
              <select
                value={tempRole}
                disabled={readOnly}
                onChange={(e) =>
                  handleTempRoleChange(e.target.value as TempTargetRole)
                }
                className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
              >
                <option value="murid_ortu">
                  Murid &amp; Ortu (1 Paket)
                </option>
                <option value="murid">Murid Saja</option>
                <option value="orang_tua">Orang Tua Saja</option>
                <option value="pengajar">Pengajar / Pembina</option>
                <option value="admin">Admin (Pusat / Cabang)</option>
                <option value="bendahara">Bendahara (Biaya)</option>
                <option value="team_it" disabled={hasTempTeamIt}>
                  Team IT (Kontrol Penuh)
                  {hasTempTeamIt ? ' — Maks. 1x (Sudah Ada)' : ''}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Masa Berlaku
              </label>
              <select
                value={0}
                disabled={readOnly}
                onChange={() => setTempDurationHours(0)}
                className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
              >
                <option value={0}>Tanpa Batas (Semua Akun)</option>
              </select>
            </div>
          </div>

          {hasTempTeamIt && (
            <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
              Akun <strong>Team IT</strong> dibatasi hanya dibuat <strong>1 kali</strong>. Untuk mengganti sandi atau PIN 6 angka, gunakan tombol <strong>Reset Password / PIN</strong> pada akun Team IT yang sudah ada.
            </p>
          )}

          {(tempRole === 'murid_ortu' ||
            tempRole === 'murid' ||
            tempRole === 'orang_tua') && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Tautkan ke Peserta Didik
              </label>
              <select
                value={tempStudentId}
                disabled={readOnly}
                onChange={(e) => handleSelectTempStudent(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (NID: {getStudentNid(s)})
                  </option>
                ))}
              </select>
              {(() => {
                const contact = tempStudentId
                  ? studentContactMap.get(tempStudentId)
                  : undefined;
                if (!contact?.studentPhone && !contact?.parentPhone) return null;
                return (
                  <p className="text-[11px] text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                    <MessageCircle className="w-3 h-3 shrink-0" />
                    <span>
                      WA Terdaftar — Murid:{' '}
                      <strong className="font-mono">
                        {contact.studentPhone || '-'}
                      </strong>{' '}
                      · Ortu:{' '}
                      <strong className="font-mono">
                        {contact.parentPhone || '-'}
                      </strong>
                    </span>
                  </p>
                );
              })()}
            </div>
          )}

          {tempRole === 'murid_ortu' ? (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#0F4C81] dark:text-sky-400">
                  Akun Murid
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={tempStudentUser}
                    disabled={readOnly}
                    onChange={(e) =>
                      setTempStudentUser(sanitizeUsernameInput(e.target.value))
                    }
                    placeholder="Username murid"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    required
                  />
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={tempStudentPass}
                      disabled={readOnly}
                      onChange={(e) => setTempStudentPass(e.target.value)}
                      placeholder="Password murid"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                      required
                    />
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => {
                        const idx = students.findIndex((s) => s.id === tempStudentId);
                        const stu = idx >= 0 ? students[idx] : null;
                        setTempStudentPass(
                          generateEasyStudentPassword(stu, 'murid', Math.max(0, idx))
                        );
                      }}
                      className="px-2 py-1 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-[#0F4C81] dark:text-sky-400 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                      title="Gunakan password mudah murid"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                  Akun Orang Tua
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={tempParentUser}
                    disabled={readOnly}
                    onChange={(e) =>
                      setTempParentUser(sanitizeUsernameInput(e.target.value))
                    }
                    placeholder="Username ortu"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    required
                  />
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={tempParentPass}
                      disabled={readOnly}
                      onChange={(e) => setTempParentPass(e.target.value)}
                      placeholder="Password ortu"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                      required
                    />
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => {
                        const idx = students.findIndex((s) => s.id === tempStudentId);
                        const stu = idx >= 0 ? students[idx] : null;
                        setTempParentPass(
                          generateEasyStudentPassword(stu, 'orang_tua', Math.max(0, idx))
                        );
                      }}
                      className="px-2 py-1 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-teal-700 dark:text-teal-400 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                      title="Gunakan password mudah orang tua"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nama Tampilan
                </label>
                <input
                  type="text"
                  value={tempDisplayName}
                  disabled={readOnly}
                  onChange={(e) => setTempDisplayName(e.target.value)}
                  placeholder="Contoh: Pembina Jasmani 1"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Username (min. 3 karakter)
                </label>
                <input
                  type="text"
                  value={tempUsername}
                  disabled={readOnly}
                  onChange={(e) =>
                    setTempUsername(sanitizeUsernameInput(e.target.value))
                  }
                  placeholder="Contoh: pembina.budi"
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Password (min. 6 karakter)
                  </label>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() =>
                      setTempPassword(generateCryptoTempPassword(8))
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Acak Password</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={tempPassword}
                  disabled={readOnly}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
                  required
                />
              </div>

              {tempRole === 'team_it' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    PIN Pengaman Ke-2 Team IT (6 Angka, Opsional)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={tempPin}
                    disabled={readOnly}
                    onChange={(e) =>
                      setTempPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="6 digit angka (atau kosongkan agar diisi saat login)"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono tracking-[0.2em] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
                  />
                </div>
              )}

              {tempRole !== 'murid' && tempRole !== 'orang_tua' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Cabang Penugasan
                    </label>
                    <select
                      value={tempStaffBranchId}
                      disabled={readOnly}
                      onChange={(e) => setTempStaffBranchId(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
                    >
                      {branchOptions.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      No. WhatsApp Penerima (Opsional)
                    </label>
                    <input
                      type="tel"
                      value={tempManualWhatsapp}
                      disabled={readOnly}
                      onChange={(e) => setTempManualWhatsapp(e.target.value)}
                      placeholder="08xxxxxxxxxx (untuk kirim username & password)"
                      className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
                    />
                  </div>
                  {tempRole === 'admin' &&
                    (isCentralBranchId(tempStaffBranchId) ? (
                      <div className="p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200 leading-snug">
                        <strong className="block font-semibold">
                          Admin Pusat (Akses Penuh Non-Sistem)
                        </strong>
                        Admin pada Sekretariat Pusat otomatis memiliki akses input &amp; edit nilai, biodata, pendaftaran, dan pembayaran seluruh cabang (tanpa menu Integrasi &amp; Sistem).
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={tempCanEditBiodata}
                            disabled={readOnly}
                            onChange={(e) => setTempCanEditBiodata(e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                          />
                          <span className="text-xs text-slate-700 dark:text-slate-200 leading-snug">
                            <strong className="block font-semibold text-[#0F4C81] dark:text-sky-300">
                              Izinkan Edit Biodata Cabang
                            </strong>
                            Bila dicentang, Admin Cabang ini dapat mengedit biodata dan NID peserta di cabangnya.
                          </span>
                        </label>
                        <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={tempCanEditGrades}
                            disabled={readOnly}
                            onChange={(e) => setTempCanEditGrades(e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                          />
                          <span className="text-xs text-slate-700 dark:text-slate-200 leading-snug">
                            <strong className="block font-semibold text-teal-800 dark:text-teal-300">
                              Izinkan Edit Nilai Rapot (Cabang)
                            </strong>
                            Bila dicentang, Admin Cabang ini dapat memperbaiki nilai &amp; catatan rapot yang keliru di cabangnya.
                          </span>
                        </label>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {tempRole !== 'team_it' &&
            tempRole !== 'admin' &&
            tempRole !== 'murid_ortu' &&
            tempRole !== 'murid' &&
            tempRole !== 'orang_tua' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Hak Akses Biaya / Pembayaran
                </label>
                <select
                  value={tempFinanceAccess}
                  disabled={readOnly}
                  onChange={(e) =>
                    setTempFinanceAccess(e.target.value as FinanceAccessLevel)
                  }
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
                >
                  <option value="none">{FINANCE_ACCESS_LABELS.none}</option>
                  <option value="view">{FINANCE_ACCESS_LABELS.view}</option>
                  <option value="manage">{FINANCE_ACCESS_LABELS.manage}</option>
                </select>
              </div>
            )}

          <button
            type="submit"
            disabled={readOnly || creatingTemp}
            className="w-full py-2.5 px-4 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
          >
            {creatingTemp
              ? 'Menerbitkan...'
              : tempRole === 'murid_ortu'
              ? 'Terbitkan Paket Akun Murid & Ortu'
              : 'Terbitkan Akun'}
          </button>
        </form>

        {/* List: Daftar Akun */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                  <span>Daftar Akun Username &amp; Password</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Semua akun aktif tanpa batas waktu. Reset password, ubah status, atau unduh daftar akun per cabang.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={tempBranchFilter}
                  onChange={(e) => setTempBranchFilter(e.target.value)}
                  aria-label="Filter cabang akun"
                  className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">Semua Cabang ({tempAccounts.length})</option>
                  {branchOptions.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <div className="relative w-full sm:w-48">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={tempSearch}
                    onChange={(e) => setTempSearch(e.target.value)}
                    placeholder="Cari username / nama..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            {!readOnly && tempAccounts.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 p-3 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Download className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Unduh Username &amp; Password (AES-256-GCM)
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Cakupan aktif:{' '}
                        <strong>
                          {tempBranchFilter === 'ALL'
                            ? 'Penuh Keseluruhan (Semua Cabang + Sheet Per Cabang)'
                            : resolveBranchSelection(siteConfig, tempBranchFilter)
                                .branchName}
                        </strong>{' '}
                        ({filteredTempAccounts.length} akun)
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={exportingCreds !== null || filteredTempAccounts.length === 0}
                      onClick={() =>
                        void handleExportCredentials('excel', tempBranchFilter)
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>
                        {exportingCreds === `excel:${tempBranchFilter}`
                          ? 'Menyiapkan...'
                          : tempBranchFilter === 'ALL'
                          ? 'Excel Semua Cabang (Multi-Sheet)'
                          : 'Excel Cabang Ini'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingCreds !== null || filteredTempAccounts.length === 0}
                      onClick={() =>
                        void handleExportCredentials('pdf', tempBranchFilter)
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>
                        {exportingCreds === `pdf:${tempBranchFilter}`
                          ? 'Menyiapkan...'
                          : tempBranchFilter === 'ALL'
                          ? 'PDF Semua Cabang'
                          : 'PDF Cabang Ini'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Dedicated 1-click Excel export per branch */}
                <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Unduh Cepat Excel (.xlsx) Username &amp; Password Percabangan</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {branchOptions.map((branch) => {
                      const count = tempBranchCounts.get(branch.id) || 0;
                      const isBusyJob = exportingCreds === `excel:${branch.id}`;
                      return (
                        <button
                          key={branch.id}
                          type="button"
                          disabled={exportingCreds !== null || count === 0}
                          onClick={() =>
                            void handleExportCredentials('excel', branch.id)
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/80 text-emerald-800 dark:text-emerald-300 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 disabled:opacity-45 transition-colors whitespace-nowrap"
                          title={`Unduh Excel akun ${branch.name}`}
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>
                            {isBusyJob
                              ? 'Menyiapkan...'
                              : `${branch.name} (${count})`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {resetPassTarget && !readOnly && (
            <form
              onSubmit={handleConfirmResetPassword}
              className="p-3.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#0F4C81] dark:text-sky-300">
                  Reset Password / PIN 6 Angka untuk @{resetPassTarget.username} (
                  {resetPassTarget.displayName})
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setResetPassTarget(null);
                    setResetPassValue('');
                    setResetPinValue('');
                  }}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={resetPassValue}
                    onChange={(e) => setResetPassValue(e.target.value)}
                    placeholder="Password baru (opsional, min. 6 kar.)"
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setResetPassValue(generateCryptoTempPassword(8))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 shrink-0"
                    title="Acak password baru"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
                    <span>Acak</span>
                  </button>
                </div>
                {resetPassTarget.role === 'team_it' && (
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetPinValue}
                    onChange={(e) =>
                      setResetPinValue(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="PIN 6 angka baru (opsional)"
                    className="w-full px-3 py-1.5 text-xs font-mono tracking-[0.2em] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Isi salah satu atau keduanya untuk memperbarui kredensial akun.
                </p>
                <button
                  type="submit"
                  disabled={busyTempId === resetPassTarget.id}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-md hover:bg-[#0c3d68] disabled:opacity-60 shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto custom-scrollbar pr-1">
            {filteredTempAccounts.map((acc) => {
              const expiry = formatExpiryBadge(acc.expiresAt);
              const isSelf = acc.id === currentUserUid;
              const isBusy = busyTempId === acc.id;
              const isDisabled = acc.status === 'disabled';
              const linkedStuName = acc.linkedStudentIds[0]
                ? studentNameMap.get(acc.linkedStudentIds[0])
                : null;
              const resolvedBranch = resolveTempAccountBranch(
                acc,
                studentByIdMap,
                siteConfig
              );

              return (
                <div
                  key={acc.id}
                  className={`p-3.5 rounded-xl border transition-colors ${
                    isDisabled || expiry.expired
                      ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900'
                      : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      {editingTempId === acc.id && !readOnly ? (
                        <div className="flex items-center gap-1.5 mb-1">
                          <input
                            type="text"
                            value={editTempDisplayName}
                            onChange={(e) =>
                              setEditTempDisplayName(e.target.value)
                            }
                            className="px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-[#0F4C81] rounded text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveTempName(acc)}
                            className="p-1 bg-[#0F4C81] text-white rounded"
                          >
                            <Save className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTempId(null)}
                            className="p-1 text-slate-500"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {acc.displayName}
                          </span>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTempId(acc.id);
                                setEditTempDisplayName(acc.displayName);
                              }}
                              className="p-0.5 text-slate-400 hover:text-[#0F4C81] dark:hover:text-sky-400"
                              title="Edit nama"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs">
                        <span className="font-mono font-bold text-[#0F4C81] dark:text-sky-400">
                          @{acc.username}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {ROLE_LABELS[acc.role]}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                          <Building2 className="w-3 h-3" />
                          <span>{resolvedBranch.branchName}</span>
                        </span>
                        {linkedStuName && (
                          <>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600 dark:text-slate-400">
                              Siswa: {linkedStuName}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-semibold shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-md border ${
                          acc.role === 'team_it'
                            ? acc.hasPin
                              ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                            : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {acc.role === 'team_it'
                          ? acc.hasPin
                            ? 'PIN 6-Angka Aktif'
                            : 'Belum Atur PIN'
                          : 'Login Tanpa PIN'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border ${
                          isDisabled
                            ? 'bg-rose-100 dark:bg-rose-950 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                            : expiry.expired
                            ? 'bg-amber-100 dark:bg-amber-950 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                            : 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                        }`}
                      >
                        {isDisabled
                          ? 'Dinonaktifkan'
                          : expiry.expired
                          ? 'Kedaluwarsa'
                          : `Aktif · ${expiry.label}`}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <span>Biaya:</span>
                        <select
                          value={acc.financeAccess}
                          disabled={
                            readOnly ||
                            isBusy ||
                            acc.role === 'team_it' ||
                            acc.role === 'admin' ||
                            acc.role === 'murid' ||
                            acc.role === 'orang_tua'
                          }
                          onChange={(e) =>
                            void onUpdateTempAccount(acc.id, {
                              financeAccess: e.target.value as FinanceAccessLevel,
                            }).then(() =>
                              onStatusToast(
                                `Akses biaya @${acc.username} diperbarui.`,
                                'success'
                              )
                            )
                          }
                          className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 disabled:opacity-60"
                        >
                          <option value="none">Tidak Ada</option>
                          {acc.role !== 'murid' && acc.role !== 'orang_tua' && (
                            <>
                              <option value="view">Lihat Saja</option>
                              <option value="manage">Kelola</option>
                            </>
                          )}
                        </select>
                      </div>

                      {acc.role !== 'murid' && acc.role !== 'orang_tua' && (
                        <div className="flex items-center gap-1.5">
                          <span>Cabang:</span>
                          <select
                            value={resolvedBranch.branchId}
                            disabled={readOnly || isBusy}
                            onChange={(e) => {
                              const picked = resolveBranchSelection(
                                siteConfig,
                                e.target.value
                              );
                              setBusyTempId(acc.id);
                              void onUpdateTempAccount(acc.id, {
                                branchId: picked.branchId,
                                branchName: picked.branchName,
                              })
                                .then(() =>
                                  onStatusToast(
                                    `Cabang akun @${acc.username} dipindahkan ke ${picked.branchName}.`,
                                    'success'
                                  )
                                )
                                .catch((err) =>
                                  onStatusToast(
                                    err instanceof Error
                                      ? err.message
                                      : 'Gagal mengubah cabang akun.',
                                    'error'
                                  )
                                )
                                .finally(() => setBusyTempId(null));
                            }}
                            aria-label={`Cabang untuk ${acc.username}`}
                            className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 disabled:opacity-60"
                          >
                            {branchOptions.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {acc.role === 'admin' &&
                        (isCentralBranchId(resolvedBranch.branchId) ? (
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded border bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300">
                            Admin Pusat · Akses Penuh Non-Sistem
                          </span>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5">
                              <span>Edit Biodata:</span>
                              <button
                                type="button"
                                disabled={readOnly || isBusy}
                                onClick={() => {
                                  const next = !acc.canEditBiodata;
                                  setBusyTempId(acc.id);
                                  void onUpdateTempAccount(acc.id, {
                                    canEditBiodata: next,
                                  })
                                    .then(() =>
                                      onStatusToast(
                                        next
                                          ? `Izin edit biodata @${acc.username} diaktifkan.`
                                          : `Izin edit biodata @${acc.username} dicabut.`,
                                        'success'
                                      )
                                    )
                                    .catch((err) =>
                                      onStatusToast(
                                        err instanceof Error
                                          ? err.message
                                          : 'Gagal mengubah izin edit biodata.',
                                        'error'
                                      )
                                    )
                                    .finally(() => setBusyTempId(null));
                                }}
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors disabled:opacity-60 ${
                                  acc.canEditBiodata
                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {acc.canEditBiodata ? 'Diizinkan' : 'Lihat Saja'}
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span>Edit Nilai:</span>
                              <button
                                type="button"
                                disabled={readOnly || isBusy}
                                onClick={() => {
                                  const next = !acc.canEditGrades;
                                  setBusyTempId(acc.id);
                                  void onUpdateTempAccount(acc.id, {
                                    canEditGrades: next,
                                  })
                                    .then(() =>
                                      onStatusToast(
                                        next
                                          ? `Izin edit nilai rapot @${acc.username} diaktifkan.`
                                          : `Izin edit nilai rapot @${acc.username} dicabut.`,
                                        'success'
                                      )
                                    )
                                    .catch((err) =>
                                      onStatusToast(
                                        err instanceof Error
                                          ? err.message
                                          : 'Gagal mengubah izin edit nilai rapot.',
                                        'error'
                                      )
                                    )
                                    .finally(() => setBusyTempId(null));
                                }}
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors disabled:opacity-60 ${
                                  acc.canEditGrades
                                    ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {acc.canEditGrades ? 'Diizinkan' : 'Terkunci'}
                              </button>
                            </div>
                          </>
                        ))}
                    </div>

                    {!readOnly && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openResetPasswordModal(acc)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <KeyRound className="w-3 h-3 text-[#0F4C81] dark:text-sky-400" />
                          <span>Reset Password / PIN</span>
                        </button>

                        {acc.expiresAt && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleExtendTempAccount(acc, null)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                            title="Jadikan masa berlaku tanpa batas"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Tanpa Batas</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy || (isSelf && !isDisabled)}
                          onClick={() => void handleToggleTempStatus(acc)}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border disabled:opacity-40 whitespace-nowrap ${
                            isDisabled
                              ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {isDisabled ? (
                            <>
                              <UserCheck className="w-3 h-3" />
                              <span>Aktifkan</span>
                            </>
                          ) : (
                            <>
                              <UserX className="w-3 h-3" />
                              <span>Nonaktifkan</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || isSelf}
                          onClick={() => void handleDeleteTemp(acc)}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-30"
                          title={
                            isSelf
                              ? 'Akun aktif Anda tidak dapat dihapus'
                              : 'Hapus akun'
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {filteredTempAccounts.length === 0 && (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada akun tersimpan. Buat username &amp; password di
                formulir sebelah kiri.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Tabel Salin Username & Password */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Table2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
              <span>Tabel Salin Username &amp; Password</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Salin langsung username, password, atau paket lengkap per peserta dan staf. Format bawaan: <span className="font-mono">nama001</span> / <span className="font-mono">siswa001</span> (Murid) &amp; <span className="font-mono">ortunama001</span> / <span className="font-mono">ortu001</span> (Ortu), tanpa simbol dan berlaku tanpa batas waktu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'murid', label: 'Murid' },
                  { id: 'orang_tua', label: 'Ortu' },
                  { id: 'staff', label: 'Staf' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCredRoleFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    credRoleFilter === tab.id
                      ? 'bg-white dark:bg-slate-700 text-[#0F4C81] dark:text-sky-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {!readOnly && (
              <>
                {onGenerateAllStudentAccounts && (
                  <button
                    type="button"
                    disabled={bulkGenerating}
                    onClick={() => {
                      setBulkGenerating(true);
                      void onGenerateAllStudentAccounts()
                        .then(async (res) => {
                          onStatusToast(
                            `Selesai: ${res.createdCount} akun baru dibuat, ${res.normalizedCount} akun dirapikan tanpa simbol (${res.totalStudents} peserta terdaftar).`,
                            'success'
                          );
                          await loadCredentialTable();
                        })
                        .catch((err) => {
                          onStatusToast(
                            err instanceof Error
                              ? err.message
                              : 'Gagal membuat akun massal peserta.',
                            'error'
                          );
                        })
                        .finally(() => setBulkGenerating(false));
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>
                      {bulkGenerating
                        ? 'Membuat Akun...'
                        : 'Buat Akun Semua Peserta'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowCredPasswords((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  {showCredPasswords ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Sembunyikan Password</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Tampilkan Password</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={credentialTableEntries.length === 0}
                  onClick={() => {
                    const header =
                      'No\tNama Akun\tPeran\tCabang\tUsername\tPassword\tMasa Berlaku';
                    const lines = credentialTableEntries.map((item, idx) =>
                      [
                        idx + 1,
                        item.account.displayName,
                        ROLE_LABELS[item.account.role],
                        item.branchName,
                        item.account.username,
                        item.password || '(Perlu reset password)',
                        'Tanpa Batas',
                      ].join('\t')
                    );
                    void copyText([header, ...lines].join('\n'), 'COPY_ALL_TABLE');
                    onStatusToast(
                      `${credentialTableEntries.length} baris username & password disalin.`,
                      'success'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedRowKey === 'COPY_ALL_TABLE' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Semua Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Semua ({credentialTableEntries.length})</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={loadingCredTable}
                  onClick={() => void loadCredentialTable()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  title="Muat ulang password terbaru"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingCredTable ? 'animate-spin' : ''}`}
                  />
                  <span>Segarkan</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 w-12">No</th>
                <th className="py-3 px-3">Nama Akun &amp; Siswa</th>
                <th className="py-3 px-3">Peran</th>
                <th className="py-3 px-3">Cabang</th>
                <th className="py-3 px-3">Username</th>
                <th className="py-3 px-3">Password</th>
                <th className="py-3 px-3">Masa Berlaku</th>
                <th className="py-3 px-4 text-right">Salin Paket</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm text-slate-800 dark:text-slate-200">
              {credentialTableEntries.map((item, idx) => {
                const { account: acc } = item;
                const loginUrl =
                  acc.role === 'team_it' ? teamItLoginUrl : participantLoginUrl;
                const pairText = [
                  `Akun ${ROLE_LABELS[acc.role]} - ${acc.displayName}`,
                  `Username: ${acc.username}`,
                  `Password: ${item.password || '(Perlu reset password)'}`,
                  `Masa Berlaku: Tanpa Batas`,
                  `Link Login: ${loginUrl}`,
                ].join('\n');
                const waUrl = item.whatsappPhone
                  ? buildWhatsAppUrl(
                      item.whatsappPhone,
                      [
                        `Halo ${acc.displayName}, berikut akun Portal Rapot Bintang Cendikia (${ROLE_LABELS[acc.role]}):`,
                        `Link Login: ${loginUrl}`,
                        `Username: ${acc.username}`,
                        `Password: ${item.password || '(Hubungi Team IT)'}`,
                        `Masa Berlaku: Tanpa Batas`,
                      ].join('\n')
                    )
                  : null;
                const rowUserKey = `u:${acc.id}`;
                const rowPassKey = `p:${acc.id}`;
                const rowAllKey = `a:${acc.id}`;

                return (
                  <tr
                    key={acc.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/50 ${
                      acc.status === 'disabled' ? 'opacity-65' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {acc.displayName}
                      </p>
                      {item.linkedStudentName && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Siswa: {item.linkedStudentName}
                          {item.linkedStudentNid
                            ? ` · NID ${item.linkedStudentNid}`
                            : ''}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {ROLE_LABELS[acc.role]}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {item.branchName}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-[#0F4C81] dark:text-sky-300">
                          {acc.username}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyText(acc.username, rowUserKey)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                          title="Salin username"
                        >
                          {copiedRowKey === rowUserKey ? (
                            <>
                              <Check className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                              <span>Disalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Salin</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {readOnly ? (
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          Khusus Team IT
                        </span>
                      ) : item.hasStoredPassword ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {showCredPasswords ? item.password : '••••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyText(item.password, rowPassKey)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                            title="Salin password"
                          >
                            {copiedRowKey === rowPassKey ? (
                              <>
                                <Check className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                                <span>Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Salin</span>
                              </>
                            )}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openResetPasswordModal(acc)}
                          className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
                        >
                          Reset untuk simpan password
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
                      {acc.status === 'disabled'
                        ? 'Dinonaktifkan'
                        : 'Aktif · Tanpa Batas'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => void copyText(pairText, rowAllKey)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 rounded hover:bg-sky-100 dark:hover:bg-sky-900/60 whitespace-nowrap"
                            title="Salin Username, Password & Link Login"
                          >
                            {copiedRowKey === rowAllKey ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Salin User &amp; Pass</span>
                              </>
                            )}
                          </button>
                        )}
                        {waUrl && !readOnly && item.hasStoredPassword && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded hover:bg-emerald-700 whitespace-nowrap"
                            title="Kirim lewat WhatsApp"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WA</span>
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {credentialTableEntries.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Belum ada akun yang sesuai filter pencarian atau cabang.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Google Workspace Invites + Google Users Table */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <form
          onSubmit={handleGenerateInvite}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-base">
            <KeyRound className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <h2>Buat Kode Undangan Google</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Untuk pengguna yang login menggunakan tombol{' '}
            <strong>Sign in with Google</strong>, terbitkan kode aktivasi peran
            di sini.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Peran Pengguna
            </label>
            <select
              value={inviteRole}
              disabled={readOnly}
              onChange={(e) => {
                const nextRole = e.target.value as InviteTargetRole;
                setInviteRole(nextRole);
                if (nextRole === 'bendahara') {
                  setInviteFinanceAccess('manage');
                } else if (nextRole === 'pengajar') {
                  setInviteFinanceAccess('none');
                } else {
                  setInviteFinanceAccess('view');
                }
              }}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
            >
              <option value="murid_ortu">
                Murid &amp; Orang Tua (Sekaligus 1 Paket)
              </option>
              <option value="murid">Murid Saja</option>
              <option value="orang_tua">Orang Tua Saja</option>
              <option value="pengajar">Pengajar / Pembina</option>
              <option value="admin">Admin (Lihat Saja + Buka Absen)</option>
              <option value="bendahara">
                Bendahara / Admin Biaya (Khusus Keuangan)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Hak Akses Biaya (Mandiri)
            </label>
            <select
              value={inviteFinanceAccess}
              disabled={readOnly}
              onChange={(e) =>
                setInviteFinanceAccess(e.target.value as FinanceAccessLevel)
              }
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
            >
              <option value="none">{FINANCE_ACCESS_LABELS.none}</option>
              <option value="view">{FINANCE_ACCESS_LABELS.view}</option>
              <option value="manage">{FINANCE_ACCESS_LABELS.manage}</option>
            </select>
          </div>

          {inviteRole !== 'pengajar' &&
            inviteRole !== 'bendahara' &&
            inviteRole !== 'admin' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Tautkan ke Siswa
                </label>
                <select
                  value={inviteStudentId}
                  disabled={readOnly}
                  onChange={(e) => setInviteStudentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (NID: {getStudentNid(s)})
                    </option>
                  ))}
                </select>
              </div>
            )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Keterangan Penerima (Opsional)
            </label>
            <input
              type="text"
              value={inviteLabel}
              disabled={readOnly}
              onChange={(e) => setInviteLabel(e.target.value)}
              placeholder="Contoh: Keluarga Sadewa M. A."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={readOnly || creatingInvite}
            className="w-full py-2.5 px-4 bg-[#0F4C81] text-white text-sm font-medium rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
          >
            {creatingInvite
              ? 'Membuat Kode...'
              : inviteRole === 'murid_ortu'
              ? 'Terbitkan Kode Murid & Ortu'
              : 'Terbitkan Kode Aktivasi'}
          </button>
        </form>

        <div className="xl:col-span-2 min-w-0 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>Daftar Akun Google, Peran &amp; Status</span>
            </h2>

            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3">Nama Pengguna</th>
                    <th className="py-2.5 px-3">Peran</th>
                    <th className="py-2.5 px-3">Hak Akses Biaya</th>
                    <th className="py-2.5 px-3">Siswa Tertaut</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 pl-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {users.map((u) => {
                    const isSelf = u.uid === currentUserUid;
                    const isDisabled = u.status === 'disabled';
                    const isEditingName = editingUserUid === u.uid;
                    const isBusy = busyUserUid === u.uid;
                    const effectiveFinance: FinanceAccessLevel =
                      u.role === 'team_it'
                        ? 'manage'
                        : u.role === 'admin'
                        ? 'none'
                        : u.financeAccess ??
                          getDefaultFinanceAccessForRole(u.role);

                    return (
                      <tr
                        key={u.uid}
                        className={isDisabled ? 'opacity-70' : undefined}
                      >
                        <td className="py-3 pr-3">
                          {isEditingName && !readOnly ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editUserDisplayName}
                                onChange={(e) =>
                                  setEditUserDisplayName(e.target.value)
                                }
                                maxLength={120}
                                className="w-40 px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-[#0F4C81] rounded text-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleSaveUserDisplayName(u.uid)
                                }
                                className="p-1 bg-[#0F4C81] text-white rounded hover:bg-[#0c3d68]"
                                title="Simpan nama"
                              >
                                <Save className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingUserUid(null)}
                                className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                                title="Batal"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <p className="font-medium text-slate-900 dark:text-slate-100">
                                {u.displayName}
                              </p>
                              {!readOnly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingUserUid(u.uid);
                                    setEditUserDisplayName(u.displayName);
                                  }}
                                  className="p-1 text-slate-400 hover:text-[#0F4C81] dark:hover:text-sky-400 rounded"
                                  title="Edit nama pengguna"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                          <p className="text-xs font-mono text-slate-400 dark:text-slate-500">
                            {u.uid.slice(0, 14)}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={u.role}
                            disabled={readOnly || isBusy}
                            onChange={(e) =>
                              void onUpdateUserRole(
                                u.uid,
                                e.target.value as UserRole,
                                u.linkedStudentIds
                              )
                            }
                            className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md disabled:opacity-60"
                          >
                            <option
                              value="team_it"
                              disabled={hasFirebaseTeamIt && u.role !== 'team_it'}
                            >
                              Team IT (Kontrol Penuh)
                              {hasFirebaseTeamIt && u.role !== 'team_it'
                                ? ' (Maks. 1x)'
                                : ''}
                            </option>
                            <option value="admin">Admin (Pusat / Cabang)</option>
                            <option value="bendahara">Bendahara (Biaya)</option>
                            <option value="pengajar">Pengajar</option>
                            <option value="murid">Murid</option>
                            <option value="orang_tua">Orang Tua</option>
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={effectiveFinance}
                            disabled={readOnly || u.role === 'team_it' || isBusy}
                            onChange={(e) =>
                              void onUpdateUserFinanceAccess(
                                u.uid,
                                e.target.value as FinanceAccessLevel
                              )
                            }
                            className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md disabled:opacity-60"
                          >
                            <option value="none">Tidak Ada</option>
                            <option value="view">Lihat Saja</option>
                            <option value="manage">Kelola Biaya</option>
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={u.linkedStudentIds[0] || ''}
                            disabled={readOnly || isBusy}
                            onChange={(e) =>
                              void onUpdateUserRole(
                                u.uid,
                                u.role,
                                e.target.value ? [e.target.value] : []
                              )
                            }
                            className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md max-w-[180px] disabled:opacity-60"
                          >
                            <option value="">-- Tidak ada / Semua --</option>
                            {students.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold">
                          <span
                            className={
                              u.status === 'active'
                                ? 'text-teal-700 dark:text-teal-400'
                                : u.status === 'disabled'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {u.status === 'active'
                              ? 'Aktif'
                              : u.status === 'disabled'
                              ? 'Dinonaktifkan'
                              : 'Menunggu Aktivasi'}
                          </span>
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <button
                            type="button"
                            disabled={readOnly || isSelf || isBusy}
                            onClick={() => void handleToggleAccountStatus(u)}
                            title={
                              readOnly
                                ? 'Khusus Team IT'
                                : isSelf
                                ? 'Akun yang sedang dipakai tidak dapat dinonaktifkan'
                                : isDisabled
                                ? 'Aktifkan kembali akun ini'
                                : 'Nonaktifkan akun ini'
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors disabled:opacity-40 ${
                              isDisabled
                                ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-100'
                                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                            }`}
                          >
                            {isDisabled ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Aktifkan</span>
                              </>
                            ) : (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                <span>Nonaktifkan</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {users.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        Belum ada akun Google yang terhubung. Gunakan form Akun
                        di atas atau masuk melalui tombol Sign in with Google.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Kode Undangan Google Terbit
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto custom-scrollbar">
              {invites.map((inv) => (
                <div
                  key={inv.code}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#0F4C81] dark:text-sky-400">
                        {inv.code}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {inv.role}
                        {inv.financeAccess ? ` · Biaya: ${inv.financeAccess}` : ''} ·{' '}
                        {inv.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      Status: {inv.used ? 'Sudah Diklaim' : 'Tersedia'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(inv.code)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    {copiedText === inv.code ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        <span>Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
              {invites.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada kode undangan Google yang diterbitkan.
                </p>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-3">
              <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Status Keamanan Kredensial &amp; Enkripsi Data Siswa
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              Password akun di-hash menggunakan Scrypt + salt acak di server dan
              token sesi disimpan hanya di memori aktif. Data pribadi siswa di
              Firestore dienkripsi dengan AES-256-GCM.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {students.slice(0, 6).map((s) => {
                const info = piiMap[s.id];
                return (
                  <div
                    key={s.id}
                    className="p-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {s.name}
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                      Wali: {info?.parentName || 'Terenkripsi'} ·{' '}
                      {info?.parentPhone || '***'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
