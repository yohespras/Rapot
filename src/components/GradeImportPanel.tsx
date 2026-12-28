import React, { useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  Check,
  AlertTriangle,
  X,
  Building2,
  Layers,
} from 'lucide-react';
import {
  Assessment,
  AssessmentCategory,
  GraduationStatus,
  SiteConfigData,
  Student,
} from '../types';
import {
  getCompetencyShortLabel,
  isTniOrPolriProgram,
} from '../lib/categories';
import { getBranchOptions, resolveStudentBranch } from '../lib/branches';
import {
  downloadImportTemplate,
  ParsedImportRow,
  parseGradeImportFile,
} from '../lib/gradeImport';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';

interface GradeImportPanelProps {
  mode: AssessmentCategory;
  kesamaptaanScope?: 'TNI_POLRI' | 'KEDINASAN';
  students: Student[];
  assessments: Assessment[];
  branchFilter?: string;
  branchLabel?: string;
  siteConfig?: SiteConfigData;
  onImportBatch: (
    payloads: Omit<
      Assessment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >[]
  ) => Promise<void>;
  onClose: () => void;
}

export const GradeImportPanel: React.FC<GradeImportPanelProps> = ({
  mode,
  kesamaptaanScope = 'TNI_POLRI',
  students,
  assessments,
  branchFilter = 'ALL',
  branchLabel = 'Semua Cabang',
  siteConfig,
  onImportBatch,
  onClose,
}) => {
  const isKesamaptaan = mode === 'KESAMAPTAAN';
  const isPsikotes = mode === 'PSIKOTES';
  const modeLabel = isKesamaptaan
    ? kesamaptaanScope === 'KEDINASAN'
      ? 'Samaptaan Kebugaran Kedinasan'
      : 'TNI & POLRI (Kesamaptaan)'
    : isPsikotes
    ? 'TNI & POLRI (Psikotes)'
    : getCompetencyShortLabel(mode);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedMonth, setSelectedMonth] = useState('12');
  const [selectedYear, setSelectedYear] = useState('2026');
  const [templateScope, setTemplateScope] = useState<'ALL' | 'CATEGORY'>('ALL');
  const [kedinasanTrackScope, setKedinasanTrackScope] = useState<
    'ALL' | 'KEDINASAN' | 'CPNS' | 'PPPK' | 'BUMN'
  >('ALL');
  const [dragActive, setDragActive] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [templateNotice, setTemplateNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [fileName, setFileName] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [rows, setRows] = useState<ParsedImportRow[]>([]);

  const branchSheetCount = useMemo(() => {
    if (branchFilter && branchFilter !== 'ALL') return 1;
    const configured = getBranchOptions(siteConfig);
    return configured.length > 0 ? configured.length : 1;
  }, [branchFilter, siteConfig]);

  const MONTHS_LIST = [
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

  const defaultPeriod = `${selectedYear}-${selectedMonth}`;
  const defaultPeriodLabel = `${
    MONTHS_LIST.find((m) => m.num === selectedMonth)?.label || 'Desember'
  } ${selectedYear}`;

  const branchStudents = useMemo(() => {
    if (!branchFilter || branchFilter === 'ALL') return students;
    return students.filter(
      (s) => resolveStudentBranch(s, siteConfig).branchId === branchFilter
    );
  }, [students, branchFilter, siteConfig]);

  const { primaryStudents, secondaryStudents } = useMemo(() => {
    const primary: Student[] = [];
    const secondary: Student[] = [];
    const trackOrder: Record<string, number> = {
      KEDINASAN: 0,
      CPNS: 1,
      PPPK: 2,
      BUMN: 3,
    };
    branchStudents.forEach((s) => {
      if (isKesamaptaan) {
        const isPrimary =
          kesamaptaanScope === 'KEDINASAN'
            ? !isTniOrPolriProgram(s.program)
            : isTniOrPolriProgram(s.program);
        if (isPrimary) primary.push(s);
        // Never mix TNI/POLRI into Samaptaan Kedinasan (or vice versa)
      } else if (isPsikotes) {
        if (isTniOrPolriProgram(s.program)) primary.push(s);
      } else if (s.program === mode) {
        primary.push(s);
      } else {
        secondary.push(s);
      }
    });
    if (isKesamaptaan && kesamaptaanScope === 'KEDINASAN') {
      primary.sort((a, b) => {
        const ao = trackOrder[a.program] ?? 99;
        const bo = trackOrder[b.program] ?? 99;
        if (ao !== bo) return ao - bo;
        if (a.gender !== b.gender) return a.gender.localeCompare(b.gender);
        return a.name.localeCompare(b.name);
      });
    }
    return { primaryStudents: primary, secondaryStudents: secondary };
  }, [branchStudents, isKesamaptaan, isPsikotes, kesamaptaanScope, mode]);

  const kedinasanTemplateCount = useMemo(() => {
    if (!(isKesamaptaan && kesamaptaanScope === 'KEDINASAN')) {
      return primaryStudents.length;
    }
    if (kedinasanTrackScope === 'ALL') return primaryStudents.length;
    const filteredCount = primaryStudents.filter(
      (s) => s.program === kedinasanTrackScope
    ).length;
    return filteredCount > 0 ? filteredCount : primaryStudents.length;
  }, [isKesamaptaan, kesamaptaanScope, primaryStudents, kedinasanTrackScope]);

  const templateExportCount = isKesamaptaan
    ? kesamaptaanScope === 'KEDINASAN'
      ? kedinasanTemplateCount
      : primaryStudents.length
    : isPsikotes
    ? primaryStudents.length
    : templateScope === 'ALL'
    ? branchStudents.length
    : primaryStudents.length || branchStudents.length;

  const handleProcessFile = async (file: File) => {
    setParsing(true);
    setFileName(file.name);
    setWarnings([]);
    try {
      const matchPool = branchStudents.length > 0 ? branchStudents : students;
      const result = await parseGradeImportFile(
        file,
        mode,
        matchPool,
        assessments,
        defaultPeriod,
        defaultPeriodLabel,
        kesamaptaanScope
      );
      setRows(result.rows);
      setWarnings(result.warnings);
    } catch (err) {
      setRows([]);
      setWarnings([
        err instanceof Error
          ? `Gagal membaca file: ${err.message}`
          : 'Gagal membaca file Excel / PDF.',
      ]);
    } finally {
      setParsing(false);
    }
  };

  const handleDownloadTemplate = async () => {
    if (downloadingTemplate) return;
    setDownloadingTemplate(true);
    setTemplateNotice('');
    try {
      const res = await downloadImportTemplate(
        mode,
        branchStudents,
        defaultPeriodLabel,
        templateScope === 'ALL',
        assessments,
        defaultPeriod,
        kesamaptaanScope,
        kedinasanTrackScope,
        branchFilter !== 'ALL' ? branchLabel : '',
        siteConfig
      );
      setTemplateNotice(
        `Template ${res.fileName} berhasil diunduh (${res.sheetCount} sheet cabang · ${res.studentCount} peserta).`
      );
    } catch (err) {
      setWarnings((prev) => [
        ...prev,
        err instanceof Error
          ? `Gagal membuat template Excel: ${err.message}`
          : 'Gagal membuat template Excel.',
      ]);
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleProcessFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleProcessFile(file);
  };

  const updateRow = (
    rowKey: string,
    updater: (row: ParsedImportRow) => ParsedImportRow
  ) => {
    setRows((prev) => prev.map((r) => (r.rowKey === rowKey ? updater(r) : r)));
  };

  const handleChangeMatchedStudent = (rowKey: string, nextStudentId: string) => {
    updateRow(rowKey, (row) => {
      const latestKes =
        !isKesamaptaan && !isPsikotes
          ? assessments.find(
              (a) =>
                a.studentId === nextStudentId &&
                a.category === 'KESAMAPTAAN' &&
                a.period === row.period
            )
          : undefined;

      let nextKeb = row.kebugaran;
      let nextFromKes = row.kebugaranFromKesamaptaan;
      if (
        !isKesamaptaan &&
        !isPsikotes &&
        (row.kebugaranFromKesamaptaan || row.kebugaran === undefined)
      ) {
        if (latestKes) {
          nextKeb = Number(latestKes.totalNilai.toFixed(2));
          nextFromKes = true;
        } else {
          nextKeb = undefined;
          nextFromKes = false;
        }
      }

      const nextTotal =
        isKesamaptaan || isPsikotes
          ? row.totalNilai
          : Number(
              (
                0.6 * ((row.skdTotal * 100) / 550) +
                (0.15 * (nextKeb ?? 0) + 0.15 * row.wawancara)
              ).toFixed(3)
            );

      return {
        ...row,
        matchedStudentId: nextStudentId,
        matchConfidence: nextStudentId ? 'exact' : 'unmatched',
        include: Boolean(nextStudentId),
        kebugaran: nextKeb,
        kebugaranFromKesamaptaan: nextFromKes,
        totalNilai: nextTotal,
      };
    });
  };

  const handleUpdateScoreField = (
    rowKey: string,
    field:
      | 'lari'
      | 'pullUpOrChinning'
      | 'pushUp'
      | 'sitUp'
      | 'shuttleRun'
      | 'bateraiA'
      | 'bateraiB'
      | 'psikotesKecerdasan'
      | 'psikotesKepribadian'
      | 'psikotesKecermatan'
      | 'totalNilai'
      | 'twk'
      | 'tiu'
      | 'tkp'
      | 'skdTotal'
      | 'kebugaran'
      | 'wawancara',
    value: number | undefined
  ) => {
    const safeVal =
      value !== undefined && Number.isFinite(value) ? Math.max(0, value) : 0;
    updateRow(rowKey, (row) => {
      const updated: ParsedImportRow = {
        ...row,
        [field]:
          field === 'kebugaran'
            ? value !== undefined && Number.isFinite(value)
              ? Math.max(0, value)
              : undefined
            : safeVal,
        include: Boolean(row.matchedStudentId),
      };
      if (field === 'kebugaran') {
        updated.kebugaranFromKesamaptaan = false;
      }

      if (isKesamaptaan) {
        if (field === 'lari') {
          updated.bateraiA = updated.lari;
        } else if (
          field === 'pullUpOrChinning' ||
          field === 'pushUp' ||
          field === 'sitUp' ||
          field === 'shuttleRun'
        ) {
          updated.bateraiB = Number(
            (
              (updated.pullUpOrChinning +
                updated.pushUp +
                updated.sitUp +
                updated.shuttleRun) /
              4
            ).toFixed(2)
          );
        }
        updated.totalNilai = Number(
          ((updated.bateraiA + updated.bateraiB) / 2).toFixed(3)
        );
      } else if (isPsikotes) {
        if (field === 'totalNilai') {
          updated.totalNilai = Number(safeVal.toFixed(2));
        } else {
          updated.hasPsikotesComponents = true;
          const kec = updated.psikotesKecerdasan ?? 0;
          const kep = updated.psikotesKepribadian ?? 0;
          const kecm = updated.psikotesKecermatan ?? 0;
          updated.totalNilai = Number(((kec + kep + kecm) / 3).toFixed(2));
        }
        if (!updated.psikotes || updated.psikotes === 'MS' || updated.psikotes === 'TMS') {
          updated.psikotes = updated.totalNilai >= 61 ? 'MS' : 'TMS';
          updated.statusKelulusan = updated.totalNilai >= 61 ? 'MS' : 'TL';
        }
      } else {
        if (field === 'twk' || field === 'tiu' || field === 'tkp') {
          updated.skdTotal =
            (updated.twk || 0) + (updated.tiu || 0) + (updated.tkp || 0);
        } else if (field === 'skdTotal') {
          updated.twk = 0;
          updated.tiu = 0;
          updated.tkp = 0;
        }
        updated.totalNilai = Number(
          (
            0.6 * ((updated.skdTotal * 100) / 550) +
            (0.15 * (updated.kebugaran ?? 0) + 0.15 * updated.wawancara)
          ).toFixed(3)
        );
      }
      return updated;
    });
  };

  const readyRows = useMemo(
    () => rows.filter((r) => r.include && Boolean(r.matchedStudentId)),
    [rows]
  );

  const handleSaveImported = async () => {
    if (readyRows.length === 0) return;
    setSaving(true);
    try {
      const studentMap = new Map(students.map((s) => [s.id, s]));
      const payloads: Omit<
        Assessment,
        'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
      >[] = [];

      for (const r of readyRows) {
        const stu = studentMap.get(r.matchedStudentId);
        if (!stu) continue;
        const cleanPeriod = r.period.replace(/[^a-zA-Z0-9]/g, '') || '202612';
        const catSlug = isKesamaptaan ? '' : `-${mode.toLowerCase()}`;
        const docId = `ass-${cleanPeriod}${catSlug}-${stu.id}`;
        const stuBranch = resolveStudentBranch(stu, siteConfig);

        if (isKesamaptaan) {
          payloads.push({
            id: docId,
            studentId: stu.id,
            studentName: stu.name,
            gender: stu.gender,
            branchId: stuBranch.branchId,
            branchName: stuBranch.branchName,
            period: r.period,
            periodLabel: r.periodLabel,
            category: 'KESAMAPTAAN',
            ranking: 1,
            lari: r.lari,
            pullUpOrChinning: r.pullUpOrChinning,
            pushUp: r.pushUp,
            sitUp: r.sitUp,
            shuttleRun: r.shuttleRun,
            bateraiA: r.bateraiA,
            bateraiB: r.bateraiB,
            totalNilai: r.totalNilai,
            teacherNotes:
              r.teacherNotes ||
              `Diimpor dari ${fileName || 'Excel/PDF'} (${r.periodLabel}).`,
            published: true,
          });
        } else if (isPsikotes) {
          const psiKet =
            r.psikotes.trim().slice(0, 20) || (r.totalNilai >= 61 ? 'MS' : 'TMS');
          const psiStatus: GraduationStatus =
            psiKet.toUpperCase() === 'TMS' || psiKet.toUpperCase() === 'TL'
              ? 'TL'
              : psiKet.toUpperCase() === 'PROSES'
              ? 'PROSES'
              : 'MS';
          const hasPsiComps = Boolean(
            r.hasPsikotesComponents &&
              (r.psikotesKecerdasan !== undefined ||
                r.psikotesKepribadian !== undefined ||
                r.psikotesKecermatan !== undefined)
          );
          payloads.push({
            id: docId,
            studentId: stu.id,
            studentName: stu.name,
            gender: stu.gender,
            branchId: stuBranch.branchId,
            branchName: stuBranch.branchName,
            period: r.period,
            periodLabel: r.periodLabel,
            category: 'PSIKOTES',
            ranking: 1,
            ...(hasPsiComps
              ? {
                  ...(r.psikotesKecerdasan !== undefined
                    ? { psikotesKecerdasan: r.psikotesKecerdasan }
                    : {}),
                  ...(r.psikotesKepribadian !== undefined
                    ? { psikotesKepribadian: r.psikotesKepribadian }
                    : {}),
                  ...(r.psikotesKecermatan !== undefined
                    ? { psikotesKecermatan: r.psikotesKecermatan }
                    : {}),
                }
              : {}),
            psikotes: psiKet,
            finalScore: r.totalNilai,
            totalNilai: r.totalNilai,
            statusKelulusan: psiStatus,
            teacherNotes:
              r.teacherNotes ||
              `Diimpor dari ${fileName || 'Excel/PDF'} (Psikotes TNI & POLRI · ${r.periodLabel}).`,
            published: true,
          });
        } else {
          payloads.push({
            id: docId,
            studentId: stu.id,
            studentName: stu.name,
            gender: stu.gender,
            branchId: stuBranch.branchId,
            branchName: stuBranch.branchName,
            period: r.period,
            periodLabel: r.periodLabel,
            category: mode,
            ranking: 1,
            twk: r.twk,
            tiu: r.tiu,
            tkp: r.tkp,
            skdTotal: r.skdTotal,
            kesehatan: r.kesehatan.trim().slice(0, 20),
            psikotes: r.psikotes.trim().slice(0, 20),
            ...(r.kebugaran !== undefined ? { kebugaran: r.kebugaran } : {}),
            wawancara: r.wawancara,
            prestasi: 0,
            finalScore: r.totalNilai,
            totalNilai: r.totalNilai,
            statusKelulusan: r.statusKelulusan,
            teacherNotes:
              r.teacherNotes ||
              `Diimpor dari ${fileName || 'Excel/PDF'} (${modeLabel} · ${r.periodLabel}).`,
            published: true,
          });
        }
      }

      await onImportBatch(payloads);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
      {/* Rapot-style Institutional Header */}
      <div className="bg-gradient-to-r from-[#0F4C81] via-[#135b99] to-[#0E7490] px-5 py-4 border-b-2 border-amber-400 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="p-1.5 rounded-xl bg-white shadow-sm ring-1 ring-amber-300/60 shrink-0">
              <BintangCendekiaLogo
                size="sm"
                logoUrl={siteConfig?.profile?.logoUrl}
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold tracking-wider uppercase text-amber-200">
                  Lembaga Bimbingan Belajar Bintang Cendekia
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/15 border border-white/25 text-[10px] font-semibold text-sky-50">
                  <Layers className="w-3 h-3 text-amber-300" />
                  <span>
                    {branchSheetCount > 1
                      ? `${branchSheetCount} Sheet Cabang`
                      : `Sheet: ${branchLabel}`}
                  </span>
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white leading-snug mt-0.5">
                Impor Nilai dari Excel / PDF ({modeLabel}
                {branchFilter && branchFilter !== 'ALL' ? ` · ${branchLabel}` : ''})
              </h2>
              <p className="text-xs text-sky-100/90 mt-0.5">
                Template Excel berdesain rapot resmi dengan logo lembaga, kolom{' '}
                <span className="font-semibold text-amber-200">Cabang</span>, dan
                sheet terpisah untuk tiap percabangan.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={downloadingTemplate}
              onClick={() => void handleDownloadTemplate()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg shadow-sm transition-colors whitespace-nowrap disabled:opacity-65"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloadingTemplate
                  ? 'Menyiapkan Template...'
                  : `Unduh Template Rapot (${templateExportCount} Peserta)`}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-sky-100 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
              <span>Tutup</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
      {templateNotice && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{templateNotice}</span>
        </div>
      )}

      {/* Default Period & Dropzone */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 space-y-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Pengaturan Template &amp; Periode Penilaian
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Bulan
              </label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                {MONTHS_LIST.map((m) => (
                  <option key={m.num} value={m.num}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Tahun
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                {['2025', '2026', '2027', '2028'].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Daftar Peserta di Template Excel
            </label>
            {isKesamaptaan && kesamaptaanScope === 'KEDINASAN' ? (
              <select
                value={kedinasanTrackScope}
                onChange={(e) =>
                  setKedinasanTrackScope(
                    e.target.value as
                      | 'ALL'
                      | 'KEDINASAN'
                      | 'CPNS'
                      | 'PPPK'
                      | 'BUMN'
                  )
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                <option value="ALL">
                  Semua Jalur Samaptaan Kedinasan (Kedinasan, CPNS, PPPK &amp; BUMN ·{' '}
                  {primaryStudents.length} Siswa)
                </option>
                {(['KEDINASAN', 'CPNS', 'PPPK', 'BUMN'] as const).map(
                  (track) => {
                    const count = primaryStudents.filter(
                      (s) => s.program === track
                    ).length;
                    return (
                      <option key={track} value={track}>
                        Khusus {track === 'KEDINASAN' ? 'Kedinasan' : track} ({count}{' '}
                        Siswa)
                      </option>
                    );
                  }
                )}
              </select>
            ) : isKesamaptaan || isPsikotes ? (
              <div className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg">
                Khusus Peserta TNI &amp; POLRI ({primaryStudents.length} Siswa ·
                Nama, NIS &amp; Periode Terisi)
              </div>
            ) : (
              <select
                value={templateScope}
                onChange={(e) =>
                  setTemplateScope(e.target.value as 'ALL' | 'CATEGORY')
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                <option value="ALL">
                  Semua Peserta Cabang Ini ({branchStudents.length} Siswa · Nama, NIS
                  &amp; Periode Terisi)
                </option>
                <option value="CATEGORY">
                  Khusus {modeLabel} ({primaryStudents.length} Siswa)
                </option>
              </select>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Template otomatis berisi semua Nama, NIS, Cabang (tiap cabang dibuatkan
            sheet sendiri lengkap dengan logo rapot), dan Periode (
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {defaultPeriodLabel}
            </span>
            ).{' '}
            {isPsikotes
              ? 'Kolom Total Nilai (0–100) dan Keterangan dibiarkan kosong agar tinggal diisi nilai total langsung (mis. 67,6 atau 45,6) lalu diunggah kembali.'
              : !isKesamaptaan
              ? 'Kolom Kebugaran terisi otomatis bila Samaptaan Kebugaran Kedinasan periode tersebut sudah diinput; jika belum, biarkan kosong dan nilai akan menyusul otomatis saat Samaptaan diisi.'
              : kesamaptaanScope === 'KEDINASAN'
              ? 'Tersedia kolom Lari, item Baterai B, serta kolom Baterai A & Baterai B langsung untuk peserta Kedinasan, CPNS, PPPK & BUMN.'
              : 'Tersedia kolom Lari, Pull Up, Push Up, Sit Up, Shuttle Run, serta kolom input Baterai A & Baterai B agar tinggal diisi lalu diunggah kembali.'}
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`lg:col-span-7 flex flex-col items-center justify-center text-center border-2 border-dashed rounded-xl p-6 cursor-pointer transition-colors ${
            dragActive
              ? 'border-[#0F4C81] bg-sky-50/70 dark:bg-sky-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 hover:border-[#0F4C81] dark:hover:border-sky-500'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="w-10 h-10 rounded-full bg-sky-100 dark:bg-sky-950/80 text-[#0F4C81] dark:text-sky-300 flex items-center justify-center mb-2.5">
            {parsing ? (
              <FileSpreadsheet className="w-5 h-5 animate-pulse" />
            ) : (
              <Upload className="w-5 h-5" />
            )}
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {parsing
              ? `Membaca ${fileName}...`
              : fileName
              ? `File dipilih: ${fileName} (Klik untuk ganti)`
              : 'Seret file Excel / PDF ke sini atau klik untuk memilih'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Mendukung Excel (.xlsx / .xls), CSV, dan PDF tabel nilai / ekspor
            rapot.
          </p>
        </div>
      </div>

      {/* Warnings */}
      {warnings.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 text-xs text-amber-900 dark:text-amber-200 space-y-1">
          {warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Parsed Preview Table */}
      {rows.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Terdeteksi{' '}
              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {rows.length}
              </span>{' '}
              baris ·{' '}
              <span className="font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                {readyRows.length}
              </span>{' '}
              baris siap disimpan ke rapot
            </p>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() =>
                  setRows((prev) =>
                    prev.map((r) => ({
                      ...r,
                      include: Boolean(r.matchedStudentId),
                    }))
                  )
                }
                className="text-[#0F4C81] dark:text-sky-400 hover:underline font-medium"
              >
                Pilih Semua yang Cocok
              </button>
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => prev.map((r) => ({ ...r, include: false })))
                }
                className="text-slate-500 dark:text-slate-400 hover:underline"
              >
                Batal Pilih Semua
              </button>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar max-h-[380px]">
              <table className="w-full text-left border-collapse min-w-[960px]">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">Pilih</th>
                    <th className="py-2.5 px-3">Nama di File</th>
                    <th className="py-2.5 px-3 min-w-[230px]">
                      Cocokkan Peserta Didik
                    </th>
                    <th className="py-2.5 px-2.5">Periode</th>
                    {isKesamaptaan ? (
                      <>
                        <th className="py-2.5 px-2 text-right">Lari</th>
                        <th className="py-2.5 px-2 text-right">Pull Up</th>
                        <th className="py-2.5 px-2 text-right">Push Up</th>
                        <th className="py-2.5 px-2 text-right">Sit Up</th>
                        <th className="py-2.5 px-2 text-right">Shuttle</th>
                        <th className="py-2.5 px-2 text-right whitespace-nowrap">Baterai A</th>
                        <th className="py-2.5 px-2 text-right whitespace-nowrap">Baterai B</th>
                      </>
                    ) : isPsikotes ? (
                      <>
                        {rows.some((r) => r.hasPsikotesComponents) && (
                          <>
                            <th className="py-2.5 px-2 text-right">Kecerdasan</th>
                            <th className="py-2.5 px-2 text-right">Kepribadian</th>
                            <th className="py-2.5 px-2 text-right">Kecermatan</th>
                          </>
                        )}
                        <th className="py-2.5 px-2 text-right">Total Nilai</th>
                        <th className="py-2.5 px-2">Keterangan</th>
                      </>
                    ) : (
                      <>
                        <th className="py-2.5 px-2 text-right whitespace-nowrap">TWK</th>
                        <th className="py-2.5 px-2 text-right whitespace-nowrap">TIU</th>
                        <th className="py-2.5 px-2 text-right whitespace-nowrap">TKP</th>
                        <th className="py-2.5 px-2 text-right whitespace-nowrap">
                          Total SKD
                        </th>
                        <th className="py-2.5 px-2">Kesehatan</th>
                        <th className="py-2.5 px-2">Psikotes</th>
                        <th className="py-2.5 px-2 text-right">Kebugaran</th>
                        <th className="py-2.5 px-2 text-right">Wawancara</th>
                        <th className="py-2.5 px-2">Status</th>
                      </>
                    )}
                    <th className="py-2.5 px-3 text-right">
                      {isKesamaptaan || isPsikotes ? 'Total' : 'Akhir'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs text-slate-800 dark:text-slate-200">
                  {rows.map((row) => (
                    <tr
                      key={row.rowKey}
                      className={
                        row.include
                          ? 'bg-white dark:bg-slate-900'
                          : 'bg-slate-50/70 dark:bg-slate-950/40 opacity-60'
                      }
                    >
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={row.include}
                          disabled={!row.matchedStudentId}
                          onChange={(e) =>
                            updateRow(row.rowKey, (r) => ({
                              ...r,
                              include: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-300 dark:border-slate-600 text-[#0F4C81] focus:ring-[#0F4C81]"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                          {row.rawName}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          {row.rawNis && (
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {row.rawNis}
                            </span>
                          )}
                          {row.rawBranch && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800 text-[10px] font-medium text-[#0F4C81] dark:text-sky-300">
                              <Building2 className="w-2.5 h-2.5" />
                              {row.rawBranch}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={row.matchedStudentId}
                          onChange={(e) =>
                            handleChangeMatchedStudent(
                              row.rowKey,
                              e.target.value
                            )
                          }
                          className={`w-full px-2 py-1.5 text-xs rounded-lg border ${
                            row.matchedStudentId
                              ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                          }`}
                        >
                          <option value="">
                            -- Pilih Peserta Didik --
                          </option>
                          {primaryStudents.length > 0 && (
                            <optgroup label={`Peserta ${modeLabel}`}>
                              {primaryStudents.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} ({s.program})
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {secondaryStudents.length > 0 && (
                            <optgroup label="Peserta Lainnya">
                              {secondaryStudents.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} ({s.program})
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                        {row.periodLabel}
                      </td>
                      {isKesamaptaan ? (
                        <>
                          {(
                            [
                              'lari',
                              'pullUpOrChinning',
                              'pushUp',
                              'sitUp',
                              'shuttleRun',
                            ] as const
                          ).map((field) => (
                            <td key={field} className="py-2 px-1.5 text-right">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={row[field]}
                                onChange={(e) =>
                                  handleUpdateScoreField(
                                    row.rowKey,
                                    field,
                                    Number(e.target.value)
                                  )
                                }
                                className="w-16 px-1.5 py-1 text-right font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                              />
                            </td>
                          ))}
                          {(['bateraiA', 'bateraiB'] as const).map((field) => (
                            <td key={field} className="py-2 px-1.5 text-right">
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                max={100}
                                value={row[field]}
                                onChange={(e) =>
                                  handleUpdateScoreField(
                                    row.rowKey,
                                    field,
                                    Number(e.target.value)
                                  )
                                }
                                className="w-16 px-1.5 py-1 text-right font-mono tabular-nums font-semibold bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 rounded"
                              />
                            </td>
                          ))}
                        </>
                      ) : isPsikotes ? (
                        <>
                          {rows.some((r) => r.hasPsikotesComponents) &&
                            (
                              [
                                'psikotesKecerdasan',
                                'psikotesKepribadian',
                                'psikotesKecermatan',
                              ] as const
                            ).map((field) => (
                              <td key={field} className="py-2 px-1.5 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  max={100}
                                  value={row[field] ?? 0}
                                  onChange={(e) =>
                                    handleUpdateScoreField(
                                      row.rowKey,
                                      field,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-16 px-1.5 py-1 text-right font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                                />
                              </td>
                            ))}
                          <td className="py-2 px-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              max={100}
                              value={row.totalNilai}
                              onChange={(e) =>
                                handleUpdateScoreField(
                                  row.rowKey,
                                  'totalNilai',
                                  Number(e.target.value)
                                )
                              }
                              className="w-20 px-1.5 py-1 text-right font-mono tabular-nums font-semibold bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 rounded"
                            />
                          </td>
                          <td className="py-2 px-1.5">
                            <input
                              type="text"
                              maxLength={20}
                              value={row.psikotes}
                              placeholder="MS / TMS"
                              onChange={(e) =>
                                updateRow(row.rowKey, (r) => ({
                                  ...r,
                                  psikotes: e.target.value,
                                }))
                              }
                              className="w-24 px-1.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                            />
                          </td>
                        </>
                      ) : (
                        <>
                          {(['twk', 'tiu', 'tkp'] as const).map((skdField) => (
                            <td key={skdField} className="py-2 px-1 text-right">
                              <input
                                type="number"
                                step="1"
                                min={0}
                                max={225}
                                value={row[skdField]}
                                onChange={(e) =>
                                  handleUpdateScoreField(
                                    row.rowKey,
                                    skdField,
                                    Number(e.target.value)
                                  )
                                }
                                className="w-16 px-1.5 py-1 text-right font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                              />
                            </td>
                          ))}
                          <td className="py-2 px-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              max={550}
                              value={row.skdTotal}
                              onChange={(e) =>
                                handleUpdateScoreField(
                                  row.rowKey,
                                  'skdTotal',
                                  Number(e.target.value)
                                )
                              }
                              className="w-20 px-1.5 py-1 text-right font-mono font-semibold tabular-nums bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded"
                            />
                          </td>
                          {(['kesehatan', 'psikotes'] as const).map((field) => (
                            <td key={field} className="py-2 px-1.5">
                              <input
                                type="text"
                                maxLength={20}
                                value={row[field]}
                                placeholder="MS / TMS / Skor"
                                onChange={(e) =>
                                  updateRow(row.rowKey, (r) => ({
                                    ...r,
                                    [field]: e.target.value,
                                  }))
                                }
                                className="w-20 px-1.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                              />
                            </td>
                          ))}
                          <td className="py-2 px-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              max={100}
                              value={row.kebugaran ?? ''}
                              placeholder="Kosong"
                              title={
                                row.kebugaranFromKesamaptaan
                                  ? 'Otomatis dari nilai Kesamaptaan siswa'
                                  : row.kebugaran === undefined
                                  ? 'Menunggu input Kesamaptaan (kosong)'
                                  : 'Nilai Kebugaran'
                              }
                              onChange={(e) =>
                                handleUpdateScoreField(
                                  row.rowKey,
                                  'kebugaran',
                                  e.target.value.trim() === ''
                                    ? undefined
                                    : Number(e.target.value)
                                )
                              }
                              className={`w-20 px-1.5 py-1 text-right font-mono tabular-nums border rounded ${
                                row.kebugaranFromKesamaptaan
                                  ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                              }`}
                            />
                          </td>
                          <td className="py-2 px-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              max={100}
                              value={row.wawancara}
                              onChange={(e) =>
                                handleUpdateScoreField(
                                  row.rowKey,
                                  'wawancara',
                                  Number(e.target.value)
                                )
                              }
                              className="w-16 px-1.5 py-1 text-right font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                            />
                          </td>
                          <td className="py-2 px-1.5">
                            <select
                              value={row.statusKelulusan}
                              onChange={(e) =>
                                updateRow(row.rowKey, (r) => ({
                                  ...r,
                                  statusKelulusan: e.target
                                    .value as GraduationStatus,
                                }))
                              }
                              className="px-1.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-xs"
                            >
                              <option value="P/L">P/L</option>
                              <option value="TL">TL</option>
                              <option value="MS">MS</option>
                              <option value="PROSES">PROSES</option>
                            </select>
                          </td>
                        </>
                      )}
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                        {row.totalNilai.toFixed(3).replace(/\.?0+$/, '')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {!isKesamaptaan &&
                !isPsikotes &&
                'Kolom Kebugaran berwarna biru diambil otomatis dari nilai Kesamaptaan Jasmani peserta terkait (dapat diubah manual bila diperlukan).'}
            </p>
            <div className="flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving || readyRows.length === 0}
                onClick={() => void handleSaveImported()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] disabled:opacity-60 whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>
                  {saving
                    ? 'Menyimpan...'
                    : `Simpan ${readyRows.length} Nilai ke Rapot`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
