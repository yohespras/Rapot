import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Assessment,
  AssessmentCategory,
  GraduationStatus,
  SiteConfigData,
  Student,
} from '../types';
import { getCompetencyShortLabel, isTniOrPolriProgram } from './categories';
import {
  getBranchOptions,
  PRIMARY_BRANCH_ID,
  PRIMARY_BRANCH_LABEL,
  resolveBranchSelection,
  resolveStudentBranch,
} from './branches';
import { renderLogoPng } from './pdfExport';
import { getStudentNid } from './nid';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedImportRow {
  rowKey: string;
  sourceRowIndex: number;
  rawName: string;
  rawNis: string;
  rawBranch?: string;
  matchedStudentId: string;
  matchConfidence: 'exact' | 'fuzzy' | 'unmatched';
  include: boolean;
  period: string;
  periodLabel: string;
  // Kesamaptaan
  lari: number;
  pullUpOrChinning: number;
  pushUp: number;
  sitUp: number;
  shuttleRun: number;
  bateraiA: number;
  bateraiB: number;
  // Psikotes TNI & POLRI
  psikotesKecerdasan?: number;
  psikotesKepribadian?: number;
  psikotesKecermatan?: number;
  hasPsikotesComponents?: boolean;
  // Competency (Kedinasan, CPNS, PPPK, BUMN)
  twk: number;
  tiu: number;
  tkp: number;
  skdTotal: number;
  kesehatan: string;
  psikotes: string;
  kebugaran?: number;
  kebugaranFromKesamaptaan: boolean;
  wawancara: number;
  statusKelulusan: GraduationStatus;
  totalNilai: number;
  teacherNotes: string;
}

export interface ParseImportResult {
  rows: ParsedImportRow[];
  sourceFormat: 'excel' | 'csv' | 'pdf';
  warnings: string[];
  detectedColumns: string[];
}

const INDONESIAN_MONTHS: { names: string[]; num: string; label: string }[] = [
  { names: ['januari', 'jan', 'january'], num: '01', label: 'Januari' },
  { names: ['februari', 'feb', 'pebruari', 'february'], num: '02', label: 'Februari' },
  { names: ['maret', 'mar', 'march'], num: '03', label: 'Maret' },
  { names: ['april', 'apr'], num: '04', label: 'April' },
  { names: ['mei', 'may'], num: '05', label: 'Mei' },
  { names: ['juni', 'jun', 'june'], num: '06', label: 'Juni' },
  { names: ['juli', 'jul', 'july'], num: '07', label: 'Juli' },
  { names: ['agustus', 'agu', 'ags', 'aug', 'august'], num: '08', label: 'Agustus' },
  { names: ['september', 'sep', 'sept'], num: '09', label: 'September' },
  { names: ['oktober', 'okt', 'oct', 'october'], num: '10', label: 'Oktober' },
  { names: ['november', 'nov', 'nop', 'nopember'], num: '11', label: 'November' },
  { names: ['desember', 'des', 'dec', 'december'], num: '12', label: 'Desember' },
];

export function parsePeriodInput(
  raw: unknown,
  fallbackPeriod: string,
  fallbackLabel: string
): { period: string; periodLabel: string } {
  const str = String(raw ?? '').trim();
  if (!str) return { period: fallbackPeriod, periodLabel: fallbackLabel };

  // YYYY-MM or YYYY/MM
  const ymMatch = str.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])\b/);
  if (ymMatch) {
    const year = ymMatch[1];
    const monthNum = ymMatch[2].padStart(2, '0');
    const monthObj = INDONESIAN_MONTHS.find((m) => m.num === monthNum);
    return {
      period: `${year}-${monthNum}`,
      periodLabel: monthObj ? `${monthObj.label} ${year}` : `${year}-${monthNum}`,
    };
  }

  // MM/YYYY or MM-YYYY
  const myMatch = str.match(/\b(0?[1-9]|1[0-2])[-/](20\d{2})\b/);
  if (myMatch) {
    const monthNum = myMatch[1].padStart(2, '0');
    const year = myMatch[2];
    const monthObj = INDONESIAN_MONTHS.find((m) => m.num === monthNum);
    return {
      period: `${year}-${monthNum}`,
      periodLabel: monthObj ? `${monthObj.label} ${year}` : `${year}-${monthNum}`,
    };
  }

  // "Desember 2026" or "Des 2026"
  const lower = str.toLowerCase();
  const yearMatch = lower.match(/\b(20\d{2})\b/);
  for (const m of INDONESIAN_MONTHS) {
    if (m.names.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(lower))) {
      const year = yearMatch ? yearMatch[1] : fallbackPeriod.slice(0, 4) || '2026';
      return {
        period: `${year}-${m.num}`,
        periodLabel: `${m.label} ${year}`,
      };
    }
  }

  return { period: fallbackPeriod, periodLabel: fallbackLabel };
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseNumericCell(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const str = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '');
  if (!str || str === '-' || str === '--') return null;

  // Handle Indonesian comma decimal (e.g. "82,875") vs thousand dot
  let normalized = str;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(str)) {
    normalized = str.replace(/\./g, '').replace(',', '.');
  } else if (str.includes(',') && !str.includes('.')) {
    normalized = str.replace(',', '.');
  } else {
    normalized = str.replace(/,/g, '');
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function normalizeStatus(raw: unknown): GraduationStatus {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (!s) return 'P/L';
  if (s === 'P/L' || s === 'PL' || s.includes('LULUS') && !s.includes('TIDAK')) {
    return 'P/L';
  }
  if (s === 'TL' || s.includes('TIDAK')) return 'TL';
  if (s === 'MS') return 'MS';
  if (s.includes('PROSES')) return 'PROSES';
  return 'P/L';
}

function normalizeCheckField(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s || s === '-' || s === '--') return '';
  const upper = s.toUpperCase();
  if (upper === 'MS' || upper === 'MEMENUHI SYARAT') return 'MS';
  if (upper === 'TMS' || upper === 'TIDAK MEMENUHI SYARAT') return 'TMS';
  if (upper === 'PROSES') return 'PROSES';
  return s.slice(0, 20);
}

function matchStudent(
  rawName: string,
  rawNis: string,
  students: Student[],
  mode: AssessmentCategory,
  kesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN' = 'TNI_POLRI'
): { studentId: string; matchConfidence: 'exact' | 'fuzzy' | 'unmatched' } {
  const cleanNis = normalizeCompact(rawNis);
  const cleanName = normalizeText(rawName);
  const compactName = normalizeCompact(rawName);

  const isTargetProgram = (s: Student) =>
    mode === 'KESAMAPTAAN'
      ? kesamaptaanScope === 'KEDINASAN'
        ? !isTniOrPolriProgram(s.program)
        : isTniOrPolriProgram(s.program)
      : mode === 'PSIKOTES'
      ? isTniOrPolriProgram(s.program)
      : s.program === mode;

  const scopedPool =
    mode === 'KESAMAPTAAN' || mode === 'PSIKOTES'
      ? students.filter(isTargetProgram)
      : students;
  const searchPool = scopedPool.length > 0 ? scopedPool : students;

  // 1. Exact NID / NIS match
  if (cleanNis.length >= 3) {
    const byNis = searchPool.find(
      (s) =>
        normalizeCompact(s.nid || '') === cleanNis ||
        normalizeCompact(s.nis) === cleanNis ||
        normalizeCompact(s.id) === cleanNis
    );
    if (byNis) return { studentId: byNis.id, matchConfidence: 'exact' };
  }

  // 2. Exact normalized name match
  if (cleanName) {
    const exactMatches = searchPool.filter(
      (s) =>
        normalizeText(s.name) === cleanName ||
        normalizeCompact(s.name) === compactName
    );
    if (exactMatches.length > 0) {
      const preferred = exactMatches.find(isTargetProgram) || exactMatches[0];
      return { studentId: preferred.id, matchConfidence: 'exact' };
    }
  }

  // 3. Fuzzy token / substring match
  if (cleanName.length >= 3) {
    const inputTokens = cleanName.split(' ').filter((t) => t.length >= 2);
    let bestScore = 0;
    let bestStudent: Student | null = null;

    for (const s of searchPool) {
      const sNorm = normalizeText(s.name);
      const sTokens = sNorm.split(' ').filter((t) => t.length >= 2);
      let score = 0;

      if (sNorm.includes(cleanName) || cleanName.includes(sNorm)) {
        score += 0.8;
      }
      if (inputTokens.length > 0 && sTokens.length > 0) {
        const overlap = inputTokens.filter((t) =>
          sTokens.some((st) => st === t || (t.length >= 3 && st.startsWith(t)))
        ).length;
        score = Math.max(
          score,
          overlap / Math.max(inputTokens.length, sTokens.length)
        );
      }
      if (score > 0 && isTargetProgram(s)) {
        score += 0.05;
      }

      if (score > bestScore) {
        bestScore = score;
        bestStudent = s;
      }
    }

    if (bestStudent && bestScore >= 0.45) {
      return { studentId: bestStudent.id, matchConfidence: 'fuzzy' };
    }
  }

  return { studentId: '', matchConfidence: 'unmatched' };
}

type ColumnKey =
  | 'nis'
  | 'name'
  | 'branch'
  | 'period'
  | 'lari'
  | 'pullUp'
  | 'pushUp'
  | 'sitUp'
  | 'shuttleRun'
  | 'bateraiA'
  | 'bateraiB'
  | 'psikotesKecerdasan'
  | 'psikotesKepribadian'
  | 'psikotesKecermatan'
  | 'twk'
  | 'tiu'
  | 'tkp'
  | 'skdTotal'
  | 'kesehatan'
  | 'psikotes'
  | 'kebugaran'
  | 'wawancara'
  | 'totalNilai'
  | 'status'
  | 'notes';

function classifyHeaderCell(cell: string): ColumnKey | null {
  const norm = normalizeText(cell);
  if (!norm) return null;

  if (
    norm === 'nid' ||
    norm.includes('nid') ||
    norm.includes('nomor induk') ||
    norm === 'nis' ||
    norm.includes('nomor peserta') ||
    norm.includes('no peserta') ||
    norm === 'id siswa' ||
    norm === 'student id'
  ) {
    return 'nis';
  }
  if (
    norm === 'nama' ||
    norm.includes('nama peserta') ||
    norm.includes('nama siswa') ||
    norm.includes('nama lengkap') ||
    norm === 'peserta' ||
    norm === 'siswa'
  ) {
    return 'name';
  }
  if (
    norm === 'cabang' ||
    norm.includes('nama cabang') ||
    norm.includes('kantor cabang') ||
    norm === 'branch'
  ) {
    return 'branch';
  }
  if (
    norm === 'periode' ||
    norm.includes('kode periode') ||
    norm === 'bulan' ||
    norm.includes('bulan tahun')
  ) {
    return 'period';
  }
  if (norm === 'lari' || norm.includes('lari 12') || norm.includes('samapta a')) {
    return 'lari';
  }
  if (norm.includes('pull') || norm.includes('chinning')) {
    return 'pullUp';
  }
  if (norm.includes('push')) {
    return 'pushUp';
  }
  if (norm.includes('sit up') || norm === 'situp' || norm === 'sit') {
    return 'sitUp';
  }
  if (norm.includes('shuttle')) {
    return 'shuttleRun';
  }
  if (
    norm === 'baterai a' ||
    norm === 'bat a' ||
    norm === 'batrai a' ||
    norm.includes('baterai a') ||
    norm.includes('batrai a')
  ) {
    return 'bateraiA';
  }
  if (
    norm === 'baterai b' ||
    norm === 'bat b' ||
    norm === 'batrai b' ||
    norm.includes('baterai b') ||
    norm.includes('batrai b')
  ) {
    return 'bateraiB';
  }
  if (
    norm.includes('total skd') ||
    norm === 'skd' ||
    norm.includes('jumlah skd') ||
    norm.includes('twk tiu tkp')
  ) {
    return 'skdTotal';
  }
  if (norm === 'twk' || norm.includes('wawasan kebangsaan')) {
    return 'twk';
  }
  if (norm === 'tiu' || norm.includes('intelegensia')) {
    return 'tiu';
  }
  if (norm === 'tkp' || norm.includes('karakteristik')) {
    return 'tkp';
  }
  if (
    norm.includes('kecerdasan') ||
    norm.includes('intelegensi') ||
    norm.includes('inteligensi')
  ) {
    return 'psikotesKecerdasan';
  }
  if (norm.includes('kepribadian')) {
    return 'psikotesKepribadian';
  }
  if (norm.includes('kecermatan') || norm.includes('sikap kerja')) {
    return 'psikotesKecermatan';
  }
  if (norm.includes('kesehatan') || norm === 'rikkes' || norm === 'kes') {
    return 'kesehatan';
  }
  if (
    norm.includes('psikotes') ||
    norm.includes('pesikotes') ||
    norm.includes('psikologi') ||
    norm === 'psi'
  ) {
    return 'psikotes';
  }
  if (norm.includes('kebugaran') || norm === 'jasmani') {
    return 'kebugaran';
  }
  if (norm.includes('wawancara') || norm.includes('interview')) {
    return 'wawancara';
  }
  if (
    norm === 'total' ||
    norm.includes('total nilai') ||
    norm.includes('nilai akhir') ||
    norm.includes('nilai total') ||
    norm === 'skor akhir'
  ) {
    return 'totalNilai';
  }
  if (
    norm === 'status' ||
    norm.includes('status kelulusan') ||
    norm === 'ket' ||
    norm === 'keterangan'
  ) {
    return 'status';
  }
  if (norm.includes('catatan') || norm.includes('evaluasi') || norm === 'notes') {
    return 'notes';
  }
  return null;
}

function buildParsedRow(
  idx: number,
  rawValues: Partial<Record<ColumnKey, unknown>>,
  mode: AssessmentCategory,
  students: Student[],
  assessments: Assessment[],
  fallbackPeriod: string,
  fallbackLabel: string,
  kesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN' = 'TNI_POLRI',
  sheetBranchFallback = ''
): ParsedImportRow | null {
  const rawName = String(rawValues.name ?? '').trim();
  const rawNis = String(rawValues.nis ?? '').trim();
  const rawBranch = String(rawValues.branch ?? sheetBranchFallback ?? '').trim();

  // Skip obvious summary/blank/header/banner lines
  if (!rawName && !rawNis) return null;
  const lowerName = rawName.toLowerCase();
  if (
    lowerName === 'nama' ||
    lowerName === 'nama peserta' ||
    lowerName === 'rata-rata' ||
    lowerName === 'jumlah' ||
    lowerName.startsWith('total ') ||
    lowerName.startsWith('lembaga bimbingan') ||
    lowerName.startsWith('template impor') ||
    lowerName.startsWith('dicetak otomatis') ||
    lowerName.startsWith('catatan:') ||
    lowerName.startsWith('belum ada peserta')
  ) {
    return null;
  }

  const matched = matchStudent(rawName, rawNis, students, mode, kesamaptaanScope);
  const { period, periodLabel } = parsePeriodInput(
    rawValues.period,
    fallbackPeriod,
    fallbackLabel
  );

  // Kesamaptaan score for this student matching the target period
  const studentKesList = matched.studentId
    ? [...assessments]
        .filter(
          (a) =>
            a.studentId === matched.studentId && a.category === 'KESAMAPTAAN'
        )
        .sort((a, b) => b.period.localeCompare(a.period))
    : [];
  const latestKes = studentKesList.find((k) => k.period === period);

  if (mode === 'KESAMAPTAAN') {
    const lariParsed = parseNumericCell(rawValues.lari);
    const batAParsed = parseNumericCell(rawValues.bateraiA);
    const pullParsed = parseNumericCell(rawValues.pullUp);
    const pushParsed = parseNumericCell(rawValues.pushUp);
    const sitParsed = parseNumericCell(rawValues.sitUp);
    const shuttleParsed = parseNumericCell(rawValues.shuttleRun);
    const batBParsed = parseNumericCell(rawValues.bateraiB);
    const totalParsed = parseNumericCell(rawValues.totalNilai);

    // Require at least one score signal on the row
    const hasAnyScore =
      lariParsed !== null ||
      batAParsed !== null ||
      pullParsed !== null ||
      pushParsed !== null ||
      sitParsed !== null ||
      shuttleParsed !== null ||
      batBParsed !== null ||
      totalParsed !== null;

    if (!hasAnyScore && matched.matchConfidence === 'unmatched') return null;

    const hasAnyBatBItem =
      pullParsed !== null ||
      pushParsed !== null ||
      sitParsed !== null ||
      shuttleParsed !== null;

    const lari = lariParsed ?? batAParsed ?? 0;
    const pullUpOrChinning =
      pullParsed ?? (hasAnyBatBItem ? 0 : batBParsed ?? 0);
    const pushUp = pushParsed ?? (hasAnyBatBItem ? 0 : batBParsed ?? 0);
    const sitUp = sitParsed ?? (hasAnyBatBItem ? 0 : batBParsed ?? 0);
    const shuttleRun =
      shuttleParsed ?? (hasAnyBatBItem ? 0 : batBParsed ?? 0);
    const bateraiA = batAParsed ?? lari;
    const bateraiB =
      batBParsed ??
      Number(((pullUpOrChinning + pushUp + sitUp + shuttleRun) / 4).toFixed(2));
    const hasAOrBScore =
      lariParsed !== null ||
      batAParsed !== null ||
      hasAnyBatBItem ||
      batBParsed !== null;
    const totalNilai =
      totalParsed !== null && !hasAOrBScore
        ? totalParsed
        : Number(((bateraiA + bateraiB) / 2).toFixed(3));

    return {
      rowKey: `imp-${idx}-${matched.studentId || idx}`,
      sourceRowIndex: idx + 1,
      rawName: rawName || rawNis,
      rawNis,
      rawBranch,
      matchedStudentId: matched.studentId,
      matchConfidence: matched.matchConfidence,
      include: Boolean(matched.studentId) && hasAnyScore,
      period,
      periodLabel,
      lari,
      pullUpOrChinning,
      pushUp,
      sitUp,
      shuttleRun,
      bateraiA,
      bateraiB,
      psikotesKecerdasan: undefined,
      psikotesKepribadian: undefined,
      psikotesKecermatan: undefined,
      hasPsikotesComponents: false,
      twk: 0,
      tiu: 0,
      tkp: 0,
      skdTotal: 0,
      kesehatan: '',
      psikotes: '',
      kebugaran: undefined,
      kebugaranFromKesamaptaan: false,
      wawancara: 0,
      statusKelulusan: 'P/L',
      totalNilai,
      teacherNotes: String(rawValues.notes ?? '').trim().slice(0, 1500),
    };
  }

  if (mode === 'PSIKOTES') {
    const kecerdasanParsed = parseNumericCell(rawValues.psikotesKecerdasan);
    const kepribadianParsed = parseNumericCell(rawValues.psikotesKepribadian);
    const kecermatanParsed = parseNumericCell(rawValues.psikotesKecermatan);
    const totalParsed = parseNumericCell(rawValues.totalNilai);
    const twkParsed = parseNumericCell(rawValues.twk);
    const tiuParsed = parseNumericCell(rawValues.tiu);
    const tkpParsed = parseNumericCell(rawValues.tkp);
    const psiRaw = normalizeCheckField(rawValues.psikotes);
    const ketFallback = normalizeCheckField(rawValues.status);

    const hasComponent =
      kecerdasanParsed !== null ||
      kepribadianParsed !== null ||
      kecermatanParsed !== null;
    const hasTwkTiuTkp =
      twkParsed !== null || tiuParsed !== null || tkpParsed !== null;

    const hasAnyScore =
      hasComponent ||
      totalParsed !== null ||
      hasTwkTiuTkp ||
      psiRaw !== '' ||
      ketFallback !== '';

    if (!hasAnyScore && matched.matchConfidence === 'unmatched') return null;

    let totalNilai = 0;
    if (totalParsed !== null) {
      totalNilai = Number(totalParsed.toFixed(2));
    } else if (hasComponent) {
      const comps = [kecerdasanParsed, kepribadianParsed, kecermatanParsed].filter(
        (n): n is number => n !== null
      );
      totalNilai = Number(
        (comps.reduce((acc, v) => acc + v, 0) / Math.max(1, comps.length)).toFixed(2)
      );
    } else if (hasTwkTiuTkp) {
      totalNilai = Number(
        (((twkParsed ?? 0) + (tiuParsed ?? 0) + (tkpParsed ?? 0)) * 0.4).toFixed(2)
      );
    }

    const psikotes = psiRaw || ketFallback || (totalNilai >= 61 ? 'MS' : 'TMS');
    const upperKet = psikotes.toUpperCase();
    const statusKelulusan: GraduationStatus =
      upperKet === 'TMS' || upperKet === 'TL'
        ? 'TL'
        : upperKet === 'PROSES'
        ? 'PROSES'
        : 'MS';

    return {
      rowKey: `imp-${idx}-${matched.studentId || idx}`,
      sourceRowIndex: idx + 1,
      rawName: rawName || rawNis,
      rawNis,
      rawBranch,
      matchedStudentId: matched.studentId,
      matchConfidence: matched.matchConfidence,
      include: Boolean(matched.studentId) && hasAnyScore,
      period,
      periodLabel,
      lari: 0,
      pullUpOrChinning: 0,
      pushUp: 0,
      sitUp: 0,
      shuttleRun: 0,
      bateraiA: 0,
      bateraiB: 0,
      ...(kecerdasanParsed !== null ? { psikotesKecerdasan: kecerdasanParsed } : {}),
      ...(kepribadianParsed !== null ? { psikotesKepribadian: kepribadianParsed } : {}),
      ...(kecermatanParsed !== null ? { psikotesKecermatan: kecermatanParsed } : {}),
      hasPsikotesComponents: hasComponent,
      twk: 0,
      tiu: 0,
      tkp: 0,
      skdTotal: 0,
      kesehatan: '',
      psikotes,
      kebugaran: undefined,
      kebugaranFromKesamaptaan: false,
      wawancara: 0,
      statusKelulusan,
      totalNilai,
      teacherNotes: String(rawValues.notes ?? '').trim().slice(0, 1500),
    };
  }

  // Competency Mode: KEDINASAN / CPNS / PPPK / BUMN
  const twkParsed = parseNumericCell(rawValues.twk);
  const tiuParsed = parseNumericCell(rawValues.tiu);
  const tkpParsed = parseNumericCell(rawValues.tkp);
  const skdParsed = parseNumericCell(rawValues.skdTotal);
  const kesehatan = normalizeCheckField(rawValues.kesehatan);
  const psikotes = normalizeCheckField(rawValues.psikotes);
  const kebParsed = parseNumericCell(rawValues.kebugaran);
  const wawParsed = parseNumericCell(rawValues.wawancara);
  const totalParsed = parseNumericCell(rawValues.totalNilai);

  const hasAnyScore =
    twkParsed !== null ||
    tiuParsed !== null ||
    tkpParsed !== null ||
    skdParsed !== null ||
    kesehatan !== '' ||
    psikotes !== '' ||
    kebParsed !== null ||
    wawParsed !== null ||
    totalParsed !== null;

  if (!hasAnyScore && matched.matchConfidence === 'unmatched') return null;

  const twk = twkParsed ?? 0;
  const tiu = tiuParsed ?? 0;
  const tkp = tkpParsed ?? 0;
  const skdTotal =
    twkParsed !== null || tiuParsed !== null || tkpParsed !== null
      ? twk + tiu + tkp
      : skdParsed ?? 0;

  const kebugaranFromKesamaptaan = kebParsed === null && Boolean(latestKes);
  const kebugaran: number | undefined =
    kebParsed !== null
      ? kebParsed
      : latestKes
      ? Number(latestKes.totalNilai.toFixed(2))
      : undefined;
  const wawancara = wawParsed ?? 0;

  const computedTotal = Number(
    (
      0.6 * ((skdTotal * 100) / 550) +
      (0.15 * (kebugaran ?? 0) + 0.15 * wawancara)
    ).toFixed(3)
  );
  const totalNilai =
    skdTotal === 0 &&
    kebugaran === undefined &&
    wawancara === 0 &&
    totalParsed !== null
      ? totalParsed
      : computedTotal;

  return {
    rowKey: `imp-${idx}-${matched.studentId || idx}`,
    sourceRowIndex: idx + 1,
    rawName: rawName || rawNis,
    rawNis,
    rawBranch,
    matchedStudentId: matched.studentId,
    matchConfidence: matched.matchConfidence,
    include: Boolean(matched.studentId) && hasAnyScore,
    period,
    periodLabel,
    lari: 0,
    pullUpOrChinning: 0,
    pushUp: 0,
    sitUp: 0,
    shuttleRun: 0,
    bateraiA: 0,
    bateraiB: 0,
    psikotesKecerdasan: undefined,
    psikotesKepribadian: undefined,
    psikotesKecermatan: undefined,
    hasPsikotesComponents: false,
    twk,
    tiu,
    tkp,
    skdTotal,
    kesehatan,
    psikotes,
    kebugaran,
    kebugaranFromKesamaptaan,
    wawancara,
    statusKelulusan: normalizeStatus(rawValues.status),
    totalNilai,
    teacherNotes: String(rawValues.notes ?? '').trim().slice(0, 1500),
  };
}

type SectionHint = 'TNI_POLRI' | 'KEDINASAN' | 'CPNS' | 'PPPK' | 'BUMN' | null;

function detectSectionBanner(text: string): SectionHint {
  const norm = normalizeText(text);
  if (!norm) return null;
  if (
    /\btni\b/.test(norm) ||
    /\bpolri\b/.test(norm) ||
    /\bpsikotes\b/.test(norm)
  ) {
    return 'TNI_POLRI';
  }
  if (/\bkedinasan\b/.test(norm)) {
    return 'KEDINASAN';
  }
  if (/\bcpns\b/.test(norm)) return 'CPNS';
  if (/\bpppk\b/.test(norm)) return 'PPPK';
  if (/\bbumn\b/.test(norm)) return 'BUMN';
  return null;
}

function matchesTargetSection(
  hint: SectionHint,
  mode: AssessmentCategory,
  kesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN'
): boolean {
  if (!hint) return false;
  if (mode === 'PSIKOTES') return hint === 'TNI_POLRI';
  if (mode === 'KESAMAPTAAN') {
    return kesamaptaanScope === 'TNI_POLRI'
      ? hint === 'TNI_POLRI'
      : hint !== 'TNI_POLRI';
  }
  return hint === mode;
}

function parseTabularGrid(
  grid: unknown[][],
  mode: AssessmentCategory,
  students: Student[],
  assessments: Assessment[],
  fallbackPeriod: string,
  fallbackLabel: string,
  kesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN' = 'TNI_POLRI',
  sheetBranchFallback = ''
): {
  rows: ParsedImportRow[];
  detectedColumns: string[];
  warnings: string[];
  matchedSection: boolean;
} {
  const warnings: string[] = [];
  if (grid.length === 0) {
    return {
      rows: [],
      detectedColumns: [],
      warnings: ['File kosong atau tidak memiliki baris data.'],
      matchedSection: false,
    };
  }

  interface GridBlock {
    sectionHint: SectionHint;
    headerRowIdx: number;
    colMap: Map<number, ColumnKey>;
    rowIndices: number[];
  }

  const blocks: GridBlock[] = [];
  let activeBlock: GridBlock | null = null;
  let pendingSection: SectionHint = null;

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] || [];
    const nonEmptyCells = row
      .map((cell) => String(cell ?? '').trim())
      .filter((s) => s !== '');
    if (nonEmptyCells.length === 0) continue;

    const colMap = new Map<number, ColumnKey>();
    row.forEach((cell, cIdx) => {
      const key = classifyHeaderCell(String(cell ?? ''));
      if (key && !Array.from(colMap.values()).includes(key)) {
        colMap.set(cIdx, key);
      }
    });

    const mappedKeys = Array.from(colMap.values());
    const hasIdentityCol =
      mappedKeys.includes('name') || mappedKeys.includes('nis');
    const isHeaderRow =
      colMap.size >= 2 && (hasIdentityCol || colMap.size >= 3);

    if (isHeaderRow) {
      activeBlock = {
        sectionHint: pendingSection,
        headerRowIdx: r,
        colMap,
        rowIndices: [],
      };
      blocks.push(activeBlock);
      pendingSection = null;
      continue;
    }

    if (nonEmptyCells.length <= 3) {
      const bannerHint = detectSectionBanner(nonEmptyCells.join(' '));
      if (bannerHint) {
        pendingSection = bannerHint;
        activeBlock = null;
        continue;
      }
    }

    if (activeBlock) {
      activeBlock.rowIndices.push(r);
    }
  }

  if (blocks.length === 0) {
    return {
      rows: [],
      detectedColumns: [],
      warnings: [
        'Header kolom tidak dikenali otomatis. Gunakan template Excel atau pastikan ada kolom seperti "Nama Peserta", "Total Nilai", "Lari" / "Total SKD (TWK+TIU+TKP)".',
      ],
      matchedSection: false,
    };
  }

  const sectionMatchedBlocks = blocks.filter(
    (b) =>
      b.rowIndices.length > 0 &&
      matchesTargetSection(b.sectionHint, mode, kesamaptaanScope)
  );
  const selectedBlocks =
    sectionMatchedBlocks.length > 0
      ? sectionMatchedBlocks
      : [
          blocks.reduce((best, cur) => {
            const bestScore =
              best.colMap.size * 10 + Math.min(best.rowIndices.length, 5);
            const curScore =
              cur.colMap.size * 10 + Math.min(cur.rowIndices.length, 5);
            return curScore > bestScore ? cur : best;
          }),
        ];

  const primaryColMap = selectedBlocks[0].colMap;
  const detectedColumns = Array.from(primaryColMap.values());
  if (!detectedColumns.includes('name') && !detectedColumns.includes('nis')) {
    warnings.push('Kolom Nama Peserta atau NIS tidak ditemukan di header.');
  }

  const parsedRows: ParsedImportRow[] = [];
  for (const block of selectedBlocks) {
    for (const r of block.rowIndices) {
      const row = grid[r];
      if (!row || row.every((c) => String(c ?? '').trim() === '')) continue;

      const rawValues: Partial<Record<ColumnKey, unknown>> = {};
      block.colMap.forEach((colKey, colIdx) => {
        rawValues[colKey] = row[colIdx];
      });

      const parsed = buildParsedRow(
        r,
        rawValues,
        mode,
        students,
        assessments,
        fallbackPeriod,
        fallbackLabel,
        kesamaptaanScope,
        sheetBranchFallback
      );
      if (parsed) parsedRows.push(parsed);
    }
  }

  return {
    rows: parsedRows,
    detectedColumns,
    warnings,
    matchedSection: sectionMatchedBlocks.length > 0,
  };
}

interface PdfTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
}

async function parsePdfFile(
  buffer: ArrayBuffer,
  mode: AssessmentCategory,
  students: Student[],
  assessments: Assessment[],
  fallbackPeriod: string,
  fallbackLabel: string,
  kesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN' = 'TNI_POLRI'
): Promise<ParseImportResult> {
  const warnings: string[] = [];
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const allLines: PdfTextItem[][] = [];
  let totalChars = 0;

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const items: PdfTextItem[] = [];
    for (const raw of content.items) {
      if (!('str' in raw)) continue;
      const text = raw.str.trim();
      if (!text) continue;
      totalChars += text.length;
      items.push({
        text,
        x: raw.transform[4],
        y: raw.transform[5],
        width: raw.width || text.length * 4,
      });
    }

    // Group items on the same horizontal baseline (within 3.5px)
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const pageLines: PdfTextItem[][] = [];
    for (const item of items) {
      const existingLine = pageLines.find(
        (line) => Math.abs(line[0].y - item.y) <= 3.5
      );
      if (existingLine) {
        existingLine.push(item);
      } else {
        pageLines.push([item]);
      }
    }

    pageLines.forEach((line) => line.sort((a, b) => a.x - b.x));
    allLines.push(...pageLines);
  }

  if (totalChars < 20) {
    return {
      rows: [],
      sourceFormat: 'pdf',
      detectedColumns: [],
      warnings: [
        'PDF tidak memiliki teks yang dapat dibaca (kemungkinan hasil scan gambar). Silakan gunakan PDF hasil ekspor Excel/sistem atau unggah file Excel (.xlsx / .csv).',
      ],
    };
  }

  // Merge adjacent tokens on the same visual cell (gap <= 10px)
  const mergedLines: PdfTextItem[][] = allLines.map((line) => {
    const cells: PdfTextItem[] = [];
    for (const item of line) {
      const prev = cells[cells.length - 1];
      if (prev && item.x - (prev.x + prev.width) <= 10) {
        prev.text = `${prev.text} ${item.text}`.trim();
        prev.width = item.x + item.width - prev.x;
      } else {
        cells.push({ ...item });
      }
    }
    return cells;
  });

  // Check if this is a Bintang Cendekia single-student Rapot PDF
  const fullTextLines = mergedLines.map((l) => l.map((c) => c.text).join(' '));
  let rapotStudentName = '';
  let rapotStudentNis = '';
  for (const line of fullTextLines) {
    const nameMatch = line.match(/Nama\s+Siswa\s*:\s*([^\n]+?)(?:\s{2,}|Cakupan|$)/i);
    if (nameMatch && !rapotStudentName) {
      rapotStudentName = nameMatch[1].replace(/Cakupan.*$/i, '').trim();
    }
    const nisMatch = line.match(
      /(?:NID|NIS)\s*(?:\/\s*No(?:mor)?\.?\s*Peserta)?\s*:\s*([A-Za-z0-9\-_.]+)/i
    );
    if (nisMatch && !rapotStudentNis) {
      rapotStudentNis = nisMatch[1].trim();
    }
  }

  // Try coordinate-aligned multi-table extraction across all pages/sections
  type PdfColDef = { key: ColumnKey; xCenter: number; label: string };
  interface PdfBlock {
    sectionHint: SectionHint;
    cols: PdfColDef[];
    lineIndices: number[];
  }

  const pdfBlocks: PdfBlock[] = [];
  let activePdfBlock: PdfBlock | null = null;
  let pendingSection: SectionHint = null;

  for (let i = 0; i < mergedLines.length; i++) {
    const cells = mergedLines[i];
    const joined = cells.map((c) => c.text).join(' ').trim();
    if (!joined) continue;

    if (/^(B\.|C\.|Catatan Evaluasi|Diterbitkan:|Dokumen Resmi)/i.test(joined)) {
      if (activePdfBlock && activePdfBlock.lineIndices.length > 0) {
        activePdfBlock = null;
      }
      continue;
    }

    const matchedCols: PdfColDef[] = [];
    for (const c of cells) {
      const key = classifyHeaderCell(c.text);
      if (key && !matchedCols.some((mc) => mc.key === key)) {
        matchedCols.push({
          key,
          xCenter: c.x + c.width / 2,
          label: c.text,
        });
      }
    }

    const hasIdentityCol = matchedCols.some(
      (c) => c.key === 'name' || c.key === 'nis'
    );
    const isHeaderLine =
      (matchedCols.length >= 3) || (matchedCols.length >= 2 && hasIdentityCol);

    if (isHeaderLine) {
      matchedCols.sort((a, b) => a.xCenter - b.xCenter);
      const sameHeaderAsActive =
        activePdfBlock &&
        activePdfBlock.cols.length === matchedCols.length &&
        activePdfBlock.cols.every((c, idx) => c.key === matchedCols[idx].key) &&
        !pendingSection;
      if (sameHeaderAsActive) {
        // Repeated table header on page 2+
        continue;
      }
      activePdfBlock = {
        sectionHint: pendingSection,
        cols: matchedCols,
        lineIndices: [],
      };
      pdfBlocks.push(activePdfBlock);
      pendingSection = null;
      continue;
    }

    if (cells.length <= 3) {
      const bannerHint = detectSectionBanner(joined);
      if (bannerHint) {
        pendingSection = bannerHint;
        activePdfBlock = null;
        continue;
      }
    }

    if (activePdfBlock) {
      activePdfBlock.lineIndices.push(i);
    }
  }

  const matchedPdfBlocks = pdfBlocks.filter(
    (b) =>
      b.lineIndices.length > 0 &&
      matchesTargetSection(b.sectionHint, mode, kesamaptaanScope)
  );
  const selectedPdfBlocks =
    matchedPdfBlocks.length > 0
      ? matchedPdfBlocks
      : pdfBlocks.length > 0
      ? [
          pdfBlocks.reduce((best, cur) =>
            cur.cols.length * 10 + Math.min(cur.lineIndices.length, 5) >
            best.cols.length * 10 + Math.min(best.lineIndices.length, 5)
              ? cur
              : best
          ),
        ]
      : [];

  const parsedRows: ParsedImportRow[] = [];
  const bestCols = selectedPdfBlocks[0]?.cols || [];

  for (const block of selectedPdfBlocks) {
    const cols = block.cols;
    for (const r of block.lineIndices) {
      const line = mergedLines[r];
      const rawValues: Partial<Record<ColumnKey, unknown>> = {};
      for (const cell of line) {
        const cx = cell.x + cell.width / 2;
        let nearest = cols[0];
        let minDist = Math.abs(cx - nearest.xCenter);
        for (let k = 1; k < cols.length; k++) {
          const dist = Math.abs(cx - cols[k].xCenter);
          if (dist < minDist) {
            minDist = dist;
            nearest = cols[k];
          }
        }
        if (minDist <= 85) {
          const existingVal = rawValues[nearest.key];
          rawValues[nearest.key] = existingVal
            ? `${String(existingVal)} ${cell.text}`
            : cell.text;
        }
      }

      if (!rawValues.name && !rawValues.nis && rapotStudentName) {
        rawValues.name = rapotStudentName;
        rawValues.nis = rapotStudentNis;
      }

      const parsed = buildParsedRow(
        r,
        rawValues,
        mode,
        students,
        assessments,
        fallbackPeriod,
        fallbackLabel,
        kesamaptaanScope
      );
      if (parsed) parsedRows.push(parsed);
    }
  }

  if (parsedRows.length === 0) {
    warnings.push(
      'Tidak ditemukan tabel nilai yang sesuai di PDF ini. Pastikan PDF berisi tabel dengan kolom Nama/NIS dan nilai angka, atau gunakan template Excel.'
    );
  }

  return {
    rows: parsedRows,
    sourceFormat: 'pdf',
    detectedColumns: bestCols.map((c) => c.key),
    warnings,
  };
}

export async function parseGradeImportFile(
  file: File,
  mode: AssessmentCategory,
  students: Student[],
  assessments: Assessment[],
  fallbackPeriod: string,
  fallbackLabel: string,
  kesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN' = 'TNI_POLRI'
): Promise<ParseImportResult> {
  const lowerName = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lowerName.endsWith('.pdf')) {
    return parsePdfFile(
      buffer,
      mode,
      students,
      assessments,
      fallbackPeriod,
      fallbackLabel,
      kesamaptaanScope
    );
  }

  const workbook = XLSX.read(buffer, { type: 'array' });
  if (workbook.SheetNames.length === 0) {
    return {
      rows: [],
      sourceFormat: lowerName.endsWith('.csv') ? 'csv' : 'excel',
      detectedColumns: [],
      warnings: ['Workbook Excel tidak memiliki sheet yang dapat dibaca.'],
    };
  }

  const allSheetResults: Array<{
    sheetName: string;
    rows: ParsedImportRow[];
    detectedColumns: string[];
    warnings: string[];
    matchedSection: boolean;
  }> = [];

  for (let sIdx = 0; sIdx < workbook.SheetNames.length; sIdx++) {
    const sheetName = workbook.SheetNames[sIdx];
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    const isGenericSheet =
      /^sheet\d*$/i.test(sheetName) || /^template_/i.test(sheetName);
    const sheetBranchFallback = isGenericSheet ? '' : sheetName;
    const res = parseTabularGrid(
      grid,
      mode,
      students,
      assessments,
      fallbackPeriod,
      fallbackLabel,
      kesamaptaanScope,
      sheetBranchFallback
    );
    if (res.rows.length > 0) {
      allSheetResults.push({
        sheetName,
        rows: res.rows.map((row) => ({
          ...row,
          rowKey: `s${sIdx}-${row.rowKey}`,
        })),
        detectedColumns: res.detectedColumns,
        warnings: res.warnings,
        matchedSection: res.matchedSection,
      });
    }
  }

  const matchedSheets = allSheetResults.filter((r) => r.matchedSection);
  const selectedSheets =
    matchedSheets.length > 0 ? matchedSheets : allSheetResults;

  const aggregatedRows: ParsedImportRow[] = [];
  const detectedColSet = new Set<string>();
  const warningSet = new Set<string>();

  for (const sheetRes of selectedSheets) {
    aggregatedRows.push(...sheetRes.rows);
    sheetRes.detectedColumns.forEach((col) => detectedColSet.add(col));
    sheetRes.warnings.forEach((w) => warningSet.add(w));
  }

  if (aggregatedRows.length === 0) {
    warningSet.add(
      'Tidak ditemukan baris nilai yang valid di sheet Excel mana pun. Pastikan kolom NIS/Nama Peserta tetap ada.'
    );
  }

  return {
    rows: aggregatedRows,
    sourceFormat: lowerName.endsWith('.csv') ? 'csv' : 'excel',
    detectedColumns: Array.from(detectedColSet),
    warnings: Array.from(warningSet),
  };
}

const COMPETENCY_TRACK_ORDER: Record<string, number> = {
  KEDINASAN: 0,
  CPNS: 1,
  PPPK: 2,
  BUMN: 3,
};

function sanitizeExcelSheetName(rawName: string, usedNames: Set<string>): string {
  const cleaned =
    rawName
      .replace(/[\\/?*[\]:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Cabang';
  let candidate = cleaned.slice(0, 31).trim() || 'Cabang';
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${cleaned.slice(0, Math.max(1, 31 - suffix.length)).trim()}${suffix}`;
    counter += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export async function downloadImportTemplate(
  mode: AssessmentCategory,
  students: Student[],
  defaultPeriodLabel: string,
  includeAllStudents = true,
  assessments: Assessment[] = [],
  defaultPeriodCode = '',
  kesamaptaanScope: 'TNI_POLRI' | 'KEDINASAN' = 'TNI_POLRI',
  competencyTrackFilter: 'ALL' | 'KEDINASAN' | 'CPNS' | 'PPPK' | 'BUMN' = 'ALL',
  branchLabel = '',
  siteConfig?: SiteConfigData
): Promise<{ fileName: string; sheetCount: number; studentCount: number }> {
  const isTargetProgram = (s: Student) => {
    if (mode === 'KESAMAPTAAN') {
      return kesamaptaanScope === 'KEDINASAN'
        ? !isTniOrPolriProgram(s.program)
        : isTniOrPolriProgram(s.program);
    }
    if (mode === 'PSIKOTES') {
      return isTniOrPolriProgram(s.program);
    }
    return s.program === mode;
  };

  const matchingStudents = students.filter(isTargetProgram);
  const otherStudents = students.filter((s) => !isTargetProgram(s));

  let targetList: Student[];
  if (mode === 'KESAMAPTAAN') {
    if (kesamaptaanScope === 'KEDINASAN') {
      const trackFiltered =
        competencyTrackFilter === 'ALL'
          ? matchingStudents
          : matchingStudents.filter((s) => s.program === competencyTrackFilter);
      targetList = trackFiltered.length > 0 ? trackFiltered : matchingStudents;
    } else {
      targetList = matchingStudents;
    }
  } else if (mode === 'PSIKOTES') {
    targetList = matchingStudents;
  } else {
    targetList = includeAllStudents
      ? [...matchingStudents, ...otherStudents]
      : matchingStudents.length > 0
      ? matchingStudents
      : students;
  }

  const sortedStudents = [...targetList].sort((a, b) => {
    const aMatch = isTargetProgram(a) ? 0 : 1;
    const bMatch = isTargetProgram(b) ? 0 : 1;
    if (aMatch !== bMatch) return aMatch - bMatch;
    if (mode === 'KESAMAPTAAN' && kesamaptaanScope === 'KEDINASAN') {
      const aOrder = COMPETENCY_TRACK_ORDER[a.program] ?? 99;
      const bOrder = COMPETENCY_TRACK_ORDER[b.program] ?? 99;
      if (aOrder !== bOrder) return aOrder - bOrder;
    }
    if (a.gender !== b.gender) return a.gender.localeCompare(b.gender);
    return a.name.localeCompare(b.name);
  });

  const isKes = mode === 'KESAMAPTAAN';
  const isPsi = mode === 'PSIKOTES';
  const headers = isKes
    ? [
        'No',
        'NIS / NID',
        'Nama Peserta',
        'Program',
        'Cabang',
        'Periode',
        'Lari',
        'Pull Up',
        'Push Up',
        'Sit Up',
        'Shuttle Run',
        'Baterai A',
        'Baterai B',
        'Catatan Pembina',
      ]
    : isPsi
    ? [
        'No',
        'NIS / NID',
        'Nama Peserta',
        'Program',
        'Cabang',
        'Periode',
        'Total Nilai',
        'Keterangan (MS/TMS)',
        'Catatan Pembina',
      ]
    : [
        'No',
        'NIS / NID',
        'Nama Peserta',
        'Program',
        'Cabang',
        'Periode',
        'TWK',
        'TIU',
        'TKP',
        'Total SKD (TWK+TIU+TKP)',
        'Kesehatan',
        'Psikotes',
        'Kebugaran',
        'Wawancara',
        'Status',
        'Catatan Pembina',
      ];

  const getAutoKebugaran = (studentId: string): number | '' => {
    const list = assessments
      .filter((a) => a.studentId === studentId && a.category === 'KESAMAPTAAN')
      .sort((a, b) => b.period.localeCompare(a.period));
    if (list.length === 0) return '';
    const match = defaultPeriodCode
      ? list.find((k) => k.period === defaultPeriodCode)
      : list[0];
    return match ? Number(match.totalNilai.toFixed(2)) : '';
  };

  // Group participants into dedicated per-branch sheets
  const isSingleBranchFilter = Boolean(branchLabel && branchLabel !== 'Semua Cabang');
  const branchGroups = new Map<
    string,
    { branchId: string; branchName: string; students: Student[] }
  >();

  if (isSingleBranchFilter) {
    const resolved = resolveBranchSelection(siteConfig, undefined, branchLabel);
    branchGroups.set(resolved.branchId, {
      branchId: resolved.branchId,
      branchName: branchLabel,
      students: [],
    });
  } else {
    for (const opt of getBranchOptions(siteConfig)) {
      branchGroups.set(opt.id, {
        branchId: opt.id,
        branchName: opt.name,
        students: [],
      });
    }
  }

  for (const stu of sortedStudents) {
    const resolved = resolveStudentBranch(stu, siteConfig);
    const targetKey = isSingleBranchFilter
      ? Array.from(branchGroups.keys())[0]
      : resolved.branchId;
    const bucket = branchGroups.get(targetKey);
    if (bucket) {
      bucket.students.push(stu);
    } else {
      branchGroups.set(resolved.branchId, {
        branchId: resolved.branchId,
        branchName: resolved.branchName,
        students: [stu],
      });
    }
  }

  // Ensure every sheet makes sense: if multi-branch, keep configured branches and any populated branches
  const sheetEntries = Array.from(branchGroups.values());
  if (sheetEntries.length === 0) {
    sheetEntries.push({
      branchId: PRIMARY_BRANCH_ID,
      branchName: PRIMARY_BRANCH_LABEL,
      students: sortedStudents,
    });
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Rapot Bintang Cendikia';
  workbook.created = new Date();

  let logoImageId: number | null = null;
  try {
    const logoPngDataUrl = await renderLogoPng(1, 240, {
      backgroundColor: '#FFFFFF',
      paddingRatio: 0.05,
    });
    if (logoPngDataUrl && logoPngDataUrl.includes('base64,')) {
      const base64 = logoPngDataUrl.split('base64,')[1];
      if (base64) {
        logoImageId = workbook.addImage({
          base64,
          extension: 'png',
        });
      }
    }
  } catch {
    logoImageId = null;
  }

  const modeTitle = isKes
    ? kesamaptaanScope === 'KEDINASAN'
      ? 'Samaptaan Kebugaran Kedinasan'
      : 'Kesamaptaan TNI & POLRI'
    : isPsi
    ? 'Psikotes TNI & POLRI'
    : getCompetencyShortLabel(mode);

  const labelSlug = isKes
    ? kesamaptaanScope === 'KEDINASAN'
      ? 'Samaptaan_Kebugaran_Kedinasan'
      : 'Kesamaptaan_TNI_POLRI'
    : isPsi
    ? 'Psikotes_TNI_POLRI'
    : getCompetencyShortLabel(mode);

  const colCount = headers.length;
  const usedSheetNames = new Set<string>();
  const colWidths = headers.map((h, idx) => {
    if (idx === 0) return 6; // No
    if (idx === 1) return 22; // NIS / NID
    if (idx === 2) return 30; // Nama Peserta
    if (idx === 3) return 14; // Program
    if (idx === 4) return 24; // Cabang
    if (idx === 5) return 18; // Periode
    if (idx === colCount - 1) return 28; // Catatan Pembina
    return Math.max(h.length + 5, 14);
  });

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  const scoreStartColIndex = 6; // 0-based index in headers ('Periode' is 5, score cols start at 6)
  const notesColIndex = colCount - 1;

  for (const branch of sheetEntries) {
    const sheetName = sanitizeExcelSheetName(branch.branchName, usedSheetNames);
    const ws = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 6, showGridLines: true }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    ws.columns = colWidths.map((width) => ({ width }));

    // Rows 1-3: Rapot-style Navy Institutional Banner + Gold Accent + Embedded Logo
    ws.getRow(1).height = 24;
    ws.getRow(2).height = 18;
    ws.getRow(3).height = 22;

    ws.mergeCells(1, 1, 3, 2); // Logo badge area A1:B3
    ws.mergeCells(1, 3, 1, colCount);
    ws.mergeCells(2, 3, 2, colCount);
    ws.mergeCells(3, 3, 3, colCount);

    const logoBoxCell = ws.getCell(1, 1);
    logoBoxCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFFFFF' },
    };
    logoBoxCell.border = {
      top: { style: 'medium', color: { argb: 'FF0F4C81' } },
      left: { style: 'medium', color: { argb: 'FF0F4C81' } },
      bottom: { style: 'medium', color: { argb: 'FFD97706' } },
      right: { style: 'medium', color: { argb: 'FFD97706' } },
    };
    logoBoxCell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (logoImageId === null) {
      logoBoxCell.value = 'BC';
      logoBoxCell.font = {
        name: 'Arial',
        size: 16,
        bold: true,
        color: { argb: 'FF0F4C81' },
      };
    } else {
      ws.addImage(logoImageId, {
        tl: { col: 0.55, row: 0.16 },
        ext: { width: 62, height: 62 },
      });
    }

    const titleCell = ws.getCell(1, 3);
    titleCell.value = 'LEMBAGA BIMBINGAN BELAJAR BINTANG CENDEKIA';
    titleCell.font = {
      name: 'Arial',
      size: 14,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const subtitleCell = ws.getCell(2, 3);
    subtitleCell.value =
      'Bimbingan Belajar TNI, POLRI, Kedinasan, CPNS, PPPK & BUMN   |   Telp. 0822 3470 8236';
    subtitleCell.font = {
      name: 'Arial',
      size: 9.5,
      color: { argb: 'FFE0F2FE' },
    };
    subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const docTypeCell = ws.getCell(3, 3);
    docTypeCell.value = `TEMPLATE IMPOR NILAI ${modeTitle.toUpperCase()}  ·  CABANG: ${branch.branchName.toUpperCase()}  ·  PERIODE: ${defaultPeriodLabel.toUpperCase()}`;
    docTypeCell.font = {
      name: 'Arial',
      size: 9.5,
      bold: true,
      color: { argb: 'FFFDE68A' },
    };
    docTypeCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    for (let r = 1; r <= 3; r++) {
      for (let c = 3; c <= colCount; c++) {
        const cell = ws.getCell(r, c);
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF0F4C81' },
        };
        if (r === 3) {
          cell.border = {
            bottom: { style: 'medium', color: { argb: 'FFD97706' } },
          };
        }
      }
    }

    // Row 4: Branch & Metadata Strip
    ws.getRow(4).height = 22;
    ws.mergeCells(4, 1, 4, colCount);
    const metaCell = ws.getCell(4, 1);
    metaCell.value = `Cabang: ${branch.branchName}   |   Kategori: ${modeTitle}   |   Periode: ${defaultPeriodLabel}   |   Peserta: ${branch.students.length} Siswa`;
    metaCell.font = {
      name: 'Arial',
      size: 9.5,
      bold: true,
      color: { argb: 'FF0F4C81' },
    };
    metaCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF0F9FF' },
    };
    metaCell.border = {
      left: { style: 'thin', color: { argb: 'FFBAE6FD' } },
      right: { style: 'thin', color: { argb: 'FFBAE6FD' } },
      bottom: { style: 'thin', color: { argb: 'FFBAE6FD' } },
    };
    metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    // Row 5: Spacer
    ws.getRow(5).height = 8;

    // Row 6: Table Headers
    const headerRow = ws.getRow(6);
    headerRow.height = 28;
    headers.forEach((h, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = h;
      cell.font = {
        name: 'Arial',
        size: 9.5,
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: idx >= scoreStartColIndex && idx < notesColIndex ? 'FF0E7490' : 'FF0F4C81' },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: idx === 2 || idx === 4 || idx === notesColIndex ? 'left' : 'center',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF0F4C81' } },
        left: { style: 'thin', color: { argb: 'FF1E3A8A' } },
        bottom: { style: 'medium', color: { argb: 'FFD97706' } },
        right: { style: 'thin', color: { argb: 'FF1E3A8A' } },
      };
    });

    ws.autoFilter = {
      from: { row: 6, column: 1 },
      to: { row: 6, column: colCount },
    };

    // Row 7+: Student Rows
    if (branch.students.length === 0) {
      const emptyRow = ws.getRow(7);
      emptyRow.height = 24;
      ws.mergeCells(7, 1, 7, colCount);
      const c = emptyRow.getCell(1);
      c.value = `Belum ada peserta terdaftar di cabang ${branch.branchName} untuk kategori ${modeTitle}.`;
      c.font = {
        name: 'Arial',
        size: 9.5,
        italic: true,
        color: { argb: 'FF64748B' },
      };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF8FAFC' },
      };
      c.border = thinBorder;
    } else {
      branch.students.forEach((s, idx) => {
        const displayNid = getStudentNid(s) || s.nis;
        const rowValues: Array<string | number> = isKes
          ? [
              idx + 1,
              displayNid,
              s.name,
              s.program,
              branch.branchName,
              defaultPeriodLabel,
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
            ]
          : isPsi
          ? [
              idx + 1,
              displayNid,
              s.name,
              s.program,
              branch.branchName,
              defaultPeriodLabel,
              '',
              '',
              '',
            ]
          : [
              idx + 1,
              displayNid,
              s.name,
              s.program,
              branch.branchName,
              defaultPeriodLabel,
              '',
              '',
              '',
              '',
              '',
              '',
              getAutoKebugaran(s.id),
              '',
              '',
              '',
            ];

        const excelRow = ws.getRow(7 + idx);
        excelRow.height = 22;
        const isZebra = idx % 2 === 1;

        rowValues.forEach((val, colIdx) => {
          const cell = excelRow.getCell(colIdx + 1);
          cell.value = val;
          const isScoreInput = colIdx >= scoreStartColIndex && colIdx < notesColIndex;
          cell.font = {
            name: 'Arial',
            size: 9.5,
            bold: colIdx === 2,
            color: {
              argb: colIdx === 1 || colIdx === 4 ? 'FF0F4C81' : 'FF0F172A',
            },
          };
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: {
              argb: isScoreInput
                ? isZebra
                  ? 'FFECFEFF'
                  : 'FFF0F9FF'
                : isZebra
                ? 'FFF8FAFC'
                : 'FFFFFFFF',
            },
          };
          cell.border = thinBorder;
          cell.alignment = {
            vertical: 'middle',
            horizontal:
              colIdx === 2 || colIdx === 4 || colIdx === notesColIndex
                ? 'left'
                : 'center',
            wrapText: colIdx === notesColIndex,
          };
        });
      });
    }

    // Bottom Official Note Row
    const footerRowNum = Math.max(8, 7 + branch.students.length) + 1;
    const footerRow = ws.getRow(footerRowNum);
    footerRow.height = 20;
    ws.mergeCells(footerRowNum, 1, footerRowNum, colCount);
    const footerCell = footerRow.getCell(1);
    footerCell.value =
      'Dicetak otomatis oleh Sistem Rapot Bintang Cendikia · Isi nilai pada kolom berwarna biru muda & jangan mengubah nama header pada baris ke-6.';
    footerCell.font = {
      name: 'Arial',
      size: 8.5,
      italic: true,
      color: { argb: 'FF64748B' },
    };
    footerCell.alignment = { vertical: 'middle', horizontal: 'left' };
  }

  const cleanBranchSlug = isSingleBranchFilter
    ? `_${branchLabel.replace(/[^a-zA-Z0-9]+/g, '_')}`
    : '_Per_Cabang';
  const fileName = `Template_Nilai_${labelSlug}${cleanBranchSlug}_${defaultPeriodLabel.replace(
    /\s+/g,
    '_'
  )}.xlsx`;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return {
    fileName,
    sheetCount: sheetEntries.length,
    studentCount: sortedStudents.length,
  };
}
