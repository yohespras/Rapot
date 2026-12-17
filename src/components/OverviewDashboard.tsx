import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  Award,
  Users,
  FileCheck2,
  ArrowRight,
  Lock,
  BarChart2,
  UserPlus,
  Wallet,
  QrCode,
  User,
  PlusCircle,
  Copy,
  Check,
  Link2,
} from 'lucide-react';
import {
  Assessment,
  SiteConfigData,
  Student,
  StudentPayment,
  StudentRegistration,
  UserRole,
} from '../types';
import { isCompetencyCategory, isTniOrPolriProgram } from '../lib/categories';
import {
  buildBranchFilterOptions,
  resolveAssessmentBranch,
} from '../lib/branches';
import { formatRupiah } from '../lib/financeAccess';
import { NavTab } from './Sidebar';

interface OverviewDashboardProps {
  roleView: UserRole;
  isCentralAdmin?: boolean;
  canAdminEditGrades?: boolean;
  students: Student[];
  assessments: Assessment[];
  siteConfig?: SiteConfigData;
  registrations?: StudentRegistration[];
  payments?: StudentPayment[];
  canViewFinance?: boolean;
  attendanceActive?: boolean;
  lockedBranchId?: string;
  activeBranchName?: string;
  linkedStudentIds: string[];
  onNavigate: (tab: NavTab, studentId?: string, section?: 'top' | 'grafik') => void;
  onStatusToast?: (msg: string, type?: 'success' | 'error') => void;
  lastSyncedAt?: string;
  isDark: boolean;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  roleView,
  isCentralAdmin = false,
  canAdminEditGrades = false,
  students,
  assessments,
  siteConfig,
  registrations = [],
  payments = [],
  canViewFinance = false,
  attendanceActive = false,
  lockedBranchId,
  activeBranchName,
  linkedStudentIds,
  onNavigate,
  onStatusToast,
  lastSyncedAt,
  isDark,
}) => {
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const participantLoginUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?akses=peserta`
      : '/?akses=peserta';
  const participantRegisterUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?view=register`
      : '/?view=register';

  const handleCopyLink = async (url: string, label: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const el = document.createElement('textarea');
        el.value = url;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedLink(url);
      setTimeout(() => {
        setCopiedLink((prev) => (prev === url ? null : prev));
      }, 2200);
      onStatusToast?.(`${label} berhasil disalin.`, 'success');
    } catch {
      onStatusToast?.(`Gagal menyalin ${label.toLowerCase()}.`, 'error');
    }
  };
  const [rankBranchFilter, setRankBranchFilter] = useState<string>(
    lockedBranchId || 'ALL'
  );
  const effectiveRankBranch = lockedBranchId || rankBranchFilter;
  const isLearnerSide = roleView === 'murid' || roleView === 'orang_tua';
  const canInputGrades =
    roleView === 'team_it' ||
    (roleView === 'admin' && (isCentralAdmin || Boolean(canAdminEditGrades)));
  const canOpenAttendance =
    roleView === 'team_it' ||
    roleView === 'admin' ||
    roleView === 'pengajar' ||
    roleView === 'murid';

  const scopedStudents = useMemo(() => {
    if (!isLearnerSide) return students;
    if (linkedStudentIds.length > 0) {
      return students.filter((s) => linkedStudentIds.includes(s.id));
    }
    return students.slice(0, 1);
  }, [isLearnerSide, students, linkedStudentIds]);

  const scopedAssessments = useMemo(() => {
    const stuMap = new Map(scopedStudents.map((s) => [s.id, s]));
    return isLearnerSide
      ? assessments.filter((a) => {
          const stu = stuMap.get(a.studentId);
          if (!stu) return false;
          if (a.category === 'KESAMAPTAAN' && !isTniOrPolriProgram(stu.program)) {
            return false;
          }
          return true;
        })
      : assessments;
  }, [isLearnerSide, scopedStudents, assessments]);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    scopedStudents.forEach((s) => map.set(s.id, s));
    return map;
  }, [scopedStudents]);

  const branchOptions = useMemo(() => {
    const discovered = [
      ...students.map((s) => ({ branchId: s.branchId, branchName: s.branchName })),
      ...assessments.map((a) => ({ branchId: a.branchId, branchName: a.branchName })),
    ];
    return buildBranchFilterOptions(siteConfig, discovered);
  }, [siteConfig, students, assessments]);

  const rankScopedAssessments = useMemo(() => {
    if (isLearnerSide || effectiveRankBranch === 'ALL') return scopedAssessments;
    return scopedAssessments.filter(
      (a) =>
        resolveAssessmentBranch(a, studentById.get(a.studentId), siteConfig)
          .branchId === effectiveRankBranch
    );
  }, [isLearnerSide, effectiveRankBranch, scopedAssessments, studentById, siteConfig]);

  const latestPeriodKey = useMemo(() => {
    const kesPeriods = Array.from(
      new Set(
        scopedAssessments
          .filter((a) => a.category === 'KESAMAPTAAN')
          .map((a) => a.period)
      )
    ).sort();
    return kesPeriods[kesPeriods.length - 1] || '';
  }, [scopedAssessments]);

  const latestAssessments = useMemo(
    () =>
      rankScopedAssessments
        .filter(
          (a) => a.period === latestPeriodKey && a.category === 'KESAMAPTAAN'
        )
        .sort((a, b) =>
          effectiveRankBranch !== 'ALL'
            ? (a.branchRanking ?? a.ranking) - (b.branchRanking ?? b.ranking)
            : a.ranking - b.ranking
        ),
    [rankScopedAssessments, latestPeriodKey, effectiveRankBranch]
  );

  const competencyAssessments = useMemo(
    () =>
      rankScopedAssessments
        .filter((a) => isCompetencyCategory(a.category))
        .sort((a, b) =>
          effectiveRankBranch !== 'ALL'
            ? (a.branchRanking ?? a.ranking) - (b.branchRanking ?? b.ranking)
            : a.ranking - b.ranking
        ),
    [rankScopedAssessments, effectiveRankBranch]
  );

  const monthlyTrendData = useMemo(() => {
    const map = new Map<string, string>();
    scopedAssessments
      .filter((a) => a.category === 'KESAMAPTAAN')
      .forEach((a) => map.set(a.period, a.periodLabel));

    const periods = Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, label]) => ({ key, label }));

    return periods.map((p) => {
      const items = scopedAssessments.filter(
        (a) => a.period === p.key && a.category === 'KESAMAPTAAN'
      );
      const putra = items.filter((a) => a.gender === 'PUTRA');
      const putri = items.filter((a) => a.gender === 'PUTRI');

      const avgAll =
        items.length > 0
          ? Number(
              (
                items.reduce((acc, x) => acc + x.totalNilai, 0) / items.length
              ).toFixed(2)
            )
          : 0;
      const avgPutra =
        putra.length > 0
          ? Number(
              (
                putra.reduce((acc, x) => acc + x.totalNilai, 0) / putra.length
              ).toFixed(2)
            )
          : 0;
      const avgPutri =
        putri.length > 0
          ? Number(
              (
                putri.reduce((acc, x) => acc + x.totalNilai, 0) / putri.length
              ).toFixed(2)
            )
          : 0;

      return {
        periode: p.label,
        'Rata-rata': avgAll,
        Putra: avgPutra,
        Putri: avgPutri,
      };
    });
  }, [scopedAssessments]);

  const avgLatest = useMemo(() => {
    if (latestAssessments.length === 0) return 0;
    return (
      latestAssessments.reduce((acc, a) => acc + a.totalNilai, 0) /
      latestAssessments.length
    );
  }, [latestAssessments]);

  const topStudent = latestAssessments[0] || competencyAssessments[0];
  const passedKedinasanCount = competencyAssessments.filter(
    (k) => k.statusKelulusan === 'P/L'
  ).length;

  const registrantsStats = useMemo(() => {
    const basePrograms = ['TNI', 'POLRI', 'KEDINASAN', 'CPNS', 'PPPK', 'BUMN'];
    const map = new Map<
      string,
      { program: string; Putra: number; Putri: number; Total: number }
    >();
    basePrograms.forEach((p) =>
      map.set(p, { program: p, Putra: 0, Putri: 0, Total: 0 })
    );
    registrations.forEach((r) => {
      const prog = (r.program || 'LAINNYA').toUpperCase();
      const entry = map.get(prog) || {
        program: prog,
        Putra: 0,
        Putri: 0,
        Total: 0,
      };
      if (r.gender === 'PUTRI') entry.Putri += 1;
      else entry.Putra += 1;
      entry.Total += 1;
      map.set(prog, entry);
    });
    return {
      total: registrations.length,
      putra: registrations.filter((r) => r.gender === 'PUTRA').length,
      putri: registrations.filter((r) => r.gender === 'PUTRI').length,
      baru: registrations.filter((r) => r.status === 'BARU').length,
      diterima: registrations.filter((r) => r.status === 'DITERIMA').length,
      byProgram: Array.from(map.values()),
    };
  }, [registrations]);

  const financeSummary = useMemo(() => {
    const scoped = isLearnerSide
      ? payments.filter((p) => linkedStudentIds.includes(p.studentId))
      : payments;
    const paid = scoped.reduce((sum, p) => sum + p.paidAmount, 0);
    const remaining = scoped.reduce((sum, p) => sum + p.remainingAmount, 0);
    return {
      count: scoped.length,
      paid,
      remaining,
      unpaidOrPartial: scoped.filter((p) => p.status !== 'LUNAS').length,
    };
  }, [payments, isLearnerSide, linkedStudentIds]);

  const roleHeadline: Record<UserRole, { title: string; subtitle: string }> = {
    team_it: {
      title: 'Pusat Kendali Penuh Team IT & Sistem Web',
      subtitle:
        'Kontrol penuh seluruh web: kelola hak akses & user, pengaturan profil bimbel, nilai & rapot PDF, pembayaran, pendaftaran, dan absensi barcode.',
    },
    admin: {
      title: isCentralAdmin
        ? 'Dasbor Operasional Admin Pusat (Semua Cabang)'
        : activeBranchName
        ? `Dasbor Admin Cabang — ${activeBranchName}`
        : 'Dasbor Pemantauan Admin (Cabang + Absensi)',
      subtitle: isCentralAdmin
        ? 'Kontrol operasional penuh semua cabang: input & edit nilai rapot, kelola pendaftaran, biodata/NID, pembayaran, absensi barcode, dan unduh rapot PDF.'
        : canAdminEditGrades
        ? activeBranchName
          ? `Kelola peserta ${activeBranchName}, input & koreksi nilai cabang (sesuai izin Team IT), biodata/NID, absensi barcode, dan unduh rapot PDF resmi.`
          : 'Pemantauan peserta cabang, input & koreksi nilai cabang (sesuai izin Team IT), biodata/NID, absensi barcode, dan unduh rapot PDF resmi.'
        : activeBranchName
        ? `Menampilkan peserta terdaftar pada ${activeBranchName}, kelola biodata/NID cabang, absensi barcode, dan unduh rapot PDF resmi.`
        : 'Pemantauan peserta terdaftar sesuai cabang, kelola biodata/NID, absensi barcode, dan unduh rapot PDF resmi.',
    },
    bendahara: {
      title: 'Dasbor Bendahara & Administrasi Pembayaran',
      subtitle:
        'Kelola tagihan biaya bimbel siswa, catat angsuran dan pelunasan, serta terbitkan kwitansi pembayaran resmi.',
    },
    pengajar: {
      title: 'Dasbor Pembina & Pengajar Bintang Cendikia',
      subtitle:
        'Evaluasi perkembangan Kesamaptaan Jasmani dan SKD Kedinasan serta perbarui catatan pembinaan siswa.',
    },
    murid: {
      title: 'Dasbor Pencapaian Belajar & Jasmani Siswa',
      subtitle:
        'Lihat grafik progres bulanan, peringkat angkatan, catatan pembina, dan unduh rapot PDF resmi.',
    },
    orang_tua: {
      title: 'Portal Pemantauan Orang Tua / Wali Murid',
      subtitle:
        'Pantau perkembangan nilai jasmani dan kompetensi akademik putra-putri Anda secara transparan.',
    },
  };

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickFill = isDark ? '#94a3b8' : '#475569';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#f1f5f9' : '#0f172a',
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 pb-5 sm:pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Bintang Cendekia</span>
            {activeBranchName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#0F4C81] dark:text-sky-400">
                  {activeBranchName}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              Periode Terkini: {latestAssessments[0]?.periodLabel || 'Belum ada periode'}
            </span>
            {lastSyncedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Sinkronisasi Sheets: {lastSyncedAt}</span>
              </>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            {roleHeadline[roleView].title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl leading-relaxed">
            {roleHeadline[roleView].subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canOpenAttendance && (
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                attendanceActive
                  ? 'bg-teal-600 text-white hover:bg-teal-700'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>
                {roleView === 'murid'
                  ? attendanceActive
                    ? 'Scan Barcode Absen (Aktif)'
                    : 'Absensi Barcode'
                  : 'Absensi Barcode & Jadwal'}
              </span>
            </button>
          )}
          {!isLearnerSide && canViewFinance && (
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Wallet className="w-4 h-4" />
              <span>Pembayaran &amp; Biaya</span>
            </button>
          )}
          {canInputGrades && (
            <button
              type="button"
              onClick={() => onNavigate('input-kesamaptaan')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>Input Nilai</span>
            </button>
          )}
          {isLearnerSide && (
            <button
              type="button"
              onClick={() => onNavigate('student-profile', scopedStudents[0]?.id)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <User className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
              <span>Profil &amp; Biodata</span>
            </button>
          )}
          {roleView !== 'bendahara' && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('rapot', scopedStudents[0]?.id, 'grafik')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <BarChart2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                <span>Lihat Grafik</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rapot', scopedStudents[0]?.id, 'top')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-sm font-medium rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
              >
                <span>Buka Rapot &amp; Ekspor PDF</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {roleView === 'admin' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0F4C81] dark:text-sky-300 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>Link Khusus Login Peserta (Murid &amp; Orang Tua)</span>
              </p>
              <p className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate mt-1">
                {participantLoginUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void handleCopyLink(
                  participantLoginUrl,
                  'Link Khusus Login Peserta'
                )
              }
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
            >
              {copiedLink === participantLoginUrl ? (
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

          <div className="bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>Link Formulir Pendaftaran Siswa Baru</span>
              </p>
              <p className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate mt-1">
                {participantRegisterUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void handleCopyLink(
                  participantRegisterUrl,
                  'Link Formulir Pendaftaran'
                )
              }
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedLink === participantRegisterUrl ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Link Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Link Daftar</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {!isLearnerSide && canViewFinance && (
        <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <Wallet className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Ringkasan Administrasi Pembayaran
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Sudah dibayar: <strong className="font-mono">{formatRupiah(financeSummary.paid)}</strong> · Sisa tagihan:{' '}
                <strong className="font-mono text-rose-700 dark:text-rose-400">
                  {formatRupiah(financeSummary.remaining)}
                </strong>{' '}
                ({financeSummary.unpaidOrPartial} tagihan aktif)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('payment-table')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 whitespace-nowrap"
            >
              <span>Tabel Pembayaran</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 rounded-lg hover:bg-emerald-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <span>Ringkasan Biaya</span>
            </button>
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-3">
            <span className="text-xs font-medium">
              {isLearnerSide ? 'Siswa Terhubung' : 'Total Peserta Didik'}
            </span>
            <Users className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {scopedStudents.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            TNI, POLRI, Kedinasan, CPNS, PPPK &amp; BUMN
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-3">
            <span className="text-xs font-medium">Rata-Rata Kesamaptaan</span>
            <TrendingUp className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {avgLatest.toFixed(2)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {latestAssessments[0]?.periodLabel || 'Belum ada data nilai'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-3">
            <span className="text-xs font-medium">
              {isLearnerSide ? 'Peringkat Terbaik' : 'Skor Tertinggi Terkini'}
            </span>
            <Award className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {topStudent ? topStudent.totalNilai.toFixed(2) : '0.00'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 truncate">
            {topStudent
              ? `${topStudent.studentName} · Cabang #${
                  topStudent.branchRanking ?? topStudent.ranking
                } · Semua #${topStudent.ranking}`
              : 'Belum ada data nilai'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-3">
            <span className="text-xs font-medium">
              Kelulusan Kedinasan / ASN / BUMN
            </span>
            <FileCheck2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {passedKedinasanCount} / {competencyAssessments.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>Terlindungi AES-256-GCM</span>
          </p>
        </div>
      </div>

      {/* Main Chart + Leaders Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 xl:gap-6">
        <div className="lg:col-span-2 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Grafik Perkembangan Nilai Berkala
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Perbandingan capaian seluruh periode evaluasi yang tercatat
              </p>
            </div>
            <span className="text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
              Skala Penilaian 0 – 100
            </span>
          </div>

          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyTrendData}
                margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorPutra" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorPutri" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#14b8a6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis
                  dataKey="periode"
                  minTickGap={14}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  axisLine={{ stroke: gridStroke }}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {isLearnerSide ? (
                  <Area
                    type="monotone"
                    dataKey="Rata-rata"
                    name="Total Nilai Siswa"
                    stroke="#0ea5e9"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#colorPutra)"
                  />
                ) : (
                  <>
                    <Area
                      type="monotone"
                      dataKey="Putra"
                      name="Rata-rata Putra"
                      stroke="#0ea5e9"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorPutra)"
                    />
                    <Area
                      type="monotone"
                      dataKey="Putri"
                      name="Rata-rata Putri"
                      stroke="#14b8a6"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorPutri)"
                    />
                  </>
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Ranking / Latest Assessments List */}
        <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {isLearnerSide
                ? 'Rekap Nilai Terbaru'
                : 'Peringkat Tertinggi Terkini'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('rapot')}
              className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              Lihat Semua
            </button>
          </div>

          {!isLearnerSide && branchOptions.length > 0 && (
            <div className="mb-3">
              {lockedBranchId ? (
                <div className="px-2.5 py-1.5 text-xs font-semibold bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 rounded-lg">
                  Cabang Terkunci: {activeBranchName || lockedBranchId}
                </div>
              ) : (
                <select
                  value={rankBranchFilter}
                  onChange={(e) => setRankBranchFilter(e.target.value)}
                  aria-label="Filter cabang peringkat terkini"
                  className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg"
                >
                  <option value="ALL">Semua Cabang (Peringkat Keseluruhan)</option>
                  {branchOptions.map((b) => (
                    <option key={b.id} value={b.id}>
                      Cabang: {b.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto custom-scrollbar max-h-72 pr-1">
            {(latestAssessments.length > 0
              ? latestAssessments
              : competencyAssessments
            ).length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada data peringkat nilai.
              </div>
            ) : (
              (latestAssessments.length > 0
                ? latestAssessments
                : competencyAssessments
              )
                .slice(0, 7)
                .map((item) => {
                  const branchName = resolveAssessmentBranch(
                    item,
                    studentById.get(item.studentId),
                    siteConfig
                  ).branchName;
                  const branchRank = item.branchRanking ?? item.ranking;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate('rapot', item.studentId)}
                      className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 px-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.studentName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Cabang #{branchRank} · Semua #{item.ranking} · {branchName} ·{' '}
                          {item.periodLabel}
                        </p>
                      </div>
                      <span className="text-sm font-semibold font-mono tabular-nums text-[#0F4C81] dark:text-sky-400 shrink-0">
                        {item.totalNilai.toFixed(2)}
                      </span>
                    </button>
                  );
                })
            )}
          </div>
        </div>
      </div>

      {/* Grafik Total Pendaftar Siswa Baru (Admin & Pengajar) */}
      {!isLearnerSide && (
        <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Grafik Total Pendaftar Siswa Baru
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Total: <strong className="text-slate-800 dark:text-slate-200">{registrantsStats.total} Pendaftar</strong> · Putra {registrantsStats.putra} · Putri {registrantsStats.putri} · Baru {registrantsStats.baru} · Diterima {registrantsStats.diterima}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('registrations')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#0F4C81] dark:text-sky-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Kelola Pendaftaran</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-60 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={registrantsStats.byProgram}
                margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis
                  dataKey="program"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  axisLine={{ stroke: gridStroke }}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="Putra"
                  name="Putra"
                  fill="#0ea5e9"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="Putri"
                  name="Putri"
                  fill="#14b8a6"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="Total"
                  name="Total Pendaftar"
                  fill="#0F4C81"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};
