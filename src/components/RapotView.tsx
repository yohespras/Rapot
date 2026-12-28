import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Download,
  FileText,
  CloudUpload,
  Save,
  ShieldCheck,
  UserCheck,
  ArrowLeft,
  BarChart2,
  FileStack,
  Search,
  Eye,
  RotateCcw,
  Lock,
  Pencil,
  X,
  Building2,
  UserCog,
  Users,
  Trash2,
  CheckSquare,
  Square,
  Layers,
  Files,
} from 'lucide-react';
import {
  Assessment,
  ConfirmDialogState,
  GraduationStatus,
  SiteConfigData,
  Student,
  StudentSensitivePii,
  UserRole,
} from '../types';
import {
  generateStudentMultiMonthPdfs,
  generateStudentReportPdf,
  MultiMonthDownloadMode,
  ReportExportScope,
} from '../lib/pdfExport';
import {
  getCategoryDisplayName,
  getCompetencyShortLabel,
  isCompetencyCategory,
  isPsikotesCategory,
  isTniOrPolriProgram,
  resolveTniOrPolri,
} from '../lib/categories';
import {
  buildBranchFilterOptions,
  resolveAssessmentBranch,
  resolveStudentBranch,
} from '../lib/branches';
import { computeAssessmentRankLookup } from '../lib/rankings';
import {
  createEvaluationGoogleDoc,
  uploadPdfToDrive,
} from '../lib/workspaceApi';
import { getAccessToken } from '../lib/firebase';
import { sha256Hex } from '../lib/crypto';
import {
  getStudentNid,
  parseRegistrationDate,
  sanitizeNidInput,
} from '../lib/nid';
import { computeMissingKesamaptaan2026Plan } from '../data/kesamaptaan2026Dataset';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';
import {
  StudentBiodataModal,
  StudentBiodataUpdatePayload,
} from './StudentBiodataModal';

interface RapotViewProps {
  roleView: UserRole;
  authMode?: 'firebase' | 'temp' | 'none' | null;
  isCentralAdmin?: boolean;
  canAdminEditBiodata?: boolean;
  canAdminEditGrades?: boolean;
  lockedBranchId?: string;
  activeBranchName?: string;
  students: Student[];
  assessments: Assessment[];
  siteConfig?: SiteConfigData;
  linkedStudentIds: string[];
  initialStudentId?: string;
  focusSection?: 'directory' | 'top' | 'grafik';
  focusNonce?: number;
  piiMap: Record<string, StudentSensitivePii>;
  onSaveTeacherNote: (assessmentId: string, notes: string) => Promise<void>;
  onSaveAssessment?: (
    payload: Omit<
      Assessment,
      'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
    >
  ) => Promise<void>;
  onDeleteAssessment?: (assessmentId: string) => Promise<void>;
  onUpdateStudentNid?: (studentId: string, nextNid: string) => Promise<void>;
  onUpdateStudentBiodata?: (
    studentId: string,
    payload: StudentBiodataUpdatePayload
  ) => Promise<void>;
  onImportNovember2026Roster?: () => Promise<void>;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
  isDark: boolean;
}

const MONTH_NAMES: Record<string, string> = {
  '01': 'Januari',
  '02': 'Februari',
  '03': 'Maret',
  '04': 'April',
  '05': 'Mei',
  '06': 'Juni',
  '07': 'Juli',
  '08': 'Agustus',
  '09': 'September',
  '10': 'Oktober',
  '11': 'November',
  '12': 'Desember',
};

function parseAssessmentDateMeta(period: string, periodLabel: string) {
  const yearMatch =
    period.match(/^(\d{4})/) || periodLabel.match(/\b(20\d{2})\b/);
  const year = yearMatch ? yearMatch[1] : '2026';
  const monthMatch = period.match(/^\d{4}-(\d{2})$/);
  if (monthMatch && MONTH_NAMES[monthMatch[1]]) {
    return {
      year,
      monthCode: monthMatch[1],
      monthLabel: MONTH_NAMES[monthMatch[1]],
    };
  }
  return {
    year,
    monthCode: 'SKD',
    monthLabel: periodLabel.includes('Kedinasan') ? 'Seleksi Tahunan' : periodLabel,
  };
}

function formatPeriodLabelId(periodCode: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodCode.trim());
  if (!match) return periodCode;
  const label = MONTH_NAMES[match[2]];
  return label ? `${label} ${match[1]}` : periodCode;
}

export const RapotView: React.FC<RapotViewProps> = ({
  roleView,
  authMode: _authMode = 'temp',
  isCentralAdmin = false,
  canAdminEditBiodata = false,
  canAdminEditGrades = false,
  lockedBranchId,
  activeBranchName,
  students,
  assessments,
  siteConfig,
  linkedStudentIds,
  initialStudentId,
  focusSection = 'directory',
  focusNonce = 0,
  piiMap,
  onSaveTeacherNote,
  onSaveAssessment,
  onDeleteAssessment,
  onUpdateStudentNid,
  onUpdateStudentBiodata,
  onImportNovember2026Roster,
  onRequestConfirm,
  onStatusToast,
  isDark,
}) => {
  const isLearnerSide = roleView === 'murid' || roleView === 'orang_tua';
  const canEditGrades =
    roleView === 'team_it' ||
    (roleView === 'admin' &&
      (Boolean(isCentralAdmin) || Boolean(canAdminEditGrades)));
  const canDeleteGrades =
    roleView === 'team_it' ||
    (roleView === 'admin' && Boolean(isCentralAdmin));
  const canEditNotes =
    roleView === 'team_it' ||
    roleView === 'pengajar' ||
    (roleView === 'admin' &&
      (Boolean(isCentralAdmin) || Boolean(canAdminEditGrades)));
  const canManageRapotScores = canEditGrades;
  const canEditBiodata =
    roleView === 'team_it' ||
    (roleView === 'admin' &&
      (Boolean(isCentralAdmin) || Boolean(canAdminEditBiodata)));

  const accessibleStudents = useMemo(() => {
    if (!isLearnerSide) return students;
    if (linkedStudentIds.length > 0) {
      return students.filter((s) => linkedStudentIds.includes(s.id));
    }
    return students.slice(0, 1);
  }, [isLearnerSide, students, linkedStudentIds]);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    accessibleStudents.forEach((s) => map.set(s.id, s));
    return map;
  }, [accessibleStudents]);

  const rankLookup = useMemo(() => {
    if (isLearnerSide) return null;
    return computeAssessmentRankLookup(assessments, students, siteConfig);
  }, [isLearnerSide, assessments, students, siteConfig]);

  const accessibleAssessments = useMemo(
    () =>
      assessments.filter((a) => {
        const stu = studentById.get(a.studentId);
        if (!stu) return false;
        if (
          isLearnerSide &&
          a.category === 'KESAMAPTAAN' &&
          !isTniOrPolriProgram(stu.program)
        ) {
          return false;
        }
        return true;
      }),
    [assessments, studentById, isLearnerSide]
  );

  const [viewMode, setViewMode] = useState<'detail' | 'directory'>(
    focusSection === 'directory' ? 'directory' : 'detail'
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    initialStudentId || accessibleStudents[0]?.id || ''
  );
  const [preferredPeriod, setPreferredPeriod] = useState<string>('');
  const [preferredCategory, setPreferredCategory] = useState<string>('');
  const [chartViewMode, setChartViewMode] = useState<'compare' | 'monthly'>('compare');
  const [localScrollTarget, setLocalScrollTarget] = useState<
    'top' | 'grafik' | null
  >(null);
  const [localScrollNonce, setLocalScrollNonce] = useState(0);

  // Directory filters (read-only table)
  const [dirSearch, setDirSearch] = useState('');
  const [dirBranch, setDirBranch] = useState(lockedBranchId || 'ALL');
  const effectiveDirBranch = lockedBranchId || dirBranch;
  const [dirMonth, setDirMonth] = useState('ALL');
  const [dirYear, setDirYear] = useState('ALL');
  const [dirCategory, setDirCategory] = useState('ALL');
  const [dirGender, setDirGender] = useState<'ALL' | 'PUTRA' | 'PUTRI'>('ALL');

  useEffect(() => {
    if (lockedBranchId) {
      setDirBranch(lockedBranchId);
    } else {
      setDirBranch('ALL');
    }
  }, [lockedBranchId]);

  const branchOptions = useMemo(() => {
    const discovered = [
      ...accessibleStudents.map((s) => ({
        branchId: s.branchId,
        branchName: s.branchName,
      })),
      ...accessibleAssessments.map((a) => ({
        branchId: a.branchId,
        branchName: a.branchName,
      })),
    ];
    return buildBranchFilterOptions(siteConfig, discovered);
  }, [siteConfig, accessibleStudents, accessibleAssessments]);

  const branchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    accessibleAssessments.forEach((a) => {
      const stu = studentById.get(a.studentId);
      const resolved = resolveAssessmentBranch(a, stu, siteConfig);
      counts.set(resolved.branchId, (counts.get(resolved.branchId) || 0) + 1);
    });
    return counts;
  }, [accessibleAssessments, studentById, siteConfig]);

  const activeBranchLabel = useMemo(() => {
    if (effectiveDirBranch === 'ALL') return 'Semua Cabang';
    return (
      branchOptions.find((b) => b.id === effectiveDirBranch)?.name ||
      activeBranchName ||
      effectiveDirBranch
    );
  }, [effectiveDirBranch, branchOptions, activeBranchName]);

  // NID & Biodata editing states (Detail header & Directory NID/Biodata manager)
  const [editingNid, setEditingNid] = useState(false);
  const [nidDraft, setNidDraft] = useState('');
  const [savingNid, setSavingNid] = useState(false);
  const [showNidManager, setShowNidManager] = useState(false);
  const [nidRowEdits, setNidRowEdits] = useState<Record<string, string>>({});
  const [savingRowStudentId, setSavingRowStudentId] = useState<string | null>(null);
  const [editingBiodataStudent, setEditingBiodataStudent] =
    useState<Student | null>(null);
  const [importingNov2026, setImportingNov2026] = useState(false);

  // Rapot Assessment Edit & Delete state (Team IT)
  const [editingAssessment, setEditingAssessment] = useState<Assessment | null>(null);
  const [savingEditAssessment, setSavingEditAssessment] = useState(false);
  const [editPeriod, setEditPeriod] = useState('');
  const [editPeriodLabel, setEditPeriodLabel] = useState('');
  const [editLari, setEditLari] = useState('0');
  const [editPullUp, setEditPullUp] = useState('0');
  const [editPushUp, setEditPushUp] = useState('0');
  const [editSitUp, setEditSitUp] = useState('0');
  const [editShuttle, setEditShuttle] = useState('0');
  const [editBateraiBManual, setEditBateraiBManual] = useState<string | null>(null);
  const [editTotalNilai, setEditTotalNilai] = useState('0');
  const [editPsiKecerdasan, setEditPsiKecerdasan] = useState('');
  const [editPsiKepribadian, setEditPsiKepribadian] = useState('');
  const [editPsiKecermatan, setEditPsiKecermatan] = useState('');
  const [editTwk, setEditTwk] = useState('0');
  const [editTiu, setEditTiu] = useState('0');
  const [editTkp, setEditTkp] = useState('0');
  const [editSkdTotal, setEditSkdTotal] = useState('0');
  const [editKesehatan, setEditKesehatan] = useState('MS');
  const [editPsikotes, setEditPsikotes] = useState('MS');
  const [editKebugaran, setEditKebugaran] = useState('0');
  const [editWawancara, setEditWawancara] = useState('0');
  const [editStatusKelulusan, setEditStatusKelulusan] =
    useState<GraduationStatus>('P/L');
  const [editNotes, setEditNotes] = useState('');

  // Multi-month PDF selector modal state (Semua Bulan / Pilih Bulan -> Jadikan 1 atau Dipisah)
  const [multiPdfStudent, setMultiPdfStudent] = useState<Student | null>(null);
  const [multiPdfSelectedPeriods, setMultiPdfSelectedPeriods] = useState<string[]>([]);
  const [multiPdfMode, setMultiPdfMode] = useState<MultiMonthDownloadMode>('merged');
  const [downloadingMultiPdf, setDownloadingMultiPdf] = useState(false);

  const missingRosterPlan = useMemo(() => {
    if (!canEditNotes) return { missingStudents: 0, missingAssessments: 0 };
    const plan = computeMissingKesamaptaan2026Plan({
      students,
      assessments,
      registrations: [],
    });
    return {
      missingStudents: plan.studentsToCreate.length,
      missingAssessments: plan.assessmentsToCreate.length,
    };
  }, [canEditNotes, students, assessments]);

  const hasMissingRoster2026 =
    missingRosterPlan.missingStudents > 0 ||
    missingRosterPlan.missingAssessments > 0;

  const handleRunNov2026Import = async () => {
    if (!onImportNovember2026Roster || importingNov2026) return;
    setImportingNov2026(true);
    try {
      await onImportNovember2026Roster();
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? err.message
          : 'Gagal mengimpor nilai & biodata Sep–Des 2026.',
        'error'
      );
    } finally {
      setImportingNov2026(false);
    }
  };

  useEffect(() => {
    if (
      initialStudentId &&
      accessibleStudents.some((s) => s.id === initialStudentId)
    ) {
      setSelectedStudentId(initialStudentId);
    }
    // Only sync when parent explicitly navigates with a new initialStudentId / focusNonce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStudentId, focusNonce]);

  useEffect(() => {
    setSelectedStudentId((prev) => {
      if (prev && accessibleStudents.some((s) => s.id === prev)) {
        return prev;
      }
      if (
        initialStudentId &&
        accessibleStudents.some((s) => s.id === initialStudentId)
      ) {
        return initialStudentId;
      }
      return accessibleStudents[0]?.id || '';
    });
  }, [accessibleStudents, initialStudentId]);

  useEffect(() => {
    if (focusNonce > 0) {
      if (focusSection === 'directory') {
        setViewMode('directory');
        return;
      }
      setViewMode('detail');
      setPreferredPeriod('');
      setPreferredCategory('');
      if (focusSection === 'grafik') {
        const timer = setTimeout(() => {
          const el = document.getElementById('rapot-charts-section');
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
        return () => clearTimeout(timer);
      }
    }
  }, [focusSection, focusNonce]);

  useEffect(() => {
    if (viewMode !== 'detail' || !localScrollTarget || localScrollNonce === 0) {
      return;
    }
    const timer = setTimeout(() => {
      if (localScrollTarget === 'grafik') {
        document
          .getElementById('rapot-charts-section')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        document
          .getElementById('rapot-detail-top')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [viewMode, localScrollTarget, localScrollNonce]);

  const selectedStudent = useMemo(
    () => accessibleStudents.find((s) => s.id === selectedStudentId),
    [accessibleStudents, selectedStudentId]
  );

  useEffect(() => {
    setEditingNid(false);
    setNidDraft(selectedStudent ? getStudentNid(selectedStudent) : '');
  }, [selectedStudentId, selectedStudent?.nid, selectedStudent?.nis]);

  const studentAssessments = useMemo(
    () =>
      accessibleAssessments
        .filter((a) => a.studentId === selectedStudentId)
        .sort((a, b) => a.period.localeCompare(b.period)),
    [accessibleAssessments, selectedStudentId]
  );

  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  useEffect(() => {
    if (studentAssessments.length > 0) {
      if (
        preferredPeriod &&
        studentAssessments.some((a) => a.period === preferredPeriod)
      ) {
        setSelectedPeriod(preferredPeriod);
      } else {
        setSelectedPeriod(
          studentAssessments[studentAssessments.length - 1].period
        );
      }
    } else {
      setSelectedPeriod('');
    }
  }, [selectedStudentId, studentAssessments, preferredPeriod]);

  const currentAssessment = useMemo(
    () =>
      (preferredCategory
        ? studentAssessments.find(
            (a) => a.period === selectedPeriod && a.category === preferredCategory
          )
        : undefined) ||
      studentAssessments.find((a) => a.period === selectedPeriod) ||
      studentAssessments[studentAssessments.length - 1],
    [studentAssessments, selectedPeriod, preferredCategory]
  );

  const studentPeriodMeta = useMemo(() => {
    const yearsMap = new Map<string, Assessment[]>();
    studentAssessments.forEach((a) => {
      const { year } = parseAssessmentDateMeta(a.period, a.periodLabel);
      const list = yearsMap.get(year) || [];
      list.push(a);
      yearsMap.set(year, list);
    });
    const yearOptions = Array.from(yearsMap.keys()).sort((a, b) =>
      b.localeCompare(a)
    );
    const activeYear = currentAssessment
      ? parseAssessmentDateMeta(
          currentAssessment.period,
          currentAssessment.periodLabel
        ).year
      : yearOptions[0] || '';
    const assessmentsInActiveYear = (yearsMap.get(activeYear) || []).sort(
      (a, b) => a.period.localeCompare(b.period)
    );
    return { yearOptions, yearsMap, activeYear, assessmentsInActiveYear };
  }, [studentAssessments, currentAssessment]);

  const directoryMeta = useMemo(() => {
    const monthsMap = new Map<string, { label: string; count: number }>();
    const monthsInYearMap = new Map<string, { label: string; count: number }>();
    const yearsCountMap = new Map<string, number>();

    const enriched = accessibleAssessments.map((a) => {
      const stu = studentById.get(a.studentId);
      const { year, monthCode, monthLabel } = parseAssessmentDateMeta(
        a.period,
        a.periodLabel
      );
      const prevAll = monthsMap.get(monthCode);
      monthsMap.set(monthCode, {
        label: monthLabel,
        count: (prevAll?.count || 0) + 1,
      });
      if (dirYear === 'ALL' || year === dirYear) {
        const prevY = monthsInYearMap.get(monthCode);
        monthsInYearMap.set(monthCode, {
          label: monthLabel,
          count: (prevY?.count || 0) + 1,
        });
      }
      yearsCountMap.set(year, (yearsCountMap.get(year) || 0) + 1);
      return {
        assessment: a,
        student: stu,
        year,
        monthCode,
        monthLabel,
      };
    });

    const monthOptions = Array.from(monthsInYearMap.entries())
      .map(([code, info]) => ({ code, label: info.label, count: info.count }))
      .sort((a, b) => a.code.localeCompare(b.code));

    const yearOptions = Array.from(yearsCountMap.entries())
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => b.year.localeCompare(a.year));

    return { enriched, monthOptions, yearOptions };
  }, [accessibleAssessments, studentById, dirYear]);

  const filteredDirectoryRows = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return directoryMeta.enriched
      .filter((row) => {
        const resolvedBranch = resolveAssessmentBranch(
          row.assessment,
          row.student,
          siteConfig
        );
        if (
          effectiveDirBranch !== 'ALL' &&
          resolvedBranch.branchId !== effectiveDirBranch
        ) {
          return false;
        }
        if (dirMonth !== 'ALL' && row.monthCode !== dirMonth) return false;
        if (dirYear !== 'ALL' && row.year !== dirYear) return false;
        if (dirCategory !== 'ALL') {
          if (dirCategory === 'TNI' || dirCategory === 'POLRI') {
            if (
              row.assessment.category !== 'KESAMAPTAAN' &&
              row.assessment.category !== 'PSIKOTES'
            ) {
              return false;
            }
            const resolvedProg = resolveTniOrPolri(row.student?.program);
            if (resolvedProg !== dirCategory) return false;
          } else if (row.assessment.category !== dirCategory) {
            return false;
          }
        }
        if (dirGender !== 'ALL' && row.assessment.gender !== dirGender)
          return false;
        if (q) {
          const nameMatch = row.assessment.studentName
            .toLowerCase()
            .includes(q);
          const nidMatch = (row.student?.nid || '').toLowerCase().includes(q);
          const nisMatch = (row.student?.nis || '').toLowerCase().includes(q);
          const periodMatch = row.assessment.periodLabel
            .toLowerCase()
            .includes(q);
          const branchMatch = resolvedBranch.branchName
            .toLowerCase()
            .includes(q);
          if (!nameMatch && !nidMatch && !nisMatch && !periodMatch && !branchMatch)
            return false;
        }
        return true;
      })
      .sort((a, b) => {
        const pCmp = b.assessment.period.localeCompare(a.assessment.period);
        if (pCmp !== 0) return pCmp;
        const catCmp = a.assessment.category.localeCompare(b.assessment.category);
        if (catCmp !== 0) return catCmp;
        if (effectiveDirBranch !== 'ALL') {
          const bDiff =
            (a.assessment.branchRanking ?? a.assessment.ranking) -
            (b.assessment.branchRanking ?? b.assessment.ranking);
          if (bDiff !== 0) return bDiff;
        }
        return a.assessment.ranking - b.assessment.ranking;
      });
  }, [
    directoryMeta.enriched,
    siteConfig,
    dirSearch,
    effectiveDirBranch,
    dirMonth,
    dirYear,
    dirCategory,
    dirGender,
  ]);

  const openFromDirectory = (
    studentId: string,
    period: string,
    target: 'top' | 'grafik',
    category = ''
  ) => {
    setPreferredPeriod(period);
    setPreferredCategory(category);
    setSelectedStudentId(studentId);
    setSelectedPeriod(period);
    setViewMode('detail');
    setLocalScrollTarget(target);
    setLocalScrollNonce((n) => n + 1);
  };

  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [digestCode, setDigestCode] = useState('--------');

  useEffect(() => {
    setNoteDraft(currentAssessment?.teacherNotes || '');
  }, [currentAssessment?.id, currentAssessment?.teacherNotes]);

  useEffect(() => {
    if (!selectedStudent) return;
    const raw = `${selectedStudent.id}|${selectedStudent.nis}|${studentAssessments
      .map((a) => `${a.period}:${a.totalNilai}`)
      .join(',')}`;
    void sha256Hex(raw).then((h) => setDigestCode(h.slice(0, 16).toUpperCase()));
  }, [selectedStudent, studentAssessments]);

  const sameCategoryUpToSelected = useMemo(() => {
    if (!currentAssessment) return studentAssessments;
    const isComp = isCompetencyCategory(currentAssessment.category);
    const isPsi = isPsikotesCategory(currentAssessment.category);
    return studentAssessments.filter((a) => {
      const sameGroup = isComp
        ? isCompetencyCategory(a.category)
        : isPsi
        ? isPsikotesCategory(a.category)
        : a.category === 'KESAMAPTAAN';
      return sameGroup && a.period <= currentAssessment.period;
    });
  }, [studentAssessments, currentAssessment]);

  const prevCategoryAssessment = useMemo(() => {
    if (sameCategoryUpToSelected.length < 2) return undefined;
    return sameCategoryUpToSelected[sameCategoryUpToSelected.length - 2];
  }, [sameCategoryUpToSelected]);

  const kesamaptaanSeries = useMemo(() => {
    if (
      currentAssessment &&
      (isCompetencyCategory(currentAssessment.category) ||
        isPsikotesCategory(currentAssessment.category))
    ) {
      return [];
    }
    const list =
      chartViewMode === 'monthly' && currentAssessment
        ? [currentAssessment]
        : sameCategoryUpToSelected
            .filter((a) => a.category === 'KESAMAPTAAN')
            .slice(-3);
    return list.map((a) => ({
      periode: a.periodLabel,
      'Total Nilai': Number(a.totalNilai.toFixed(2)),
      'Baterai A (Lari)': a.bateraiA ?? 0,
      'Baterai B': a.bateraiB ?? 0,
    }));
  }, [currentAssessment, chartViewMode, sameCategoryUpToSelected]);

  const psikotesHasComponents = useMemo(() => {
    if (!currentAssessment || !isPsikotesCategory(currentAssessment.category)) {
      return false;
    }
    const list =
      chartViewMode === 'monthly'
        ? [currentAssessment]
        : sameCategoryUpToSelected
            .filter((a) => isPsikotesCategory(a.category))
            .slice(-3);
    return list.some(
      (a) =>
        a.psikotesKecerdasan !== undefined ||
        a.psikotesKepribadian !== undefined ||
        a.psikotesKecermatan !== undefined
    );
  }, [currentAssessment, chartViewMode, sameCategoryUpToSelected]);

  const psikotesSeries = useMemo(() => {
    if (!currentAssessment || !isPsikotesCategory(currentAssessment.category)) {
      return [];
    }
    const list =
      chartViewMode === 'monthly'
        ? [currentAssessment]
        : sameCategoryUpToSelected
            .filter((a) => isPsikotesCategory(a.category))
            .slice(-3);
    return list.map((a) => ({
      periode: a.periodLabel,
      'Nilai Akhir': Number(a.totalNilai.toFixed(2)),
      Kecerdasan: a.psikotesKecerdasan ?? 0,
      Kepribadian: a.psikotesKepribadian ?? 0,
      Kecermatan: a.psikotesKecermatan ?? 0,
    }));
  }, [currentAssessment, chartViewMode, sameCategoryUpToSelected]);

  const competencySeries = useMemo(() => {
    if (!currentAssessment || !isCompetencyCategory(currentAssessment.category)) {
      return [];
    }
    const list =
      chartViewMode === 'monthly'
        ? [currentAssessment]
        : sameCategoryUpToSelected
            .filter((a) => isCompetencyCategory(a.category))
            .slice(-3);
    return list.map((a) => ({
      periode: a.periodLabel,
      'Hasil Akhir': Number((a.finalScore ?? a.totalNilai).toFixed(3)),
    }));
  }, [currentAssessment, chartViewMode, sameCategoryUpToSelected]);

  const monthlySingleBars = useMemo(() => {
    if (!currentAssessment) return [];
    if (isPsikotesCategory(currentAssessment.category)) {
      const hasComps =
        currentAssessment.psikotesKecerdasan !== undefined ||
        currentAssessment.psikotesKepribadian !== undefined ||
        currentAssessment.psikotesKecermatan !== undefined;
      if (!hasComps) {
        return [
          {
            item: 'Total Nilai Psikotes',
            nilai: Number(currentAssessment.totalNilai.toFixed(2)),
          },
        ];
      }
      return [
        { item: 'Kecerdasan', nilai: Number((currentAssessment.psikotesKecerdasan ?? 0).toFixed(2)) },
        { item: 'Kepribadian', nilai: Number((currentAssessment.psikotesKepribadian ?? 0).toFixed(2)) },
        { item: 'Kecermatan', nilai: Number((currentAssessment.psikotesKecermatan ?? 0).toFixed(2)) },
        { item: 'Nilai Akhir', nilai: Number(currentAssessment.totalNilai.toFixed(2)) },
      ];
    }
    if (isCompetencyCategory(currentAssessment.category)) {
      return [
        {
          item: 'Hasil Akhir',
          nilai: Number(
            (currentAssessment.finalScore ?? currentAssessment.totalNilai).toFixed(3)
          ),
        },
      ];
    }
    return [
      { item: 'Baterai A (Lari)', nilai: Number((currentAssessment.bateraiA ?? 0).toFixed(2)) },
      { item: 'Baterai B', nilai: Number((currentAssessment.bateraiB ?? 0).toFixed(2)) },
      { item: 'Total Nilai', nilai: Number(currentAssessment.totalNilai.toFixed(2)) },
    ];
  }, [currentAssessment]);

  const recentCategoryAssessments = useMemo(() => {
    if (chartViewMode === 'monthly' && currentAssessment) {
      return [currentAssessment];
    }
    return sameCategoryUpToSelected.slice(-3);
  }, [chartViewMode, currentAssessment, sameCategoryUpToSelected]);

  const scoreDeltaVsPrev = useMemo(() => {
    if (!currentAssessment || !prevCategoryAssessment) return null;
    const currScore = isCompetencyCategory(currentAssessment.category)
      ? currentAssessment.finalScore ?? currentAssessment.totalNilai
      : currentAssessment.totalNilai;
    const prevScore = isCompetencyCategory(prevCategoryAssessment.category)
      ? prevCategoryAssessment.finalScore ?? prevCategoryAssessment.totalNilai
      : prevCategoryAssessment.totalNilai;
    return {
      diff: Number((currScore - prevScore).toFixed(2)),
      prevLabel: prevCategoryAssessment.periodLabel,
    };
  }, [currentAssessment, prevCategoryAssessment]);

  const componentBars = useMemo(() => {
    if (!currentAssessment) return [];
    const comparePrev =
      chartViewMode === 'compare' ? prevCategoryAssessment : undefined;
    if (isPsikotesCategory(currentAssessment.category)) {
      const hasComps =
        currentAssessment.psikotesKecerdasan !== undefined ||
        currentAssessment.psikotesKepribadian !== undefined ||
        currentAssessment.psikotesKecermatan !== undefined ||
        (comparePrev &&
          (comparePrev.psikotesKecerdasan !== undefined ||
            comparePrev.psikotesKepribadian !== undefined ||
            comparePrev.psikotesKecermatan !== undefined));
      if (!hasComps) {
        return [
          {
            komponen: 'Total Nilai Psikotes',
            nilai: Number(currentAssessment.totalNilai.toFixed(2)),
            sebelumnya: comparePrev
              ? Number(comparePrev.totalNilai.toFixed(2))
              : undefined,
          },
        ];
      }
      return [
        {
          komponen: 'Kecerdasan',
          nilai: currentAssessment.psikotesKecerdasan ?? 0,
          sebelumnya: comparePrev ? comparePrev.psikotesKecerdasan ?? 0 : undefined,
        },
        {
          komponen: 'Kepribadian',
          nilai: currentAssessment.psikotesKepribadian ?? 0,
          sebelumnya: comparePrev ? comparePrev.psikotesKepribadian ?? 0 : undefined,
        },
        {
          komponen: 'Kecermatan',
          nilai: currentAssessment.psikotesKecermatan ?? 0,
          sebelumnya: comparePrev ? comparePrev.psikotesKecermatan ?? 0 : undefined,
        },
      ];
    }
    if (isCompetencyCategory(currentAssessment.category)) {
      if (isLearnerSide) {
        return [
          {
            komponen: 'Hasil Akhir',
            nilai: Number(
              (currentAssessment.finalScore ?? currentAssessment.totalNilai).toFixed(3)
            ),
            sebelumnya: comparePrev
              ? Number((comparePrev.finalScore ?? comparePrev.totalNilai).toFixed(3))
              : undefined,
          },
        ];
      }
      const getSkdTotalVal = (a: Assessment) =>
        a.skdTotal ?? (a.twk ?? 0) + (a.tiu ?? 0) + (a.tkp ?? 0);
      const hasSkdComps =
        (currentAssessment.twk ?? 0) > 0 ||
        (currentAssessment.tiu ?? 0) > 0 ||
        (currentAssessment.tkp ?? 0) > 0;
      return [
        ...(hasSkdComps
          ? [
              { komponen: 'TWK', nilai: currentAssessment.twk ?? 0, sebelumnya: comparePrev ? comparePrev.twk ?? 0 : undefined },
              { komponen: 'TIU', nilai: currentAssessment.tiu ?? 0, sebelumnya: comparePrev ? comparePrev.tiu ?? 0 : undefined },
              { komponen: 'TKP', nilai: currentAssessment.tkp ?? 0, sebelumnya: comparePrev ? comparePrev.tkp ?? 0 : undefined },
            ]
          : []),
        {
          komponen: 'Total SKD',
          nilai: getSkdTotalVal(currentAssessment),
          sebelumnya: comparePrev ? getSkdTotalVal(comparePrev) : undefined,
        },
        { komponen: 'Kebugaran', nilai: currentAssessment.kebugaran ?? 0, sebelumnya: comparePrev ? comparePrev.kebugaran ?? 0 : undefined },
        { komponen: 'Wawancara', nilai: currentAssessment.wawancara ?? 0, sebelumnya: comparePrev ? comparePrev.wawancara ?? 0 : undefined },
      ];
    }
    return [
      { komponen: 'Lari', nilai: currentAssessment.lari ?? 0, sebelumnya: comparePrev ? comparePrev.lari ?? 0 : undefined },
      {
        komponen: selectedStudent?.gender === 'PUTRI' ? 'Chinning' : 'Pull Up',
        nilai: currentAssessment.pullUpOrChinning ?? 0,
        sebelumnya: comparePrev ? comparePrev.pullUpOrChinning ?? 0 : undefined,
      },
      { komponen: 'Push Up', nilai: currentAssessment.pushUp ?? 0, sebelumnya: comparePrev ? comparePrev.pushUp ?? 0 : undefined },
      { komponen: 'Sit Up', nilai: currentAssessment.sitUp ?? 0, sebelumnya: comparePrev ? comparePrev.sitUp ?? 0 : undefined },
      { komponen: 'Shuttle Run', nilai: currentAssessment.shuttleRun ?? 0, sebelumnya: comparePrev ? comparePrev.shuttleRun ?? 0 : undefined },
    ];
  }, [currentAssessment, prevCategoryAssessment, chartViewMode, selectedStudent?.gender, isLearnerSide]);

  const handleDownloadPdf = async (
    scope: ReportExportScope,
    targetStudent: Student | undefined = selectedStudent,
    targetPeriod: string | undefined = currentAssessment?.period
  ) => {
    if (!targetStudent) return;
    const targetAssessments = assessments
      .filter((a) => a.studentId === targetStudent.id)
      .sort((a, b) => a.period.localeCompare(b.period));
    try {
      const { doc, fileName } = await generateStudentReportPdf(
        targetStudent,
        targetAssessments,
        targetPeriod,
        scope,
        roleView
      );
      doc.save(fileName);
      onStatusToast(
        scope === 'monthly'
          ? `Rapot PDF bulanan "${fileName}" berhasil diunduh.`
          : scope === 'all_months'
          ? `Rapot PDF semua bulan "${fileName}" berhasil diunduh.`
          : `Rapot PDF 3 bulan terakhir "${fileName}" berhasil diunduh.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal membuat file PDF.',
        'error'
      );
    }
  };

  const getStudentDistinctPeriods = (studentId: string) => {
    const map = new Map<string, { period: string; periodLabel: string; categories: string[] }>();
    assessments
      .filter((a) => a.studentId === studentId)
      .sort((a, b) => a.period.localeCompare(b.period))
      .forEach((a) => {
        const stu = studentById.get(a.studentId);
        const catLabel = getCategoryDisplayName(a.category, stu?.program);
        const existing = map.get(a.period);
        if (existing) {
          if (!existing.categories.includes(catLabel)) {
            existing.categories.push(catLabel);
          }
        } else {
          map.set(a.period, {
            period: a.period,
            periodLabel: a.periodLabel,
            categories: [catLabel],
          });
        }
      });
    return Array.from(map.values());
  };

  const openMultiMonthPdfModal = (targetStudent: Student | undefined = selectedStudent) => {
    if (!targetStudent) return;
    const distinct = getStudentDistinctPeriods(targetStudent.id);
    if (distinct.length === 0) {
      onStatusToast(`Belum ada nilai rapot untuk ${targetStudent.name}.`, 'error');
      return;
    }
    setMultiPdfStudent(targetStudent);
    setMultiPdfSelectedPeriods(distinct.map((d) => d.period));
    setMultiPdfMode('merged');
  };

  const handleDownloadAllMonthsMerged = async (
    targetStudent: Student | undefined = selectedStudent
  ) => {
    if (!targetStudent) return;
    const targetAssessments = assessments
      .filter((a) => a.studentId === targetStudent.id)
      .sort((a, b) => a.period.localeCompare(b.period));
    if (targetAssessments.length === 0) {
      onStatusToast(`Belum ada nilai rapot untuk ${targetStudent.name}.`, 'error');
      return;
    }
    const allPeriods = Array.from(new Set(targetAssessments.map((a) => a.period)));
    setDownloadingMultiPdf(true);
    try {
      const outputs = await generateStudentMultiMonthPdfs(
        targetStudent,
        targetAssessments,
        allPeriods,
        'merged',
        roleView
      );
      outputs.forEach((out) => out.doc.save(out.fileName));
      onStatusToast(
        `Rapot PDF semua bulan (${allPeriods.length} periode) berhasil diunduh dalam 1 file.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal membuat file PDF semua bulan.',
        'error'
      );
    } finally {
      setDownloadingMultiPdf(false);
    }
  };

  const handleConfirmMultiMonthDownload = async () => {
    if (!multiPdfStudent || multiPdfSelectedPeriods.length === 0) {
      onStatusToast('Pilih minimal 1 bulan periode untuk diunduh.', 'error');
      return;
    }
    const targetAssessments = assessments
      .filter((a) => a.studentId === multiPdfStudent.id)
      .sort((a, b) => a.period.localeCompare(b.period));
    setDownloadingMultiPdf(true);
    try {
      const outputs = await generateStudentMultiMonthPdfs(
        multiPdfStudent,
        targetAssessments,
        multiPdfSelectedPeriods,
        multiPdfMode,
        roleView
      );
      if (outputs.length === 1) {
        outputs[0].doc.save(outputs[0].fileName);
        onStatusToast(
          `Rapot PDF (${multiPdfSelectedPeriods.length} bulan digabung menjadi 1 file) berhasil diunduh.`,
          'success'
        );
      } else {
        for (let i = 0; i < outputs.length; i++) {
          outputs[i].doc.save(outputs[i].fileName);
          if (i < outputs.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 220));
          }
        }
        onStatusToast(
          `${outputs.length} file PDF rapot terpisah per bulan berhasil diunduh.`,
          'success'
        );
      }
      setMultiPdfStudent(null);
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal mengunduh PDF multi-bulan.',
        'error'
      );
    } finally {
      setDownloadingMultiPdf(false);
    }
  };

  const scrollToCharts = () => {
    const el = document.getElementById('rapot-charts-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSaveToDrive = () => {
    if (!selectedStudent) return;
    onRequestConfirm({
      open: true,
      title: 'Simpan Arsip Rapot ke Google Drive?',
      description: `Aplikasi akan membuat file PDF resmi untuk ${selectedStudent.name} dan mengunggahnya ke Google Drive Anda.`,
      confirmLabel: 'Unggah ke Drive',
      details: [
        `Siswa: ${selectedStudent.name} (${selectedStudent.nis})`,
        `Periode fokus: ${currentAssessment?.periodLabel || 'Lengkap'}`,
      ],
      onConfirm: async () => {
        try {
          const token = await getAccessToken();
          const { doc, fileName } = await generateStudentReportPdf(
            selectedStudent,
            studentAssessments,
            currentAssessment?.period,
            'all',
            roleView
          );
          const blob = doc.output('blob');
          const uploaded = await uploadPdfToDrive(token, blob, fileName);
          onStatusToast(
            `Rapot "${uploaded.name}" tersimpan di Google Drive.`,
            'success'
          );
        } catch (err) {
          onStatusToast(
            err instanceof Error
              ? err.message
              : 'Pastikan Anda masuk melalui Google Sign-In untuk mengunggah ke Google Drive.',
            'error'
          );
        }
      },
    });
  };

  const handleCreateGoogleDoc = () => {
    if (!selectedStudent || !currentAssessment) return;
    onRequestConfirm({
      open: true,
      title: 'Buat Dokumen Evaluasi di Google Docs?',
      description: `Aplikasi akan membuat Google Docs baru berisi ringkasan capaian dan catatan pembinaan untuk ${selectedStudent.name}.`,
      confirmLabel: 'Buat Google Docs',
      details: [
        `Judul Dokumen: Evaluasi Bintang Cendekia - ${selectedStudent.name}`,
        `Periode: ${currentAssessment.periodLabel}`,
      ],
      onConfirm: async () => {
        try {
          const token = await getAccessToken();
          const lines = [
            'LEMBAGA BIMBINGAN BELAJAR BINTANG CENDEKIA',
            `Laporan Evaluasi Peserta Didik — ${currentAssessment.periodLabel}`,
            `Nama: ${selectedStudent.name} | NIS: ${selectedStudent.nis} | Program: ${selectedStudent.program}`,
            `Peringkat Cabang: #${currentAssessment.branchRanking ?? currentAssessment.ranking} | Peringkat Keseluruhan: #${currentAssessment.ranking} | Total Nilai: ${currentAssessment.totalNilai}`,
            `Catatan Pembina: ${noteDraft || currentAssessment.teacherNotes || '-'}`,
            `ID Verifikasi SHA-256: ${digestCode}`,
          ];
          const res = await createEvaluationGoogleDoc(
            token,
            `Evaluasi Bintang Cendekia - ${selectedStudent.name} (${currentAssessment.periodLabel})`,
            lines
          );
          onStatusToast(
            `Google Docs berhasil dibuat (ID: ${res.documentId.slice(0, 10)}...).`,
            'success'
          );
        } catch (err) {
          onStatusToast(
            err instanceof Error
              ? err.message
              : 'Pastikan Anda masuk melalui Google Sign-In untuk membuat Google Docs.',
            'error'
          );
        }
      },
    });
  };

  const handleSaveNote = async () => {
    if (!currentAssessment) return;
    setSavingNote(true);
    try {
      await onSaveTeacherNote(currentAssessment.id, noteDraft);
      onStatusToast('Catatan pembinaan berhasil disimpan.', 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal menyimpan catatan.',
        'error'
      );
    } finally {
      setSavingNote(false);
    }
  };

  const handleSaveDetailNid = async () => {
    if (!selectedStudent || !onUpdateStudentNid) return;
    const clean = sanitizeNidInput(nidDraft);
    if (!clean) {
      onStatusToast(
        'NID tidak boleh kosong dan hanya boleh berisi huruf, angka, atau tanda hubung.',
        'error'
      );
      return;
    }
    setSavingNid(true);
    try {
      await onUpdateStudentNid(selectedStudent.id, clean);
      setNidDraft(clean);
      setEditingNid(false);
    } catch {
      // Error toast handled by parent
    } finally {
      setSavingNid(false);
    }
  };

  const handleSaveDirectoryRowNid = async (stu: Student) => {
    if (!onUpdateStudentNid) return;
    const raw = nidRowEdits[stu.id] ?? getStudentNid(stu);
    const clean = sanitizeNidInput(raw);
    if (!clean) {
      onStatusToast(
        'NID tidak boleh kosong dan hanya boleh berisi huruf, angka, atau tanda hubung.',
        'error'
      );
      return;
    }
    setSavingRowStudentId(stu.id);
    try {
      await onUpdateStudentNid(stu.id, clean);
      setNidRowEdits((prev) => {
        const next = { ...prev };
        delete next[stu.id];
        return next;
      });
    } catch {
      // Error toast handled by parent
    } finally {
      setSavingRowStudentId(null);
    }
  };

  const openEditAssessmentModal = (item: Assessment) => {
    setEditingAssessment(item);
    setEditPeriod(item.period);
    setEditPeriodLabel(item.periodLabel);
    setEditLari(String(item.lari ?? 0));
    setEditPullUp(String(item.pullUpOrChinning ?? 0));
    setEditPushUp(String(item.pushUp ?? 0));
    setEditSitUp(String(item.sitUp ?? 0));
    setEditShuttle(String(item.shuttleRun ?? 0));
    setEditBateraiBManual(
      item.bateraiB !== undefined ? String(item.bateraiB) : null
    );
    setEditTotalNilai(String(item.totalNilai ?? 0));
    setEditPsiKecerdasan(
      item.psikotesKecerdasan !== undefined ? String(item.psikotesKecerdasan) : ''
    );
    setEditPsiKepribadian(
      item.psikotesKepribadian !== undefined ? String(item.psikotesKepribadian) : ''
    );
    setEditPsiKecermatan(
      item.psikotesKecermatan !== undefined ? String(item.psikotesKecermatan) : ''
    );
    setEditTwk(String(item.twk ?? 0));
    setEditTiu(String(item.tiu ?? 0));
    setEditTkp(String(item.tkp ?? 0));
    setEditSkdTotal(
      String(
        item.skdTotal ?? (item.twk ?? 0) + (item.tiu ?? 0) + (item.tkp ?? 0)
      )
    );
    setEditKesehatan(item.kesehatan || 'MS');
    setEditPsikotes(item.psikotes || 'MS');
    setEditKebugaran(item.kebugaran !== undefined ? String(item.kebugaran) : '');
    setEditWawancara(String(item.wawancara ?? 0));
    setEditStatusKelulusan(item.statusKelulusan || 'P/L');
    setEditNotes(item.teacherNotes || '');
  };

  const handleConfirmDeleteAssessment = (item: Assessment) => {
    if (!onDeleteAssessment) return;
    onRequestConfirm({
      open: true,
      title: 'Hapus Data Rapot?',
      description: `Data rapot "${item.studentName}" pada periode ${item.periodLabel} (${item.category}) akan dihapus permanen dan peringkat otomatis dihitung ulang.`,
      confirmLabel: 'Hapus Rapot',
      tone: 'danger',
      details: [
        `Peserta: ${item.studentName}`,
        `Periode: ${item.periodLabel}`,
        `Kategori: ${item.category} · Total Nilai: ${item.totalNilai}`,
      ],
      onConfirm: async () => {
        await onDeleteAssessment(item.id);
      },
    });
  };

  const handleSubmitEditAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAssessment || !onSaveAssessment) return;
    const cleanPeriod = editPeriod.trim() || editingAssessment.period;
    const cleanPeriodLabel =
      editPeriodLabel.trim() || formatPeriodLabelId(cleanPeriod);

    setSavingEditAssessment(true);
    try {
      const stu = studentById.get(editingAssessment.studentId);
      const resolvedBranch = resolveAssessmentBranch(
        editingAssessment,
        stu,
        siteConfig
      );

      let updatedPayload: Omit<
        Assessment,
        'authorizedUids' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
      > = {
        ...editingAssessment,
        period: cleanPeriod,
        periodLabel: cleanPeriodLabel,
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        teacherNotes: editNotes.trim(),
      };

      if (editingAssessment.category === 'KESAMAPTAAN') {
        const lariVal = Number(editLari) || 0;
        const pullVal = Number(editPullUp) || 0;
        const pushVal = Number(editPushUp) || 0;
        const sitVal = Number(editSitUp) || 0;
        const shuttleVal = Number(editShuttle) || 0;
        const autoBatB = Number(
          ((pullVal + pushVal + sitVal + shuttleVal) / 4).toFixed(2)
        );
        const batB =
          editBateraiBManual !== null && editBateraiBManual !== ''
            ? Number(editBateraiBManual) || 0
            : autoBatB;
        const total = Number(((lariVal + batB) / 2).toFixed(3));
        updatedPayload = {
          ...updatedPayload,
          lari: lariVal,
          pullUpOrChinning: pullVal,
          pushUp: pushVal,
          sitUp: sitVal,
          shuttleRun: shuttleVal,
          bateraiA: lariVal,
          bateraiB: batB,
          totalNilai: total,
        };
      } else if (isPsikotesCategory(editingAssessment.category)) {
        const hasComps =
          editPsiKecerdasan.trim() !== '' ||
          editPsiKepribadian.trim() !== '' ||
          editPsiKecermatan.trim() !== '';
        const kec = editPsiKecerdasan.trim() !== '' ? Number(editPsiKecerdasan) || 0 : undefined;
        const kep = editPsiKepribadian.trim() !== '' ? Number(editPsiKepribadian) || 0 : undefined;
        const kecm = editPsiKecermatan.trim() !== '' ? Number(editPsiKecermatan) || 0 : undefined;
        const comps = [kec, kep, kecm].filter((v): v is number => v !== undefined);
        const total =
          editTotalNilai.trim() !== ''
            ? Number(editTotalNilai) || 0
            : comps.length > 0
            ? Number((comps.reduce((s, x) => s + x, 0) / comps.length).toFixed(2))
            : 0;
        updatedPayload = {
          ...updatedPayload,
          totalNilai: total,
          psikotesKecerdasan: hasComps ? kec : undefined,
          psikotesKepribadian: hasComps ? kep : undefined,
          psikotesKecermatan: hasComps ? kecm : undefined,
          psikotes: editPsikotes.trim() || 'MS',
          statusKelulusan:
            editPsikotes.trim().toUpperCase() === 'MS'
              ? 'MS'
              : editPsikotes.trim().toUpperCase() === 'TMS'
              ? 'TL'
              : 'PROSES',
        };
      } else {
        const twk = Math.max(0, Number(editTwk) || 0);
        const tiu = Math.max(0, Number(editTiu) || 0);
        const tkp = Math.max(0, Number(editTkp) || 0);
        const compSum = twk + tiu + tkp;
        const skdTotal = compSum > 0 ? compSum : Number(editSkdTotal) || 0;
        const kebTrim = editKebugaran.trim();
        const kebugaran =
          kebTrim !== '' && !Number.isNaN(Number(kebTrim))
            ? Number(kebTrim)
            : undefined;
        const wawancara = Number(editWawancara) || 0;
        const skdWeighted = ((skdTotal * 100) / 550) * 0.6;
        const total = Number(
          (skdWeighted + (kebugaran ?? 0) * 0.15 + wawancara * 0.15).toFixed(3)
        );
        updatedPayload = {
          ...updatedPayload,
          twk,
          tiu,
          tkp,
          skdTotal,
          kesehatan: editKesehatan.trim() || 'MS',
          psikotes: editPsikotes.trim() || 'MS',
          kebugaran,
          wawancara,
          finalScore: total,
          totalNilai: total,
          statusKelulusan: editStatusKelulusan,
        };
      }

      await onSaveAssessment(updatedPayload);
      setEditingAssessment(null);
      onStatusToast(
        `Nilai rapot ${editingAssessment.studentName} (${cleanPeriodLabel}) berhasil diperbarui.`,
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui nilai rapot.',
        'error'
      );
    } finally {
      setSavingEditAssessment(false);
    }
  };

  const editAssessmentModalEl =
    editingAssessment && canManageRapotScores && onSaveAssessment ? (
      <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
        <form
          onSubmit={handleSubmitEditAssessment}
          className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden my-auto"
        >
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Edit Nilai Rapot — {editingAssessment.studentName}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Kategori: {editingAssessment.category} · Peringkat dihitung ulang otomatis setelah disimpan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingAssessment(null)}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              aria-label="Tutup modal edit rapot"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Bulan Periode (Kalender)
                </label>
                <input
                  type="month"
                  value={/^\d{4}-\d{2}$/.test(editPeriod) ? editPeriod : ''}
                  onChange={(e) => {
                    const code = e.target.value;
                    if (code) {
                      setEditPeriod(code);
                      setEditPeriodLabel(formatPeriodLabelId(code));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Label Periode Rapot
                </label>
                <input
                  type="text"
                  required
                  value={editPeriodLabel}
                  onChange={(e) => setEditPeriodLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {editingAssessment.category === 'KESAMAPTAAN' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Lari (Baterai A)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={editLari}
                      onChange={(e) => setEditLari(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {editingAssessment.gender === 'PUTRI' ? 'Chinning' : 'Pull Up'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={editPullUp}
                      onChange={(e) => {
                        setEditPullUp(e.target.value);
                        setEditBateraiBManual(null);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Push Up
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={editPushUp}
                      onChange={(e) => {
                        setEditPushUp(e.target.value);
                        setEditBateraiBManual(null);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Sit Up
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={editSitUp}
                      onChange={(e) => {
                        setEditSitUp(e.target.value);
                        setEditBateraiBManual(null);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Shuttle Run
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={editShuttle}
                      onChange={(e) => {
                        setEditShuttle(e.target.value);
                        setEditBateraiBManual(null);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Baterai B (Opsional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={
                        editBateraiBManual !== null
                          ? editBateraiBManual
                          : String(
                              Number(
                                (
                                  ((Number(editPullUp) || 0) +
                                    (Number(editPushUp) || 0) +
                                    (Number(editSitUp) || 0) +
                                    (Number(editShuttle) || 0)) /
                                  4
                                ).toFixed(2)
                              )
                            )
                      }
                      onChange={(e) => setEditBateraiBManual(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>
            ) : isPsikotesCategory(editingAssessment.category) ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Total Nilai Psikotes
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editTotalNilai}
                    onChange={(e) => setEditTotalNilai(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Keterangan (MS / TMS / PROSES)
                  </label>
                  <input
                    type="text"
                    value={editPsikotes}
                    onChange={(e) => setEditPsikotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Kecerdasan (Opsional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editPsiKecerdasan}
                    onChange={(e) => setEditPsiKecerdasan(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Kepribadian (Opsional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editPsiKepribadian}
                    onChange={(e) => setEditPsiKepribadian(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Kecermatan (Opsional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editPsiKecermatan}
                    onChange={(e) => setEditPsiKecermatan(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    TWK
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={150}
                    value={editTwk}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditTwk(val);
                      setEditSkdTotal(
                        String((Number(val) || 0) + (Number(editTiu) || 0) + (Number(editTkp) || 0))
                      );
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    TIU
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={175}
                    value={editTiu}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditTiu(val);
                      setEditSkdTotal(
                        String((Number(editTwk) || 0) + (Number(val) || 0) + (Number(editTkp) || 0))
                      );
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    TKP
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={225}
                    value={editTkp}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditTkp(val);
                      setEditSkdTotal(
                        String((Number(editTwk) || 0) + (Number(editTiu) || 0) + (Number(val) || 0))
                      );
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Total SKD (Otomatis)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editSkdTotal}
                    onChange={(e) => {
                      setEditTwk('0');
                      setEditTiu('0');
                      setEditTkp('0');
                      setEditSkdTotal(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Kebugaran
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editKebugaran}
                    placeholder="Kosong (Menunggu Kesamaptaan)"
                    onChange={(e) => setEditKebugaran(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Wawancara
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editWawancara}
                    onChange={(e) => setEditWawancara(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Kesehatan
                  </label>
                  <input
                    type="text"
                    value={editKesehatan}
                    onChange={(e) => setEditKesehatan(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Psikotes
                  </label>
                  <input
                    type="text"
                    value={editPsikotes}
                    onChange={(e) => setEditPsikotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Status Kelulusan
                  </label>
                  <select
                    value={editStatusKelulusan}
                    onChange={(e) =>
                      setEditStatusKelulusan(e.target.value as GraduationStatus)
                    }
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="P/L">P/L (Lulus)</option>
                    <option value="MS">MS (Memenuhi Syarat)</option>
                    <option value="PROSES">PROSES</option>
                    <option value="TL">TL (Tidak Lulus)</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Catatan Pembinaan / Evaluasi
              </label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingAssessment(null)}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingEditAssessment}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F4C81] hover:bg-[#0c3d68] rounded-lg disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{savingEditAssessment ? 'Menyimpan...' : 'Simpan Perubahan Rapot'}</span>
            </button>
          </div>
        </form>
      </div>
    ) : null;

  const biodataModalEl = onUpdateStudentBiodata ? (
    <StudentBiodataModal
      open={Boolean(editingBiodataStudent)}
      student={editingBiodataStudent}
      pii={editingBiodataStudent ? piiMap[editingBiodataStudent.id] : undefined}
      siteConfig={siteConfig}
      lockedBranchId={lockedBranchId}
      onClose={() => setEditingBiodataStudent(null)}
      onSave={onUpdateStudentBiodata}
    />
  ) : null;

  const multiPdfOptions = useMemo(() => {
    if (!multiPdfStudent) return [];
    return getStudentDistinctPeriods(multiPdfStudent.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiPdfStudent, assessments]);

  const multiMonthPdfModalEl = multiPdfStudent ? (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden my-auto shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              Unduh Rapot PDF — Pilih Bulan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {multiPdfStudent.name} · NID {getStudentNid(multiPdfStudent)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMultiPdfStudent(null)}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
            aria-label="Tutup pilihan bulan PDF"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Output format choice: Jadikan 1 PDF vs Dipisah */}
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Mode Pengunduhan File PDF
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMultiPdfMode('merged')}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors ${
                  multiPdfMode === 'merged'
                    ? 'bg-sky-50 dark:bg-sky-950/50 border-[#0F4C81] dark:border-sky-500 text-[#0F4C81] dark:text-sky-200'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Layers className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold">Jadikan 1 PDF</p>
                  <p className="text-[11px] opacity-80 mt-0.5">
                    Semua bulan terpilih digabung berurutan ke dalam 1 file PDF A4.
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMultiPdfMode('separate')}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors ${
                  multiPdfMode === 'separate'
                    ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-700 dark:border-teal-500 text-teal-800 dark:text-teal-200'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Files className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold">Dipisah per Bulan</p>
                  <p className="text-[11px] opacity-80 mt-0.5">
                    Setiap bulan terpilih diunduh sebagai file PDF A4 tersendiri.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Month selection checklist */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Pilih Bulan yang Diunduh ({multiPdfSelectedPeriods.length} / {multiPdfOptions.length})
              </p>
              <div className="flex items-center gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setMultiPdfSelectedPeriods(multiPdfOptions.map((o) => o.period))
                  }
                  className="font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setMultiPdfSelectedPeriods([])}
                  className="text-slate-500 dark:text-slate-400 hover:underline"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl max-h-60 overflow-y-auto custom-scrollbar">
              {multiPdfOptions.map((opt) => {
                const checked = multiPdfSelectedPeriods.includes(opt.period);
                return (
                  <button
                    key={opt.period}
                    type="button"
                    onClick={() =>
                      setMultiPdfSelectedPeriods((prev) =>
                        prev.includes(opt.period)
                          ? prev.filter((p) => p !== opt.period)
                          : [...prev, opt.period]
                      )
                    }
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                      checked
                        ? 'bg-sky-50/70 dark:bg-sky-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.periodLabel}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {opt.categories.join(' · ')}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {opt.period}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setMultiPdfStudent(null)}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={downloadingMultiPdf || multiPdfSelectedPeriods.length === 0}
            onClick={() => void handleConfirmMultiMonthDownload()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0c3d68] rounded-lg disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloadingMultiPdf
                ? 'Menyiapkan PDF...'
                : multiPdfMode === 'merged'
                ? `Unduh 1 PDF (${multiPdfSelectedPeriods.length} Bulan)`
                : `Unduh ${multiPdfSelectedPeriods.length} File PDF Terpisah`}
            </span>
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (!selectedStudent) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {canEditNotes
            ? 'Belum ada data siswa aktif di workspace saat ini.'
            : 'Belum ada data siswa yang terhubung dengan akun ini. Hubungi Admin Bintang Cendekia untuk penautan NIS siswa.'}
        </p>
        {canEditNotes && onImportNovember2026Roster && hasMissingRoster2026 && (
          <button
            type="button"
            disabled={importingNov2026}
            onClick={() => void handleRunNov2026Import()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F4C81] hover:bg-[#0c3d68] rounded-lg transition-colors disabled:opacity-50"
          >
            <Users className="w-4 h-4" />
            <span>
              {importingNov2026
                ? 'Mengimpor Nilai & Biodata...'
                : `Impor ${missingRosterPlan.missingAssessments} Nilai & ${missingRosterPlan.missingStudents} Peserta (Sep–Des 2026)`}
            </span>
          </button>
        )}
      </div>
    );
  }

  if (viewMode === 'directory') {
    const hasActiveFilters =
      dirSearch.trim() !== '' ||
      (!lockedBranchId && dirBranch !== 'ALL') ||
      dirMonth !== 'ALL' ||
      dirYear !== 'ALL' ||
      dirCategory !== 'ALL' ||
      dirGender !== 'ALL';

    const filteredManageStudents = accessibleStudents
      .filter((s) => {
        if (
          effectiveDirBranch !== 'ALL' &&
          resolveStudentBranch(s, siteConfig).branchId !== effectiveDirBranch
        ) {
          return false;
        }
        if (dirGender !== 'ALL' && s.gender !== dirGender) return false;
        const q = dirSearch.trim().toLowerCase();
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          (s.nid || '').toLowerCase().includes(q) ||
          (s.nis || '').toLowerCase().includes(q) ||
          s.program.toLowerCase().includes(q) ||
          resolveStudentBranch(s, siteConfig).branchName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ao = a.registrationOrder ?? 999999;
        const bo = b.registrationOrder ?? 999999;
        if (ao !== bo) return ao - bo;
        return a.name.localeCompare(b.name);
      });

    return (
      <div id="rapot-directory-top" className="space-y-6 scroll-mt-4">
        {biodataModalEl}
        {editAssessmentModalEl}
        {multiMonthPdfModalEl}
        {/* Directory Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-teal-700 dark:text-teal-400 font-medium mb-1">
              <Lock className="w-3.5 h-3.5" />
              <span>Daftar Peserta (Edit Biodata &amp; NID khusus Team IT / Admin)</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Tabel Rapot &amp; Grafik Semua Peserta
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Pilih peserta didik berdasarkan bulan, tahun, dan kategori untuk
              melihat rapot digital, memperbarui biodata, atau melihat grafik nilai.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canEditNotes &&
              onImportNovember2026Roster &&
              hasMissingRoster2026 && (
                <button
                  type="button"
                  disabled={importingNov2026}
                  onClick={() => void handleRunNov2026Import()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-teal-700 hover:bg-teal-800 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    {importingNov2026
                      ? 'Mengimpor...'
                      : missingRosterPlan.missingStudents > 0
                      ? `Impor ${missingRosterPlan.missingStudents} Peserta & ${missingRosterPlan.missingAssessments} Nilai (Sep–Des 2026)`
                      : `Impor ${missingRosterPlan.missingAssessments} Nilai Sep–Des 2026`}
                  </span>
                </button>
              )}

            {canEditBiodata && (onUpdateStudentNid || onUpdateStudentBiodata) && (
              <button
                type="button"
                onClick={() => setShowNidManager((prev) => !prev)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showNidManager
                    ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-[#0F4C81] dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-800'
                }`}
              >
                <UserCog className="w-3.5 h-3.5" />
                <span>
                  {showNidManager
                    ? 'Tutup Kelola Biodata & NID'
                    : `Kelola Biodata & NID (${accessibleStudents.length})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Collapsible NID & Biodata Manager for All Active Students (Putra & Putri Separated) */}
        {showNidManager && canEditBiodata && (onUpdateStudentNid || onUpdateStudentBiodata) && (
          <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/60 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Kelola Biodata &amp; NID Siswa Aktif (Putra &amp; Putri Terpisah)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Edit NID secara cepat atau klik <strong>Biodata</strong> untuk melengkapi program, cabang, wali, nomor HP, alamat, dan target akademi tiap peserta.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                Total: {filteredManageStudents.length} siswa
              </span>
            </div>

            <div className="space-y-4">
              {(['PUTRA', 'PUTRI'] as const)
                .filter((g) => dirGender === 'ALL' || dirGender === g)
                .map((g) => {
                  const list = filteredManageStudents.filter((s) => s.gender === g);
                  const isPutra = g === 'PUTRA';
                  return (
                    <div
                      key={`nid-mgr-${g}`}
                      className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
                    >
                      <div
                        className={`px-4 py-2 text-xs font-bold flex items-center justify-between ${
                          isPutra
                            ? 'bg-sky-50/70 dark:bg-sky-950/30 text-[#0F4C81] dark:text-sky-300'
                            : 'bg-teal-50/70 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300'
                        }`}
                      >
                        <span>SISWA {g} ({list.length})</span>
                      </div>
                      <div className="overflow-x-auto max-h-72 custom-scrollbar">
                        <table className="w-full text-left text-xs border-collapse min-w-[680px]">
                          <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="py-2 px-3 w-12">Urutan</th>
                              <th className="py-2 px-3">Nama Siswa</th>
                              <th className="py-2 px-3">Program</th>
                              <th className="py-2 px-3">Bulan / Tahun Daftar</th>
                              <th className="py-2 px-3">NID (Dapat Diedit)</th>
                              <th className="py-2 px-3 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {list.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="py-6 text-center text-slate-400">
                                  Tidak ada siswa {g} yang cocok.
                                </td>
                              </tr>
                            ) : (
                              list.map((stu, idx) => {
                                const currentNid = getStudentNid(stu);
                                const draftVal = nidRowEdits[stu.id] ?? currentNid;
                                const isDirty = draftVal !== currentNid;
                                const regDate = stu.registeredAtIso
                                  ? parseRegistrationDate(stu.registeredAtIso)
                                  : null;
                                return (
                                  <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                    <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                                      #{stu.registrationOrder ?? idx + 1}
                                    </td>
                                    <td className="py-2 px-3">
                                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                                        {stu.name}
                                      </p>
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        {resolveStudentBranch(stu, siteConfig).branchName}
                                      </p>
                                    </td>
                                    <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                      {stu.program}
                                    </td>
                                    <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                                      {regDate
                                        ? regDate.toLocaleDateString('id-ID', {
                                            month: 'short',
                                            year: 'numeric',
                                          })
                                        : stu.batch}
                                    </td>
                                    <td className="py-2 px-3">
                                      <input
                                        type="text"
                                        value={draftVal}
                                        maxLength={40}
                                        onChange={(e) =>
                                          setNidRowEdits((prev) => ({
                                            ...prev,
                                            [stu.id]: e.target.value,
                                          }))
                                        }
                                        className="w-40 px-2.5 py-1 text-xs font-mono font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-[#0F4C81] dark:text-sky-300"
                                      />
                                    </td>
                                    <td className="py-2 px-3 text-right whitespace-nowrap space-x-1.5">
                                      {onUpdateStudentBiodata && (
                                        <button
                                          type="button"
                                          onClick={() => setEditingBiodataStudent(stu)}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 rounded hover:bg-sky-100 dark:hover:bg-sky-900/60"
                                        >
                                          <UserCog className="w-3 h-3" />
                                          <span>Biodata</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={!isDirty || savingRowStudentId === stu.id}
                                        onClick={() => void handleSaveDirectoryRowNid(stu)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#0F4C81] text-white rounded hover:bg-[#0c3d68] disabled:opacity-40"
                                      >
                                        <Save className="w-3 h-3" />
                                        <span>
                                          {savingRowStudentId === stu.id ? '...' : 'Simpan'}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedStudentId(stu.id);
                                          setViewMode('detail');
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-200/70"
                                      >
                                        <Eye className="w-3 h-3" />
                                        <span>Rapot</span>
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Pemisahan Penilaian & Rapot per Cabang Bimbel */}
        {!isLearnerSide && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Building2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                <span>
                  {lockedBranchId
                    ? 'Cakupan Cabang Admin Terkunci'
                    : 'Pemisahan Penilaian & Rapot per Cabang Bimbel'}
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Aktif:{' '}
                <strong className="text-[#0F4C81] dark:text-sky-300">
                  {activeBranchLabel}
                </strong>
              </span>
            </div>
            {lockedBranchId ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg bg-[#0F4C81] text-white">
                  {activeBranchLabel} ({accessibleAssessments.length})
                </span>
                <span>
                  Menampilkan khusus peserta yang terdaftar pada cabang ini beserta akses unduh rapot PDF resmi.
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDirBranch('ALL')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    effectiveDirBranch === 'ALL'
                      ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>Semua Cabang</span>
                  <span className="font-mono opacity-85">
                    ({accessibleAssessments.length})
                  </span>
                </button>
                {branchOptions.map((branch) => {
                  const count = branchCounts.get(branch.id) || 0;
                  const isSelected = effectiveDirBranch === branch.id;
                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => setDirBranch(branch.id)}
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
        )}

        {/* Filters Bar: Search, Bulan, Tahun, Kategori, Gender */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            <div className="relative sm:col-span-2 lg:col-span-3 xl:col-span-1">
              <label htmlFor="dir-search" className="sr-only">
                Cari peserta didik
              </label>
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="dir-search"
                type="text"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Cari nama / NID / NIS..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              />
            </div>

            <div>
              <label htmlFor="dir-year" className="sr-only">
                Filter Tahun
              </label>
              <select
                id="dir-year"
                value={dirYear}
                onChange={(e) => {
                  setDirYear(e.target.value);
                  setDirMonth('ALL');
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              >
                <option value="ALL">Semua Tahun</option>
                {directoryMeta.yearOptions.map((y) => (
                  <option key={y.year} value={y.year}>
                    Tahun: {y.year} ({y.count})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="dir-month" className="sr-only">
                Filter Bulan
              </label>
              <select
                id="dir-month"
                value={dirMonth}
                onChange={(e) => setDirMonth(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              >
                <option value="ALL">Semua Bulan</option>
                {directoryMeta.monthOptions.map((m) => (
                  <option key={m.code} value={m.code}>
                    Bulan: {m.label} ({m.count})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="dir-category" className="sr-only">
                Filter Kategori
              </label>
              <select
                id="dir-category"
                value={dirCategory}
                onChange={(e) => setDirCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="KESAMAPTAAN">Kesamaptaan (TNI &amp; POLRI)</option>
                <option value="PSIKOTES">Psikotes (TNI &amp; POLRI)</option>
                <option value="TNI">TNI (Kesamaptaan &amp; Psikotes)</option>
                <option value="POLRI">POLRI (Kesamaptaan &amp; Psikotes)</option>
                <option value="KEDINASAN">Seleksi Kedinasan</option>
                <option value="CPNS">Seleksi CPNS</option>
                <option value="PPPK">Seleksi PPPK</option>
                <option value="BUMN">Seleksi BUMN</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              {(['ALL', 'PUTRA', 'PUTRI'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setDirGender(g)}
                  className={`flex-1 px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    dirGender === g
                      ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {g === 'ALL' ? 'Semua' : g}
                </button>
              ))}
            </div>
          </div>

          {/* Quick-Select Tahun & Bulan Nilai yang Sudah Diinput */}
          {(directoryMeta.yearOptions.length > 0 ||
            directoryMeta.monthOptions.length > 0) && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Tahun Terinput:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDirYear('ALL');
                    setDirMonth('ALL');
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    dirYear === 'ALL'
                      ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  Semua
                </button>
                {directoryMeta.yearOptions.map((y) => (
                  <button
                    key={y.year}
                    type="button"
                    onClick={() => {
                      setDirYear(y.year);
                      setDirMonth('ALL');
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      dirYear === y.year
                        ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {y.year} ({y.count})
                  </button>
                ))}
              </div>

              {directoryMeta.monthOptions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-0.5">
                    Bulan Terinput:
                  </span>
                  <button
                    type="button"
                    onClick={() => setDirMonth('ALL')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      dirMonth === 'ALL'
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    Semua Bulan
                  </button>
                  {directoryMeta.monthOptions.map((m) => (
                    <button
                      key={m.code}
                      type="button"
                      onClick={() => setDirMonth(m.code)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        dirMonth === m.code
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {m.label} ({m.count})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Menampilkan{' '}
              <strong className="text-slate-800 dark:text-slate-200 font-mono tabular-nums">
                {filteredDirectoryRows.length}
              </strong>{' '}
              laporan nilai peserta
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setDirSearch('');
                  if (!lockedBranchId) setDirBranch('ALL');
                  setDirMonth('ALL');
                  setDirYear('ALL');
                  setDirCategory('ALL');
                  setDirGender('ALL');
                }}
                className="inline-flex items-center gap-1.5 text-[#0F4C81] dark:text-sky-400 font-medium hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>
        </div>

        {/* Read-Only Participants Tables (Putra & Putri Terpisah) */}
        <div className="space-y-5">
          {(['PUTRA', 'PUTRI'] as const)
            .filter((g) => dirGender === 'ALL' || dirGender === g)
            .map((g) => {
              const genderRows = filteredDirectoryRows.filter(
                (r) => r.assessment.gender === g
              );
              const isPutra = g === 'PUTRA';
              return (
                <div
                  key={g}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                >
                  <div
                    className={`px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 ${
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
                        Peserta {isPutra ? 'Putra' : 'Putri'}
                      </span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {genderRows.length} laporan
                    </span>
                  </div>

                  <div className="overflow-x-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse min-w-[820px]">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          <th className="py-3.5 pl-5 pr-2 w-12">No</th>
                          <th className="py-3.5 px-3">Peserta Didik</th>
                          <th className="py-3.5 px-3">Bulan &amp; Tahun</th>
                          <th className="py-3.5 px-3">Kategori</th>
                          <th className="py-3.5 px-3 text-right">Peringkat</th>
                          <th className="py-3.5 px-3 text-right">Total Nilai</th>
                          <th className="py-3.5 px-3">Status / Ringkasan</th>
                          <th className="py-3.5 pl-3 pr-5 text-right">
                            {canManageRapotScores ? 'Aksi (Kelola & PDF)' : 'Aksi (Lihat & Unduh PDF)'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm text-slate-800 dark:text-slate-200">
                        {genderRows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={8}
                              className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                            >
                              Tidak ada data peserta {isPutra ? 'Putra' : 'Putri'}{' '}
                              yang sesuai dengan filter bulan, tahun, atau kategori
                              terpilih.
                            </td>
                          </tr>
                        ) : (
                          genderRows.map((row, idx) => {
                            const item = row.assessment;
                            return (
                              <tr
                                key={item.id}
                                className="hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors"
                              >
                                <td className="py-3.5 pl-5 pr-2 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                                  {idx + 1}
                                </td>
                                <td className="py-3.5 px-3">
                                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                                    {item.studentName}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    <span className="font-mono font-semibold text-[#0F4C81] dark:text-sky-400">
                                      NID {getStudentNid(row.student)}
                                    </span>
                                    {row.student?.nis &&
                                    row.student.nis !== getStudentNid(row.student)
                                      ? ` · NIS ${row.student.nis}`
                                      : ''}{' '}
                                    · {item.gender} ·{' '}
                                    {row.student?.program || item.category} ·{' '}
                                    {
                                      resolveAssessmentBranch(
                                        item,
                                        row.student,
                                        siteConfig
                                      ).branchName
                                    }
                                  </p>
                                </td>
                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <p className="font-medium text-slate-800 dark:text-slate-200">
                                    {row.monthLabel}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                    Tahun {row.year}
                                  </p>
                                </td>
                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <span className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                                    {getCategoryDisplayName(
                                      item.category,
                                      row.student?.program
                                    )}
                                  </span>
                                </td>
                                <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  {(() => {
                                    const rStats = rankLookup?.get(item.id);
                                    const cRank =
                                      item.branchRanking ??
                                      rStats?.branchRank ??
                                      item.ranking;
                                    return (
                                      <>
                                        <div className="text-xs font-bold text-[#0F4C81] dark:text-sky-400">
                                          Cabang #{cRank}
                                          {rStats ? ` / ${rStats.branchTotal}` : ''}
                                        </div>
                                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                          Semua #{item.ranking}
                                          {!lockedBranchId && rStats
                                            ? ` / ${rStats.overallTotal}`
                                            : ''}
                                        </div>
                                      </>
                                    );
                                  })()}
                                </td>
                                <td className="py-3.5 px-3 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                                  {item.totalNilai
                                    .toFixed(3)
                                    .replace(/\.?0+$/, '')}
                                </td>
                                <td className="py-3.5 px-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  {isPsikotesCategory(item.category)
                                    ? item.psikotesKecerdasan !== undefined ||
                                      item.psikotesKepribadian !== undefined ||
                                      item.psikotesKecermatan !== undefined
                                      ? `Kec ${item.psikotesKecerdasan ?? '-'} · Kep ${
                                          item.psikotesKepribadian ?? '-'
                                        } · Kecm ${
                                          item.psikotesKecermatan ?? '-'
                                        } · ${item.psikotes || item.statusKelulusan || '-'}`
                                      : `Total Psikotes · ${
                                          item.psikotes || item.statusKelulusan || '-'
                                        }`
                                    : isCompetencyCategory(item.category)
                                    ? isLearnerSide
                                      ? `Hasil Akhir · Status ${
                                          item.statusKelulusan || '-'
                                        }`
                                      : `${
                                          (item.twk ?? 0) > 0 ||
                                          (item.tiu ?? 0) > 0 ||
                                          (item.tkp ?? 0) > 0
                                            ? `TWK ${item.twk ?? 0} · TIU ${
                                                item.tiu ?? 0
                                              } · TKP ${item.tkp ?? 0} · `
                                            : ''
                                        }SKD ${item.skdTotal ?? '-'} · Keb ${
                                          item.kebugaran?.toFixed(1) ?? '-'
                                        } · ${item.statusKelulusan || '-'}`
                                    : `Bat A: ${item.bateraiA ?? '-'} · Bat B: ${
                                        item.bateraiB?.toFixed(2) ?? '-'
                                      }`}
                                </td>
                                <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openFromDirectory(
                                          item.studentId,
                                          item.period,
                                          'top',
                                          item.category
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors whitespace-nowrap"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Lihat Rapot</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openFromDirectory(
                                          item.studentId,
                                          item.period,
                                          'grafik',
                                          item.category
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded-lg transition-colors whitespace-nowrap"
                                    >
                                      <BarChart2 className="w-3.5 h-3.5" />
                                      <span>Lihat Grafik</span>
                                    </button>
                                    {canEditBiodata && onUpdateStudentBiodata && row.student && (
                                      <button
                                        type="button"
                                        onClick={() => setEditingBiodataStudent(row.student!)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                                        title={`Edit biodata ${item.studentName}`}
                                      >
                                        <UserCog className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
                                        <span>Biodata</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDownloadPdf(
                                          'monthly',
                                          row.student,
                                          item.period
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#0F4C81] hover:bg-[#0c3d68] rounded-lg transition-colors whitespace-nowrap"
                                      title={`Unduh PDF A4 ${item.periodLabel}`}
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>PDF A4</span>
                                    </button>
                                    {row.student && (
                                      <button
                                        type="button"
                                        onClick={() => openMultiMonthPdfModal(row.student)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-indigo-800 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-lg transition-colors whitespace-nowrap"
                                        title="Pilih bulan / unduh semua bulan (jadikan 1 atau dipisah)"
                                      >
                                        <Layers className="w-3.5 h-3.5" />
                                        <span>Multi Bulan</span>
                                      </button>
                                    )}
                                    {canManageRapotScores && onSaveAssessment && (
                                      <button
                                        type="button"
                                        onClick={() => openEditAssessmentModal(item)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-lg transition-colors whitespace-nowrap"
                                        title={`Edit rapot ${item.studentName}`}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                        <span>Edit</span>
                                      </button>
                                    )}
                                    {canDeleteGrades && onDeleteAssessment && (
                                      <button
                                        type="button"
                                        onClick={() => handleConfirmDeleteAssessment(item)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-lg transition-colors whitespace-nowrap"
                                        title={`Hapus rapot ${item.studentName}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Hapus</span>
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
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
  }

  const pii = piiMap[selectedStudent.id];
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
    <div id="rapot-detail-top" className="space-y-6 scroll-mt-4">
      {biodataModalEl}
      {editAssessmentModalEl}
      {multiMonthPdfModalEl}
      {/* Top Toolbar (Two-row layout prevents landscape selector/button overlap) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        {/* Row 1: Back to All Participants Table + Graph Jump + Student & Period Selectors */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setViewMode('directory');
                setTimeout(() => {
                  document
                    .getElementById('rapot-directory-top')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 40);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <button
              type="button"
              onClick={scrollToCharts}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 text-xs sm:text-sm font-medium rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors whitespace-nowrap shrink-0"
            >
              <BarChart2 className="w-4 h-4" />
              <span>Lihat Grafik</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-0">
            <div className="min-w-0">
              <label
                htmlFor="rapot-student-select"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Peserta Didik
              </label>
              <select
                id="rapot-student-select"
                value={selectedStudentId}
                onChange={(e) => {
                  setPreferredPeriod('');
                  setSelectedStudentId(e.target.value);
                }}
                disabled={isLearnerSide && accessibleStudents.length <= 1}
                className="w-full px-3 py-2 text-sm font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              >
                {accessibleStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.program})
                  </option>
                ))}
              </select>
            </div>

            {studentAssessments.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5 min-w-0">
                <div className="min-w-0">
                  <label
                    htmlFor="rapot-year-select"
                    className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Tahun Terinput
                  </label>
                  <select
                    id="rapot-year-select"
                    value={studentPeriodMeta.activeYear}
                    onChange={(e) => {
                      const nextList = studentPeriodMeta.yearsMap.get(
                        e.target.value
                      );
                      if (nextList && nextList.length > 0) {
                        const last = nextList[nextList.length - 1];
                        setPreferredPeriod('');
                        setPreferredCategory(last.category);
                        setSelectedPeriod(last.period);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  >
                    {studentPeriodMeta.yearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        Tahun {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="rapot-period-select"
                    className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Bulan &amp; Kategori Terinput
                  </label>
                  <select
                    id="rapot-period-select"
                    value={currentAssessment?.id || ''}
                    onChange={(e) => {
                      const picked = studentPeriodMeta.assessmentsInActiveYear.find(
                        (a) => a.id === e.target.value
                      );
                      if (picked) {
                        setPreferredPeriod(picked.period);
                        setPreferredCategory(picked.category);
                        setSelectedPeriod(picked.period);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  >
                    {studentPeriodMeta.assessmentsInActiveYear.map((a) => {
                      const hasDupPeriod =
                        studentPeriodMeta.assessmentsInActiveYear.filter(
                          (x) => x.period === a.period
                        ).length > 1;
                      const catTag = isPsikotesCategory(a.category)
                        ? 'Psikotes'
                        : a.category === 'KESAMAPTAAN'
                        ? 'Kesamaptaan'
                        : getCompetencyShortLabel(a.category);
                      return (
                        <option key={a.id} value={a.id}>
                          {hasDupPeriod ? `${a.periodLabel} · ${catTag}` : a.periodLabel}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Inputted Months Quick Bar for Selected Student & Year */}
        {studentPeriodMeta.assessmentsInActiveYear.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Bulan Tersedia ({studentPeriodMeta.activeYear}):
            </span>
            {studentPeriodMeta.assessmentsInActiveYear.map((a) => {
              const meta = parseAssessmentDateMeta(a.period, a.periodLabel);
              const active = a.id === currentAssessment?.id;
              const hasDupPeriod =
                studentPeriodMeta.assessmentsInActiveYear.filter(
                  (x) => x.period === a.period
                ).length > 1;
              const catTag = isPsikotesCategory(a.category)
                ? 'Psikotes'
                : a.category === 'KESAMAPTAAN'
                ? 'Kesamaptaan'
                : getCompetencyShortLabel(a.category);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setPreferredPeriod(a.period);
                    setPreferredCategory(a.category);
                    setSelectedPeriod(a.period);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {hasDupPeriod ? `${meta.monthLabel} (${catTag})` : meta.monthLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* Row 2: Monthly (with Month Picker) & 3-Month PDF A4 Export + Workspace Actions */}
        <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2.5">
          {studentAssessments.length > 0 && (
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden shrink-0">
              <label htmlFor="rapot-pdf-month-select" className="sr-only">
                Pilih bulan PDF A4
              </label>
              <select
                id="rapot-pdf-month-select"
                value={currentAssessment?.period || ''}
                onChange={(e) => {
                  setPreferredPeriod('');
                  setSelectedPeriod(e.target.value);
                }}
                className="px-2.5 py-2 text-xs sm:text-sm font-medium bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none"
                title="Pilih bulan laporan untuk unduh PDF ukuran A4"
              >
                {studentAssessments.map((a) => (
                  <option
                    key={a.id}
                    value={a.period}
                    className="bg-white dark:bg-slate-900"
                  >
                    {a.periodLabel}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleDownloadPdf('monthly')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F4C81] text-white text-xs sm:text-sm font-medium hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>PDF Per Bulan (A4)</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => handleDownloadPdf('all')}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-teal-700 text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FileStack className="w-4 h-4" />
            <span>PDF 3 Bulan (A4)</span>
          </button>

          {studentAssessments.length > 0 && (
            <>
              <button
                type="button"
                disabled={downloadingMultiPdf}
                onClick={() => void handleDownloadAllMonthsMerged(selectedStudent)}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-indigo-700 text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                title="Gabungkan seluruh bulan terinput siswa ini ke dalam 1 PDF"
              >
                <Layers className="w-4 h-4" />
                <span>
                  {downloadingMultiPdf ? 'Memproses...' : 'PDF Semua Bulan (A4)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openMultiMonthPdfModal(selectedStudent)}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 text-xs sm:text-sm font-medium rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors whitespace-nowrap shrink-0"
                title="Pilih bulan tertentu & tentukan dijadikan 1 PDF atau dipisah per bulan"
              >
                <Files className="w-4 h-4" />
                <span>Pilih Bulan PDF (1 / Pisah)</span>
              </button>
            </>
          )}

          {canEditNotes && (
            <>
              <button
                type="button"
                onClick={handleSaveToDrive}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                <span>Arsip ke Drive</span>
              </button>
              <button
                type="button"
                onClick={handleCreateGoogleDoc}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>Ekspor Google Docs</span>
              </button>
            </>
          )}

          {canManageRapotScores && currentAssessment && onSaveAssessment && (
            <button
              type="button"
              onClick={() => openEditAssessmentModal(currentAssessment)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-medium rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Pencil className="w-4 h-4" />
              <span>Edit Rapot Ini</span>
            </button>
          )}
          {canDeleteGrades && currentAssessment && onDeleteAssessment && (
            <button
              type="button"
              onClick={() => handleConfirmDeleteAssessment(currentAssessment)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-medium rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              <span>Hapus Rapot Ini</span>
            </button>
          )}
        </div>
      </div>

      {/* Student Identity & Integrity Header (with subtle Bimbel Logo Watermark) */}
      <div className="relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute right-6 top-1/2 -translate-y-1/2 opacity-[0.06] dark:opacity-[0.08]"
        >
          <BintangCendekiaLogo size="lg" className="w-36 h-36" />
        </div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {selectedStudent.name}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              {editingNid && canEditBiodata && onUpdateStudentNid ? (
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    NID:
                  </span>
                  <input
                    type="text"
                    value={nidDraft}
                    onChange={(e) => setNidDraft(e.target.value)}
                    maxLength={40}
                    placeholder="001-12-2026"
                    className="w-36 px-2 py-1 text-xs font-mono font-semibold bg-white dark:bg-slate-800 border border-[#0F4C81] rounded text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={savingNid}
                    onClick={() => void handleSaveDetailNid()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#0F4C81] text-white rounded hover:bg-[#0c3d68] disabled:opacity-50"
                  >
                    <Save className="w-3 h-3" />
                    <span>{savingNid ? '...' : 'Simpan'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNidDraft(getStudentNid(selectedStudent));
                      setEditingNid(false);
                    }}
                    className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    aria-label="Batal edit NID"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 font-mono font-semibold text-[#0F4C81] dark:text-sky-300">
                    NID: {getStudentNid(selectedStudent)}
                  </span>
                  {canEditBiodata && onUpdateStudentNid && (
                    <button
                      type="button"
                      onClick={() => {
                        setNidDraft(getStudentNid(selectedStudent));
                        setEditingNid(true);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#0F4C81] dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded border border-transparent hover:border-sky-200 dark:hover:border-sky-800 transition-colors"
                      title="Edit NID siswa"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit NID</span>
                    </button>
                  )}
                  {canEditBiodata && onUpdateStudentBiodata && (
                    <button
                      type="button"
                      onClick={() => setEditingBiodataStudent(selectedStudent)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/50 rounded transition-colors"
                      title="Edit biodata lengkap siswa"
                    >
                      <UserCog className="w-3 h-3" />
                      <span>Edit Biodata</span>
                    </button>
                  )}
                </div>
              )}
              {selectedStudent.nis &&
                selectedStudent.nis !== getStudentNid(selectedStudent) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>NIS {selectedStudent.nis}</span>
                  </>
                )}
              {selectedStudent.registrationOrder && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Pendaftaran ke-{selectedStudent.registrationOrder}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{selectedStudent.gender}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedStudent.program}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedStudent.batch}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#0F4C81] dark:text-sky-300">
                {resolveStudentBranch(selectedStudent, siteConfig).branchName}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5 text-teal-700 dark:text-teal-400 font-medium">
              <ShieldCheck className="w-4 h-4" />
              <span>Verifikasi SHA-256:</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {digestCode}
              </span>
            </div>
            {pii && (
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <UserCheck className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                <span>Wali: {pii.parentName}</span>
                <span aria-hidden="true">·</span>
                <span>Target: {pii.targetAcademy}</span>
              </div>
            )}
          </div>
        </div>

        {/* Highlight Summary Metrics */}
        {currentAssessment ? (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 pt-5">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Periode Terpilih
              </p>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {currentAssessment.periodLabel}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Peringkat Cabang
              </p>
              {(() => {
                const cStats = rankLookup?.get(currentAssessment.id);
                const bRank =
                  currentAssessment.branchRanking ??
                  cStats?.branchRank ??
                  currentAssessment.ranking;
                const branchLabel = resolveAssessmentBranch(
                  currentAssessment,
                  selectedStudent,
                  siteConfig
                ).branchName;
                return (
                  <>
                    <p className="text-lg font-bold font-mono tabular-nums text-[#0F4C81] dark:text-sky-400 mt-0.5">
                      #{bRank}
                      {cStats ? (
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
                          / {cStats.branchTotal}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {branchLabel}
                    </p>
                  </>
                );
              })()}
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Peringkat Keseluruhan
              </p>
              {(() => {
                const cStats = rankLookup?.get(currentAssessment.id);
                return (
                  <>
                    <p className="text-lg font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-400 mt-0.5">
                      #{currentAssessment.ranking}
                      {cStats ? (
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
                          / {cStats.overallTotal}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Semua Cabang
                    </p>
                  </>
                );
              })()}
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {currentAssessment && isPsikotesCategory(currentAssessment.category)
                  ? 'Total Nilai Psikotes'
                  : currentAssessment &&
                    isCompetencyCategory(currentAssessment.category)
                  ? 'Total Nilai Akhir'
                  : 'Total Nilai Kesamaptaan'}
              </p>
              <p className="text-lg font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-0.5">
                {currentAssessment.totalNilai.toFixed(3).replace(/\.?0+$/, '')}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Status Evaluasi
              </p>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {currentAssessment && isPsikotesCategory(currentAssessment.category)
                  ? currentAssessment.psikotes ||
                    (currentAssessment.totalNilai >= 61 ? 'MS' : 'TMS')
                  : currentAssessment.statusKelulusan
                  ? currentAssessment.statusKelulusan === 'P/L'
                    ? 'Memenuhi Syarat (P/L)'
                    : currentAssessment.statusKelulusan
                  : currentAssessment.totalNilai >= 65
                  ? 'Memenuhi Standar'
                  : 'Perlu Peningkatan'}
              </p>
            </div>
          </div>
        ) : (
          <div className="pt-4 text-xs text-slate-600 dark:text-slate-400">
            Siswa ini belum memiliki catatan nilai evaluasi bulanan. Anda dapat memperbarui NID di atas atau mengisi nilai melalui menu Input Nilai.
          </div>
        )}
      </div>

      {/* Chart Display Mode Bar */}
      <div
        id="rapot-charts-section"
        className="scroll-mt-4 space-y-4"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Mode Tampilan Grafik:
            </span>
            <button
              type="button"
              onClick={() => setChartViewMode('compare')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                chartViewMode === 'compare'
                  ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              Sesuaikan Bulan Sebelumnya
            </button>
            <button
              type="button"
              onClick={() => setChartViewMode('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                chartViewMode === 'monthly'
                  ? 'bg-teal-700 border-teal-700 text-white'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              Tampilkan Per Bulan ({currentAssessment?.periodLabel || '-'})
            </button>
          </div>

          {scoreDeltaVsPrev && (
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                scoreDeltaVsPrev.diff > 0
                  ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                  : scoreDeltaVsPrev.diff < 0
                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              vs {scoreDeltaVsPrev.prevLabel}:{' '}
              {scoreDeltaVsPrev.diff > 0 ? `+${scoreDeltaVsPrev.diff}` : scoreDeltaVsPrev.diff} poin
            </span>
          )}
        </div>

        {/* Charts Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              {chartViewMode === 'monthly'
                ? `Grafik Ringkasan Nilai (${currentAssessment?.periodLabel || '-'})`
                : kesamaptaanSeries.length > 0
                ? 'Grafik Progres Nilai vs Bulan Sebelumnya'
                : psikotesSeries.length > 0
                ? 'Grafik Progres Psikotes TNI & POLRI'
                : `Grafik Progres Hasil Akhir ${
                    currentAssessment
                      ? getCompetencyShortLabel(currentAssessment.category)
                      : 'Seleksi'
                  }`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              {chartViewMode === 'monthly'
                ? `Ringkasan capaian khusus periode ${currentAssessment?.periodLabel || '-'}`
                : kesamaptaanSeries.length > 0
                ? `Menampilkan tren dari bulan sebelumnya hingga ${currentAssessment?.periodLabel || '-'}`
                : psikotesSeries.length > 0
                ? psikotesHasComponents
                  ? `Tren Kecerdasan, Kepribadian, Kecermatan & Nilai Akhir hingga ${
                      currentAssessment?.periodLabel || '-'
                    }`
                  : `Tren Total Nilai Psikotes TNI & POLRI hingga ${
                      currentAssessment?.periodLabel || '-'
                    }`
                : `Capaian Total Nilai Akhir ${
                    currentAssessment
                      ? getCategoryDisplayName(currentAssessment.category)
                      : 'Seleksi'
                  } hingga ${currentAssessment?.periodLabel || '-'}`}
            </p>

            {chartViewMode === 'monthly' && currentAssessment ? (
              <div className="h-60 sm:h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={monthlySingleBars}
                    margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis
                      dataKey="item"
                      minTickGap={8}
                      tick={{ fill: tickFill, fontSize: 11 }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: tickFill, fontSize: 11 }}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="nilai"
                      name={currentAssessment.periodLabel}
                      stroke="#0d9488"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : kesamaptaanSeries.length > 0 ? (
              <div className="h-60 sm:h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={kesamaptaanSeries}
                    margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis
                      dataKey="periode"
                      minTickGap={12}
                      tick={{ fill: tickFill, fontSize: 11 }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: tickFill, fontSize: 11 }}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="Total Nilai"
                      stroke="#0ea5e9"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="Baterai A (Lari)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="Baterai B"
                      stroke="#14b8a6"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : psikotesSeries.length > 0 ? (
              <div className="h-60 sm:h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={psikotesSeries}
                    margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis
                      dataKey="periode"
                      minTickGap={12}
                      tick={{ fill: tickFill, fontSize: 11 }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: tickFill, fontSize: 11 }}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="Nilai Akhir"
                      stroke="#0F4C81"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                    {psikotesHasComponents && (
                      <>
                        <Line
                          type="monotone"
                          dataKey="Kecerdasan"
                          stroke="#0ea5e9"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="Kepribadian"
                          stroke="#14b8a6"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="Kecermatan"
                          stroke="#f59e0b"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </>
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : competencySeries.length > 0 ? (
              <div className="h-60 sm:h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={competencySeries}
                    margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis
                      dataKey="periode"
                      minTickGap={12}
                      tick={{ fill: tickFill, fontSize: 11 }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: tickFill, fontSize: 11 }}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="Hasil Akhir"
                      stroke="#14b8a6"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-60 sm:h-64 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-100 dark:border-slate-800 px-4 text-center">
                Belum ada data evaluasi untuk periode ini.
              </div>
            )}
          </div>

          <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              {isLearnerSide &&
              currentAssessment &&
              isCompetencyCategory(currentAssessment.category)
                ? `Grafik Hasil Akhir ${getCompetencyShortLabel(
                    currentAssessment.category
                  )} (${currentAssessment.periodLabel})`
                : chartViewMode === 'compare' && prevCategoryAssessment
                ? `Perbandingan Komponen (${currentAssessment?.periodLabel} vs ${prevCategoryAssessment.periodLabel})`
                : `Grafik Komponen Nilai (${currentAssessment?.periodLabel || '-'})`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              {isLearnerSide &&
              currentAssessment &&
              isCompetencyCategory(currentAssessment.category)
                ? `Hasil akhir evaluasi ${getCompetencyShortLabel(
                    currentAssessment.category
                  )} (rincian komponen internal khusus Admin & Pelatih)`
                : chartViewMode === 'compare' && prevCategoryAssessment
                ? `Membandingkan setiap item ujian dengan periode sebelumnya (${prevCategoryAssessment.periodLabel})`
                : 'Rincian skor per item ujian khusus periode terpilih'}
            </p>

            <div className="h-60 sm:h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={componentBars}
                  margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis
                    dataKey="komponen"
                    minTickGap={8}
                    tick={{ fill: tickFill, fontSize: 11 }}
                  />
                  <YAxis tick={{ fill: tickFill, fontSize: 11 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {chartViewMode === 'compare' && prevCategoryAssessment && (
                    <Line
                      type="monotone"
                      dataKey="sebelumnya"
                      name={prevCategoryAssessment.periodLabel}
                      stroke="#94a3b8"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3.5 }}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="nilai"
                    name={currentAssessment?.periodLabel || 'Skor Capaian'}
                    stroke="#0ea5e9"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Historical Table + Teacher Notes */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="relative xl:col-span-2 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 overflow-x-auto custom-scrollbar">
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.05] dark:opacity-[0.07]"
          >
            <BintangCendekiaLogo size="lg" className="w-44 h-44" />
          </div>
          <h3 className="relative z-10 text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
            {chartViewMode === 'monthly'
              ? `Riwayat Penilaian (${currentAssessment?.periodLabel || '-'})`
              : isLearnerSide &&
                currentAssessment &&
                isCompetencyCategory(currentAssessment.category)
              ? `Riwayat Hasil Akhir ${getCompetencyShortLabel(
                  currentAssessment.category
                )} (s.d. ${currentAssessment.periodLabel})`
              : `Riwayat Penilaian (s.d. ${currentAssessment?.periodLabel || '3 Bulan Terakhir'})`}
          </h3>
          {(() => {
            const showPsiHistoryComponents = recentCategoryAssessments.some(
              (r) =>
                isPsikotesCategory(r.category) &&
                (r.psikotesKecerdasan !== undefined ||
                  r.psikotesKepribadian !== undefined ||
                  r.psikotesKecermatan !== undefined)
            );
            return (
              <table className="relative z-10 w-full text-left border-collapse min-w-[520px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3">Periode</th>
                    <th className="py-2.5 px-2 text-right">Peringkat</th>
                    {currentAssessment &&
                    isPsikotesCategory(currentAssessment.category) ? (
                      <>
                        {showPsiHistoryComponents && (
                          <>
                            <th className="py-2.5 px-2 text-right">Kecerdasan</th>
                            <th className="py-2.5 px-2 text-right">Kepribadian</th>
                            <th className="py-2.5 px-2 text-right">Kecermatan</th>
                          </>
                        )}
                        <th className="py-2.5 px-2 text-center">Keterangan</th>
                        <th className="py-2.5 pl-2 text-right">
                          {showPsiHistoryComponents ? 'Nilai Akhir' : 'Total Nilai'}
                        </th>
                      </>
                    ) : currentAssessment &&
                      isCompetencyCategory(currentAssessment.category) ? (
                      isLearnerSide ? (
                        <>
                          <th className="py-2.5 px-2 text-right">Status Kelulusan</th>
                          <th className="py-2.5 pl-2 text-right">Hasil Akhir</th>
                        </>
                      ) : (
                        <>
                          <th className="py-2.5 px-2 text-right">TWK</th>
                          <th className="py-2.5 px-2 text-right">TIU</th>
                          <th className="py-2.5 px-2 text-right">TKP</th>
                          <th className="py-2.5 px-2 text-right">Total SKD</th>
                          <th className="py-2.5 px-2 text-center">Kesehatan</th>
                          <th className="py-2.5 px-2 text-center">Psikotes</th>
                          <th className="py-2.5 px-2 text-right">Kebugaran</th>
                          <th className="py-2.5 px-2 text-right">Wawancara</th>
                          <th className="py-2.5 pl-2 text-right">Akhir</th>
                        </>
                      )
                    ) : (
                      <>
                        <th className="py-2.5 px-2 text-right">Lari</th>
                        <th className="py-2.5 px-2 text-right">
                          {selectedStudent.gender === 'PUTRI' ? 'Chinning' : 'Pull Up'}
                        </th>
                        <th className="py-2.5 px-2 text-right">Push Up</th>
                        <th className="py-2.5 px-2 text-right">Sit Up</th>
                        <th className="py-2.5 px-2 text-right">Shuttle</th>
                        <th className="py-2.5 pl-2 text-right">Total</th>
                      </>
                    )}
                    {canManageRapotScores && (
                      <th className="py-2.5 pl-3 text-right">Aksi</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm text-slate-800 dark:text-slate-200">
                  {recentCategoryAssessments.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <td className="py-3 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {row.periodLabel}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                          Cabang #{row.branchRanking ?? rankLookup?.get(row.id)?.branchRank ?? row.ranking}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Semua #{row.ranking}
                        </div>
                      </td>
                      {isPsikotesCategory(row.category) ? (
                        <>
                          {showPsiHistoryComponents && (
                            <>
                              <td className="py-3 px-2 text-right font-mono tabular-nums">
                                {row.psikotesKecerdasan ?? '-'}
                              </td>
                              <td className="py-3 px-2 text-right font-mono tabular-nums">
                                {row.psikotesKepribadian ?? '-'}
                              </td>
                              <td className="py-3 px-2 text-right font-mono tabular-nums">
                                {row.psikotesKecermatan ?? '-'}
                              </td>
                            </>
                          )}
                          <td className="py-3 px-2 text-center text-xs font-semibold">
                            {row.psikotes || row.statusKelulusan || '-'}
                          </td>
                          <td className="py-3 pl-2 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                            {row.totalNilai.toFixed(2).replace(/\.?0+$/, '')}
                          </td>
                        </>
                  ) : isCompetencyCategory(row.category) ? (
                    isLearnerSide ? (
                      <>
                        <td className="py-3 px-2 text-right font-semibold text-slate-700 dark:text-slate-300">
                          {row.statusKelulusan || '-'}
                        </td>
                        <td className="py-3 pl-2 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                          {row.totalNilai.toFixed(3)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-3 px-2 text-right font-mono tabular-nums">
                          {row.twk !== undefined && row.twk > 0 ? row.twk : '-'}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums">
                          {row.tiu !== undefined && row.tiu > 0 ? row.tiu : '-'}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums">
                          {row.tkp !== undefined && row.tkp > 0 ? row.tkp : '-'}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold">
                          {row.skdTotal ??
                            (row.twk !== undefined ||
                            row.tiu !== undefined ||
                            row.tkp !== undefined
                              ? (row.twk ?? 0) + (row.tiu ?? 0) + (row.tkp ?? 0)
                              : '-')}
                        </td>
                        <td className="py-3 px-2 text-center text-xs font-semibold">
                          {row.kesehatan || '-'}
                        </td>
                        <td className="py-3 px-2 text-center text-xs font-semibold">
                          {row.psikotes || '-'}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums">
                          {row.kebugaran?.toFixed(2) ?? '-'}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums">
                          {row.wawancara?.toFixed(2) ?? '-'}
                        </td>
                        <td className="py-3 pl-2 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                          {row.totalNilai.toFixed(3)}
                        </td>
                      </>
                    )
                  ) : (
                    <>
                      <td className="py-3 px-2 text-right font-mono tabular-nums">
                        {row.lari ?? '-'}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums">
                        {row.pullUpOrChinning ?? '-'}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums">
                        {row.pushUp ?? '-'}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums">
                        {row.sitUp ?? '-'}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums">
                        {row.shuttleRun ?? '-'}
                      </td>
                      <td className="py-3 pl-2 text-right font-mono tabular-nums font-bold text-[#0F4C81] dark:text-sky-400">
                        {row.totalNilai.toFixed(3).replace(/\.?0+$/, '')}
                      </td>
                    </>
                  )}
                  {canManageRapotScores && (
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        {onSaveAssessment && (
                          <button
                            type="button"
                            onClick={() => openEditAssessmentModal(row)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 rounded"
                            title="Edit nilai rapot periode ini"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDeleteGrades && onDeleteAssessment && (
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteAssessment(row)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 rounded"
                            title="Hapus nilai rapot periode ini"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Hapus</span>
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
            );
          })()}
        </div>

        {/* Teacher Notes Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Catatan Pembinaan Pengajar
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Rekomendasi latihan &amp; evaluasi periode{' '}
              {currentAssessment?.periodLabel || '-'}
            </p>

            {canEditNotes ? (
              <textarea
                rows={5}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Tuliskan catatan evaluasi dan saran pembinaan siswa..."
                className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              />
            ) : (
              <div className="p-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-700 dark:text-slate-200 leading-relaxed min-h-[120px]">
                {currentAssessment?.teacherNotes ||
                  'Pertahankan kedisiplinan latihan fisik dan pemantapan materi evaluasi berkala.'}
              </div>
            )}
          </div>

          {canEditNotes && currentAssessment && (
            <button
              type="button"
              onClick={handleSaveNote}
              disabled={savingNote}
              className="mt-4 inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#0F4C81] text-white text-sm font-medium rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{savingNote ? 'Menyimpan...' : 'Simpan Catatan'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
