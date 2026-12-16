import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Lock,
  Search,
  ShieldCheck,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  SiteConfigData,
  Student,
  TemporaryAccount,
  UserAccount,
} from '../types';
import {
  buildBranchFilterOptions,
  isCentralBranchId,
  resolveBranchSelection,
  resolveStudentBranch,
} from '../lib/branches';
import { getStudentNid } from '../lib/nid';

interface BranchPermissionsPanelProps {
  tempAccounts: TemporaryAccount[];
  users: UserAccount[];
  students: Student[];
  siteConfig?: SiteConfigData;
  onToggleTempAdminEditBiodata: (
    accountId: string,
    canEditBiodata: boolean
  ) => Promise<void>;
  onToggleUserAdminEditBiodata?: (
    uid: string,
    canEditBiodata: boolean
  ) => Promise<void>;
  onToggleTempAdminEditGrades?: (
    accountId: string,
    canEditGrades: boolean
  ) => Promise<void>;
  onToggleUserAdminEditGrades?: (
    uid: string,
    canEditGrades: boolean
  ) => Promise<void>;
  onToggleStudentSelfEdit: (
    studentId: string,
    canSelfEditBiodata: boolean
  ) => Promise<void>;
  onRevokeAllStudentSelfEdit?: () => Promise<void>;
  onStatusToast: (msg: string, type?: 'success' | 'error') => void;
}

export const BranchPermissionsPanel: React.FC<BranchPermissionsPanelProps> = ({
  tempAccounts,
  users,
  students,
  siteConfig,
  onToggleTempAdminEditBiodata,
  onToggleUserAdminEditBiodata,
  onToggleTempAdminEditGrades,
  onToggleUserAdminEditGrades,
  onToggleStudentSelfEdit,
  onRevokeAllStudentSelfEdit,
  onStatusToast,
}) => {
  const [adminSearch, setAdminSearch] = useState('');
  const [adminBranchFilter, setAdminBranchFilter] = useState('ALL');
  const [busyAdminId, setBusyAdminId] = useState<string | null>(null);

  const [studentSearch, setStudentSearch] = useState('');
  const [studentBranchFilter, setStudentBranchFilter] = useState('ALL');
  const [studentPermFilter, setStudentPermFilter] = useState<
    'ALL' | 'ALLOWED' | 'LOCKED'
  >('ALL');
  const [busyStudentId, setBusyStudentId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);

  const branchOptions = useMemo(() => {
    const discovered = [
      ...students.map((s) => ({
        branchId: s.branchId,
        branchName: s.branchName,
      })),
      ...tempAccounts.map((a) => ({
        branchId: a.branchId,
        branchName: a.branchName,
      })),
    ];
    return buildBranchFilterOptions(siteConfig, discovered);
  }, [siteConfig, students, tempAccounts]);

  const adminTempAccounts = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    return tempAccounts
      .filter((acc) => acc.role === 'admin')
      .filter((acc) => {
        const resolved = resolveBranchSelection(
          siteConfig,
          acc.branchId,
          acc.branchName
        );
        if (
          adminBranchFilter !== 'ALL' &&
          resolved.branchId !== adminBranchFilter
        ) {
          return false;
        }
        if (!q) return true;
        return (
          acc.displayName.toLowerCase().includes(q) ||
          acc.username.toLowerCase().includes(q) ||
          resolved.branchName.toLowerCase().includes(q)
        );
      });
  }, [tempAccounts, adminSearch, adminBranchFilter, siteConfig]);

  const adminFirebaseUsers = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    return users
      .filter((u) => u.role === 'admin')
      .filter((u) => {
        const resolved = resolveBranchSelection(
          siteConfig,
          u.branchId,
          u.branchName
        );
        if (
          adminBranchFilter !== 'ALL' &&
          resolved.branchId !== adminBranchFilter
        ) {
          return false;
        }
        if (!q) return true;
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q) ||
          resolved.branchName.toLowerCase().includes(q)
        );
      });
  }, [users, adminSearch, adminBranchFilter, siteConfig]);

  const totalAdminCount =
    tempAccounts.filter((a) => a.role === 'admin').length +
    users.filter((u) => u.role === 'admin').length;
  const permittedAdminCount =
    tempAccounts.filter((a) => a.role === 'admin' && a.canEditBiodata).length +
    users.filter((u) => u.role === 'admin' && u.canEditBiodata).length;

  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => {
      const aPerm = a.canSelfEditBiodata ? 0 : 1;
      const bPerm = b.canSelfEditBiodata ? 0 : 1;
      if (aPerm !== bPerm) return aPerm - bPerm;
      const ao = a.registrationOrder ?? 999999;
      const bo = b.registrationOrder ?? 999999;
      if (ao !== bo) return ao - bo;
      return a.name.localeCompare(b.name);
    });
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return sortedStudents.filter((s) => {
      const branch = resolveStudentBranch(s, siteConfig);
      if (
        studentBranchFilter !== 'ALL' &&
        branch.branchId !== studentBranchFilter
      ) {
        return false;
      }
      if (studentPermFilter === 'ALLOWED' && !s.canSelfEditBiodata) {
        return false;
      }
      if (studentPermFilter === 'LOCKED' && s.canSelfEditBiodata) {
        return false;
      }
      if (!q) return true;
      const nid = getStudentNid(s).toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        nid.includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        s.program.toLowerCase().includes(q) ||
        branch.branchName.toLowerCase().includes(q)
      );
    });
  }, [
    sortedStudents,
    studentSearch,
    studentBranchFilter,
    studentPermFilter,
    siteConfig,
  ]);

  const permittedStudentCount = useMemo(
    () => students.filter((s) => Boolean(s.canSelfEditBiodata)).length,
    [students]
  );

  const handleToggleAdminTemp = async (acc: TemporaryAccount) => {
    const next = !acc.canEditBiodata;
    setBusyAdminId(acc.id);
    try {
      await onToggleTempAdminEditBiodata(acc.id, next);
      onStatusToast(
        next
          ? `Izin edit biodata diaktifkan untuk @${acc.username}.`
          : `Izin edit biodata dicabut dari @${acc.username}.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui izin admin cabang.',
        'error'
      );
    } finally {
      setBusyAdminId(null);
    }
  };

  const handleToggleAdminUser = async (u: UserAccount) => {
    if (!onToggleUserAdminEditBiodata) return;
    const next = !u.canEditBiodata;
    setBusyAdminId(u.uid);
    try {
      await onToggleUserAdminEditBiodata(u.uid, next);
      onStatusToast(
        next
          ? `Izin edit biodata diaktifkan untuk ${u.displayName}.`
          : `Izin edit biodata dicabut dari ${u.displayName}.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui izin admin cabang.',
        'error'
      );
    } finally {
      setBusyAdminId(null);
    }
  };

  const handleToggleAdminTempGrades = async (acc: TemporaryAccount) => {
    if (!onToggleTempAdminEditGrades) return;
    const next = !acc.canEditGrades;
    setBusyAdminId(`${acc.id}:grades`);
    try {
      await onToggleTempAdminEditGrades(acc.id, next);
      onStatusToast(
        next
          ? `Izin edit nilai diaktifkan untuk @${acc.username}.`
          : `Izin edit nilai dicabut dari @${acc.username}.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui izin nilai admin cabang.',
        'error'
      );
    } finally {
      setBusyAdminId(null);
    }
  };

  const handleToggleAdminUserGrades = async (u: UserAccount) => {
    if (!onToggleUserAdminEditGrades) return;
    const next = !u.canEditGrades;
    setBusyAdminId(`${u.uid}:grades`);
    try {
      await onToggleUserAdminEditGrades(u.uid, next);
      onStatusToast(
        next
          ? `Izin edit nilai diaktifkan untuk ${u.displayName}.`
          : `Izin edit nilai dicabut dari ${u.displayName}.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui izin nilai admin cabang.',
        'error'
      );
    } finally {
      setBusyAdminId(null);
    }
  };

  const handleToggleStudent = async (stu: Student) => {
    const next = !stu.canSelfEditBiodata;
    setBusyStudentId(stu.id);
    try {
      await onToggleStudentSelfEdit(stu.id, next);
      onStatusToast(
        next
          ? `${stu.name} kini diizinkan mengubah biodata.`
          : `Izin ubah biodata untuk ${stu.name} dikunci kembali.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui izin peserta.',
        'error'
      );
    } finally {
      setBusyStudentId(null);
    }
  };

  const handleRevokeAllStudents = async () => {
    if (!onRevokeAllStudentSelfEdit || permittedStudentCount === 0) return;
    setRevokingAll(true);
    try {
      await onRevokeAllStudentSelfEdit();
      onStatusToast('Semua izin ubah biodata peserta dikunci kembali.', 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal mengunci izin peserta.',
        'error'
      );
    } finally {
      setRevokingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
          <ShieldCheck className="w-4 h-4" />
          <span>Kontrol Izin Edit Biodata &amp; Nilai (Khusus Team IT)</span>
        </div>
        <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
          Setting Izin Akses Admin Cabang &amp; Peserta
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
          Secara bawaan, Admin Cabang hanya dapat melihat data dan mengelola absensi. Aktifkan izin di bawah ini secara spesifik jika Admin Cabang perlu mengoreksi nilai rapot yang salah atau mengubah biodata peserta cabangnya. Admin Sekretariat Pusat otomatis memiliki akses operasional penuh kecuali menu Integrasi &amp; Sistem.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Akun Admin Cabang
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {totalAdminCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Terdaftar di sistem login
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Admin Cabang Diizinkan Edit
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {permittedAdminCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Dapat ubah biodata peserta cabangnya
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Peserta Diizinkan Ubah Sendiri
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0F4C81] dark:text-sky-400 mt-1">
            {permittedStudentCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Selektif per peserta terpilih saja
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Peserta Terkunci (Lihat Saja)
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {Math.max(0, students.length - permittedStudentCount)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Dari total {students.length} peserta aktif
          </p>
        </div>
      </div>

      {/* Section 1: Admin Cabang Biodata Edit Permission */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
              <span>1. Izin Edit Biodata &amp; Nilai Admin Cabang</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Admin Cabang dapat mengubah biodata/NID atau mengoreksi nilai rapot yang salah khusus untuk peserta di cabangnya jika izin Team IT diaktifkan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={adminSearch}
                onChange={(e) => setAdminSearch(e.target.value)}
                placeholder="Cari admin atau cabang..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              />
            </div>
            <select
              value={adminBranchFilter}
              onChange={(e) => setAdminBranchFilter(e.target.value)}
              aria-label="Filter cabang admin"
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">Semua Cabang</option>
              {branchOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {adminTempAccounts.length === 0 && adminFirebaseUsers.length === 0 ? (
          <div className="p-6 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-500 dark:text-slate-400">
            Belum ada akun Admin Cabang yang sesuai filter. Buat akun Admin Cabang melalui menu{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              Hak Akses &amp; Enkripsi
            </strong>
            .
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {adminTempAccounts.map((acc) => {
              const branch = resolveBranchSelection(
                siteConfig,
                acc.branchId,
                acc.branchName
              );
              const isCentral = isCentralBranchId(branch.branchId);
              const allowed = isCentral || Boolean(acc.canEditBiodata);
              const allowedGrades = isCentral || Boolean(acc.canEditGrades);
              const isBusyBio = busyAdminId === acc.id;
              const isBusyGrades = busyAdminId === `${acc.id}:grades`;
              return (
                <div
                  key={acc.id}
                  className="p-3.5 sm:px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {acc.displayName}
                      </span>
                      <span className="text-xs font-mono text-[#0F4C81] dark:text-sky-400 font-semibold">
                        @{acc.username}
                      </span>
                      {isCentral && (
                        <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300">
                          Admin Pusat (Akses Penuh Non-Sistem)
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          allowed
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {allowed ? (
                          <>
                            <Unlock className="w-3 h-3" />
                            <span>Bisa Edit Biodata</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>Biodata Terkunci</span>
                          </>
                        )}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          allowedGrades
                            ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {allowedGrades ? (
                          <>
                            <Unlock className="w-3 h-3" />
                            <span>Bisa Edit Nilai</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>Nilai Terkunci</span>
                          </>
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{branch.branchName}</span>
                      <span>·</span>
                      <span>
                        Status akun:{' '}
                        {acc.status === 'active' ? 'Aktif' : 'Dinonaktifkan'}
                      </span>
                    </p>
                  </div>

                  {!isCentral && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusyBio}
                        onClick={() => void handleToggleAdminTemp(acc)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                          allowed
                            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950'
                            : 'bg-[#0F4C81] border-[#0F4C81] text-white hover:bg-[#0c3d68]'
                        }`}
                      >
                        {allowed ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>{isBusyBio ? 'Menyimpan...' : 'Cabut Biodata'}</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>{isBusyBio ? 'Menyimpan...' : 'Izinkan Biodata'}</span>
                          </>
                        )}
                      </button>

                      {onToggleTempAdminEditGrades && (
                        <button
                          type="button"
                          disabled={isBusyGrades}
                          onClick={() => void handleToggleAdminTempGrades(acc)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                            allowedGrades
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950'
                              : 'bg-teal-700 border-teal-700 text-white hover:bg-teal-800'
                          }`}
                        >
                          {allowedGrades ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>{isBusyGrades ? 'Menyimpan...' : 'Cabut Edit Nilai'}</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>{isBusyGrades ? 'Menyimpan...' : 'Izinkan Edit Nilai'}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {adminFirebaseUsers.map((u) => {
              const branch = resolveBranchSelection(
                siteConfig,
                u.branchId,
                u.branchName
              );
              const isCentral = isCentralBranchId(branch.branchId);
              const allowed = isCentral || Boolean(u.canEditBiodata);
              const allowedGrades = isCentral || Boolean(u.canEditGrades);
              const isBusyBio = busyAdminId === u.uid;
              const isBusyGrades = busyAdminId === `${u.uid}:grades`;
              return (
                <div
                  key={u.uid}
                  className="p-3.5 sm:px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {u.displayName}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Google ({u.uid.slice(0, 8)}...)
                      </span>
                      {isCentral && (
                        <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300">
                          Admin Pusat (Akses Penuh Non-Sistem)
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          allowed
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {allowed ? (
                          <>
                            <Unlock className="w-3 h-3" />
                            <span>Bisa Edit Biodata</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>Biodata Terkunci</span>
                          </>
                        )}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          allowedGrades
                            ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {allowedGrades ? (
                          <>
                            <Unlock className="w-3 h-3" />
                            <span>Bisa Edit Nilai</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>Nilai Terkunci</span>
                          </>
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {branch.branchName} · Akun Google
                    </p>
                  </div>

                  {!isCentral && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onToggleUserAdminEditBiodata && (
                        <button
                          type="button"
                          disabled={isBusyBio}
                          onClick={() => void handleToggleAdminUser(u)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                            allowed
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950'
                              : 'bg-[#0F4C81] border-[#0F4C81] text-white hover:bg-[#0c3d68]'
                          }`}
                        >
                          {allowed ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>{isBusyBio ? 'Menyimpan...' : 'Cabut Biodata'}</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>{isBusyBio ? 'Menyimpan...' : 'Izinkan Biodata'}</span>
                            </>
                          )}
                        </button>
                      )}
                      {onToggleUserAdminEditGrades && (
                        <button
                          type="button"
                          disabled={isBusyGrades}
                          onClick={() => void handleToggleAdminUserGrades(u)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                            allowedGrades
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950'
                              : 'bg-teal-700 border-teal-700 text-white hover:bg-teal-800'
                          }`}
                        >
                          {allowedGrades ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>{isBusyGrades ? 'Menyimpan...' : 'Cabut Edit Nilai'}</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>{isBusyGrades ? 'Menyimpan...' : 'Izinkan Edit Nilai'}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Selective Per-Student Self-Edit Permission */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
              <span>2. Izin Ubah Biodata Peserta (Selektif Per Peserta)</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Pilih peserta tertentu saja yang diizinkan mengubah biodatanya sendiri di portal peserta (tidak terbuka untuk semua peserta).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permittedStudentCount > 0 && onRevokeAllStudentSelfEdit && (
              <button
                type="button"
                disabled={revokingAll}
                onClick={() => void handleRevokeAllStudents()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 disabled:opacity-60"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {revokingAll
                    ? 'Mengunci...'
                    : `Kunci Semua (${permittedStudentCount})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Cari nama peserta atau NID..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
            />
          </div>

          <select
            value={studentBranchFilter}
            onChange={(e) => setStudentBranchFilter(e.target.value)}
            aria-label="Filter cabang peserta"
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">Semua Cabang ({students.length})</option>
            {branchOptions.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={studentPermFilter}
            onChange={(e) =>
              setStudentPermFilter(
                e.target.value as 'ALL' | 'ALLOWED' | 'LOCKED'
              )
            }
            aria-label="Filter status izin peserta"
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">Semua Status Izin</option>
            <option value="ALLOWED">
              Diizinkan Ubah ({permittedStudentCount})
            </option>
            <option value="LOCKED">
              Terkunci ({Math.max(0, students.length - permittedStudentCount)})
            </option>
          </select>
        </div>

        {/* Students Permission Table */}
        {filteredStudents.length === 0 ? (
          <div className="p-6 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-500 dark:text-slate-400">
            Tidak ada peserta yang sesuai filter pencarian.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3.5">Peserta Didik</th>
                  <th className="py-2.5 px-3">NID</th>
                  <th className="py-2.5 px-3">Cabang</th>
                  <th className="py-2.5 px-3">Status Izin</th>
                  <th className="py-2.5 px-3.5 text-right">Pengaturan Team IT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredStudents.map((stu) => {
                  const branch = resolveStudentBranch(stu, siteConfig);
                  const nid = getStudentNid(stu);
                  const allowed = Boolean(stu.canSelfEditBiodata);
                  const isBusy = busyStudentId === stu.id;
                  return (
                    <tr
                      key={stu.id}
                      className={
                        allowed
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                          : 'bg-white dark:bg-slate-900'
                      }
                    >
                      <td className="py-2.5 px-3.5">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {stu.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {stu.program} · {stu.gender}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-[#0F4C81] dark:text-sky-300">
                        {nid}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {branch.branchName}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            allowed
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {allowed ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Bisa Ubah Sendiri</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>Terkunci</span>
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-right">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleStudent(stu)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                            allowed
                              ? 'bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950'
                              : 'bg-[#0F4C81] border-[#0F4C81] text-white hover:bg-[#0c3d68]'
                          }`}
                        >
                          {allowed ? (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>{isBusy ? 'Menyimpan...' : 'Cabut Izin'}</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3" />
                              <span>{isBusy ? 'Menyimpan...' : 'Izinkan Ubah'}</span>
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
        )}
      </section>
    </div>
  );
};
