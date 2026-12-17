import type { Assessment, SiteConfigData, Student } from '../types.ts';
import { resolveAssessmentBranch } from './branches.ts';
import { isCompetencyCategory, isTniOrPolriProgram } from './categories.ts';

export interface AssessmentRankStats {
  overallRank: number;
  overallTotal: number;
  branchRank: number;
  branchTotal: number;
  branchId: string;
  branchName: string;
}

export function getAssessmentRankGroupKey(
  assessment: Pick<Assessment, 'period' | 'category' | 'gender' | 'studentId'>,
  student?: Pick<Student, 'program'> | null
): string {
  if (isCompetencyCategory(assessment.category)) {
    return `${assessment.period}::${assessment.category}`;
  }
  if (assessment.category === 'PSIKOTES') {
    return `${assessment.period}::PSIKOTES::${assessment.gender}`;
  }
  const isKedinasanSamaptaan =
    Boolean(student) && !isTniOrPolriProgram(student?.program);
  const scope = isKedinasanSamaptaan ? 'KEDINASAN' : 'TNI_POLRI';
  return `${assessment.period}::KESAMAPTAAN::${scope}::${assessment.gender}`;
}

function getRankScore(a: Pick<Assessment, 'finalScore' | 'totalNilai'>): number {
  return a.finalScore ?? a.totalNilai ?? 0;
}

export function computeAssessmentRankLookup(
  assessments: Assessment[],
  students: Student[],
  siteConfig?: SiteConfigData | null
): Map<string, AssessmentRankStats> {
  const studentById = new Map(students.map((s) => [s.id, s]));
  const overallGroups = new Map<string, Assessment[]>();
  const branchGroups = new Map<string, Assessment[]>();
  const branchMetaById = new Map<string, { branchId: string; branchName: string }>();

  for (const item of assessments) {
    const stu = studentById.get(item.studentId);
    const overallKey = getAssessmentRankGroupKey(item, stu);
    const branch = resolveAssessmentBranch(item, stu, siteConfig);
    branchMetaById.set(item.id, branch);

    const oList = overallGroups.get(overallKey);
    if (oList) {
      oList.push(item);
    } else {
      overallGroups.set(overallKey, [item]);
    }

    const branchKey = `${overallKey}::BRANCH::${branch.branchId}`;
    const bList = branchGroups.get(branchKey);
    if (bList) {
      bList.push(item);
    } else {
      branchGroups.set(branchKey, [item]);
    }
  }

  const sortGroup = (items: Assessment[]) =>
    [...items].sort((a, b) => {
      const scoreDiff = getRankScore(b) - getRankScore(a);
      if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
      return a.studentName.localeCompare(b.studentName);
    });

  const overallRankById = new Map<string, { rank: number; total: number }>();
  overallGroups.forEach((items) => {
    const sorted = sortGroup(items);
    sorted.forEach((item, idx) => {
      overallRankById.set(item.id, { rank: idx + 1, total: sorted.length });
    });
  });

  const branchRankById = new Map<string, { rank: number; total: number }>();
  branchGroups.forEach((items) => {
    const sorted = sortGroup(items);
    sorted.forEach((item, idx) => {
      branchRankById.set(item.id, { rank: idx + 1, total: sorted.length });
    });
  });

  const lookup = new Map<string, AssessmentRankStats>();
  for (const item of assessments) {
    const o = overallRankById.get(item.id) || {
      rank: item.ranking || 1,
      total: 1,
    };
    const b = branchRankById.get(item.id) || {
      rank: item.branchRanking ?? item.ranking ?? 1,
      total: 1,
    };
    const branch = branchMetaById.get(item.id) || {
      branchId: item.branchId || 'pusat',
      branchName: item.branchName || 'Sekretariat Pusat',
    };
    lookup.set(item.id, {
      overallRank: o.rank,
      overallTotal: o.total,
      branchRank: b.rank,
      branchTotal: b.total,
      branchId: branch.branchId,
      branchName: branch.branchName,
    });
  }

  return lookup;
}

export function recomputeAllAssessmentRankings(
  assessments: Assessment[],
  students: Student[],
  siteConfig?: SiteConfigData | null
): Assessment[] {
  const lookup = computeAssessmentRankLookup(assessments, students, siteConfig);
  return assessments.map((item) => {
    const stats = lookup.get(item.id);
    if (!stats) return item;
    if (
      item.ranking === stats.overallRank &&
      item.branchRanking === stats.branchRank &&
      item.branchId === stats.branchId &&
      item.branchName === stats.branchName
    ) {
      return item;
    }
    return {
      ...item,
      ranking: stats.overallRank,
      branchRanking: stats.branchRank,
      branchId: stats.branchId,
      branchName: stats.branchName,
    };
  });
}
