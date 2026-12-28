import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Edit3,
  Eye,
  FileImage,
  FileSpreadsheet,
  Wand2,
  BarChart2,
  Building2,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  Assessment,
  AssessmentCategory,
  ConfirmDialogState,
  GenderType,
  GraduationStatus,
  SiteConfigData,
  Student,
} from '../types';
import {
  getCompetencyShortLabel,
  isTniOrPolriProgram,
  resolveTniOrPolri,
} from '../lib/categories';
import {
  buildBranchFilterOptions,
  resolveAssessmentBranch,
  resolveStudentBranch,
} from '../lib/branches';
import { getStudentNid } from '../lib/nid';
import { GradeImportPanel } from './GradeImportPanel';

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatPeriodLabelFromCode(periodCode: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodCode.trim());
  if (!match) return periodCode;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const monthName = INDONESIAN_MONTHS[monthIndex];
  if (!monthName || !Number.isFinite(year)) return periodCode;
  return `${monthName} ${year}`;
}

function computeAutoBateraiB(
  pullUp: number,
  pushUp: number,
  sitUp: number,
  shuttle: number
): number {
  return Number(((pullUp + pushUp + sitUp + shuttle) / 4).toFixed(2));
}

interface GradesManagerPanelProps {
  mode: AssessmentCategory;
  kesamaptaanScope?: 'TNI_POLRI' | 'KEDINASAN';
  students: Student[];
  assessments: Assessment[];
  siteConfig?: SiteConfigData;
  onOpenRapot: (studentId: string, section?: 'top' | 'grafik') => void;
  onOpenKebugaranInput?: () => void;
  onSaveAssessment: (
    payload: Omit<
      Assessment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >
  ) => Promise<void>;
  onImportAssessmentsBatch: (
    payloads: Omit<
      Assessment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >[]
  ) => Promise<void>;
  onDeleteAssessment?: (assessmentId: string) => Promise<void>;
  onRequestConfirm?: (dialog: ConfirmDialogState) => void;
  readOnly?: boolean;
}

interface UnifiedTniPolriRow {
  key: string;
  studentId: string;
  studentName: string;
  gender: GenderType;
  period: string;
  periodLabel: string;
  kes?: Assessment;
  psi?: Assessment;
}

export const GradesManagerPanel: React.FC<GradesManagerPanelProps> = ({
  mode,
  kesamaptaanScope = 'TNI_POLRI',
  students,
  assessments,
  siteConfig,
  onOpenRapot,
  onOpenKebugaranInput,
  onSaveAssessment,
  onImportAssessmentsBatch,
  onDeleteAssessment,
  onRequestConfirm,
  readOnly = false,
}) => {
  const isTniPolriUnified =
    kesamaptaanScope === 'TNI_POLRI' &&
    (mode === 'KESAMAPTAAN' || mode === 'PSIKOTES');
  const effectiveMode: AssessmentCategory = isTniPolriUnified
    ? 'KESAMAPTAAN'
    : mode;

  const isKesamaptaanMode = effectiveMode === 'KESAMAPTAAN';
  const isPsikotesMode = effectiveMode === 'PSIKOTES';
  const isKedinasanSamaptaan =
    isKesamaptaanMode && kesamaptaanScope === 'KEDINASAN';
  const modeLabel = isTniPolriUnified
    ? 'Kesamaptaan Jasmani & Psikotes (TNI & POLRI)'
    : isKesamaptaanMode
    ? isKedinasanSamaptaan
      ? 'Samaptaan Kebugaran Kedinasan'
      : 'TNI & POLRI (Kesamaptaan)'
    : isPsikotesMode
    ? 'TNI & POLRI (Psikotes)'
    : getCompetencyShortLabel(effectiveMode);

  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState<string>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | GenderType>('ALL');
  const [tniPolriFilter, setTniPolriFilter] = useState<'ALL' | 'TNI' | 'POLRI'>(
    'ALL'
  );
  const [competencyTrackFilter, setCompetencyTrackFilter] = useState<
    'ALL' | 'KEDINASAN' | 'CPNS' | 'PPPK' | 'BUMN'
  >('ALL');
  const [editing, setEditing] = useState<Assessment | null>(null);
  const [editingUnified, setEditingUnified] =
    useState<UnifiedTniPolriRow | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importSubMode, setImportSubMode] = useState<
    'KESAMAPTAAN' | 'PSIKOTES'
  >(mode === 'PSIKOTES' ? 'PSIKOTES' : 'KESAMAPTAAN');
  const [showRefImage, setShowRefImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');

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

  const activeBranchLabel = useMemo(() => {
    if (branchFilter === 'ALL') return 'Semua Cabang';
    return (
      branchOptions.find((b) => b.id === branchFilter)?.name || branchFilter
    );
  }, [branchFilter, branchOptions]);

  const branchScopedStudents = useMemo(() => {
    if (branchFilter === 'ALL') return students;
    return students.filter(
      (s) =>
        resolveStudentBranch(s, siteConfig).branchId === branchFilter ||
        (editing && editing.studentId === s.id)
    );
  }, [students, branchFilter, siteConfig, editing]);

  const { primaryStudents, secondaryStudents } = useMemo(() => {
    const primary: Student[] = [];
    const secondary: Student[] = [];
    const trackOrder: Record<string, number> = {
      KEDINASAN: 0,
      CPNS: 1,
      PPPK: 2,
      BUMN: 3,
    };
    branchScopedStudents.forEach((s) => {
      if (isKesamaptaanMode) {
        const isPrimary = isKedinasanSamaptaan
          ? !isTniOrPolriProgram(s.program)
          : isTniOrPolriProgram(s.program);
        if (isPrimary) primary.push(s);
        // Never include TNI/POLRI inside Samaptaan Kebugaran Kedinasan (or vice versa)
      } else if (isPsikotesMode) {
        if (isTniOrPolriProgram(s.program)) primary.push(s);
      } else if (s.program === effectiveMode) {
        primary.push(s);
      } else {
        secondary.push(s);
      }
    });
    if (isKedinasanSamaptaan) {
      primary.sort((a, b) => {
        const ao = trackOrder[a.program] ?? 99;
        const bo = trackOrder[b.program] ?? 99;
        if (ao !== bo) return ao - bo;
        if (a.gender !== b.gender) return a.gender.localeCompare(b.gender);
        return a.name.localeCompare(b.name);
      });
    }
    return { primaryStudents: primary, secondaryStudents: secondary };
  }, [
    branchScopedStudents,
    isKesamaptaanMode,
    isPsikotesMode,
    isKedinasanSamaptaan,
    effectiveMode,
  ]);

  const defaultStudentId =
    primaryStudents[0]?.id || secondaryStudents[0]?.id || '';

  // Form state
  const [formStudentId, setFormStudentId] = useState(defaultStudentId);
  const [studentQuery, setStudentQuery] = useState('');
  const [studentQueryDirty, setStudentQueryDirty] = useState(false);
  const [studentDropdownOpen, setStudentDropdownOpen] = useState(false);
  const studentComboRef = useRef<HTMLDivElement | null>(null);

  const [formPeriod, setFormPeriod] = useState('2026-12');
  const [formPeriodDate, setFormPeriodDate] = useState('2026-12-01');
  const [formPeriodLabel, setFormPeriodLabel] = useState('Desember 2026');
  const [periodCalendarOpen, setPeriodCalendarOpen] = useState(false);
  const [calendarYear, setCalendarYear] = useState(2026);
  const periodCalendarRef = useRef<HTMLDivElement | null>(null);

  // Kesamaptaan fields
  const [formLari, setFormLari] = useState(75);
  const [formPullUp, setFormPullUp] = useState(92);
  const [formPushUp, setFormPushUp] = useState(100);
  const [formSitUp, setFormSitUp] = useState(96);
  const [formShuttle, setFormShuttle] = useState(64);
  const [formBateraiB, setFormBateraiB] = useState(() =>
    computeAutoBateraiB(92, 100, 96, 64)
  );
  const [bateraiBManual, setBateraiBManual] = useState(false);

  // Unified toggles & Psikotes TNI & POLRI fields
  const [includeKesamaptaan, setIncludeKesamaptaan] = useState(true);
  const [includePsikotes, setIncludePsikotes] = useState(false);
  const [formPsiTotal, setFormPsiTotal] = useState<string>('');
  const [showPsiComponents, setShowPsiComponents] = useState(false);
  const [formPsiKecerdasan, setFormPsiKecerdasan] = useState(0);
  const [formPsiKepribadian, setFormPsiKepribadian] = useState(0);
  const [formPsiKecermatan, setFormPsiKecermatan] = useState(0);
  const [formPsiNotes, setFormPsiNotes] = useState('');
  // Kedinasan / CPNS / PPPK / BUMN fields
  const [formTwk, setFormTwk] = useState(110);
  const [formTiu, setFormTiu] = useState(145);
  const [formTkp, setFormTkp] = useState(209);
  const [formSkdTotal, setFormSkdTotal] = useState(464);
  const [formKebugaran, setFormKebugaran] = useState('');
  const [formKesamaptaanSourceId, setFormKesamaptaanSourceId] =
    useState<string>('PENDING');
  const [formKesehatan, setFormKesehatan] = useState('');
  const [kesehatanCustomMode, setKesehatanCustomMode] = useState(false);
  const [formPsikotes, setFormPsikotes] = useState('');
  const [psikotesCustomMode, setPsikotesCustomMode] = useState(false);
  const [formWawancara, setFormWawancara] = useState(81);
  const [formStatus, setFormStatus] = useState<GraduationStatus>('P/L');
  const [formNotes, setFormNotes] = useState('');

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        studentComboRef.current &&
        !studentComboRef.current.contains(target)
      ) {
        setStudentDropdownOpen(false);
      }
      if (
        periodCalendarRef.current &&
        !periodCalendarRef.current.contains(target)
      ) {
        setPeriodCalendarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const selectedFormStudent = useMemo(
    () => (formStudentId ? studentById.get(formStudentId) || null : null),
    [formStudentId, studentById]
  );

  const { filteredPrimaryStudents, filteredSecondaryStudents } = useMemo(() => {
    const rawQ = studentQueryDirty ? studentQuery.trim().toLowerCase() : '';
    const matchesQuery = (s: Student) => {
      if (!rawQ) return true;
      const nid = getStudentNid(s).toLowerCase();
      const br = resolveStudentBranch(s, siteConfig).branchName.toLowerCase();
      return (
        s.name.toLowerCase().includes(rawQ) ||
        s.program.toLowerCase().includes(rawQ) ||
        s.gender.toLowerCase().includes(rawQ) ||
        nid.includes(rawQ) ||
        br.includes(rawQ)
      );
    };
    return {
      filteredPrimaryStudents: primaryStudents.filter(matchesQuery),
      filteredSecondaryStudents: secondaryStudents.filter(matchesQuery),
    };
  }, [
    primaryStudents,
    secondaryStudents,
    studentQuery,
    studentQueryDirty,
    siteConfig,
  ]);

  const modeAssessments = useMemo(() => {
    return assessments.filter((a) => {
      if (isTniPolriUnified) {
        if (a.category === 'PSIKOTES') return true;
        if (a.category === 'KESAMAPTAAN') {
          const stu = studentById.get(a.studentId);
          return isTniOrPolriProgram(stu?.program);
        }
        return false;
      }
      if (a.category !== effectiveMode) return false;
      if (isKesamaptaanMode) {
        const stu = studentById.get(a.studentId);
        const isTniPolri = isTniOrPolriProgram(stu?.program);
        return isKedinasanSamaptaan ? !isTniPolri : isTniPolri;
      }
      return true;
    });
  }, [
    assessments,
    isTniPolriUnified,
    effectiveMode,
    isKesamaptaanMode,
    isKedinasanSamaptaan,
    studentById,
  ]);

  const unifiedAllRows = useMemo<UnifiedTniPolriRow[]>(() => {
    if (!isTniPolriUnified) return [];
    const grouped = new Map<string, UnifiedTniPolriRow>();
    modeAssessments.forEach((a) => {
      const key = `${a.studentId}::${a.period}`;
      const existing = grouped.get(key);
      if (existing) {
        if (a.category === 'KESAMAPTAAN') existing.kes = a;
        if (a.category === 'PSIKOTES') existing.psi = a;
        if (!existing.periodLabel && a.periodLabel) {
          existing.periodLabel = a.periodLabel;
        }
      } else {
        grouped.set(key, {
          key,
          studentId: a.studentId,
          studentName: a.studentName,
          gender: a.gender,
          period: a.period,
          periodLabel: a.periodLabel,
          ...(a.category === 'KESAMAPTAAN' ? { kes: a } : { psi: a }),
        });
      }
    });
    return Array.from(grouped.values());
  }, [isTniPolriUnified, modeAssessments]);

  const getKesamaptaanForStudent = (studentId: string) =>
    assessments
      .filter((a) => a.studentId === studentId && a.category === 'KESAMAPTAAN')
      .sort((a, b) => b.period.localeCompare(a.period));

  const studentKesamaptaanList = useMemo(
    () =>
      assessments
        .filter(
          (a) => a.studentId === formStudentId && a.category === 'KESAMAPTAAN'
        )
        .sort((a, b) => b.period.localeCompare(a.period)),
    [assessments, formStudentId]
  );

  const branchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (isTniPolriUnified) {
      unifiedAllRows.forEach((row) => {
        const ref = row.kes || row.psi;
        if (!ref) return;
        const stu = studentById.get(row.studentId);
        const resolved = resolveAssessmentBranch(ref, stu, siteConfig);
        counts.set(resolved.branchId, (counts.get(resolved.branchId) || 0) + 1);
      });
      return counts;
    }
    modeAssessments.forEach((a) => {
      const stu = studentById.get(a.studentId);
      const resolved = resolveAssessmentBranch(a, stu, siteConfig);
      counts.set(resolved.branchId, (counts.get(resolved.branchId) || 0) + 1);
    });
    return counts;
  }, [
    isTniPolriUnified,
    unifiedAllRows,
    modeAssessments,
    studentById,
    siteConfig,
  ]);

  const modeBranchAssessments = useMemo(() => {
    if (branchFilter === 'ALL') return modeAssessments;
    return modeAssessments.filter((a) => {
      const stu = studentById.get(a.studentId);
      return resolveAssessmentBranch(a, stu, siteConfig).branchId === branchFilter;
    });
  }, [modeAssessments, branchFilter, studentById, siteConfig]);

  const availablePeriods = useMemo(() => {
    const map = new Map<string, string>();
    modeBranchAssessments.forEach((a) => map.set(a.period, a.periodLabel));
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [modeBranchAssessments]);

  const filteredUnifiedRows = useMemo<UnifiedTniPolriRow[]>(() => {
    if (!isTniPolriUnified) return [];
    const q = search.trim().toLowerCase();
    return unifiedAllRows
      .filter((row) => {
        const ref = row.kes || row.psi;
        if (!ref) return false;
        const stu = studentById.get(row.studentId);
        if (branchFilter !== 'ALL') {
          if (resolveAssessmentBranch(ref, stu, siteConfig).branchId !== branchFilter) {
            return false;
          }
        }
        if (periodFilter !== 'ALL' && row.period !== periodFilter) return false;
        if (genderFilter !== 'ALL' && row.gender !== genderFilter) return false;
        if (tniPolriFilter !== 'ALL') {
          const resolved = resolveTniOrPolri(stu?.program);
          if (resolved !== tniPolriFilter) return false;
        }
        if (q && !row.studentName.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.period !== b.period) return b.period.localeCompare(a.period);
        const refA = a.kes || a.psi!;
        const refB = b.kes || b.psi!;
        if (branchFilter !== 'ALL') {
          const branchDiff =
            (refA.branchRanking ?? refA.ranking) -
            (refB.branchRanking ?? refB.ranking);
          if (branchDiff !== 0) return branchDiff;
        }
        const rankDiff = refA.ranking - refB.ranking;
        if (rankDiff !== 0) return rankDiff;
        return a.studentName.localeCompare(b.studentName);
      });
  }, [
    isTniPolriUnified,
    unifiedAllRows,
    studentById,
    branchFilter,
    siteConfig,
    periodFilter,
    genderFilter,
    tniPolriFilter,
    search,
  ]);

  const filtered = useMemo(() => {
    return modeBranchAssessments
      .filter((a) => {
        if (periodFilter !== 'ALL' && a.period !== periodFilter) return false;
        if (genderFilter !== 'ALL' && a.gender !== genderFilter) return false;
        if ((isKesamaptaanMode && !isKedinasanSamaptaan) || isPsikotesMode) {
          const stu = studentById.get(a.studentId);
          if (tniPolriFilter !== 'ALL') {
            const resolved = resolveTniOrPolri(stu?.program);
            if (resolved !== tniPolriFilter) return false;
          }
        } else if (isKedinasanSamaptaan) {
          const stu = studentById.get(a.studentId);
          if (
            competencyTrackFilter !== 'ALL' &&
            stu?.program !== competencyTrackFilter
          ) {
            return false;
          }
        }
        if (
          search.trim() &&
          !a.studentName.toLowerCase().includes(search.toLowerCase())
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.period !== b.period) return b.period.localeCompare(a.period);
        if (branchFilter !== 'ALL') {
          const branchDiff =
            (a.branchRanking ?? a.ranking) - (b.branchRanking ?? b.ranking);
          if (branchDiff !== 0) return branchDiff;
        }
        return a.ranking - b.ranking;
      });
  }, [
    modeBranchAssessments,
    branchFilter,
    periodFilter,
    genderFilter,
    isKesamaptaanMode,
    isPsikotesMode,
    isKedinasanSamaptaan,
    tniPolriFilter,
    competencyTrackFilter,
    studentById,
    search,
  ]);

  const syncUnifiedExistingPair = (studentId: string, period: string) => {
    const existingKes = assessments.find(
      (a) =>
        a.studentId === studentId &&
        a.period === period &&
        a.category === 'KESAMAPTAAN'
    );
    const existingPsi = assessments.find(
      (a) =>
        a.studentId === studentId &&
        a.period === period &&
        a.category === 'PSIKOTES'
    );
    if (existingKes || existingPsi) {
      loadUnifiedFormFields(existingKes, existingPsi);
    } else {
      loadUnifiedFormFields(undefined, undefined);
      setIncludeKesamaptaan(true);
    }
  };

  const applySelectedStudent = (stu: Student) => {
    setFormStudentId(stu.id);
    setStudentQuery(stu.name);
    setStudentQueryDirty(false);
    setStudentDropdownOpen(false);
    if (isTniPolriUnified && !editing) {
      syncUnifiedExistingPair(stu.id, formPeriod);
      return;
    }
    const kesList = getKesamaptaanForStudent(stu.id);
    const matchingKes = kesList.find((k) => k.period === formPeriod);
    if (!isKesamaptaanMode && !isPsikotesMode) {
      if (matchingKes) {
        setFormKesamaptaanSourceId(matchingKes.id);
        setFormKebugaran(String(Number(matchingKes.totalNilai.toFixed(2))));
      } else {
        setFormKesamaptaanSourceId('PENDING');
        setFormKebugaran('');
      }
    } else {
      setFormKesamaptaanSourceId('PENDING');
      setFormKebugaran('');
    }
  };

  const applyPeriodSelection = (nextPeriod: string, fullDate?: string) => {
    const cleanPeriod = nextPeriod.trim();
    setFormPeriod(cleanPeriod);
    if (fullDate && /^\d{4}-\d{2}-\d{2}$/.test(fullDate)) {
      setFormPeriodDate(fullDate);
    } else if (/^\d{4}-\d{2}$/.test(cleanPeriod)) {
      setFormPeriodDate(`${cleanPeriod}-01`);
    }
    const yearMatch = /^(\d{4})-(\d{2})$/.exec(cleanPeriod);
    if (yearMatch) {
      setCalendarYear(Number(yearMatch[1]));
      setFormPeriodLabel(formatPeriodLabelFromCode(cleanPeriod));
    }
    if (isTniPolriUnified && !editing && formStudentId) {
      syncUnifiedExistingPair(formStudentId, cleanPeriod);
      return;
    }
    if (!editing && !isKesamaptaanMode && !isPsikotesMode) {
      const matched = studentKesamaptaanList.find(
        (k) => k.period === cleanPeriod
      );
      if (matched) {
        setFormKesamaptaanSourceId(matched.id);
        setFormKebugaran(String(Number(matched.totalNilai.toFixed(2))));
      } else {
        setFormKesamaptaanSourceId('PENDING');
        setFormKebugaran('');
      }
    }
  };

  const loadUnifiedFormFields = (
    kes?: Assessment,
    psi?: Assessment
  ) => {
    setFormError('');
    if (kes) {
      const pull = kes.pullUpOrChinning ?? 85;
      const push = kes.pushUp ?? 95;
      const sit = kes.sitUp ?? 90;
      const shuttle = kes.shuttleRun ?? 60;
      const autoBatB = computeAutoBateraiB(pull, push, sit, shuttle);
      const savedBatB = kes.bateraiB ?? autoBatB;
      setIncludeKesamaptaan(true);
      setFormLari(kes.lari ?? 70);
      setFormPullUp(pull);
      setFormPushUp(push);
      setFormSitUp(sit);
      setFormShuttle(shuttle);
      setFormBateraiB(savedBatB);
      setBateraiBManual(
        kes.bateraiB !== undefined && Math.abs(kes.bateraiB - autoBatB) > 0.01
      );
      setFormNotes(kes.teacherNotes || '');
    } else {
      setIncludeKesamaptaan(false);
      setFormLari(76);
      setFormPullUp(90);
      setFormPushUp(100);
      setFormSitUp(96);
      setFormShuttle(68);
      setFormBateraiB(computeAutoBateraiB(90, 100, 96, 68));
      setBateraiBManual(false);
      setFormNotes(
        'Evaluasi Kesamaptaan Jasmani: daya tahan dan kekuatan fisik terukur dengan baik.'
      );
    }

    if (psi) {
      const hasPsiComps =
        psi.psikotesKecerdasan !== undefined ||
        psi.psikotesKepribadian !== undefined ||
        psi.psikotesKecermatan !== undefined;
      const existingPsiKet = psi.psikotes ?? '';
      setIncludePsikotes(true);
      setShowPsiComponents(hasPsiComps);
      setFormPsiTotal(String(psi.totalNilai ?? 0));
      setFormPsiKecerdasan(psi.psikotesKecerdasan ?? 0);
      setFormPsiKepribadian(psi.psikotesKepribadian ?? 0);
      setFormPsiKecermatan(psi.psikotesKecermatan ?? 0);
      setFormPsikotes(existingPsiKet);
      setPsikotesCustomMode(
        existingPsiKet !== '' && !['MS', 'TMS', 'PROSES'].includes(existingPsiKet)
      );
      setFormPsiNotes(psi.teacherNotes || '');
    } else {
      setIncludePsikotes(false);
      setShowPsiComponents(false);
      setFormPsiTotal('');
      setFormPsiKecerdasan(0);
      setFormPsiKepribadian(0);
      setFormPsiKecermatan(0);
      setFormPsikotes('');
      setPsikotesCustomMode(false);
      setFormPsiNotes('');
    }
  };

  const openEditUnifiedModal = (row: UnifiedTniPolriRow) => {
    const ref = row.kes || row.psi;
    if (!ref) return;
    setEditing(ref);
    setEditingUnified(row);
    setFormStudentId(row.studentId);
    setStudentQuery(row.studentName);
    setStudentQueryDirty(false);
    setStudentDropdownOpen(false);
    setPeriodCalendarOpen(false);
    setFormPeriod(row.period);
    setFormPeriodDate(
      /^\d{4}-\d{2}$/.test(row.period) ? `${row.period}-01` : '2026-12-01'
    );
    const editYear = /^(\d{4})/.exec(row.period);
    if (editYear) setCalendarYear(Number(editYear[1]));
    setFormPeriodLabel(row.periodLabel);
    loadUnifiedFormFields(row.kes, row.psi);
    setShowImportPanel(false);
    setShowAddForm(true);
  };

  const openEditModal = (row: Assessment) => {
    const kesList = getKesamaptaanForStudent(row.studentId);
    const matchingKes = kesList.find((k) => k.period === row.period);

    setFormError('');
    setEditing(row);
    setEditingUnified(null);
    setFormStudentId(row.studentId);
    setStudentQuery(row.studentName);
    setStudentQueryDirty(false);
    setStudentDropdownOpen(false);
    setPeriodCalendarOpen(false);
    setFormPeriod(row.period);
    setFormPeriodDate(
      /^\d{4}-\d{2}$/.test(row.period) ? `${row.period}-01` : '2026-12-01'
    );
    const editYear = /^(\d{4})/.exec(row.period);
    if (editYear) setCalendarYear(Number(editYear[1]));
    setFormPeriodLabel(row.periodLabel);

    const pull = row.pullUpOrChinning ?? 85;
    const push = row.pushUp ?? 95;
    const sit = row.sitUp ?? 90;
    const shuttle = row.shuttleRun ?? 60;
    const autoBatB = computeAutoBateraiB(pull, push, sit, shuttle);
    const savedBatB = row.bateraiB ?? autoBatB;
    setIncludeKesamaptaan(true);
    setFormLari(row.lari ?? 70);
    setFormPullUp(pull);
    setFormPushUp(push);
    setFormSitUp(sit);
    setFormShuttle(shuttle);
    setFormBateraiB(savedBatB);
    setBateraiBManual(
      row.bateraiB !== undefined && Math.abs(row.bateraiB - autoBatB) > 0.01
    );

    const hasPsiComps =
      row.psikotesKecerdasan !== undefined ||
      row.psikotesKepribadian !== undefined ||
      row.psikotesKecermatan !== undefined;
    setIncludePsikotes(false);
    setShowPsiComponents(hasPsiComps);
    setFormPsiTotal(String(row.totalNilai ?? 0));
    setFormPsiKecerdasan(row.psikotesKecerdasan ?? 0);
    setFormPsiKepribadian(row.psikotesKepribadian ?? 0);
    setFormPsiKecermatan(row.psikotesKecermatan ?? 0);
    setFormPsiNotes(row.teacherNotes || '');
    const existingTwk = row.twk ?? 0;
    const existingTiu = row.tiu ?? 0;
    const existingTkp = row.tkp ?? 0;
    const existingSkdTotal =
      row.skdTotal ?? existingTwk + existingTiu + existingTkp;
    setFormTwk(existingTwk);
    setFormTiu(existingTiu);
    setFormTkp(existingTkp);
    setFormSkdTotal(existingSkdTotal > 0 ? existingSkdTotal : 438);
    const existingKes = row.kesehatan ?? '';
    const existingPsi = row.psikotes ?? '';
    setFormKesehatan(existingKes);
    setKesehatanCustomMode(
      existingKes !== '' && !['MS', 'TMS', 'PROSES'].includes(existingKes)
    );
    setFormPsikotes(existingPsi);
    setPsikotesCustomMode(
      existingPsi !== '' && !['MS', 'TMS', 'PROSES'].includes(existingPsi)
    );
    if (!isKesamaptaanMode && !isPsikotesMode) {
      if (matchingKes) {
        setFormKesamaptaanSourceId(matchingKes.id);
        setFormKebugaran(String(Number(matchingKes.totalNilai.toFixed(2))));
      } else if (row.kebugaran !== undefined) {
        setFormKesamaptaanSourceId('MANUAL');
        setFormKebugaran(String(row.kebugaran));
      } else {
        setFormKesamaptaanSourceId('PENDING');
        setFormKebugaran('');
      }
    } else {
      setFormKesamaptaanSourceId('PENDING');
      setFormKebugaran('');
    }
    setFormWawancara(row.wawancara ?? 76);
    setFormStatus(row.statusKelulusan || 'P/L');
    setFormNotes(row.teacherNotes || '');
    setShowImportPanel(false);
    setShowAddForm(true);
  };

  const openCreateModal = () => {
    setFormError('');
    setEditing(null);
    setEditingUnified(null);
    const stuId = defaultStudentId;
    const stuObj = studentById.get(stuId);
    const kesList = getKesamaptaanForStudent(stuId);
    const matchingPeriodKes = kesList.find((k) => k.period === '2026-12');

    setFormStudentId(stuId);
    setStudentQuery(stuObj?.name || '');
    setStudentQueryDirty(false);
    setStudentDropdownOpen(false);
    setPeriodCalendarOpen(false);
    setFormPeriod('2026-12');
    setFormPeriodDate('2026-12-01');
    setCalendarYear(2026);
    setFormPeriodLabel('Desember 2026');
    setIncludeKesamaptaan(true);
    setIncludePsikotes(false);
    setFormLari(76);
    setFormPullUp(90);
    setFormPushUp(100);
    setFormSitUp(96);
    setFormShuttle(68);
    setFormBateraiB(computeAutoBateraiB(90, 100, 96, 68));
    setBateraiBManual(false);
    setShowPsiComponents(false);
    setFormPsiTotal('');
    setFormPsiKecerdasan(0);
    setFormPsiKepribadian(0);
    setFormPsiKecermatan(0);
    setFormPsiNotes('');
    setFormSkdTotal(464);
    setFormKesehatan('');
    setKesehatanCustomMode(false);
    setFormPsikotes(isPsikotesMode ? 'MS' : '');
    setPsikotesCustomMode(false);
    if (!isKesamaptaanMode && !isPsikotesMode && matchingPeriodKes) {
      setFormKesamaptaanSourceId(matchingPeriodKes.id);
      setFormKebugaran(String(Number(matchingPeriodKes.totalNilai.toFixed(2))));
    } else {
      setFormKesamaptaanSourceId('PENDING');
      setFormKebugaran('');
    }
    setFormWawancara(80);
    setFormStatus(isPsikotesMode ? 'MS' : 'P/L');
    setFormNotes(
      isKesamaptaanMode
        ? isKedinasanSamaptaan
          ? 'Evaluasi Samaptaan Kebugaran Kedinasan: daya tahan dan kebugaran terpantau baik.'
          : 'Evaluasi Kesamaptaan Jasmani: daya tahan dan kekuatan fisik terukur dengan baik.'
        : isPsikotesMode
        ? 'Evaluasi Psikotes TNI & POLRI: capaian total nilai psikotes terjaga baik.'
        : `Evaluasi ${modeLabel}: memenuhi target kompetensi dan siap seleksi tahap berikutnya.`
    );
    if (isTniPolriUnified && stuId) {
      syncUnifiedExistingPair(stuId, '2026-12');
    }
    setShowImportPanel(false);
    setShowAddForm(true);
  };

  const handleAutoFillDemo = () => {
    const randInt = (min: number, max: number) =>
      Math.floor(Math.random() * (max - min + 1)) + min;

    if (isTniPolriUnified) {
      const lari = randInt(58, 86);
      const pull = randInt(64, 100);
      const push = randInt(78, 100);
      const sit = randInt(80, 100);
      const shuttle = randInt(48, 88);
      const batB = computeAutoBateraiB(pull, push, sit, shuttle);
      setIncludeKesamaptaan(true);
      setFormLari(lari);
      setFormPullUp(pull);
      setFormPushUp(push);
      setFormSitUp(sit);
      setFormShuttle(shuttle);
      setFormBateraiB(batB);
      setBateraiBManual(false);
      setFormNotes(
        `Nilai demo otomatis Kesamaptaan: Lari ${lari}, Baterai B ${batB}, Shuttle Run ${shuttle}. Pertahankan ritme latihan!`
      );

      setIncludePsikotes(true);
      if (showPsiComponents) {
        const kecerdasan = randInt(64, 92);
        const kepribadian = randInt(65, 90);
        const kecermatan = randInt(60, 94);
        const avg = Number(((kecerdasan + kepribadian + kecermatan) / 3).toFixed(2));
        setFormPsiKecerdasan(kecerdasan);
        setFormPsiKepribadian(kepribadian);
        setFormPsiKecermatan(kecermatan);
        setFormPsiTotal(String(avg));
        setPsikotesCustomMode(false);
        setFormPsikotes(avg >= 61 ? 'MS' : 'TMS');
        setFormPsiNotes(
          `Nilai demo Psikotes TNI & POLRI: Kecerdasan ${kecerdasan}, Kepribadian ${kepribadian}, Kecermatan ${kecermatan} (Total ${avg}).`
        );
      } else {
        const total = Number((randInt(400, 880) / 10).toFixed(1));
        setFormPsiTotal(String(total));
        setPsikotesCustomMode(false);
        setFormPsikotes(total >= 61 ? 'MS' : 'TMS');
        setFormPsiNotes(
          `Nilai demo Psikotes TNI & POLRI: Total Nilai ${total}.`
        );
      }
      setFormError('');
    } else if (isKesamaptaanMode) {
      const lari = randInt(58, 86);
      const pull = randInt(64, 100);
      const push = randInt(78, 100);
      const sit = randInt(80, 100);
      const shuttle = randInt(48, 88);
      const batB = computeAutoBateraiB(pull, push, sit, shuttle);
      setFormLari(lari);
      setFormPullUp(pull);
      setFormPushUp(push);
      setFormSitUp(sit);
      setFormShuttle(shuttle);
      setFormBateraiB(batB);
      setBateraiBManual(false);
      setFormNotes(
        `Nilai demo otomatis Kesamaptaan: Lari ${lari}, Baterai B ${batB}, Shuttle Run ${shuttle}. Pertahankan ritme latihan!`
      );
    } else if (isPsikotesMode) {
      if (showPsiComponents) {
        const kecerdasan = randInt(64, 92);
        const kepribadian = randInt(65, 90);
        const kecermatan = randInt(60, 94);
        const avg = Number(((kecerdasan + kepribadian + kecermatan) / 3).toFixed(2));
        setFormPsiKecerdasan(kecerdasan);
        setFormPsiKepribadian(kepribadian);
        setFormPsiKecermatan(kecermatan);
        setFormPsiTotal(String(avg));
        setPsikotesCustomMode(false);
        setFormPsikotes(avg >= 61 ? 'MS' : 'TMS');
        setFormNotes(
          `Nilai demo Psikotes TNI & POLRI: Kecerdasan ${kecerdasan}, Kepribadian ${kepribadian}, Kecermatan ${kecermatan} (Total ${avg}).`
        );
      } else {
        const total = Number((randInt(400, 880) / 10).toFixed(1));
        setFormPsiTotal(String(total));
        setPsikotesCustomMode(false);
        setFormPsikotes(total >= 61 ? 'MS' : 'TMS');
        setFormNotes(
          `Nilai demo Psikotes TNI & POLRI: Total Nilai ${total}.`
        );
      }
    } else {
      const twk = randInt(85, 135);
      const tiu = randInt(105, 165);
      const tkp = randInt(175, 215);
      const skdTotal = twk + tiu + tkp;
      const latestKes = studentKesamaptaanList.find(
        (k) => k.period === formPeriod
      );
      const keb = latestKes ? Number(latestKes.totalNilai.toFixed(2)) : undefined;
      const waw = randInt(72, 90);
      setFormTwk(twk);
      setFormTiu(tiu);
      setFormTkp(tkp);
      setFormSkdTotal(skdTotal);
      setFormKesehatan('MS');
      setKesehatanCustomMode(false);
      setFormPsikotes('MS');
      setPsikotesCustomMode(false);
      setFormKesamaptaanSourceId(latestKes ? latestKes.id : 'PENDING');
      setFormKebugaran(keb !== undefined ? String(keb) : '');
      setFormWawancara(waw);
      setFormStatus(
        skdTotal >= 390 && (keb === undefined || keb >= 65) ? 'P/L' : 'TL'
      );
      setFormNotes(
        `Simulasi Try Out ${modeLabel}: TWK ${twk}, TIU ${tiu}, TKP ${tkp} (Total SKD ${skdTotal}), ${
          latestKes && keb !== undefined
            ? `Kebugaran ${keb} (Kesamaptaan ${latestKes.periodLabel})`
            : 'Kebugaran menunggu input Kesamaptaan'
        }, Wawancara ${waw}.`
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === formStudentId);
    if (!stu) return;
    setFormError('');

    if (isTniPolriUnified && !includeKesamaptaan && !includePsikotes) {
      setFormError(
        'Aktifkan minimal satu bagian penilaian (Kesamaptaan Jasmani atau Psikotes) sebelum menyimpan.'
      );
      return;
    }

    setSaving(true);
    try {
      const cleanPeriodSlug = formPeriod.replace(/[^a-zA-Z0-9]/g, '') || '202612';
      const stuBranch = resolveStudentBranch(stu, siteConfig);

      if (isTniPolriUnified) {
        const existingKes =
          editingUnified?.kes ||
          assessments.find(
            (a) =>
              a.studentId === stu.id &&
              a.period === formPeriod &&
              a.category === 'KESAMAPTAAN'
          );
        const existingPsi =
          editingUnified?.psi ||
          assessments.find(
            (a) =>
              a.studentId === stu.id &&
              a.period === formPeriod &&
              a.category === 'PSIKOTES'
          );

        const payloads: Omit<
          Assessment,
          'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
        >[] = [];

        if (includeKesamaptaan) {
          const batA = Number(formLari) || 0;
          const batB = Number((Number(formBateraiB) || 0).toFixed(2));
          const total = Number(((batA + batB) / 2).toFixed(3));
          payloads.push({
            id: existingKes?.id || `ass-${cleanPeriodSlug}-${stu.id}`,
            studentId: stu.id,
            studentName: stu.name,
            gender: stu.gender,
            branchId: stuBranch.branchId,
            branchName: stuBranch.branchName,
            period: formPeriod,
            periodLabel: formPeriodLabel,
            category: 'KESAMAPTAAN',
            ranking: existingKes?.ranking || 1,
            lari: formLari,
            pullUpOrChinning: formPullUp,
            pushUp: formPushUp,
            sitUp: formSitUp,
            shuttleRun: formShuttle,
            bateraiA: batA,
            bateraiB: batB,
            totalNilai: total,
            teacherNotes: formNotes,
            published: true,
          });
        }

        if (includePsikotes) {
          const totalPsi = Number((Number(formPsiTotal) || 0).toFixed(2));
          const psiKet =
            formPsikotes.trim().slice(0, 20) || (totalPsi >= 61 ? 'MS' : 'TMS');
          const psiStatus: GraduationStatus =
            psiKet.toUpperCase() === 'TMS' || psiKet.toUpperCase() === 'TL'
              ? 'TL'
              : psiKet.toUpperCase() === 'PROSES'
              ? 'PROSES'
              : 'MS';
          payloads.push({
            id: existingPsi?.id || `ass-${cleanPeriodSlug}-psikotes-${stu.id}`,
            studentId: stu.id,
            studentName: stu.name,
            gender: stu.gender,
            branchId: stuBranch.branchId,
            branchName: stuBranch.branchName,
            period: formPeriod,
            periodLabel: formPeriodLabel,
            category: 'PSIKOTES',
            ranking: existingPsi?.ranking || 1,
            ...(showPsiComponents
              ? {
                  psikotesKecerdasan: formPsiKecerdasan,
                  psikotesKepribadian: formPsiKepribadian,
                  psikotesKecermatan: formPsiKecermatan,
                }
              : {}),
            psikotes: psiKet,
            finalScore: totalPsi,
            totalNilai: totalPsi,
            statusKelulusan: psiStatus,
            teacherNotes:
              formPsiNotes.trim() ||
              `Evaluasi Psikotes TNI & POLRI (${formPeriodLabel}): Total Nilai ${totalPsi} (${psiKet}).`,
            published: true,
          });
        }

        if (payloads.length === 1) {
          await onSaveAssessment(payloads[0]);
        } else if (payloads.length > 1) {
          await onImportAssessmentsBatch(payloads);
        }
        setShowAddForm(false);
        return;
      }

      const catSlug = isKesamaptaanMode ? '' : `-${effectiveMode.toLowerCase()}`;
      const docId =
        editing?.id ||
        `ass-${formPeriod.replace(/[^a-zA-Z0-9]/g, '')}${catSlug}-${stu.id}`;

      if (isKesamaptaanMode) {
        const batA = Number(formLari) || 0;
        const batB = Number((Number(formBateraiB) || 0).toFixed(2));
        const total = Number(((batA + batB) / 2).toFixed(3));

        await onSaveAssessment({
          id: docId,
          studentId: stu.id,
          studentName: stu.name,
          gender: stu.gender,
          branchId: stuBranch.branchId,
          branchName: stuBranch.branchName,
          period: formPeriod,
          periodLabel: formPeriodLabel,
          category: 'KESAMAPTAAN',
          ranking: editing?.ranking || 1,
          lari: formLari,
          pullUpOrChinning: formPullUp,
          pushUp: formPushUp,
          sitUp: formSitUp,
          shuttleRun: formShuttle,
          bateraiA: batA,
          bateraiB: batB,
          totalNilai: total,
          teacherNotes: formNotes,
          published: true,
        });
      } else if (isPsikotesMode) {
        const totalPsi = Number((Number(formPsiTotal) || 0).toFixed(2));
        const psiKet =
          formPsikotes.trim().slice(0, 20) || (totalPsi >= 61 ? 'MS' : 'TMS');
        const psiStatus: GraduationStatus =
          psiKet.toUpperCase() === 'TMS' || psiKet.toUpperCase() === 'TL'
            ? 'TL'
            : psiKet.toUpperCase() === 'PROSES'
            ? 'PROSES'
            : 'MS';

        await onSaveAssessment({
          id: docId,
          studentId: stu.id,
          studentName: stu.name,
          gender: stu.gender,
          branchId: stuBranch.branchId,
          branchName: stuBranch.branchName,
          period: formPeriod,
          periodLabel: formPeriodLabel,
          category: 'PSIKOTES',
          ranking: editing?.ranking || 1,
          ...(showPsiComponents
            ? {
                psikotesKecerdasan: formPsiKecerdasan,
                psikotesKepribadian: formPsiKepribadian,
                psikotesKecermatan: formPsiKecermatan,
              }
            : {}),
          psikotes: psiKet,
          finalScore: totalPsi,
          totalNilai: totalPsi,
          statusKelulusan: psiStatus,
          teacherNotes: formNotes,
          published: true,
        });
      } else {
        const twk = Math.max(0, Number(formTwk) || 0);
        const tiu = Math.max(0, Number(formTiu) || 0);
        const tkp = Math.max(0, Number(formTkp) || 0);
        const componentSum = twk + tiu + tkp;
        const skdTotal = componentSum > 0 ? componentSum : Number(formSkdTotal) || 0;
        const kebTrim = formKebugaran.trim();
        const kebugaranVal =
          formKesamaptaanSourceId !== 'PENDING' &&
          kebTrim !== '' &&
          !Number.isNaN(Number(kebTrim))
            ? Number(kebTrim)
            : undefined;
        const finalScore = Number(
          (
            0.6 * ((skdTotal * 100) / 550) +
            (0.15 * (kebugaranVal ?? 0) + 0.15 * formWawancara)
          ).toFixed(3)
        );

        await onSaveAssessment({
          id: docId,
          studentId: stu.id,
          studentName: stu.name,
          gender: stu.gender,
          branchId: stuBranch.branchId,
          branchName: stuBranch.branchName,
          period: formPeriod,
          periodLabel: formPeriodLabel,
          category: effectiveMode,
          ranking: editing?.ranking || 1,
          twk,
          tiu,
          tkp,
          skdTotal,
          kesehatan: formKesehatan.trim().slice(0, 20),
          psikotes: formPsikotes.trim().slice(0, 20),
          ...(kebugaranVal !== undefined ? { kebugaran: kebugaranVal } : {}),
          wawancara: formWawancara,
          prestasi: 0,
          finalScore,
          totalNilai: finalScore,
          statusKelulusan: formStatus,
          teacherNotes: formNotes,
          published: true,
        });
      }
      setShowAddForm(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Action */}
      <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isTniPolriUnified
              ? 'Input Kesamaptaan Jasmani & Psikotes (TNI & POLRI)'
              : isKesamaptaanMode
              ? isKedinasanSamaptaan
                ? 'Input Samaptaan Kebugaran Kedinasan'
                : 'Input Nilai Kesamaptaan (TNI & POLRI)'
              : isPsikotesMode
              ? 'Input Nilai Psikotes (TNI & POLRI)'
              : `Input Nilai Seleksi ${modeLabel}`}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            {isTniPolriUnified
              ? 'Menu terpadu Kesamaptaan Jasmani (Baterai A & B) dan Psikotes TNI & POLRI. Input maupun edit nilai Jasmani dan Psikotes dilakukan langsung dalam satu tabel dan satu form.'
              : isKesamaptaanMode
              ? isKedinasanSamaptaan
                ? 'Nilai Samaptaan Jasmani (Lari, Pull Up, Push Up, Sit Up, Shuttle Run) khusus peserta Kedinasan, CPNS, PPPK & BUMN (terpisah dari TNI & POLRI). Nilai total otomatis masuk ke kolom Kebugaran & Template Excel di Input Kedinasan, CPNS, PPPK & BUMN.'
                : 'Menu terpadu TNI & POLRI: kelola Tes Kesamaptaan Jasmani (Baterai A & B) dan Tes Psikotes TNI & POLRI langsung dari satu halaman.'
              : isPsikotesMode
              ? 'Penilaian Tes Psikotes khusus peserta TNI & POLRI dengan pengisian langsung Total Nilai Psikotes (skala 0–100) serta keterangan MS/TMS. Nilai otomatis tampil di Rapot Digital, PDF A4, dan Rekapan Master.'
              : `Struktur penilaian ${modeLabel} meliputi Total SKD (gabungan TWK, TIU, TKP), Kebugaran (otomatis dari Samaptaan Kebugaran), dan Wawancara. Rincian hanya terlihat oleh Admin & Pelatih.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(effectiveMode === 'KEDINASAN' || isPsikotesMode || isTniPolriUnified) && (
            <button
              type="button"
              onClick={() => setShowRefImage(!showRefImage)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <FileImage className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
              <span>
                {isPsikotesMode || isTniPolriUnified
                  ? showRefImage
                    ? 'Tutup Arsip Psikotes'
                    : 'Arsip Try Out TNI/POLRI'
                  : showRefImage
                  ? 'Tutup Arsip Kedinasan'
                  : 'Arsip Seleksi Kedinasan'}
              </span>
            </button>
          )}
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setShowImportPanel((prev) => !prev);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Impor Excel / PDF</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F4C81] text-white text-sm font-medium rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {isTniPolriUnified
                    ? 'Input Kesamaptaan & Psikotes'
                    : `Input Nilai ${
                        isKesamaptaanMode
                          ? isKedinasanSamaptaan
                            ? 'Samaptaan'
                            : 'Kesamaptaan'
                          : isPsikotesMode
                          ? 'Psikotes'
                          : modeLabel
                      }`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {readOnly && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          Mode Lihat Saja (Admin): Anda dapat memantau tabel nilai, membuka Grafik, dan melihat Rapot siswa. Penginputan, impor, atau pengeditan nilai hanya dilakukan oleh Team IT dan Pengajar.
        </div>
      )}

      {/* Reference Image Viewer (Kedinasan & Psikotes TNI/POLRI) */}
      {showRefImage && effectiveMode === 'KEDINASAN' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
            Lampiran Resmi: Hasil Seleksi Kompetensi Lanjutan Sekolah Kedinasan
            TA 2026
          </p>
          <img
            src="/assets/aistudio/IMG-20261127-WA0012_f15fb16d.jpg"
            alt="Hasil Seleksi Kompetensi Lanjutan Kedinasan Tahun Anggaran 2026"
            referrerPolicy="no-referrer"
            className="w-full max-h-[420px] object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
      )}

      {showRefImage && (isPsikotesMode || isTniPolriUnified) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
            Lampiran Referensi: Hasil Try Out Bulan November — Tabel TNI/POLRI (Kolom TOTAL yang Dimasukkan ke Psikotes)
          </p>
          <img
            src="/assets/aistudio/IMG-20261215-WA0007_0150daf5.jpg"
            alt="Hasil Try Out Bulan November Tabel TNI POLRI"
            referrerPolicy="no-referrer"
            className="w-full max-h-[460px] object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
      )}

      {/* Pemisahan Penilaian per Cabang Bimbel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Building2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <span>Pemisahan Penilaian per Cabang Bimbel</span>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Aktif:{' '}
            <strong className="text-[#0F4C81] dark:text-sky-300">
              {activeBranchLabel}
            </strong>
          </span>
        </div>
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
            <span className="font-mono opacity-85">
              ({isTniPolriUnified ? unifiedAllRows.length : modeAssessments.length})
            </span>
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
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Cari nama peserta ${modeLabel}...`}
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
          />
        </div>

        <select
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
        >
          <option value="ALL">Semua Periode</option>
          {availablePeriods.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>

        {((isKesamaptaanMode && !isKedinasanSamaptaan) || isPsikotesMode) && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
            {(['ALL', 'TNI', 'POLRI'] as const).map((prog) => (
              <button
                key={prog}
                type="button"
                onClick={() => setTniPolriFilter(prog)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tniPolriFilter === prog
                    ? 'bg-white dark:bg-slate-700 text-[#0F4C81] dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {prog === 'ALL' ? 'TNI & POLRI' : prog}
              </button>
            ))}
          </div>
        )}

        {isKedinasanSamaptaan && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0 overflow-x-auto">
            {(['ALL', 'KEDINASAN', 'CPNS', 'PPPK', 'BUMN'] as const).map(
              (prog) => (
                <button
                  key={prog}
                  type="button"
                  onClick={() => setCompetencyTrackFilter(prog)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    competencyTrackFilter === prog
                      ? 'bg-white dark:bg-slate-700 text-[#0F4C81] dark:text-sky-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {prog === 'ALL'
                    ? 'Semua Jalur'
                    : prog === 'KEDINASAN'
                    ? 'Kedinasan'
                    : prog}
                </button>
              )
            )}
          </div>
        )}

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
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
              {g === 'ALL' ? 'Semua' : g}
            </button>
          ))}
        </div>
      </div>

      {/* Batch Excel / PDF Import Panel */}
      {showImportPanel && (
        <div className="space-y-3">
          {isTniPolriUnified && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportSubMode('KESAMAPTAAN')}
                className={`flex-1 min-w-[180px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  importSubMode === 'KESAMAPTAAN'
                    ? 'bg-[#0F4C81] text-white'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                Impor Format Kesamaptaan Jasmani (Baterai A &amp; B)
              </button>
              <button
                type="button"
                onClick={() => setImportSubMode('PSIKOTES')}
                className={`flex-1 min-w-[180px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  importSubMode === 'PSIKOTES'
                    ? 'bg-[#0F4C81] text-white'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                Impor Format Psikotes TNI &amp; POLRI
              </button>
            </div>
          )}
          <GradeImportPanel
            key={isTniPolriUnified ? importSubMode : effectiveMode}
            mode={isTniPolriUnified ? importSubMode : effectiveMode}
            kesamaptaanScope={kesamaptaanScope}
            students={students}
            assessments={assessments}
            branchFilter={branchFilter}
            branchLabel={activeBranchLabel}
            siteConfig={siteConfig}
            onImportBatch={onImportAssessmentsBatch}
            onClose={() => setShowImportPanel(false)}
          />
        </div>
      )}

      {/* Add/Edit Input Form */}
      {showAddForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editing
                  ? `Edit Nilai ${modeLabel}: ${editing.studentName}`
                  : `Input Nilai ${modeLabel}`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isTniPolriUnified
                  ? 'Isi atau perbarui Kesamaptaan Jasmani dan Psikotes sekaligus dalam satu form.'
                  : isKesamaptaanMode
                  ? isKedinasanSamaptaan
                    ? 'Formulir Samaptaan Kebugaran Jasmani khusus Kedinasan, CPNS, PPPK & BUMN (otomatis terhubung ke kolom Kebugaran)'
                    : 'Formulir khusus Tes Kesamaptaan Jasmani (TNI & POLRI)'
                  : isPsikotesMode
                  ? 'Formulir khusus Tes Psikotes TNI & POLRI (Input langsung Total Nilai Psikotes & Keterangan)'
                  : `Formulir khusus Seleksi ${modeLabel} (SKD, Kebugaran Kesamaptaan & Wawancara)`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutoFillDemo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-50 dark:bg-sky-950/60 text-[#0F4C81] dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Acak Nilai Demo Otomatis</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 px-2"
              >
                Tutup
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2 lg:col-span-2" ref={studentComboRef}>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Peserta Didik (Ketik Nama / NID untuk mencari)
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={studentQuery}
                  disabled={Boolean(editing)}
                  onFocus={() => {
                    if (!editing) {
                      setStudentDropdownOpen(true);
                    }
                  }}
                  onChange={(e) => {
                    setStudentQuery(e.target.value);
                    setStudentQueryDirty(true);
                    setStudentDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setStudentDropdownOpen(false);
                    } else if (e.key === 'Enter' && studentDropdownOpen) {
                      const firstMatch =
                        filteredPrimaryStudents[0] ||
                        filteredSecondaryStudents[0];
                      if (firstMatch) {
                        e.preventDefault();
                        applySelectedStudent(firstMatch);
                      }
                    }
                  }}
                  placeholder="Ketik nama peserta didik atau NID..."
                  className="w-full pl-9 pr-14 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81] disabled:opacity-70"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {!editing && studentQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudentQuery('');
                        setStudentQueryDirty(true);
                        setStudentDropdownOpen(true);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                      title="Hapus teks pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!editing && (
                    <button
                      type="button"
                      onClick={() =>
                        setStudentDropdownOpen((prev) => !prev)
                      }
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                      title="Buka daftar peserta"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {studentDropdownOpen && !editing && (
                  <div className="absolute z-30 left-0 right-0 mt-1 max-h-64 overflow-y-auto custom-scrollbar bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredPrimaryStudents.length > 0 && (
                      <div>
                        <p className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/70 sticky top-0">
                          {isKedinasanSamaptaan
                            ? 'Peserta Kedinasan, CPNS, PPPK & BUMN'
                            : `Peserta ${modeLabel}`}{' '}
                          ({filteredPrimaryStudents.length})
                        </p>
                        {filteredPrimaryStudents.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applySelectedStudent(s);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors ${
                              s.id === formStudentId
                                ? 'bg-sky-50/80 dark:bg-sky-950/40 font-semibold text-[#0F4C81] dark:text-sky-300'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span className="truncate">{s.name}</span>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                              {s.program} · {s.gender} · {getStudentNid(s)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {filteredSecondaryStudents.length > 0 && (
                      <div>
                        <p className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/70 sticky top-0">
                          Peserta Program Lainnya ({filteredSecondaryStudents.length})
                        </p>
                        {filteredSecondaryStudents.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applySelectedStudent(s);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors ${
                              s.id === formStudentId
                                ? 'bg-sky-50/80 dark:bg-sky-950/40 font-semibold text-[#0F4C81] dark:text-sky-300'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span className="truncate">{s.name}</span>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                              {s.program} · {s.gender} · {getStudentNid(s)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {filteredPrimaryStudents.length === 0 &&
                      filteredSecondaryStudents.length === 0 && (
                        <p className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          Tidak ada peserta yang cocok dengan &ldquo;{studentQuery}&rdquo;.
                        </p>
                      )}
                  </div>
                )}
              </div>
              {selectedFormStudent && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                  Terpilih: {selectedFormStudent.name} · {selectedFormStudent.program} ·{' '}
                  {selectedFormStudent.gender} · NID {getStudentNid(selectedFormStudent)}
                </p>
              )}
            </div>

            <div className="relative" ref={periodCalendarRef}>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Kode Periode (Pilih via Kalender)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={formPeriodDate}
                  onChange={(e) => {
                    const picked = e.target.value;
                    if (!picked) return;
                    setFormPeriodDate(picked);
                    applyPeriodSelection(picked.slice(0, 7), picked);
                  }}
                  disabled={Boolean(editing)}
                  className="flex-1 min-w-0 px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg font-mono disabled:opacity-70"
                  required
                />
                {!editing && (
                  <button
                    type="button"
                    onClick={() => setPeriodCalendarOpen((prev) => !prev)}
                    className="p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#0F4C81] dark:text-sky-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0"
                    title="Pilih Bulan & Tahun di Kalender"
                  >
                    <Calendar className="w-4 h-4" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                Kode tersimpan: {formPeriod}
              </p>

              {periodCalendarOpen && !editing && (
                <div className="absolute z-30 left-0 right-0 sm:w-72 mt-1 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg space-y-2.5">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCalendarYear((y) => y - 1)}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {calendarYear}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCalendarYear((y) => y + 1)}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {INDONESIAN_MONTHS.map((mName, idx) => {
                      const code = `${calendarYear}-${String(idx + 1).padStart(
                        2,
                        '0'
                      )}`;
                      const isActive = formPeriod === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            applyPeriodSelection(code, `${code}-01`);
                            setPeriodCalendarOpen(false);
                          }}
                          className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                            isActive
                              ? 'bg-[#0F4C81] text-white'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/60'
                          }`}
                        >
                          {mName.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Label Periode
              </label>
              <input
                type="text"
                value={formPeriodLabel}
                onChange={(e) => setFormPeriodLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                required
              />
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          {isTniPolriUnified ? (
            <div className="space-y-5">
              {/* Bagian 1: Kesamaptaan Jasmani */}
              <div
                className={`rounded-xl border p-4 space-y-4 transition-colors ${
                  includeKesamaptaan
                    ? 'border-sky-200 dark:border-sky-800/80 bg-sky-50/30 dark:bg-sky-950/15'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 opacity-85'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeKesamaptaan}
                      onChange={(e) => {
                        setIncludeKesamaptaan(e.target.checked);
                        setFormError('');
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                    />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      1. Kesamaptaan Jasmani (Baterai A &amp; B)
                    </span>
                  </label>
                  {editingUnified?.kes && onDeleteAssessment && (
                    <button
                      type="button"
                      onClick={() => {
                        const kesTarget = editingUnified.kes!;
                        if (onRequestConfirm) {
                          onRequestConfirm({
                            open: true,
                            title: 'Hapus Nilai Kesamaptaan Jasmani?',
                            description: `Hanya data Kesamaptaan Jasmani untuk ${kesTarget.studentName} (${kesTarget.periodLabel}) yang akan dihapus; nilai Psikotes (jika ada) tetap aman.`,
                            confirmLabel: 'Hapus Kesamaptaan',
                            tone: 'danger',
                            onConfirm: async () => {
                              await onDeleteAssessment(kesTarget.id);
                              setShowAddForm(false);
                            },
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100 dark:hover:bg-rose-900/60"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus Kesamaptaan</span>
                    </button>
                  )}
                </div>

                <div className="p-3 bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-sky-800/60 rounded-lg grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      Baterai A (Lari)
                    </span>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5 text-sm">
                      {Number(formLari) || 0}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      Baterai B ({bateraiBManual ? 'Input Manual' : 'Otomatis'})
                    </span>
                    <p className="font-mono tabular-nums font-semibold text-[#0F4C81] dark:text-sky-300 mt-0.5 text-sm">
                      {Number((Number(formBateraiB) || 0).toFixed(2))}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">
                      Total Nilai (A + B) / 2
                    </span>
                    <p className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400 mt-0.5 text-sm">
                      {Number(
                        (((Number(formLari) || 0) + (Number(formBateraiB) || 0)) / 2).toFixed(3)
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Lari (Baterai A)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formLari}
                      onChange={(e) => {
                        setIncludeKesamaptaan(true);
                        setFormLari(Number(e.target.value));
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Pull Up / Chinning
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formPullUp}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setIncludeKesamaptaan(true);
                        setFormPullUp(v);
                        if (!bateraiBManual) {
                          setFormBateraiB(
                            computeAutoBateraiB(v, formPushUp, formSitUp, formShuttle)
                          );
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Push Up
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formPushUp}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setIncludeKesamaptaan(true);
                        setFormPushUp(v);
                        if (!bateraiBManual) {
                          setFormBateraiB(
                            computeAutoBateraiB(formPullUp, v, formSitUp, formShuttle)
                          );
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Sit Up
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formSitUp}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setIncludeKesamaptaan(true);
                        setFormSitUp(v);
                        if (!bateraiBManual) {
                          setFormBateraiB(
                            computeAutoBateraiB(formPullUp, formPushUp, v, formShuttle)
                          );
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Shuttle Run
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formShuttle}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setIncludeKesamaptaan(true);
                        setFormShuttle(v);
                        if (!bateraiBManual) {
                          setFormBateraiB(
                            computeAutoBateraiB(formPullUp, formPushUp, formSitUp, v)
                          );
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-xs font-medium text-[#0F4C81] dark:text-sky-300">
                        Baterai B
                      </label>
                      {bateraiBManual && (
                        <button
                          type="button"
                          onClick={() => {
                            setBateraiBManual(false);
                            setFormBateraiB(
                              computeAutoBateraiB(
                                formPullUp,
                                formPushUp,
                                formSitUp,
                                formShuttle
                              )
                            );
                          }}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap"
                          title="Hitung ulang otomatis dari rata-rata 4 item"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Otomatis</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formBateraiB}
                      onChange={(e) => {
                        setIncludeKesamaptaan(true);
                        setBateraiBManual(true);
                        setFormBateraiB(Number(e.target.value));
                      }}
                      className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-[#0F4C81] dark:text-sky-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Catatan Pembina Kesamaptaan
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Saran latihan jasmani atau catatan evaluasi..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
              </div>

              {/* Bagian 2: Psikotes TNI & POLRI */}
              <div
                className={`rounded-xl border p-4 space-y-4 transition-colors ${
                  includePsikotes
                    ? 'border-teal-200 dark:border-teal-800/80 bg-teal-50/30 dark:bg-teal-950/15'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includePsikotes}
                        onChange={(e) => {
                          setIncludePsikotes(e.target.checked);
                          setFormError('');
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        2. Psikotes TNI &amp; POLRI (Dalam 1 Menu)
                      </span>
                    </label>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 ml-6">
                      Isi atau edit Total Nilai Psikotes (0–100, mis. 29,6 / 67,6) dan keterangan MS/TMS langsung di sini.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {editingUnified?.psi && onDeleteAssessment && (
                      <button
                        type="button"
                        onClick={() => {
                          const psiTarget = editingUnified.psi!;
                          if (onRequestConfirm) {
                            onRequestConfirm({
                              open: true,
                              title: 'Hapus Nilai Psikotes?',
                              description: `Hanya data Psikotes untuk ${psiTarget.studentName} (${psiTarget.periodLabel}) yang akan dihapus; nilai Kesamaptaan Jasmani tetap tersimpan.`,
                              confirmLabel: 'Hapus Psikotes',
                              tone: 'danger',
                              onConfirm: async () => {
                                await onDeleteAssessment(psiTarget.id);
                                setShowAddForm(false);
                              },
                            });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/60"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus Psikotes</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showPsiComponents;
                        setShowPsiComponents(next);
                        if (
                          next &&
                          formPsiKecerdasan === 0 &&
                          formPsiKepribadian === 0 &&
                          formPsiKecermatan === 0
                        ) {
                          const base = Number(formPsiTotal) || 75;
                          setFormPsiKecerdasan(base);
                          setFormPsiKepribadian(base);
                          setFormPsiKecermatan(base);
                        }
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap"
                    >
                      {showPsiComponents
                        ? 'Sembunyikan Rincian Komponen'
                        : 'Rincian Komponen (Opsional)'}
                    </button>
                    <div className="text-right">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        Total Psikotes
                      </span>
                      <span className="text-base font-bold font-mono tabular-nums text-teal-700 dark:text-teal-300">
                        {formPsiTotal !== ''
                          ? (Number(formPsiTotal) || 0).toFixed(2).replace(/\.?0+$/, '')
                          : '-'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Total Nilai Psikotes (0–100)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formPsiTotal}
                      required={includePsikotes}
                      placeholder="Contoh: 67.6 (otomatis aktif saat diisi)"
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormPsiTotal(val);
                        if (val.trim() !== '') {
                          setIncludePsikotes(true);
                          setFormError('');
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white dark:bg-slate-800 border border-teal-300 dark:border-teal-700 text-teal-800 dark:text-teal-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Keterangan Psikotes
                    </label>
                    <select
                      value={psikotesCustomMode ? '__CUSTOM__' : formPsikotes}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== '') setIncludePsikotes(true);
                        if (val === '__CUSTOM__') {
                          setPsikotesCustomMode(true);
                          setFormPsikotes('');
                        } else {
                          setPsikotesCustomMode(false);
                          setFormPsikotes(val);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    >
                      <option value="">Otomatis (MS ≥ 61)</option>
                      <option value="MS">MS (Memenuhi Syarat)</option>
                      <option value="TMS">TMS (Tidak Memenuhi Syarat)</option>
                      <option value="PROSES">PROSES</option>
                      <option value="__CUSTOM__">Isi Keterangan Manual</option>
                    </select>
                    {psikotesCustomMode && (
                      <input
                        type="text"
                        maxLength={20}
                        value={formPsikotes}
                        onChange={(e) => {
                          setIncludePsikotes(true);
                          setFormPsikotes(e.target.value);
                        }}
                        placeholder="Contoh: MS / Disarankan"
                        className="mt-1.5 w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-teal-300 dark:border-teal-700 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                    )}
                  </div>
                </div>

                {showPsiComponents && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Kecerdasan (Opsional, 0–100)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={100}
                        value={formPsiKecerdasan}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setIncludePsikotes(true);
                          setFormPsiKecerdasan(v);
                          setFormPsiTotal(
                            String(
                              Number(
                                ((v + formPsiKepribadian + formPsiKecermatan) / 3).toFixed(2)
                              )
                            )
                          );
                        }}
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Kepribadian (Opsional, 0–100)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={100}
                        value={formPsiKepribadian}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setIncludePsikotes(true);
                          setFormPsiKepribadian(v);
                          setFormPsiTotal(
                            String(
                              Number(
                                ((formPsiKecerdasan + v + formPsiKecermatan) / 3).toFixed(2)
                              )
                            )
                          );
                        }}
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Kecermatan (Opsional, 0–100)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={100}
                        value={formPsiKecermatan}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setIncludePsikotes(true);
                          setFormPsiKecermatan(v);
                          setFormPsiTotal(
                            String(
                              Number(
                                ((formPsiKecerdasan + formPsiKepribadian + v) / 3).toFixed(2)
                              )
                            )
                          );
                        }}
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Catatan Psikotes (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formPsiNotes}
                    onChange={(e) => {
                      setFormPsiNotes(e.target.value);
                      if (e.target.value.trim() !== '') setIncludePsikotes(true);
                    }}
                    placeholder="Catatan hasil atau evaluasi psikotes..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
              </div>
            </div>
          ) : isKesamaptaanMode ? (
            <div className="space-y-4">
              <div className="p-3.5 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 rounded-xl grid grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    Baterai A (Lari)
                  </span>
                  <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5 text-sm">
                    {Number(formLari) || 0}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    Baterai B ({bateraiBManual ? 'Input Manual' : 'Otomatis'})
                  </span>
                  <p className="font-mono tabular-nums font-semibold text-[#0F4C81] dark:text-sky-300 mt-0.5 text-sm">
                    {Number((Number(formBateraiB) || 0).toFixed(2))}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    Total Nilai (A + B) / 2
                  </span>
                  <p className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400 mt-0.5 text-sm">
                    {Number(
                      (((Number(formLari) || 0) + (Number(formBateraiB) || 0)) / 2).toFixed(3)
                    )}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Lari (Baterai A)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formLari}
                    onChange={(e) => setFormLari(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Pull Up / Chinning
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formPullUp}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setFormPullUp(v);
                      if (!bateraiBManual) {
                        setFormBateraiB(
                          computeAutoBateraiB(v, formPushUp, formSitUp, formShuttle)
                        );
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Push Up
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formPushUp}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setFormPushUp(v);
                      if (!bateraiBManual) {
                        setFormBateraiB(
                          computeAutoBateraiB(formPullUp, v, formSitUp, formShuttle)
                        );
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Sit Up
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formSitUp}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setFormSitUp(v);
                      if (!bateraiBManual) {
                        setFormBateraiB(
                          computeAutoBateraiB(formPullUp, formPushUp, v, formShuttle)
                        );
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Shuttle Run
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formShuttle}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setFormShuttle(v);
                      if (!bateraiBManual) {
                        setFormBateraiB(
                          computeAutoBateraiB(formPullUp, formPushUp, formSitUp, v)
                        );
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-xs font-medium text-[#0F4C81] dark:text-sky-300">
                      Baterai B
                    </label>
                    {bateraiBManual && (
                      <button
                        type="button"
                        onClick={() => {
                          setBateraiBManual(false);
                          setFormBateraiB(
                            computeAutoBateraiB(
                              formPullUp,
                              formPushUp,
                              formSitUp,
                              formShuttle
                            )
                          );
                        }}
                        className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap"
                        title="Hitung ulang otomatis dari rata-rata 4 item"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Otomatis</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formBateraiB}
                    onChange={(e) => {
                      setBateraiBManual(true);
                      setFormBateraiB(Number(e.target.value));
                    }}
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-[#0F4C81] dark:text-sky-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          ) : isPsikotesMode ? (
            <div className="space-y-4">
              <div className="p-3.5 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-300">
                    Tes Psikotes Khusus TNI &amp; POLRI
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Masukkan Total Nilai Psikotes langsung (0–100, mis. 29,6 / 45,6 / 67,6) dan keterangan MS/TMS. Nilai otomatis masuk ke Rapot &amp; Grafik.
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showPsiComponents;
                      setShowPsiComponents(next);
                      if (
                        next &&
                        formPsiKecerdasan === 0 &&
                        formPsiKepribadian === 0 &&
                        formPsiKecermatan === 0
                      ) {
                        const base = Number(formPsiTotal) || 75;
                        setFormPsiKecerdasan(base);
                        setFormPsiKepribadian(base);
                        setFormPsiKecermatan(base);
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100/70 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap"
                  >
                    {showPsiComponents
                      ? 'Sembunyikan Rincian Komponen'
                      : 'Rincian Komponen (Opsional)'}
                  </button>
                  <div className="text-right">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      Total Nilai Psikotes
                    </span>
                    <span className="text-lg font-bold font-mono tabular-nums text-[#0F4C81] dark:text-sky-300">
                      {(Number(formPsiTotal) || 0).toFixed(2).replace(/\.?0+$/, '')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Total Nilai Psikotes (0–100)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formPsiTotal}
                    onChange={(e) => setFormPsiTotal(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-[#0F4C81] dark:text-sky-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Keterangan Psikotes
                  </label>
                  <select
                    value={psikotesCustomMode ? '__CUSTOM__' : formPsikotes}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__CUSTOM__') {
                        setPsikotesCustomMode(true);
                        setFormPsikotes('');
                      } else {
                        setPsikotesCustomMode(false);
                        setFormPsikotes(val);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  >
                    <option value="">Otomatis (MS ≥ 61)</option>
                    <option value="MS">MS (Memenuhi Syarat)</option>
                    <option value="TMS">TMS (Tidak Memenuhi Syarat)</option>
                    <option value="PROSES">PROSES</option>
                    <option value="__CUSTOM__">Isi Keterangan Manual</option>
                  </select>
                  {psikotesCustomMode && (
                    <input
                      type="text"
                      maxLength={20}
                      value={formPsikotes}
                      onChange={(e) => setFormPsikotes(e.target.value)}
                      placeholder="Contoh: MS / Disarankan"
                      className="mt-1.5 w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  )}
                </div>
              </div>

              {showPsiComponents && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Kecerdasan (Opsional, 0–100)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formPsiKecerdasan}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setFormPsiKecerdasan(v);
                        setFormPsiTotal(
                          String(
                            Number(
                              ((v + formPsiKepribadian + formPsiKecermatan) / 3).toFixed(2)
                            )
                          )
                        );
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Kepribadian (Opsional, 0–100)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formPsiKepribadian}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setFormPsiKepribadian(v);
                        setFormPsiTotal(
                          String(
                            Number(
                              ((formPsiKecerdasan + v + formPsiKecermatan) / 3).toFixed(2)
                            )
                          )
                        );
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Kecermatan (Opsional, 0–100)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={formPsiKecermatan}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setFormPsiKecermatan(v);
                        setFormPsiTotal(
                          String(
                            Number(
                              ((formPsiKecerdasan + formPsiKepribadian + v) / 3).toFixed(2)
                            )
                          )
                        );
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Kebugaran Source Banner (Admin & Pelatih Only) */}
              <div className="p-4 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 rounded-xl space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-300">
                      Nilai Kebugaran {modeLabel} Diambil dari Samaptaan
                      Kebugaran
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      Rincian SKD/Kompetensi, Kebugaran, dan Wawancara hanya
                      terlihat oleh Admin &amp; Pelatih. Murid dan Orang Tua
                      hanya melihat Hasil Akhir.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    <select
                      value={formKesamaptaanSourceId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormKesamaptaanSourceId(val);
                        if (val === 'PENDING') {
                          setFormKebugaran('');
                        } else if (val !== 'MANUAL') {
                          const matched = studentKesamaptaanList.find(
                            (k) => k.id === val
                          );
                          if (matched) {
                            setFormKebugaran(
                              String(Number(matched.totalNilai.toFixed(2)))
                            );
                          }
                        }
                      }}
                      className="sm:w-72 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 text-slate-800 dark:text-slate-100 rounded-lg"
                    >
                      <option value="PENDING">
                        {studentKesamaptaanList.some(
                          (k) => k.period === formPeriod
                        )
                          ? 'Kosongkan Sementara (Tunggu Kesamaptaan)'
                          : 'Belum Ada Kesamaptaan Periode Ini (Kosong)'}
                      </option>
                      {studentKesamaptaanList.map((k) => (
                        <option key={k.id} value={k.id}>
                          Samaptaan {k.periodLabel} · Nilai:{' '}
                          {k.totalNilai.toFixed(2)}
                        </option>
                      ))}
                      <option value="MANUAL">
                        Input Manual / Override Kebugaran
                      </option>
                    </select>
                    {onOpenKebugaranInput && (
                      <button
                        type="button"
                        onClick={onOpenKebugaranInput}
                        className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100/70 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap"
                      >
                        Input Samaptaan
                      </button>
                    )}
                  </div>
                </div>

                {(() => {
                  const previewKeb =
                    formKesamaptaanSourceId !== 'PENDING' &&
                    formKebugaran.trim() !== '' &&
                    !Number.isNaN(Number(formKebugaran))
                      ? Number(formKebugaran)
                      : undefined;
                  return (
                    <div className="grid grid-cols-3 gap-3 pt-2 border-t border-sky-200/70 dark:border-sky-800/60 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          Total SKD (TWK+TIU+TKP)
                        </span>
                        <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {formSkdTotal}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          Kebugaran (Kesamaptaan)
                        </span>
                        <p className="font-mono tabular-nums font-semibold text-[#0F4C81] dark:text-sky-300 mt-0.5">
                          {previewKeb !== undefined
                            ? previewKeb.toFixed(2)
                            : '-'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          Estimasi Hasil Akhir
                        </span>
                        <p className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400 mt-0.5">
                          {(
                            0.6 * ((formSkdTotal * 100) / 550) +
                            (0.15 * (previewKeb ?? 0) + 0.15 * formWawancara)
                          ).toFixed(3)}
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    TWK
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={150}
                    value={formTwk}
                    onChange={(e) => {
                      const next = Math.max(0, Number(e.target.value) || 0);
                      setFormTwk(next);
                      setFormSkdTotal(next + formTiu + formTkp);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    TIU
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={175}
                    value={formTiu}
                    onChange={(e) => {
                      const next = Math.max(0, Number(e.target.value) || 0);
                      setFormTiu(next);
                      setFormSkdTotal(formTwk + next + formTkp);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    TKP
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={225}
                    value={formTkp}
                    onChange={(e) => {
                      const next = Math.max(0, Number(e.target.value) || 0);
                      setFormTkp(next);
                      setFormSkdTotal(formTwk + formTiu + next);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Total SKD (Otomatis)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={550}
                    value={formSkdTotal}
                    onChange={(e) => {
                      setFormTwk(0);
                      setFormTiu(0);
                      setFormTkp(0);
                      setFormSkdTotal(Number(e.target.value) || 0);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Kebugaran (Kesamaptaan)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formKebugaran}
                    placeholder="Kosong (Menunggu Kesamaptaan)"
                    readOnly={formKesamaptaanSourceId !== 'MANUAL'}
                    onChange={(e) => setFormKebugaran(e.target.value)}
                    className={`w-full px-3 py-2 text-sm font-mono border rounded-lg ${
                      formKesamaptaanSourceId === 'PENDING'
                        ? 'bg-slate-50 dark:bg-slate-800/60 border-dashed border-slate-300 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                        : formKesamaptaanSourceId !== 'MANUAL'
                        ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 font-semibold'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Kesehatan
                  </label>
                  <select
                    value={kesehatanCustomMode ? '__CUSTOM__' : formKesehatan}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__CUSTOM__') {
                        setKesehatanCustomMode(true);
                        setFormKesehatan('');
                      } else {
                        setKesehatanCustomMode(false);
                        setFormKesehatan(val);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  >
                    <option value="">-- Belum Diisi --</option>
                    <option value="MS">MS (Memenuhi Syarat)</option>
                    <option value="TMS">TMS (Tidak Memenuhi Syarat)</option>
                    <option value="PROSES">PROSES</option>
                    <option value="__CUSTOM__">Isi Nilai / Ket. Manual</option>
                  </select>
                  {kesehatanCustomMode && (
                    <input
                      type="text"
                      maxLength={20}
                      value={formKesehatan}
                      onChange={(e) => setFormKesehatan(e.target.value)}
                      placeholder="Contoh: 85 / Baik"
                      className="mt-1.5 w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Psikotes
                  </label>
                  <select
                    value={psikotesCustomMode ? '__CUSTOM__' : formPsikotes}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__CUSTOM__') {
                        setPsikotesCustomMode(true);
                        setFormPsikotes('');
                      } else {
                        setPsikotesCustomMode(false);
                        setFormPsikotes(val);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  >
                    <option value="">-- Belum Diisi --</option>
                    <option value="MS">MS (Memenuhi Syarat)</option>
                    <option value="TMS">TMS (Tidak Memenuhi Syarat)</option>
                    <option value="PROSES">PROSES</option>
                    <option value="__CUSTOM__">Isi Nilai / Ket. Manual</option>
                  </select>
                  {psikotesCustomMode && (
                    <input
                      type="text"
                      maxLength={20}
                      value={formPsikotes}
                      onChange={(e) => setFormPsikotes(e.target.value)}
                      placeholder="Contoh: 82 / Baik"
                      className="mt-1.5 w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Wawancara
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={formWawancara}
                    onChange={(e) => setFormWawancara(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) =>
                      setFormStatus(e.target.value as GraduationStatus)
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  >
                    <option value="P/L">P/L (Lulus)</option>
                    <option value="TL">TL</option>
                    <option value="MS">MS</option>
                    <option value="PROSES">PROSES</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {!isTniPolriUnified && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Catatan Pembina
              </label>
              <input
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Saran latihan atau catatan evaluasi..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Nilai ke Rapot'}
            </button>
          </div>
        </form>
      )}

      {/* High-Density Data Grids (Putra & Putri Terpisah) */}
      <div className="space-y-5">
        {(['PUTRA', 'PUTRI'] as const)
          .filter((g) => genderFilter === 'ALL' || genderFilter === g)
          .map((g) => {
            const isPutra = g === 'PUTRA';
            if (isTniPolriUnified) {
              const genderUnifiedRows = filteredUnifiedRows.filter(
                (row) => row.gender === g
              );
              return (
                <div
                  key={g}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                >
                  <div
                    className={`px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 ${
                      isPutra
                        ? 'bg-sky-50/70 dark:bg-sky-950/30'
                        : 'bg-teal-50/70 dark:bg-teal-950/30'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 text-xs font-bold rounded text-white ${
                          isPutra ? 'bg-[#0F4C81]' : 'bg-teal-700'
                        }`}
                      >
                        {g}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
                        Daftar Nilai Kesamaptaan &amp; Psikotes —{' '}
                        {isPutra ? 'Putra' : 'Putri'}
                      </span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {genderUnifiedRows.length} data
                    </span>
                  </div>

                  <div className="overflow-x-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse min-w-[980px]">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          <th className="py-3 px-4">Peringkat</th>
                          <th className="py-3 px-4">Nama Peserta</th>
                          <th className="py-3 px-3">Program</th>
                          <th className="py-3 px-3">Periode</th>
                          <th className="py-3 px-3 text-right">Baterai A</th>
                          <th className="py-3 px-3 text-right">Baterai B</th>
                          <th className="py-3 px-3 text-right">Total Jasmani</th>
                          <th className="py-3 px-3 text-right">Psikotes</th>
                          <th className="py-3 px-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm text-slate-800 dark:text-slate-200">
                        {genderUnifiedRows.map((row) => {
                          const ref = row.kes || row.psi!;
                          const stu = studentById.get(row.studentId);
                          const branchInfo = resolveAssessmentBranch(
                            ref,
                            stu,
                            siteConfig
                          );
                          const resolvedProg =
                            resolveTniOrPolri(stu?.program) ||
                            stu?.program ||
                            'TNI/POLRI';
                          const psiLabel =
                            row.psi?.psikotes || row.psi?.statusKelulusan || '';
                          return (
                            <tr
                              key={row.key}
                              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                            >
                              <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                                <div className="text-xs font-bold text-[#0F4C81] dark:text-sky-400">
                                  {branchFilter !== 'ALL'
                                    ? `Cabang #${ref.branchRanking ?? ref.ranking}`
                                    : `Semua #${ref.ranking}`}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {branchFilter !== 'ALL'
                                    ? `Semua #${ref.ranking}`
                                    : `Cabang #${ref.branchRanking ?? ref.ranking}`}
                                </div>
                                {row.kes && row.psi && (
                                  <div className="text-[10px] text-teal-700 dark:text-teal-400">
                                    Psikotes #{row.psi.ranking}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-medium text-slate-900 dark:text-slate-100">
                                  {row.studentName}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {row.gender} · {branchInfo.branchName}
                                </p>
                              </td>
                              <td className="py-3 px-3 text-xs font-medium text-[#0F4C81] dark:text-sky-400">
                                {resolvedProg}
                              </td>
                              <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-400">
                                {row.periodLabel}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {row.kes ? row.kes.bateraiA ?? '-' : '-'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {row.kes ? row.kes.bateraiB ?? '-' : '-'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                                {row.kes
                                  ? row.kes.totalNilai
                                      .toFixed(3)
                                      .replace(/\.?0+$/, '')
                                  : '-'}
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                {row.psi ? (
                                  <div className="inline-flex flex-col items-end">
                                    <div className="inline-flex items-center gap-1.5">
                                      <span className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-300">
                                        {row.psi.totalNilai
                                          .toFixed(2)
                                          .replace(/\.?0+$/, '')}
                                      </span>
                                      {psiLabel && (
                                        <span
                                          className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                            psiLabel.toUpperCase() === 'TMS' ||
                                            psiLabel.toUpperCase() === 'TL'
                                              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                              : 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                                          }`}
                                        >
                                          {psiLabel}
                                        </span>
                                      )}
                                    </div>
                                    {(row.psi.psikotesKecerdasan !== undefined ||
                                      row.psi.psikotesKepribadian !== undefined ||
                                      row.psi.psikotesKecermatan !== undefined) && (
                                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                        {row.psi.psikotesKecerdasan ?? '-'} /{' '}
                                        {row.psi.psikotesKepribadian ?? '-'} /{' '}
                                        {row.psi.psikotesKecermatan ?? '-'}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400 dark:text-slate-500 italic">
                                    Belum diisi
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenRapot(row.studentId, 'grafik')
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-md transition-colors whitespace-nowrap"
                                    title="Lihat Grafik Perkembangan"
                                  >
                                    <BarChart2 className="w-3.5 h-3.5" />
                                    <span>Lihat Grafik</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenRapot(row.studentId, 'top')
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                                    title="Buka Rapot & PDF"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Rapot</span>
                                  </button>
                                  {!readOnly && (
                                    <button
                                      type="button"
                                      onClick={() => openEditUnifiedModal(row)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-md transition-colors whitespace-nowrap"
                                      title="Edit Kesamaptaan & Psikotes"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      <span>Edit</span>
                                    </button>
                                  )}
                                  {!readOnly && onDeleteAssessment && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const targets = [
                                          row.kes,
                                          row.psi,
                                        ].filter(
                                          (a): a is Assessment => Boolean(a)
                                        );
                                        if (targets.length === 0) return;
                                        const runDeletes = async () => {
                                          for (const target of targets) {
                                            await onDeleteAssessment(target.id);
                                          }
                                        };
                                        if (onRequestConfirm) {
                                          onRequestConfirm({
                                            open: true,
                                            title: 'Hapus Data Rapot?',
                                            description: `Data rapot ${row.studentName} untuk periode ${row.periodLabel} akan dihapus permanen dan peringkat otomatis dihitung ulang.`,
                                            confirmLabel: 'Hapus Rapot',
                                            tone: 'danger',
                                            details: [
                                              `Peserta: ${row.studentName}`,
                                              `Periode: ${row.periodLabel}`,
                                              ...(row.kes
                                                ? [
                                                    `Kesamaptaan: ${row.kes.totalNilai}`,
                                                  ]
                                                : []),
                                              ...(row.psi
                                                ? [
                                                    `Psikotes: ${row.psi.totalNilai} (${row.psi.psikotes || row.psi.statusKelulusan || '-'})`,
                                                  ]
                                                : []),
                                            ],
                                            onConfirm: runDeletes,
                                          });
                                        } else {
                                          void runDeletes();
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-md transition-colors whitespace-nowrap"
                                      title="Hapus Data Rapot"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Hapus</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {genderUnifiedRows.length === 0 && (
                          <tr>
                            <td
                              colSpan={9}
                              className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                            >
                              Belum ada data Kesamaptaan / Psikotes ({g}) yang cocok dengan filter pencarian. Klik &ldquo;Input Kesamaptaan &amp; Psikotes&rdquo; untuk menambahkan data baru.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            }

            const genderRows = filtered.filter((item) => item.gender === g);
            const hasPsiComponentCols =
              isPsikotesMode &&
              genderRows.some(
                (r) =>
                  r.psikotesKecerdasan !== undefined ||
                  r.psikotesKepribadian !== undefined ||
                  r.psikotesKecermatan !== undefined
              );
            return (
              <div
                key={g}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div
                  className={`px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 ${
                    isPutra
                      ? 'bg-sky-50/70 dark:bg-sky-950/30'
                      : 'bg-teal-50/70 dark:bg-teal-950/30'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 text-xs font-bold rounded text-white ${
                        isPutra ? 'bg-[#0F4C81]' : 'bg-teal-700'
                      }`}
                    >
                      {g}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Daftar Nilai {modeLabel} — {isPutra ? 'Putra' : 'Putri'}
                    </span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {genderRows.length} data
                  </span>
                </div>

                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-left border-collapse min-w-[920px]">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <th className="py-3 px-4">Peringkat</th>
                        <th className="py-3 px-4">Nama Peserta</th>
                        <th className="py-3 px-3">
                          {isKesamaptaanMode || isPsikotesMode ? 'Program' : 'Kategori'}
                        </th>
                        <th className="py-3 px-3">Periode</th>
                        {isKesamaptaanMode ? (
                          <>
                            <th className="py-3 px-3 text-right">Baterai A</th>
                            <th className="py-3 px-3 text-right">Baterai B</th>
                          </>
                        ) : isPsikotesMode ? (
                          hasPsiComponentCols ? (
                            <>
                              <th className="py-3 px-3 text-right">Kecerdasan</th>
                              <th className="py-3 px-3 text-right">Kepribadian</th>
                              <th className="py-3 px-3 text-right">Kecermatan</th>
                            </>
                          ) : null
                        ) : (
                          <>
                            <th className="py-3 px-2.5 text-right">TWK</th>
                            <th className="py-3 px-2.5 text-right">TIU</th>
                            <th className="py-3 px-2.5 text-right">TKP</th>
                            <th className="py-3 px-3 text-right">Total SKD</th>
                            <th className="py-3 px-3 text-center">Kesehatan</th>
                            <th className="py-3 px-3 text-center">Psikotes</th>
                            <th className="py-3 px-3 text-right">Kebugaran</th>
                            <th className="py-3 px-3 text-right">Wawancara</th>
                          </>
                        )}
                        <th className="py-3 px-3 text-right">
                          {isKesamaptaanMode || isPsikotesMode
                            ? 'Total Nilai'
                            : 'Nilai Akhir'}
                        </th>
                        {!isKesamaptaanMode && (
                          <th className="py-3 px-3 text-center">
                            {isPsikotesMode ? 'Keterangan' : 'Status'}
                          </th>
                        )}
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm text-slate-800 dark:text-slate-200">
                      {genderRows.map((item) => {
                        const stu = studentById.get(item.studentId);
                        const branchInfo = resolveAssessmentBranch(
                          item,
                          stu,
                          siteConfig
                        );
                        const resolvedProg =
                          isKesamaptaanMode || isPsikotesMode
                            ? resolveTniOrPolri(stu?.program) ||
                              stu?.program ||
                              (isKedinasanSamaptaan ? 'KEDINASAN' : 'TNI/POLRI')
                            : modeLabel;
                        return (
                          <tr
                            key={item.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                          >
                            <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                              <div className="text-xs font-bold text-[#0F4C81] dark:text-sky-400">
                                {branchFilter !== 'ALL'
                                  ? `Cabang #${item.branchRanking ?? item.ranking}`
                                  : `Semua #${item.ranking}`}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {branchFilter !== 'ALL'
                                  ? `Semua #${item.ranking}`
                                  : `Cabang #${item.branchRanking ?? item.ranking}`}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-medium text-slate-900 dark:text-slate-100">
                                {item.studentName}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {item.gender} · {branchInfo.branchName}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-xs font-medium text-[#0F4C81] dark:text-sky-400">
                              {resolvedProg}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-400">
                              {item.periodLabel}
                            </td>
                            {isKesamaptaanMode ? (
                              <>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {item.bateraiA ?? '-'}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {item.bateraiB ?? '-'}
                                </td>
                              </>
                            ) : isPsikotesMode ? (
                              hasPsiComponentCols ? (
                                <>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                    {item.psikotesKecerdasan ?? '-'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                    {item.psikotesKepribadian ?? '-'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                    {item.psikotesKecermatan ?? '-'}
                                  </td>
                                </>
                              ) : null
                            ) : (
                              <>
                                <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {item.twk !== undefined && item.twk > 0 ? item.twk : '-'}
                                </td>
                                <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {item.tiu !== undefined && item.tiu > 0 ? item.tiu : '-'}
                                </td>
                                <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {item.tkp !== undefined && item.tkp > 0 ? item.tkp : '-'}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                                  {item.skdTotal ??
                                    (item.twk !== undefined ||
                                    item.tiu !== undefined ||
                                    item.tkp !== undefined
                                      ? (item.twk ?? 0) +
                                        (item.tiu ?? 0) +
                                        (item.tkp ?? 0)
                                      : '-')}
                                </td>
                                <td className="py-3 px-3 text-center text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {item.kesehatan || '-'}
                                </td>
                                <td className="py-3 px-3 text-center text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {item.psikotes || '-'}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {item.kebugaran?.toFixed(2) ?? '-'}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {item.wawancara?.toFixed(2) ?? '-'}
                                </td>
                              </>
                            )}
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                              {item.totalNilai.toFixed(3).replace(/\.?0+$/, '')}
                            </td>
                            {!isKesamaptaanMode && (
                              <td className="py-3 px-3 text-center text-xs font-semibold text-slate-700 dark:text-slate-300">
                                {isPsikotesMode
                                  ? item.psikotes || item.statusKelulusan || '-'
                                  : item.statusKelulusan || '-'}
                              </td>
                            )}
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenRapot(item.studentId, 'grafik')
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-md transition-colors whitespace-nowrap"
                                  title="Lihat Grafik Perkembangan"
                                >
                                  <BarChart2 className="w-3.5 h-3.5" />
                                  <span>Lihat Grafik</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenRapot(item.studentId, 'top')
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                                  title="Buka Rapot & PDF"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Rapot</span>
                                </button>
                                {!readOnly && (
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-md transition-colors whitespace-nowrap"
                                    title="Edit Nilai"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Edit</span>
                                  </button>
                                )}
                                {!readOnly && onDeleteAssessment && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (onRequestConfirm) {
                                        onRequestConfirm({
                                          open: true,
                                          title: 'Hapus Data Rapot?',
                                          description: `Data rapot ${item.studentName} untuk periode ${item.periodLabel} akan dihapus permanen dan peringkat otomatis dihitung ulang.`,
                                          confirmLabel: 'Hapus Rapot',
                                          tone: 'danger',
                                          details: [
                                            `Peserta: ${item.studentName}`,
                                            `Periode: ${item.periodLabel} (${item.category})`,
                                            `Total Nilai: ${item.totalNilai}`,
                                          ],
                                          onConfirm: async () => {
                                            await onDeleteAssessment(item.id);
                                          },
                                        });
                                      } else {
                                        void onDeleteAssessment(item.id);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-md transition-colors whitespace-nowrap"
                                    title="Hapus Data Rapot"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Hapus</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {genderRows.length === 0 && (
                        <tr>
                          <td
                            colSpan={
                              isKesamaptaanMode
                                ? 8
                                : isPsikotesMode
                                ? hasPsiComponentCols
                                  ? 10
                                  : 7
                                : 12
                            }
                            className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                          >
                            Belum ada data nilai {modeLabel} ({g}) yang cocok
                            dengan filter pencarian. Klik &ldquo;Input Nilai{' '}
                            {isKesamaptaanMode
                              ? isKedinasanSamaptaan
                                ? 'Samaptaan'
                                : 'Kesamaptaan'
                              : isPsikotesMode
                              ? 'Psikotes'
                              : modeLabel}
                            &rdquo; untuk menambahkan data baru.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
};
