import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  GraduationCap,
  QrCode,
  Search,
  Users,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceStatus,
  GenderType,
  SiteConfigData,
  Student,
  UserRole,
} from '../types';
import {
  buildBranchFilterOptions,
  resolveStudentBranch,
} from '../lib/branches';
import { getStudentNid } from '../lib/nid';
import { getTodayDateKey } from '../lib/attendance';
import type { NavTab } from './Sidebar';

interface AttendanceRecapPanelProps {
  roleView: UserRole;
  students: Student[];
  records: AttendanceRecord[];
  siteConfig: SiteConfigData;
  lockedBranchId?: string;
  onNavigate: (tab: NavTab) => void;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
}

type PeriodMode = 'TODAY' | 'MONTH' | 'ALL';

const STANDARD_CATEGORIES = [
  'TNI',
  'POLRI',
  'KEDINASAN',
  'CPNS',
  'PPPK',
  'BUMN',
  'TNI/POLRI',
];

interface StudentRecapRow {
  student: Student;
  nid: string;
  branchId: string;
  branchName: string;
  program: string;
  gender: GenderType;
  hadir: number;
  terlambat: number;
  izin: number;
  sakit: number;
  belumHadir: number;
  expectedDays: number;
  attendancePct: number;
  lastStatus: AttendanceStatus | null;
  lastDateKey: string | null;
  lastTimeLabel: string | null;
  lastIsLate: boolean;
}

interface GroupRecapRow {
  key: string;
  label: string;
  totalStudents: number;
  hadir: number;
  terlambat: number;
  izin: number;
  sakit: number;
  belumHadir: number;
  expectedTotal: number;
  attendancePct: number;
}

function getCurrentMonthKey(): string {
  return getTodayDateKey().slice(0, 7);
}

function formatDateId(dateKey?: string | null): string {
  if (!dateKey) return '-';
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const [y, m, d] = parts;
  return `${d}/${m}/${y}`;
}

function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx)) return monthKey;
  return new Date(year, monthIdx, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

function formatTimeId(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildGroupRow(
  key: string,
  label: string,
  rows: StudentRecapRow[]
): GroupRecapRow {
  let hadir = 0;
  let terlambat = 0;
  let izin = 0;
  let sakit = 0;
  let belumHadir = 0;
  let expectedTotal = 0;

  for (const r of rows) {
    hadir += r.hadir;
    terlambat += r.terlambat;
    izin += r.izin;
    sakit += r.sakit;
    belumHadir += r.belumHadir;
    expectedTotal += r.expectedDays;
  }

  return {
    key,
    label,
    totalStudents: rows.length,
    hadir,
    terlambat,
    izin,
    sakit,
    belumHadir,
    expectedTotal,
    attendancePct:
      expectedTotal > 0 ? Math.round((hadir / expectedTotal) * 100) : 0,
  };
}

function getPctBarClass(pct: number): string {
  if (pct >= 80) return 'bg-emerald-500';
  if (pct >= 50) return 'bg-amber-500';
  return 'bg-rose-500';
}

function getPctTextClass(pct: number): string {
  if (pct >= 80) return 'text-emerald-700 dark:text-emerald-400';
  if (pct >= 50) return 'text-amber-700 dark:text-amber-400';
  return 'text-rose-700 dark:text-rose-400';
}

export const AttendanceRecapPanel: React.FC<AttendanceRecapPanelProps> = ({
  roleView,
  students,
  records,
  siteConfig,
  lockedBranchId,
  onNavigate,
  onStatusToast,
}) => {
  const [periodMode, setPeriodMode] = useState<PeriodMode>('MONTH');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateKey());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    lockedBranchId || 'ALL'
  );
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedGender, setSelectedGender] = useState<'ALL' | GenderType>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const effectiveBranchId = lockedBranchId || selectedBranchId;

  const branchOptions = useMemo(
    () => buildBranchFilterOptions(siteConfig, students),
    [siteConfig, students]
  );

  const lockedBranchName = useMemo(() => {
    if (!lockedBranchId) return '';
    return (
      branchOptions.find((b) => b.id === lockedBranchId)?.name || lockedBranchId
    );
  }, [branchOptions, lockedBranchId]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_CATEGORIES);
    for (const s of students) {
      const prog = String(s.program || '').trim().toUpperCase();
      if (prog) set.add(prog);
    }
    return Array.from(set);
  }, [students]);

  const studentMetaList = useMemo(() => {
    return students.map((student) => {
      const resolved = resolveStudentBranch(student, siteConfig);
      return {
        student,
        nid: getStudentNid(student),
        branchId: resolved.branchId,
        branchName: resolved.branchName,
        program: String(student.program || 'TNI').trim().toUpperCase(),
      };
    });
  }, [students, siteConfig]);

  const periodRecords = useMemo(() => {
    if (periodMode === 'TODAY') {
      return records.filter((r) => r.dateKey === selectedDate);
    }
    if (periodMode === 'MONTH') {
      return records.filter((r) => (r.dateKey || '').startsWith(selectedMonth));
    }
    return records;
  }, [records, periodMode, selectedDate, selectedMonth]);

  // Deduplicate records per (studentId, dateKey), keeping latest check-in timestamp
  const recordsByStudent = useMemo(() => {
    const map = new Map<string, Map<string, AttendanceRecord>>();
    for (const rec of periodRecords) {
      if (!rec.studentId || !rec.dateKey) continue;
      let byDate = map.get(rec.studentId);
      if (!byDate) {
        byDate = new Map<string, AttendanceRecord>();
        map.set(rec.studentId, byDate);
      }
      const existing = byDate.get(rec.dateKey);
      if (
        !existing ||
        String(rec.checkedInAtIso || '') >= String(existing.checkedInAtIso || '')
      ) {
        byDate.set(rec.dateKey, rec);
      }
    }
    return map;
  }, [periodRecords]);

  // Distinct active attendance dates across the selected period scope
  const periodRecordedDates = useMemo(() => {
    const set = new Set<string>();
    for (const rec of periodRecords) {
      if (rec.dateKey) set.add(rec.dateKey);
    }
    return Array.from(set).sort();
  }, [periodRecords]);

  const expectedDays = useMemo(() => {
    if (periodRecordedDates.length > 0) return periodRecordedDates.length;
    return periodMode === 'TODAY' ? 1 : 0;
  }, [periodRecordedDates.length, periodMode]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const allRecapRows = useMemo<StudentRecapRow[]>(() => {
    return studentMetaList
      .map(({ student, nid, branchId, branchName, program }) => {
        const byDate = recordsByStudent.get(student.id);
        let hadir = 0;
        let terlambat = 0;
        let izin = 0;
        let sakit = 0;
        let lastRec: AttendanceRecord | null = null;

        if (byDate) {
          for (const rec of byDate.values()) {
            if (rec.status === 'HADIR') {
              hadir += 1;
              if (rec.isLate) terlambat += 1;
            } else if (rec.status === 'IZIN') {
              izin += 1;
            } else if (rec.status === 'SAKIT') {
              sakit += 1;
            }
            if (
              !lastRec ||
              String(rec.dateKey || '') > String(lastRec.dateKey || '') ||
              (rec.dateKey === lastRec.dateKey &&
                String(rec.checkedInAtIso || '') >
                  String(lastRec.checkedInAtIso || ''))
            ) {
              lastRec = rec;
            }
          }
        }

        const recordedTotal = hadir + izin + sakit;
        const belumHadir = Math.max(0, expectedDays - recordedTotal);
        const attendancePct =
          expectedDays > 0 ? Math.round((hadir / expectedDays) * 100) : 0;

        return {
          student,
          nid,
          branchId,
          branchName,
          program,
          gender: student.gender,
          hadir,
          terlambat,
          izin,
          sakit,
          belumHadir,
          expectedDays,
          attendancePct,
          lastStatus: lastRec ? lastRec.status : null,
          lastDateKey: lastRec ? lastRec.dateKey : null,
          lastTimeLabel: lastRec ? formatTimeId(lastRec.checkedInAtIso) : null,
          lastIsLate: Boolean(lastRec?.isLate),
        };
      })
      .sort((a, b) => a.student.name.localeCompare(b.student.name, 'id'));
  }, [studentMetaList, recordsByStudent, expectedDays]);

  const matchesSearch = (row: StudentRecapRow): boolean => {
    if (!normalizedQuery) return true;
    const hay = [
      row.student.name,
      row.nid,
      row.student.nis,
      row.branchName,
      row.program,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(normalizedQuery);
  };

  // Branch summary keeps all branches visible (unless lockedBranchId) so rows are clickable toggles
  const branchRecapRows = useMemo<GroupRecapRow[]>(() => {
    const base = allRecapRows.filter((row) => {
      if (lockedBranchId && row.branchId !== lockedBranchId) return false;
      if (selectedCategory !== 'ALL' && row.program !== selectedCategory) return false;
      if (selectedGender !== 'ALL' && row.gender !== selectedGender) return false;
      if (!matchesSearch(row)) return false;
      return true;
    });

    const map = new Map<string, { label: string; rows: StudentRecapRow[] }>();
    for (const opt of branchOptions) {
      if (lockedBranchId && opt.id !== lockedBranchId) continue;
      map.set(opt.id, { label: opt.name, rows: [] });
    }
    for (const row of base) {
      let bucket = map.get(row.branchId);
      if (!bucket) {
        bucket = { label: row.branchName, rows: [] };
        map.set(row.branchId, bucket);
      }
      bucket.rows.push(row);
    }

    return Array.from(map.entries())
      .map(([key, bucket]) => buildGroupRow(key, bucket.label, bucket.rows))
      .sort((a, b) => b.totalStudents - a.totalStudents || a.label.localeCompare(b.label, 'id'));
  }, [
    allRecapRows,
    branchOptions,
    lockedBranchId,
    selectedCategory,
    selectedGender,
    normalizedQuery,
  ]);

  // Category summary keeps all categories visible so rows are clickable toggles
  const categoryRecapRows = useMemo<GroupRecapRow[]>(() => {
    const base = allRecapRows.filter((row) => {
      if (effectiveBranchId !== 'ALL' && row.branchId !== effectiveBranchId) return false;
      if (selectedGender !== 'ALL' && row.gender !== selectedGender) return false;
      if (!matchesSearch(row)) return false;
      return true;
    });

    const map = new Map<string, StudentRecapRow[]>();
    for (const row of base) {
      const list = map.get(row.program) || [];
      list.push(row);
      map.set(row.program, list);
    }

    return Array.from(map.entries())
      .map(([key, rows]) => buildGroupRow(key, key, rows))
      .sort((a, b) => b.totalStudents - a.totalStudents || a.label.localeCompare(b.label, 'id'));
  }, [allRecapRows, effectiveBranchId, selectedGender, normalizedQuery]);

  // Final filtered participant rows
  const filteredRows = useMemo<StudentRecapRow[]>(() => {
    return allRecapRows.filter((row) => {
      if (effectiveBranchId !== 'ALL' && row.branchId !== effectiveBranchId) return false;
      if (selectedCategory !== 'ALL' && row.program !== selectedCategory) return false;
      if (selectedGender !== 'ALL' && row.gender !== selectedGender) return false;
      if (!matchesSearch(row)) return false;
      return true;
    });
  }, [
    allRecapRows,
    effectiveBranchId,
    selectedCategory,
    selectedGender,
    normalizedQuery,
  ]);

  const kpi = useMemo(() => {
    const summary = buildGroupRow('ALL', 'Total', filteredRows);
    return summary;
  }, [filteredRows]);

  const filteredRecordCount = useMemo(() => {
    const allowedIds = new Set(filteredRows.map((r) => r.student.id));
    let count = 0;
    for (const rec of periodRecords) {
      if (allowedIds.has(rec.studentId)) count += 1;
    }
    return count;
  }, [filteredRows, periodRecords]);

  const periodLabel =
    periodMode === 'TODAY'
      ? `Tanggal ${formatDateId(selectedDate)}`
      : periodMode === 'MONTH'
      ? `Bulan ${formatMonthLabel(selectedMonth)}`
      : 'Semua Periode';

  const canOpenAttendance =
    roleView === 'team_it' || roleView === 'admin' || roleView === 'pengajar';

  const handleResetFilters = () => {
    if (!lockedBranchId) setSelectedBranchId('ALL');
    setSelectedCategory('ALL');
    setSelectedGender('ALL');
    setSearchQuery('');
  };

  const hasActiveFilter =
    (!lockedBranchId && selectedBranchId !== 'ALL') ||
    selectedCategory !== 'ALL' ||
    selectedGender !== 'ALL' ||
    Boolean(normalizedQuery);

  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      const branchSheetRows = branchRecapRows.map((row, idx) => ({
        No: idx + 1,
        Cabang: row.label,
        'Total Peserta': row.totalStudents,
        Hadir: row.hadir,
        Terlambat: row.terlambat,
        Izin: row.izin,
        Sakit: row.sakit,
        'Belum Hadir': row.belumHadir,
        'Persentase Hadir (%)': row.attendancePct,
      }));
      const wsBranch = XLSX.utils.json_to_sheet(
        branchSheetRows.length > 0
          ? branchSheetRows
          : [{ Keterangan: 'Belum ada data cabang untuk filter ini.' }]
      );
      wsBranch['!cols'] = [
        { wch: 5 },
        { wch: 28 },
        { wch: 14 },
        { wch: 10 },
        { wch: 12 },
        { wch: 10 },
        { wch: 10 },
        { wch: 14 },
        { wch: 20 },
      ];
      XLSX.utils.book_append_sheet(wb, wsBranch, 'Rekap Cabang');

      const categorySheetRows = categoryRecapRows.map((row, idx) => ({
        No: idx + 1,
        'Kategori / Program': row.label,
        'Total Peserta': row.totalStudents,
        Hadir: row.hadir,
        Terlambat: row.terlambat,
        Izin: row.izin,
        Sakit: row.sakit,
        'Belum Hadir': row.belumHadir,
        'Persentase Hadir (%)': row.attendancePct,
      }));
      const wsCategory = XLSX.utils.json_to_sheet(
        categorySheetRows.length > 0
          ? categorySheetRows
          : [{ Keterangan: 'Belum ada data kategori untuk filter ini.' }]
      );
      wsCategory['!cols'] = [
        { wch: 5 },
        { wch: 22 },
        { wch: 14 },
        { wch: 10 },
        { wch: 12 },
        { wch: 10 },
        { wch: 10 },
        { wch: 14 },
        { wch: 20 },
      ];
      XLSX.utils.book_append_sheet(wb, wsCategory, 'Rekap Kategori');

      const detailSheetRows = filteredRows.map((row, idx) => ({
        No: idx + 1,
        Nama: row.student.name,
        NID: row.nid,
        Cabang: row.branchName,
        Kategori: row.program,
        'Putra/Putri': row.gender,
        Hadir: row.hadir,
        Terlambat: row.terlambat,
        Izin: row.izin,
        Sakit: row.sakit,
        'Belum Hadir': row.belumHadir,
        'Hari Tercatat': row.expectedDays,
        'Persentase Hadir (%)': row.attendancePct,
        'Status Terakhir': row.lastStatus
          ? row.lastStatus === 'HADIR' && row.lastIsLate
            ? 'HADIR (TERLAMBAT)'
            : row.lastStatus
          : 'BELUM ADA',
        'Tanggal Terakhir': formatDateId(row.lastDateKey),
        'Jam Terakhir': row.lastTimeLabel || '-',
      }));
      const wsDetail = XLSX.utils.json_to_sheet(
        detailSheetRows.length > 0
          ? detailSheetRows
          : [{ Keterangan: 'Belum ada peserta sesuai filter ini.' }]
      );
      wsDetail['!cols'] = [
        { wch: 5 },
        { wch: 28 },
        { wch: 16 },
        { wch: 24 },
        { wch: 14 },
        { wch: 12 },
        { wch: 8 },
        { wch: 10 },
        { wch: 8 },
        { wch: 8 },
        { wch: 12 },
        { wch: 13 },
        { wch: 20 },
        { wch: 18 },
        { wch: 16 },
        { wch: 12 },
      ];
      XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail Peserta');

      const suffix =
        periodMode === 'TODAY'
          ? selectedDate
          : periodMode === 'MONTH'
          ? selectedMonth
          : 'semua';
      XLSX.writeFile(wb, `rekap-kehadiran-${suffix}.xlsx`);
      onStatusToast('Rekap kehadiran Excel berhasil diunduh.', 'success');
    } catch {
      onStatusToast('Gagal mengekspor rekap kehadiran ke Excel.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Rekap Kehadiran per Cabang & Kategori
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Ringkasan kehadiran untuk {periodLabel} ·{' '}
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {periodRecordedDates.length} hari absensi tercatat
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canOpenAttendance && (
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <QrCode className="h-4 w-4" />
              Absensi Barcode
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0b4f8a] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#093e6d]"
          >
            <Download className="h-4 w-4" />
            Unduh Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {/* Period Mode */}
          <div className="lg:col-span-2">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Calendar className="h-3.5 w-3.5" />
              Periode Rekap
            </label>
            <div className="flex gap-1.5">
              {(
                [
                  { id: 'TODAY', label: 'Hari Ini' },
                  { id: 'MONTH', label: 'Bulan Ini' },
                  { id: 'ALL', label: 'Semua' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriodMode(opt.id)}
                  className={`flex-1 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                    periodMode === opt.id
                      ? 'border-[#0b4f8a] bg-[#0b4f8a] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {periodMode === 'TODAY' && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || getTodayDateKey())}
                className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-[#0b4f8a] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            )}
            {periodMode === 'MONTH' && (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) =>
                  setSelectedMonth(e.target.value || getCurrentMonthKey())
                }
                className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-[#0b4f8a] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            )}
          </div>

          {/* Branch */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Cabang
            </label>
            {lockedBranchId ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {lockedBranchName}
              </div>
            ) : (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#0b4f8a] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Semua Cabang</option>
                {branchOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Category */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Kategori / Program
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#0b4f8a] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Semua Kategori</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Gender */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Putra / Putri
            </label>
            <select
              value={selectedGender}
              onChange={(e) =>
                setSelectedGender(e.target.value as 'ALL' | GenderType)
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#0b4f8a] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="ALL">Semua</option>
              <option value="PUTRA">PUTRA</option>
              <option value="PUTRI">PUTRI</option>
            </select>
          </div>

          {/* Search */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Cari Peserta
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nama / NID / NIS..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#0b4f8a] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {hasActiveFilter && (
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <span>
              Filter aktif: menampilkan{' '}
              <strong className="text-slate-900 dark:text-white">
                {filteredRows.length}
              </strong>{' '}
              peserta.
            </span>
            <button
              type="button"
              onClick={handleResetFilters}
              className="font-medium text-[#0b4f8a] hover:underline dark:text-sky-400"
            >
              Reset Filter
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Peserta</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {kpi.totalStudents}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {branchRecapRows.filter((b) => b.totalStudents > 0).length} cabang aktif
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Hadir</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {kpi.hadir}
            </span>
            <span className={`text-xs font-semibold tabular-nums ${getPctTextClass(kpi.attendancePct)}`}>
              {kpi.attendancePct}%
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Termasuk {kpi.terlambat} terlambat
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Izin / Sakit</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {kpi.izin + kpi.sakit}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {kpi.izin} izin · {kpi.sakit} sakit
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Belum Hadir</span>
            <AlertCircle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
            {kpi.belumHadir}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Dari {kpi.expectedTotal} kewajiban hadir
          </div>
        </div>
      </div>

      {/* Empty Attendance Notice */}
      {filteredRecordCount === 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="text-sm">
              <span className="font-medium">
                Belum ada catatan absensi pada {periodLabel.toLowerCase()}.
              </span>{' '}
              Jumlah peserta terdaftar per cabang dan kategori tetap ditampilkan di
              bawah.
            </div>
          </div>
          {canOpenAttendance && (
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
            >
              <QrCode className="h-3.5 w-3.5" />
              Buka Absensi Barcode
            </button>
          )}
        </div>
      )}

      {/* Summary Tables: Branch & Category */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Rekap per Cabang */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#0b4f8a] dark:text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Rekap per Cabang
              </h3>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {lockedBranchId ? 'Cabang terkunci' : 'Klik baris untuk filter'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[500px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Cabang</th>
                  <th className="px-2.5 py-2.5 text-right font-semibold">Peserta</th>
                  <th className="px-2.5 py-2.5 text-right font-semibold">Hadir</th>
                  <th className="px-2.5 py-2.5 text-right font-semibold">Izin/Sakit</th>
                  <th className="px-2.5 py-2.5 text-right font-semibold">Belum</th>
                  <th className="px-4 py-2.5 text-right font-semibold">% Hadir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {branchRecapRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      Tidak ada data cabang untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  branchRecapRows.map((row) => {
                    const isActive =
                      !lockedBranchId && selectedBranchId === row.key;
                    return (
                      <tr
                        key={row.key}
                        onClick={() => {
                          if (lockedBranchId) return;
                          setSelectedBranchId((prev) =>
                            prev === row.key ? 'ALL' : row.key
                          );
                        }}
                        className={`transition ${
                          lockedBranchId ? '' : 'cursor-pointer'
                        } ${
                          isActive
                            ? 'bg-sky-50 dark:bg-sky-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {row.label}
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                          {row.totalStudents}
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                          {row.hadir}
                          {row.terlambat > 0 && (
                            <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">
                              ({row.terlambat}t)
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-amber-700 dark:text-amber-400">
                          {row.izin + row.sakit}
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-400">
                          {row.belumHadir}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700 sm:block">
                              <div
                                className={`h-full rounded-full ${getPctBarClass(row.attendancePct)}`}
                                style={{ width: `${row.attendancePct}%` }}
                              />
                            </div>
                            <span
                              className={`w-9 text-right font-semibold tabular-nums ${getPctTextClass(row.attendancePct)}`}
                            >
                              {row.attendancePct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Rekap per Kategori */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-[#0b4f8a] dark:text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Rekap per Kategori / Program
              </h3>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Klik baris untuk filter
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[500px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Kategori</th>
                  <th className="px-2.5 py-2.5 text-right font-semibold">Peserta</th>
                  <th className="px-2.5 py-2.5 text-right font-semibold">Hadir</th>
                  <th className="px-2.5 py-2.5 text-right font-semibold">Izin/Sakit</th>
                  <th className="px-2.5 py-2.5 text-right font-semibold">Belum</th>
                  <th className="px-4 py-2.5 text-right font-semibold">% Hadir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {categoryRecapRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      Tidak ada data kategori untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  categoryRecapRows.map((row) => {
                    const isActive = selectedCategory === row.key;
                    return (
                      <tr
                        key={row.key}
                        onClick={() =>
                          setSelectedCategory((prev) =>
                            prev === row.key ? 'ALL' : row.key
                          )
                        }
                        className={`cursor-pointer transition ${
                          isActive
                            ? 'bg-sky-50 dark:bg-sky-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {row.label}
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                          {row.totalStudents}
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                          {row.hadir}
                          {row.terlambat > 0 && (
                            <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">
                              ({row.terlambat}t)
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-amber-700 dark:text-amber-400">
                          {row.izin + row.sakit}
                        </td>
                        <td className="px-2.5 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-400">
                          {row.belumHadir}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700 sm:block">
                              <div
                                className={`h-full rounded-full ${getPctBarClass(row.attendancePct)}`}
                                style={{ width: `${row.attendancePct}%` }}
                              />
                            </div>
                            <span
                              className={`w-9 text-right font-semibold tabular-nums ${getPctTextClass(row.attendancePct)}`}
                            >
                              {row.attendancePct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Detailed Participant Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Detail Kehadiran per Peserta
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Menampilkan {filteredRows.length} peserta
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Nama Peserta</th>
                <th className="px-3 py-2.5 font-semibold">NID</th>
                <th className="px-3 py-2.5 font-semibold">Cabang</th>
                <th className="px-3 py-2.5 font-semibold">Kategori</th>
                <th className="px-3 py-2.5 font-semibold">L/P</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">Hadir</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">Telat</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">Izin</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">Sakit</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">Belum</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">%</th>
                <th className="px-4 py-2.5 font-semibold">Status Terakhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={12}
                    className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    Tidak ada peserta yang cocok dengan filter atau pencarian saat ini.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.student.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {row.student.name}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {row.nid}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                      {row.branchName}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-700 dark:text-slate-300">
                      {row.program}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {row.gender}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                      {row.hadir}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-amber-700 dark:text-amber-400">
                      {row.terlambat}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-sky-700 dark:text-sky-400">
                      {row.izin}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-purple-700 dark:text-purple-400">
                      {row.sakit}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-400">
                      {row.belumHadir}
                    </td>
                    <td
                      className={`px-2.5 py-2.5 text-right font-semibold tabular-nums ${getPctTextClass(row.attendancePct)}`}
                    >
                      {row.attendancePct}%
                    </td>
                    <td className="px-4 py-2.5">
                      {row.lastStatus ? (
                        <div className="flex flex-col">
                          <span
                            className={`font-semibold ${
                              row.lastStatus === 'HADIR'
                                ? row.lastIsLate
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                                : row.lastStatus === 'IZIN'
                                ? 'text-sky-700 dark:text-sky-400'
                                : 'text-purple-700 dark:text-purple-400'
                            }`}
                          >
                            {row.lastStatus === 'HADIR' && row.lastIsLate
                              ? 'HADIR (TERLAMBAT)'
                              : row.lastStatus}
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">
                            {formatDateId(row.lastDateKey)} · {row.lastTimeLabel}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">
                          Belum ada
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
