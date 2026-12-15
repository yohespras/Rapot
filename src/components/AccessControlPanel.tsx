import React, { useMemo, useState } from 'react';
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
} from 'lucide-react';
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
    displayName: string;
    role: UserRole;
    financeAccess: FinanceAccessLevel;
    linkedStudentIds: string[];
    branchId?: string;
    branchName?: string;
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
  onUpdateTempAccount: (
    id: string,
    patch: {
      displayName?: string;
      role?: UserRole;
      financeAccess?: FinanceAccessLevel;
      linkedStudentIds?: string[];
      branchId?: string;
      branchName?: string;
      status?: 'active' | 'disabled';
      durationHours?: number | null;
      password?: string;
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
    : { studentUsername: 'siswa.001', parentUsername: 'ortu.siswa.001' };

  const [tempRole, setTempRole] = useState<TempTargetRole>('murid_ortu');
  const [tempStudentId, setTempStudentId] = useState(firstStudent?.id || '');
  const [tempStaffBranchId, setTempStaffBranchId] = useState<string>(PRIMARY_BRANCH_ID);
  const [tempDisplayName, setTempDisplayName] = useState('');
  const [tempUsername, setTempUsername] = useState('');
  const [tempPassword, setTempPassword] = useState(() =>
    generateCryptoTempPassword(8)
  );
  const [tempStudentUser, setTempStudentUser] = useState(
    initialPair.studentUsername
  );
  const [tempStudentPass, setTempStudentPass] = useState(() =>
    generateCryptoTempPassword(8)
  );
  const [tempParentUser, setTempParentUser] = useState(
    initialPair.parentUsername
  );
  const [tempParentPass, setTempParentPass] = useState(() =>
    generateCryptoTempPassword(8)
  );
  const [tempFinanceAccess, setTempFinanceAccess] =
    useState<FinanceAccessLevel>('view');
  const [tempDurationHours, setTempDurationHours] = useState<number>(24 * 7);
  const [tempManualWhatsapp, setTempManualWhatsapp] = useState('');
  const [creatingTemp, setCreatingTemp] = useState(false);
  const [issuedBanner, setIssuedBanner] =
    useState<IssuedCredentialBanner | null>(null);

  // --- 2. Temporary Accounts List Filter & Edit State ---
  const [tempSearch, setTempSearch] = useState('');
  const [tempBranchFilter, setTempBranchFilter] = useState<string>('ALL');
  const [exportingCreds, setExportingCreds] = useState<string | null>(null);
  const [busyTempId, setBusyTempId] = useState<string | null>(null);
  const [resetPassTarget, setResetPassTarget] = useState<TemporaryAccount | null>(
    null
  );
  const [resetPassValue, setResetPassValue] = useState('');
  const [editingTempId, setEditingTempId] = useState<string | null>(null);
  const [editTempDisplayName, setEditTempDisplayName] = useState('');

  // --- 3. Google Invites & Users State ---
  const [inviteRole, setInviteRole] = useState<InviteTargetRole>('murid_ortu');
  const [inviteFinanceAccess, setInviteFinanceAccess] =
    useState<FinanceAccessLevel>('view');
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

  const handleSelectTempStudent = (studentId: string) => {
    setTempStudentId(studentId);
    const idx = students.findIndex((s) => s.id === studentId);
    const stu = idx >= 0 ? students[idx] : null;
    if (stu) {
      const pair = suggestStudentPairUsernames(stu, idx);
      setTempStudentUser(pair.studentUsername);
      setTempParentUser(pair.parentUsername);
      if (tempRole === 'murid') {
        setTempUsername(pair.studentUsername);
        setTempDisplayName(stu.name);
      } else if (tempRole === 'orang_tua') {
        setTempUsername(pair.parentUsername);
        setTempDisplayName(`Wali ${stu.name}`);
      }
    }
  };

  const handleTempRoleChange = (nextRole: TempTargetRole) => {
    setTempRole(nextRole);
    if (nextRole === 'team_it' || nextRole === 'bendahara') {
      setTempFinanceAccess('manage');
    } else if (nextRole === 'pengajar') {
      setTempFinanceAccess('none');
    } else {
      setTempFinanceAccess('view');
    }

    const idx = students.findIndex((s) => s.id === tempStudentId);
    const stu = idx >= 0 ? students[idx] : students[0];
    if (stu) {
      const pair = suggestStudentPairUsernames(stu, Math.max(0, idx));
      if (nextRole === 'murid') {
        setTempUsername(pair.studentUsername);
        setTempDisplayName(stu.name);
      } else if (nextRole === 'orang_tua') {
        setTempUsername(pair.parentUsername);
        setTempDisplayName(`Wali ${stu.name}`);
      } else if (nextRole !== 'murid_ortu') {
        setTempDisplayName('');
        setTempUsername('');
      }
    }
  };

  const handleCreateTempSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;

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
          financeAccess: tempFinanceAccess === 'none' ? 'none' : 'view',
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
              password: sPass,
              whatsappPhone: contact?.studentPhone || '',
              loginUrl: participantLoginUrl,
            },
            {
              roleLabel: 'Akun Orang Tua',
              displayName: `Wali ${stu.name}`,
              username: res.parentAccount.username,
              password: pPass,
              whatsappPhone: contact?.parentPhone || contact?.studentPhone || '',
              loginUrl: participantLoginUrl,
            },
          ],
        });
        setTempStudentPass(generateCryptoTempPassword(8));
        setTempParentPass(generateCryptoTempPassword(8));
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
          displayName: resolvedName,
          role: tempRole,
          financeAccess:
            tempRole === 'team_it'
              ? 'manage'
              : tempRole === 'admin'
              ? 'view'
              : tempFinanceAccess,
          linkedStudentIds: linked,
          branchId: resolvedBranch.branchId,
          branchName: resolvedBranch.branchName,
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
    setResetPassValue(generateCryptoTempPassword(8));
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPassTarget) return;
    const cleanPass = resetPassValue.trim();
    if (cleanPass.length < 6) {
      onStatusToast('Password minimal 6 karakter.', 'error');
      return;
    }
    setBusyTempId(resetPassTarget.id);
    try {
      const updated = await onUpdateTempAccount(resetPassTarget.id, {
        password: cleanPass,
        status: 'active',
      });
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
        title: `Password Baru Diterbitkan (${updated.displayName})`,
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
      setResetPassTarget(null);
      setResetPassValue('');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui password.',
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

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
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
          Terbitkan username &amp; password dengan masa berlaku terkontrol
          untuk Team IT, Admin (Lihat + Absen), Bendahara, Pengajar, Murid, dan
          Orang Tua, serta kelola kode aktivasi akun Google.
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
                <option value="admin">Admin (Lihat + Absen)</option>
                <option value="bendahara">Bendahara (Biaya)</option>
                <option value="team_it">Team IT (Kontrol Penuh)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Masa Berlaku
              </label>
              <select
                value={tempDurationHours}
                disabled={readOnly}
                onChange={(e) => setTempDurationHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
              >
                <option value={24}>24 Jam</option>
                <option value={72}>3 Hari</option>
                <option value={24 * 7}>7 Hari</option>
                <option value={24 * 30}>30 Hari</option>
                <option value={0}>Tanpa Batas</option>
              </select>
            </div>
          </div>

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
                      onClick={() =>
                        setTempStudentPass(generateCryptoTempPassword(8))
                      }
                      className="px-2 py-1 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-[#0F4C81] dark:text-sky-400 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                      title="Acak password murid"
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
                      onClick={() =>
                        setTempParentPass(generateCryptoTempPassword(8))
                      }
                      className="px-2 py-1 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-teal-700 dark:text-teal-400 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                      title="Acak password orang tua"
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
                </div>
              )}
            </div>
          )}

          {tempRole !== 'team_it' && tempRole !== 'admin' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Hak Akses Biaya / Pembayaran
              </label>
              <select
                value={
                  tempRole === 'murid_ortu' ||
                  tempRole === 'murid' ||
                  tempRole === 'orang_tua'
                    ? tempFinanceAccess === 'none'
                      ? 'none'
                      : 'view'
                    : tempFinanceAccess
                }
                disabled={readOnly}
                onChange={(e) =>
                  setTempFinanceAccess(e.target.value as FinanceAccessLevel)
                }
                className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:opacity-60"
              >
                <option value="none">{FINANCE_ACCESS_LABELS.none}</option>
                <option value="view">{FINANCE_ACCESS_LABELS.view}</option>
                {tempRole !== 'murid_ortu' &&
                  tempRole !== 'murid' &&
                  tempRole !== 'orang_tua' && (
                    <option value="manage">{FINANCE_ACCESS_LABELS.manage}</option>
                  )}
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
                  Reset password, perpanjang masa berlaku, nonaktifkan, atau unduh daftar akun keseluruhan maupun per cabang.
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
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>
                      {exportingCreds === `excel:${tempBranchFilter}`
                        ? 'Menyiapkan...'
                        : tempBranchFilter === 'ALL'
                        ? 'Excel Semua Cabang'
                        : 'Excel Cabang Ini'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingCreds !== null || filteredTempAccounts.length === 0}
                    onClick={() =>
                      void handleExportCredentials('pdf', tempBranchFilter)
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-50 transition-colors"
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
                  {tempBranchFilter !== 'ALL' && (
                    <button
                      type="button"
                      disabled={exportingCreds !== null}
                      onClick={() => void handleExportCredentials('excel', 'ALL')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                      title="Unduh semua cabang lengkap (Excel)"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh Penuh</span>
                    </button>
                  )}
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
                  Reset Password untuk @{resetPassTarget.username} (
                  {resetPassTarget.displayName})
                </p>
                <button
                  type="button"
                  onClick={() => setResetPassTarget(null)}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={resetPassValue}
                  onChange={(e) => setResetPassValue(e.target.value)}
                  placeholder="Password baru (min. 6 karakter)"
                  className="flex-1 min-w-[180px] px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  required
                />
                <button
                  type="button"
                  onClick={() =>
                    setResetPassValue(generateCryptoTempPassword(8))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
                  <span>Acak</span>
                </button>
                <button
                  type="submit"
                  disabled={busyTempId === resetPassTarget.id}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-md hover:bg-[#0c3d68] disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Password Baru</span>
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
                          <span>
                            {
                              resolveTempAccountBranch(
                                acc,
                                studentByIdMap,
                                siteConfig
                              ).branchName
                            }
                          </span>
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
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Biaya:</span>
                      <select
                        value={acc.financeAccess}
                        disabled={
                          readOnly ||
                          isBusy ||
                          acc.role === 'team_it' ||
                          acc.role === 'admin'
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
                        <option value="view">Lihat Saja</option>
                        {acc.role !== 'murid' && acc.role !== 'orang_tua' && (
                          <option value="manage">Kelola</option>
                        )}
                      </select>
                    </div>

                    {!readOnly && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openResetPasswordModal(acc)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <KeyRound className="w-3 h-3 text-[#0F4C81] dark:text-sky-400" />
                          <span>Reset Password</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleExtendTempAccount(acc, 24 * 7)
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Perpanjang masa aktif +7 hari dari sekarang"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>+7 Hari</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || (isSelf && !isDisabled)}
                          onClick={() => void handleToggleTempStatus(acc)}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border disabled:opacity-40 ${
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
                            <option value="team_it">Team IT (Kontrol Penuh)</option>
                            <option value="admin">Admin (Lihat + Absen)</option>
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
