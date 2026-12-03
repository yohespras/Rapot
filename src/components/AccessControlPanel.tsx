import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  Copy,
  Check,
  Lock,
  Users,
  Search,
  Pencil,
  RotateCcw,
  UserX,
  UserCheck,
  Save,
  X,
} from 'lucide-react';
import {
  RoleInvite,
  Student,
  StudentPortalOverride,
  StudentSensitivePii,
  UserAccount,
  UserRole,
} from '../types';
import { getStudentNid } from '../lib/nid';
import {
  buildUnifiedStudentCredentials,
  sanitizeUsernameInput,
} from '../lib/studentCredentials';

interface AccessControlPanelProps {
  currentUserUid?: string;
  users: UserAccount[];
  invites: RoleInvite[];
  students: Student[];
  piiMap: Record<string, StudentSensitivePii>;
  portalOverrides: Record<string, StudentPortalOverride>;
  onSavePortalOverride: (
    studentId: string,
    override: StudentPortalOverride
  ) => Promise<void> | void;
  onResetPortalOverride: (studentId: string) => Promise<void> | void;
  onCreateInvite: (
    role: Exclude<UserRole, 'admin'>,
    label: string,
    linkedStudentIds: string[]
  ) => Promise<RoleInvite>;
  onUpdateUserRole: (
    uid: string,
    role: UserRole,
    linkedStudentIds: string[]
  ) => Promise<void>;
  onUpdateUserDisplayName: (uid: string, displayName: string) => Promise<void>;
  onToggleUserStatus: (
    uid: string,
    nextStatus: 'active' | 'disabled'
  ) => Promise<void>;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
}

type InviteTargetRole = 'murid_ortu' | Exclude<UserRole, 'admin'>;

const RESERVED_USERNAMES = new Set(['admin', 'pengajar', 'murid', 'orangtua']);

export const AccessControlPanel: React.FC<AccessControlPanelProps> = ({
  currentUserUid,
  users,
  invites,
  students,
  piiMap,
  portalOverrides,
  onSavePortalOverride,
  onResetPortalOverride,
  onCreateInvite,
  onUpdateUserRole,
  onUpdateUserDisplayName,
  onToggleUserStatus,
  onStatusToast,
}) => {
  const [inviteRole, setInviteRole] = useState<InviteTargetRole>('murid_ortu');
  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteStudentId, setInviteStudentId] = useState(students[0]?.id || '');
  const [creating, setCreating] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [credSearch, setCredSearch] = useState('');
  const [selectedCredStudentId, setSelectedCredStudentId] = useState(
    students[0]?.id || ''
  );

  // Inline credential edit state
  const [editingCred, setEditingCred] = useState(false);
  const [editStudentUser, setEditStudentUser] = useState('');
  const [editStudentPass, setEditStudentPass] = useState('');
  const [editParentUser, setEditParentUser] = useState('');
  const [editParentPass, setEditParentPass] = useState('');
  const [savingCred, setSavingCred] = useState(false);

  // User account table inline name edit & busy status toggle
  const [editingUserUid, setEditingUserUid] = useState<string | null>(null);
  const [editUserDisplayName, setEditUserDisplayName] = useState('');
  const [busyUserUid, setBusyUserUid] = useState<string | null>(null);

  const unifiedCredentials = useMemo(
    () => buildUnifiedStudentCredentials(students, portalOverrides),
    [students, portalOverrides]
  );

  const filteredCredentials = useMemo(() => {
    const q = credSearch.trim().toLowerCase();
    if (!q) return unifiedCredentials;
    return unifiedCredentials.filter(
      (c) =>
        c.studentName.toLowerCase().includes(q) ||
        c.nid.toLowerCase().includes(q) ||
        c.studentUsername.toLowerCase().includes(q) ||
        c.parentUsername.toLowerCase().includes(q)
    );
  }, [unifiedCredentials, credSearch]);

  const activeCred = useMemo(
    () =>
      unifiedCredentials.find((c) => c.studentId === selectedCredStudentId) ||
      unifiedCredentials[0] ||
      null,
    [unifiedCredentials, selectedCredStudentId]
  );

  useEffect(() => {
    setEditingCred(false);
  }, [selectedCredStudentId]);

  const openEditCredential = () => {
    if (!activeCred) return;
    setEditStudentUser(activeCred.studentUsername);
    setEditStudentPass(activeCred.studentPassword);
    setEditParentUser(activeCred.parentUsername);
    setEditParentPass(activeCred.parentPassword);
    setEditingCred(true);
  };

  const handleSaveCredentialEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCred) return;

    const cleanStudentUser = sanitizeUsernameInput(editStudentUser);
    const cleanParentUser = sanitizeUsernameInput(editParentUser);
    const cleanStudentPass = editStudentPass.trim();
    const cleanParentPass = editParentPass.trim();

    if (cleanStudentUser.length < 3 || cleanParentUser.length < 3) {
      onStatusToast(
        'Username minimal 3 karakter (hanya huruf, angka, titik, garis bawah, atau tanda hubung).',
        'error'
      );
      return;
    }
    if (cleanStudentUser === cleanParentUser) {
      onStatusToast(
        'Username Murid dan Username Orang Tua harus berbeda.',
        'error'
      );
      return;
    }
    if (
      RESERVED_USERNAMES.has(cleanStudentUser) ||
      RESERVED_USERNAMES.has(cleanParentUser)
    ) {
      onStatusToast(
        'Username tersebut sudah dipakai akun sistem (admin/pengajar/murid/orangtua).',
        'error'
      );
      return;
    }
    if (cleanStudentPass.length < 4 || cleanParentPass.length < 4) {
      onStatusToast('Password minimal 4 karakter.', 'error');
      return;
    }

    const collision = unifiedCredentials.find(
      (c) =>
        c.studentId !== activeCred.studentId &&
        (c.studentUsername.toLowerCase() === cleanStudentUser ||
          c.parentUsername.toLowerCase() === cleanStudentUser ||
          c.studentUsername.toLowerCase() === cleanParentUser ||
          c.parentUsername.toLowerCase() === cleanParentUser)
    );
    if (collision) {
      onStatusToast(
        `Username bentrok dengan akun ${collision.studentName}. Gunakan username lain.`,
        'error'
      );
      return;
    }

    setSavingCred(true);
    try {
      const existingOv = portalOverrides[activeCred.studentId];
      await onSavePortalOverride(activeCred.studentId, {
        studentId: activeCred.studentId,
        studentUsername: cleanStudentUser,
        studentPassword: cleanStudentPass,
        parentUsername: cleanParentUser,
        parentPassword: cleanParentPass,
        studentEnabled: existingOv?.studentEnabled ?? activeCred.studentEnabled,
        parentEnabled: existingOv?.parentEnabled ?? activeCred.parentEnabled,
        updatedAt: new Date().toISOString(),
      });
      setEditingCred(false);
      onStatusToast(
        `Username & password untuk ${activeCred.studentName} berhasil diperbarui.`,
        'success'
      );
    } finally {
      setSavingCred(false);
    }
  };

  const handleTogglePortalRoleEnabled = async (
    target: 'murid' | 'orang_tua' | 'both',
    nextEnabled: boolean
  ) => {
    if (!activeCred) return;
    const existingOv = portalOverrides[activeCred.studentId];
    const nextOverride: StudentPortalOverride = {
      studentId: activeCred.studentId,
      studentUsername: existingOv?.studentUsername,
      studentPassword: existingOv?.studentPassword,
      parentUsername: existingOv?.parentUsername,
      parentPassword: existingOv?.parentPassword,
      studentEnabled:
        target === 'murid' || target === 'both'
          ? nextEnabled
          : activeCred.studentEnabled,
      parentEnabled:
        target === 'orang_tua' || target === 'both'
          ? nextEnabled
          : activeCred.parentEnabled,
      updatedAt: new Date().toISOString(),
    };
    await onSavePortalOverride(activeCred.studentId, nextOverride);
    const label =
      target === 'both'
        ? 'Akun Murid & Orang Tua'
        : target === 'murid'
        ? 'Akun Murid'
        : 'Akun Orang Tua';
    onStatusToast(
      `${label} (${activeCred.studentName}) ${
        nextEnabled ? 'diaktifkan' : 'dinonaktifkan'
      }.`,
      'success'
    );
  };

  const handleResetCredential = async () => {
    if (!activeCred) return;
    await onResetPortalOverride(activeCred.studentId);
    setEditingCred(false);
    onStatusToast(
      `Username & password ${activeCred.studentName} dikembalikan ke pengaturan awal.`,
      'success'
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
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
          linked
        );
        const ortuInvite = await onCreateInvite(
          'orang_tua',
          `Orang Tua · ${baseLabel}`,
          linked
        );
        setInviteLabel('');
        onStatusToast(
          `Kode 1 paket berhasil dibuat: Murid (${muridInvite.code}) & Ortu (${ortuInvite.code}).`,
          'success'
        );
      } else {
        const linked =
          inviteRole === 'pengajar' ? [] : inviteStudentId ? [inviteStudentId] : [];
        const created = await onCreateInvite(inviteRole, baseLabel, linked);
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
      setCreating(false);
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
      setCopiedCode(text);
      setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Hak Akses Peran, Kode Undangan &amp; Enkripsi Data
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Kelola akses Admin, Pengajar, Murid, dan Orang Tua (1 paket per siswa),
          edit username/password, serta aktif atau nonaktifkan pengguna.
        </p>
      </div>

      {/* Unified Student & Parent Credentials Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
              <span>Akun Murid &amp; Orang Tua Otomatis (1 Paket per Siswa)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Klik nama murid untuk melihat, mengedit username/password, atau
              menonaktifkan akses murid dan orang tuanya.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={credSearch}
              onChange={(e) => setCredSearch(e.target.value)}
              placeholder="Cari nama murid / NID..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 max-h-72 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
            {filteredCredentials.map((cred) => {
              const selected = cred.studentId === activeCred?.studentId;
              const bothDisabled = !cred.studentEnabled && !cred.parentEnabled;
              const partialDisabled =
                !bothDisabled && (!cred.studentEnabled || !cred.parentEnabled);
              return (
                <button
                  key={cred.studentId}
                  type="button"
                  onClick={() => setSelectedCredStudentId(cred.studentId)}
                  className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                    selected
                      ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-xs font-semibold truncate">
                      {cred.studentName}
                    </span>
                    {bothDisabled && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-rose-600 text-white shrink-0">
                        Nonaktif
                      </span>
                    )}
                    {partialDisabled && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500 text-white shrink-0">
                        Sebagian
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-mono shrink-0 ${
                      selected
                        ? 'text-sky-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {cred.program} · {cred.nid}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {activeCred ? (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {activeCred.studentName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      NID {activeCred.nid} · Wali:{' '}
                      {piiMap[activeCred.studentId]?.parentName || '-'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!editingCred && (
                      <button
                        type="button"
                        onClick={openEditCredential}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#0F4C81] text-white rounded-md hover:bg-[#0c3d68]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit Username &amp; Password</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        void handleTogglePortalRoleEnabled(
                          'both',
                          !(activeCred.studentEnabled && activeCred.parentEnabled)
                        )
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                        activeCred.studentEnabled || activeCred.parentEnabled
                          ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                          : 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-100'
                      }`}
                    >
                      {activeCred.studentEnabled || activeCred.parentEnabled ? (
                        <>
                          <UserX className="w-3.5 h-3.5" />
                          <span>Nonaktifkan Keduanya</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Aktifkan Keduanya</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          `Akun Rapot Bintang Cendekia - ${activeCred.studentName}\nMurid -> Username: ${activeCred.studentUsername} | Password: ${activeCred.studentPassword}\nOrang Tua -> Username: ${activeCred.parentUsername} | Password: ${activeCred.parentPassword}`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      {copiedCode?.includes(activeCred.studentUsername) ? (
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
                </div>

                {editingCred ? (
                  <form
                    onSubmit={handleSaveCredentialEdit}
                    className="space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#0F4C81] dark:text-sky-400">
                          Akun Murid
                        </p>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Username Murid
                          </label>
                          <input
                            type="text"
                            value={editStudentUser}
                            onChange={(e) => setEditStudentUser(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Password Murid
                          </label>
                          <input
                            type="text"
                            value={editStudentPass}
                            onChange={(e) => setEditStudentPass(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                            required
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                          Akun Orang Tua
                        </p>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Username Orang Tua
                          </label>
                          <input
                            type="text"
                            value={editParentUser}
                            onChange={(e) => setEditParentUser(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Password Orang Tua
                          </label>
                          <input
                            type="text"
                            value={editParentPass}
                            onChange={(e) => setEditParentPass(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => void handleResetCredential()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Default</span>
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingCred(false)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Batal</span>
                        </button>
                        <button
                          type="submit"
                          disabled={savingCred}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-md hover:bg-[#0c3d68] disabled:opacity-60"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingCred ? 'Menyimpan...' : 'Simpan'}</span>
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div
                      className={`p-3 rounded-lg border ${
                        activeCred.studentEnabled
                          ? 'bg-white dark:bg-slate-900 border-sky-200 dark:border-sky-800'
                          : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800 opacity-85'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#0F4C81] dark:text-sky-400">
                          Login Murid
                        </p>
                        <span
                          className={`text-[10px] font-semibold ${
                            activeCred.studentEnabled
                              ? 'text-teal-700 dark:text-teal-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {activeCred.studentEnabled ? 'Aktif' : 'Dinonaktifkan'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 font-mono">
                        User:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {activeCred.studentUsername}
                        </strong>
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 font-mono mt-0.5">
                        Pass:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {activeCred.studentPassword}
                        </strong>
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          void handleTogglePortalRoleEnabled(
                            'murid',
                            !activeCred.studentEnabled
                          )
                        }
                        className={`mt-2.5 w-full py-1 px-2 text-[11px] font-semibold rounded border transition-colors ${
                          activeCred.studentEnabled
                            ? 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-300 hover:bg-rose-50'
                            : 'bg-teal-600 border-teal-600 text-white hover:bg-teal-700'
                        }`}
                      >
                        {activeCred.studentEnabled
                          ? 'Nonaktifkan Murid'
                          : 'Aktifkan Murid'}
                      </button>
                    </div>

                    <div
                      className={`p-3 rounded-lg border ${
                        activeCred.parentEnabled
                          ? 'bg-white dark:bg-slate-900 border-teal-200 dark:border-teal-800'
                          : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800 opacity-85'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                          Login Orang Tua
                        </p>
                        <span
                          className={`text-[10px] font-semibold ${
                            activeCred.parentEnabled
                              ? 'text-teal-700 dark:text-teal-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {activeCred.parentEnabled ? 'Aktif' : 'Dinonaktifkan'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 font-mono">
                        User:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {activeCred.parentUsername}
                        </strong>
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 font-mono mt-0.5">
                        Pass:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {activeCred.parentPassword}
                        </strong>
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          void handleTogglePortalRoleEnabled(
                            'orang_tua',
                            !activeCred.parentEnabled
                          )
                        }
                        className={`mt-2.5 w-full py-1 px-2 text-[11px] font-semibold rounded border transition-colors ${
                          activeCred.parentEnabled
                            ? 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-300 hover:bg-rose-50'
                            : 'bg-teal-600 border-teal-600 text-white hover:bg-teal-700'
                        }`}
                      >
                        {activeCred.parentEnabled
                          ? 'Nonaktifkan Ortu'
                          : 'Aktifkan Ortu'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada data siswa.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Generate Role Invite */}
        <form
          onSubmit={handleGenerate}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-base">
            <KeyRound className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <h2>Buat Kode Undangan Google</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Pilih paket <strong>Murid &amp; Orang Tua</strong> untuk menerbitkan
            kode aktivasi akun Google siswa dan wali sekaligus dalam satu
            langkah.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Peran Pengguna
            </label>
            <select
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(e.target.value as InviteTargetRole)
              }
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            >
              <option value="murid_ortu">
                Murid &amp; Orang Tua (Sekaligus 1 Paket)
              </option>
              <option value="murid">Murid Saja</option>
              <option value="orang_tua">Orang Tua Saja</option>
              <option value="pengajar">Pengajar / Pembina</option>
            </select>
          </div>

          {inviteRole !== 'pengajar' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Tautkan ke Siswa
              </label>
              <select
                value={inviteStudentId}
                onChange={(e) => setInviteStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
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
              onChange={(e) => setInviteLabel(e.target.value)}
              placeholder="Contoh: Keluarga Sadewa M. A."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full py-2.5 px-4 bg-[#0F4C81] text-white text-sm font-medium rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
          >
            {creating
              ? 'Membuat Kode...'
              : inviteRole === 'murid_ortu'
              ? 'Terbitkan Kode Murid & Ortu'
              : 'Terbitkan Kode Aktivasi'}
          </button>
        </form>

        {/* Active Invites + Users List */}
        <div className="xl:col-span-2 min-w-0 space-y-6">
          {/* Users Role Table with Edit Name + Activate/Deactivate User */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>Daftar Akun, Penetapan Peran &amp; Status User</span>
            </h2>

            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3">Nama Pengguna</th>
                    <th className="py-2.5 px-3">Peran</th>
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

                    return (
                      <tr
                        key={u.uid}
                        className={isDisabled ? 'opacity-70' : undefined}
                      >
                        <td className="py-3 pr-3">
                          {isEditingName ? (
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
                            </div>
                          )}
                          <p className="text-xs font-mono text-slate-400 dark:text-slate-500">
                            {u.uid.slice(0, 14)}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={u.role}
                            disabled={isBusy}
                            onChange={(e) =>
                              void onUpdateUserRole(
                                u.uid,
                                e.target.value as UserRole,
                                u.linkedStudentIds
                              )
                            }
                            className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md"
                          >
                            <option value="admin">Admin</option>
                            <option value="pengajar">Pengajar</option>
                            <option value="murid">Murid</option>
                            <option value="orang_tua">Orang Tua</option>
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={u.linkedStudentIds[0] || ''}
                            disabled={isBusy}
                            onChange={(e) =>
                              void onUpdateUserRole(
                                u.uid,
                                u.role,
                                e.target.value ? [e.target.value] : []
                              )
                            }
                            className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-md max-w-[180px]"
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
                            disabled={isSelf || isBusy}
                            onClick={() => void handleToggleAccountStatus(u)}
                            title={
                              isSelf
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
                </tbody>
              </table>
            </div>
          </div>

          {/* Invites List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Kode Undangan Terbit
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
                        · {inv.role} · {inv.label}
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
                    {copiedCode === inv.code ? (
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
                  Belum ada kode undangan yang diterbitkan.
                </p>
              )}
            </div>
          </div>

          {/* AES-256-GCM Encrypted PII Summary */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-3">
              <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Status Enkripsi AES-256-GCM Data Pribadi Siswa
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              Seluruh informasi kontak orang tua dan target akademi siswa
              dienkripsi menggunakan Web Crypto AES-256-GCM sebelum disimpan ke
              subkoleksi terisolasi di Firestore.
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
