import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  FileStack,
  Search,
  RotateCcw,
  Eye,
  Users,
  Layers,
  Building2,
} from 'lucide-react';
import { Assessment, GenderType, SiteConfigData, Student } from '../types';
import {
  downloadAllRecapExcel,
  generateMasterRecapPdf,
  getRecapGroupForAssessment,
  getRecapGroupLabel,
  RecapCategoryFilter,
} from '../lib/recapExport';
import { generateBulkStudentReportsPdf } from '../lib/pdfExport';
import { getStudentNid } from '../lib/nid';
import {
  buildBranchFilterOptions,
  resolveAssessmentBranch,
} from '../lib/branches';

interface RecapDownloadPanelProps {
  students: Student[];
  assessments: Assessment[];
  siteConfig?: SiteConfigData;
  lockedBranchId?: string;
  activeBranchName?: string;
  onOpenRapot: (studentId: string) => void;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
}

const MONTHS_OPTIONS = [
  { num: '01', label: 'Januari' },
  { num: '02', label: 'Februari' },
  { num: '03', label: 'Maret' },
  { num: '04', label: 'April' },
  { num: '05', label: 'Mei' },
  { num: '06', label: 'Juni' },
  { num: '07', label: 'Juli' },
  { num: '08', label: 'Agustus' },
  { num: '09', label: 'September' },
  { num: '10', label: 'Oktober' },
  { num: '11', label: 'November' },
  { num: '12', label: 'Desember' },
];

export const RecapDownloadPanel: React.FC<RecapDownloadPanelProps> = ({
  students,
  assessments,
  siteConfig,
  lockedBranchId,
  activeBranchName,
  onOpenRapot,
  onStatusToast,
}) => {
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>(
    lockedBranchId || 'ALL'
  );

  useEffect(() => {
    if (lockedBranchId) {
      setBranchFilter(lockedBranchId);
    } else {
      setBranchFilter('ALL');
    }
  }, [lockedBranchId]);
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] =
    useState<RecapCategoryFilter>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | GenderType>('ALL');
  const [exportingMasterPdf, setExportingMasterPdf] = useState(false);
  const [exportingBundlePdf, setExportingBundlePdf] = useState(false);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const branchOptions = useMemo(() => {
    const discovered = [
      ...students.map((s) => ({ branchId: s.branchId, branchName: s.branchName })),
      ...assessments.map((a) => ({ branchId: a.branchId, branchName: a.branchName })),
    ];
    return buildBranchFilterOptions(siteConfig, discovered);
  }, [siteConfig, students, assessments]);

  const branchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    assessments.forEach((a) => {
      const stu = studentById.get(a.studentId);
      const resolved = resolveAssessmentBranch(a, stu, siteConfig);
      counts.set(resolved.branchId, (counts.get(resolved.branchId) || 0) + 1);
    });
    return counts;
  }, [assessments, studentById, siteConfig]);

  const activeBranchLabel = useMemo(() => {
    if (branchFilter === 'ALL') return 'Semua Cabang';
    return (
      branchOptions.find((b) => b.id === branchFilter)?.name || branchFilter
    );
  }, [branchFilter, branchOptions]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    assessments.forEach((a) => {
      const m = a.period.match(/^(\d{4})/);
      if (m) set.add(m[1]);
    });
    if (set.size === 0) set.add('2026');
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [assessments]);

  const filteredAssessments = useMemo(() => {
    return assessments
      .filter((a) => {
        const stu = studentById.get(a.studentId);
        const group = getRecapGroupForAssessment(a, stu);
        const resolvedBranch = resolveAssessmentBranch(a, stu, siteConfig);

        if (branchFilter !== 'ALL' && resolvedBranch.branchId !== branchFilter) {
          return false;
        }
        if (categoryFilter !== 'ALL' && group !== categoryFilter) {
          return false;
        }
        if (genderFilter !== 'ALL' && a.gender !== genderFilter) {
          return false;
        }
        if (yearFilter !== 'ALL' && !a.period.startsWith(yearFilter)) {
          return false;
        }
        if (monthFilter !== 'ALL') {
          const mMatch = a.period.match(/^\d{4}-(\d{2})$/);
          if (!mMatch || mMatch[1] !== monthFilter) return false;
        }
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          const nid = (stu?.nid || '').toLowerCase();
          const nis = (stu?.nis || '').toLowerCase();
          const prog = (stu?.program || '').toLowerCase();
          if (
            !a.studentName.toLowerCase().includes(q) &&
            !nid.includes(q) &&
            !nis.includes(q) &&
            !prog.includes(q) &&
            !resolvedBranch.branchName.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (a.period !== b.period) return b.period.localeCompare(a.period);
        if (a.category !== b.category) return a.category.localeCompare(b.category);
        if (branchFilter !== 'ALL') {
          const bDiff =
            (a.branchRanking ?? a.ranking) - (b.branchRanking ?? b.ranking);
          if (bDiff !== 0) return bDiff;
        }
        return a.ranking - b.ranking;
      });
  }, [
    assessments,
    studentById,
    siteConfig,
    branchFilter,
    categoryFilter,
    genderFilter,
    yearFilter,
    monthFilter,
    search,
  ]);

  const putraAssessments = useMemo(
    () => filteredAssessments.filter((a) => a.gender === 'PUTRA'),
    [filteredAssessments]
  );

  const putriAssessments = useMemo(
    () => filteredAssessments.filter((a) => a.gender === 'PUTRI'),
    [filteredAssessments]
  );

  const stats = useMemo(() => {
    const uniqueAll = new Set(filteredAssessments.map((a) => a.studentId)).size;
    const uniquePutra = new Set(putraAssessments.map((a) => a.studentId)).size;
    const uniquePutri = new Set(putriAssessments.map((a) => a.studentId)).size;

    return {
      totalRows: filteredAssessments.length,
      uniqueStudents: uniqueAll,
      putraRows: putraAssessments.length,
      uniquePutra,
      putriRows: putriAssessments.length,
      uniquePutri,
    };
  }, [filteredAssessments, putraAssessments, putriAssessments]);

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (branchFilter !== 'ALL') parts.push(activeBranchLabel);
    parts.push(
      categoryFilter === 'ALL'
        ? 'Semua Kategori'
        : getRecapGroupLabel(categoryFilter)
    );
    if (monthFilter !== 'ALL') {
      const mLabel =
        MONTHS_OPTIONS.find((m) => m.num === monthFilter)?.label || monthFilter;
      parts.push(mLabel);
    }
    if (yearFilter !== 'ALL') parts.push(yearFilter);
    if (monthFilter === 'ALL' && yearFilter === 'ALL') parts.push('Semua Periode');
    if (genderFilter !== 'ALL') parts.push(genderFilter);
    return parts.join(' · ');
  }, [
    branchFilter,
    activeBranchLabel,
    categoryFilter,
    monthFilter,
    yearFilter,
    genderFilter,
  ]);

  const buildFilterSlug = (genderOverride?: GenderType) => {
    const branchSlug =
      branchFilter === 'ALL'
        ? ''
        : `${activeBranchLabel.replace(/[^a-zA-Z0-9]+/g, '_')}_`;
    const catSlug = categoryFilter === 'ALL' ? 'Semua' : categoryFilter;
    const periodSlug =
      yearFilter !== 'ALL' && monthFilter !== 'ALL'
        ? `${yearFilter}-${monthFilter}`
        : yearFilter !== 'ALL'
        ? yearFilter
        : monthFilter !== 'ALL'
        ? `Bulan_${monthFilter}`
        : 'Semua_Periode';
    const g = genderOverride || (genderFilter === 'ALL' ? '' : genderFilter);
    return `${branchSlug}${catSlug}_${periodSlug}${g ? `_${g}` : ''}`;
  };

  const handleDownloadExcel = (
    targetRows: Assessment[] = filteredAssessments,
    genderTag?: GenderType
  ) => {
    if (targetRows.length === 0) {
      onStatusToast('Tidak ada data nilai yang cocok untuk diunduh.', 'error');
      return;
    }
    const fileName = downloadAllRecapExcel({
      assessments: targetRows,
      studentById,
      filterLabel: buildFilterSlug(genderTag),
    });
    onStatusToast(`Berhasil mengunduh rekapan Excel (${fileName}).`, 'success');
  };

  const handleDownloadMasterPdf = async (
    targetRows: Assessment[] = filteredAssessments,
    genderTag?: GenderType
  ) => {
    if (targetRows.length === 0) {
      onStatusToast('Tidak ada data nilai yang cocok untuk diunduh.', 'error');
      return;
    }
    setExportingMasterPdf(true);
    try {
      const { doc, fileName } = await generateMasterRecapPdf({
        assessments: targetRows,
        studentById,
        filterSummary: genderTag
          ? `${filterSummaryText} · ${genderTag}`
          : filterSummaryText,
        filterSlug: buildFilterSlug(genderTag),
      });
      doc.save(fileName);
      onStatusToast(
        `Berhasil mengunduh PDF Rekapan Master (${fileName}).`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? `Gagal membuat PDF rekapan: ${err.message}`
          : 'Gagal membuat PDF rekapan master.',
        'error'
      );
    } finally {
      setExportingMasterPdf(false);
    }
  };

  const handleDownloadBundlePdf = async (
    targetRows: Assessment[] = filteredAssessments,
    genderTag?: GenderType
  ) => {
    if (targetRows.length === 0) {
      onStatusToast('Tidak ada data nilai yang cocok untuk diunduh.', 'error');
      return;
    }
    setExportingBundlePdf(true);
    try {
      const grouped = new Map<
        string,
        { student: Student; assessments: Assessment[] }
      >();
      targetRows.forEach((a) => {
        const stu = studentById.get(a.studentId);
        if (!stu) return;
        const existing = grouped.get(stu.id);
        if (existing) {
          existing.assessments.push(a);
        } else {
          grouped.set(stu.id, { student: stu, assessments: [a] });
        }
      });

      // Keep Putra cleanly grouped before Putri, sorted alphabetically inside each group
      const entries = Array.from(grouped.values()).sort((a, b) => {
        if (a.student.gender !== b.student.gender) {
          return a.student.gender.localeCompare(b.student.gender);
        }
        return a.student.name.localeCompare(b.student.name);
      });

      if (entries.length === 0) {
        onStatusToast('Data peserta tidak ditemukan untuk bundel PDF.', 'error');
        return;
      }

      const selectedPeriod =
        yearFilter !== 'ALL' && monthFilter !== 'ALL'
          ? `${yearFilter}-${monthFilter}`
          : undefined;
      const scope = selectedPeriod ? 'monthly' : 'all';

      const { doc, fileName, studentCount } =
        await generateBulkStudentReportsPdf(
          entries,
          selectedPeriod,
          scope,
          'admin',
          buildFilterSlug(genderTag)
        );
      doc.save(fileName);
      onStatusToast(
        `Berhasil mengunduh Bundel PDF Rapot & Grafik (${studentCount} peserta).`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? `Gagal membuat bundel PDF: ${err.message}`
          : 'Gagal membuat bundel PDF rapot.',
        'error'
      );
    } finally {
      setExportingBundlePdf(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setBranchFilter(lockedBranchId || 'ALL');
    setMonthFilter('ALL');
    setYearFilter('ALL');
    setCategoryFilter('ALL');
    setGenderFilter('ALL');
  };

  const renderGenderTableSection = (
    gender: GenderType,
    rows: Assessment[],
    uniqueCount: number
  ) => {
    const isPutra = gender === 'PUTRA';
    return (
      <div
        key={gender}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        <div
          className={`px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
            isPutra
              ? 'bg-sky-50/70 dark:bg-sky-950/30'
              : 'bg-teal-50/70 dark:bg-teal-950/30'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`px-2.5 py-0.5 text-xs font-bold rounded-md text-white ${
                isPutra ? 'bg-[#0F4C81]' : 'bg-teal-700'
              }`}
            >
              {gender}
            </span>
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Rekapan Nilai Peserta {isPutra ? 'Putra' : 'Putri'}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({rows.length} baris · {uniqueCount} peserta)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleDownloadExcel(rows, gender)}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel {isPutra ? 'Putra' : 'Putri'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadMasterPdf(rows, gender)}
              disabled={rows.length === 0 || exportingMasterPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-50 dark:bg-sky-950/60 text-[#0F4C81] dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF Master {isPutra ? 'Putra' : 'Putri'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadBundlePdf(rows, gender)}
              disabled={rows.length === 0 || exportingBundlePdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <FileStack className="w-3.5 h-3.5" />
              <span>Bundel Rapot {isPutra ? 'Putra' : 'Putri'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto custom-scrollbar max-h-[380px]">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-3 px-4 w-12">No</th>
                <th className="py-3 px-3">Nama Peserta</th>
                <th className="py-3 px-3">Program</th>
                <th className="py-3 px-3">Jenis Rekapan</th>
                <th className="py-3 px-3">Periode</th>
                <th className="py-3 px-3 text-center">Peringkat</th>
                <th className="py-3 px-3 text-right">Rincian Utama</th>
                <th className="py-3 px-3 text-right">Nilai Akhir</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm text-slate-800 dark:text-slate-200">
              {rows.map((item, index) => {
                const stu = studentById.get(item.studentId);
                const group = getRecapGroupForAssessment(item, stu);
                const isKes = item.category === 'KESAMAPTAAN';
                const isPsi = item.category === 'PSIKOTES';
                const detailText = isKes
                  ? `Bat. A ${item.bateraiA ?? '-'} · Bat. B ${item.bateraiB ?? '-'}`
                  : isPsi
                  ? item.psikotesKecerdasan !== undefined ||
                    item.psikotesKepribadian !== undefined ||
                    item.psikotesKecermatan !== undefined
                    ? `Kec ${item.psikotesKecerdasan ?? '-'} · Kep ${
                        item.psikotesKepribadian ?? '-'
                      } · Kecm ${item.psikotesKecermatan ?? '-'}`
                    : 'Total Psikotes'
                  : `SKD ${item.skdTotal ?? '-'} · Keb ${
                      item.kebugaran?.toFixed(2) ?? '-'
                    }`;

                return (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {index + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {item.studentName}
                      </p>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        NID {getStudentNid(stu)}
                        {stu?.nis && stu.nis !== getStudentNid(stu)
                          ? ` · NIS ${stu.nis}`
                          : ''}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {resolveAssessmentBranch(item, stu, siteConfig).branchName}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {stu?.program || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-medium text-[#0F4C81] dark:text-sky-400">
                      {getRecapGroupLabel(group)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {item.periodLabel}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                      <div className="text-xs font-bold text-[#0F4C81] dark:text-sky-400">
                        Cabang #{item.branchRanking ?? item.ranking}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Semua #{item.ranking}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {detailText}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                      {(item.finalScore ?? item.totalNilai)
                        .toFixed(3)
                        .replace(/\.?0+$/, '')}
                    </td>
                    <td className="py-2.5 px-3 text-center text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {isKes
                        ? 'TERCATAT'
                        : isPsi
                        ? item.psikotes || item.statusKelulusan || '-'
                        : item.statusKelulusan || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenRapot(item.studentId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Rapot</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={10}
                    className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Tidak ada rekapan nilai peserta {isPutra ? 'Putra' : 'Putri'}{' '}
                    yang cocok dengan filter aktif.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Unduh Semua Rekapan Nilai (Putra &amp; Putri Terpisah)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            Data Putra dan Putri dipisahkan otomatis di pratinjau, sheet Excel
            (.xlsx), tabel PDF Rekapan Master, maupun unduhan khusus Putra/Putri.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleDownloadExcel()}
            disabled={stats.totalRows === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Unduh Semua Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadMasterPdf()}
            disabled={stats.totalRows === 0 || exportingMasterPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileText className="w-4 h-4" />
            <span>
              {exportingMasterPdf
                ? 'Menyusun PDF Master...'
                : 'Unduh PDF Rekapan Master'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadBundlePdf()}
            disabled={stats.totalRows === 0 || exportingBundlePdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FileStack className="w-4 h-4" />
            <span>
              {exportingBundlePdf
                ? 'Menyusun Bundel Rapot...'
                : `Unduh Bundel PDF Rapot (${stats.uniqueStudents})`}
            </span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Baris Terfilter</span>
            <Layers className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.totalRows}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Peserta Unik</span>
            <Users className="w-4 h-4 text-slate-600 dark:text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.uniqueStudents}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/60 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#0F4C81] dark:text-sky-300">
            <span>Rekapan PUTRA</span>
            <Users className="w-4 h-4" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#0F4C81] dark:text-sky-300">
            {stats.putraRows}
            <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
              ({stats.uniquePutra} siswa)
            </span>
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-900/60 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-teal-700 dark:text-teal-300">
            <span>Rekapan PUTRI</span>
            <Users className="w-4 h-4" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-300">
            {stats.putriRows}
            <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
              ({stats.uniquePutri} siswi)
            </span>
          </p>
        </div>
      </div>

      {/* Pemisahan Rekapan Nilai per Cabang Bimbel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Building2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <span>
              {lockedBranchId
                ? 'Cakupan Cabang Admin Terkunci'
                : 'Pemisahan Rekapan Nilai per Cabang Bimbel'}
            </span>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Aktif:{' '}
            <strong className="text-[#0F4C81] dark:text-sky-300">
              {lockedBranchId ? activeBranchName || activeBranchLabel : activeBranchLabel}
            </strong>
          </span>
        </div>
        {lockedBranchId ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0F4C81] border border-[#0F4C81] text-white whitespace-nowrap">
              <span>{activeBranchName || activeBranchLabel}</span>
              <span className="font-mono opacity-85">({assessments.length})</span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Admin cabang hanya dapat melihat dan mengunduh rekapan peserta yang terdaftar di cabang ini.
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBranchFilter('ALL')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                branchFilter === 'ALL'
                  ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span>Semua Cabang</span>
              <span className="font-mono opacity-85">({assessments.length})</span>
            </button>
            {branchOptions.map((branch) => {
              const count = branchCounts.get(branch.id) || 0;
              const isSelected = branchFilter === branch.id;
              return (
                <button
                  key={branch.id}
                  type="button"
                  onClick={() => setBranchFilter(branch.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>{branch.name}</span>
                  <span className="font-mono opacity-85">({count})</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          <div className="relative xl:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama peserta, NID, NIS, atau program..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
            />
          </div>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
          >
            <option value="ALL">Semua Bulan</option>
            {MONTHS_OPTIONS.map((m) => (
              <option key={m.num} value={m.num}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
          >
            <option value="ALL">Semua Tahun</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                Tahun {yr}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as RecapCategoryFilter)
            }
            className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
          >
            <option value="ALL">Semua Kategori Nilai</option>
            <option value="KESAMAPTAAN_TNI_POLRI">
              TNI &amp; POLRI (Kesamaptaan)
            </option>
            <option value="PSIKOTES_TNI_POLRI">
              TNI &amp; POLRI (Psikotes)
            </option>
            <option value="SAMAPTAAN_KEDINASAN">
              Samaptaan Kebugaran Kedinasan
            </option>
            <option value="KEDINASAN">Seleksi Kedinasan</option>
            <option value="CPNS">Seleksi CPNS</option>
            <option value="PPPK">Seleksi PPPK</option>
            <option value="BUMN">Seleksi BUMN</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['ALL', 'PUTRA', 'PUTRI'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGenderFilter(g)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  genderFilter === g
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {g === 'ALL' ? 'Tampilkan Putra & Putri (Terpisah)' : g}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Cakupan aktif:{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {filterSummaryText}
              </span>
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 bg-slate-100 dark:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Separated Putra & Putri Preview & Quick Export Cards */}
      <div className="space-y-5">
        {(genderFilter === 'ALL' || genderFilter === 'PUTRA') &&
          renderGenderTableSection('PUTRA', putraAssessments, stats.uniquePutra)}
        {(genderFilter === 'ALL' || genderFilter === 'PUTRI') &&
          renderGenderTableSection('PUTRI', putriAssessments, stats.uniquePutri)}
      </div>
    </div>
  );
};
