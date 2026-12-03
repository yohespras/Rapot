import { AssessmentCategory, ProgramType } from '../types';

export type CompetencyCategory = 'KEDINASAN' | 'CPNS' | 'PPPK' | 'BUMN';

export const COMPETENCY_CATEGORIES: CompetencyCategory[] = [
  'KEDINASAN',
  'CPNS',
  'PPPK',
  'BUMN',
];

export function isCompetencyCategory(category?: AssessmentCategory): boolean {
  return (
    category === 'KEDINASAN' ||
    category === 'CPNS' ||
    category === 'PPPK' ||
    category === 'BUMN'
  );
}

export function isTniOrPolriProgram(program?: ProgramType): boolean {
  return program === 'TNI' || program === 'POLRI' || program === 'TNI/POLRI';
}

export function resolveTniOrPolri(
  program?: ProgramType,
  targetAcademy?: string
): 'TNI' | 'POLRI' | null {
  if (program === 'TNI') return 'TNI';
  if (program === 'POLRI') return 'POLRI';
  if (program === 'TNI/POLRI') {
    const t = (targetAcademy || '').toUpperCase();
    if (t.includes('POLRI') || t.includes('AKPOL') || t.includes('POLWAN')) {
      return 'POLRI';
    }
    return 'TNI';
  }
  return null;
}

export function getCompetencyShortLabel(category: AssessmentCategory): string {
  switch (category) {
    case 'CPNS':
      return 'CPNS';
    case 'PPPK':
      return 'PPPK';
    case 'BUMN':
      return 'BUMN';
    case 'KEDINASAN':
      return 'Kedinasan';
    default:
      return 'Kesamaptaan';
  }
}

export function getCategoryDisplayName(
  category: AssessmentCategory,
  program?: ProgramType
): string {
  if (category === 'KESAMAPTAAN') {
    if (program === 'TNI') return 'TNI · Kesamaptaan';
    if (program === 'POLRI') return 'POLRI · Kesamaptaan';
    return 'Kesamaptaan Jasmani';
  }
  switch (category) {
    case 'KEDINASAN':
      return 'Seleksi Kedinasan';
    case 'CPNS':
      return 'Seleksi CPNS';
    case 'PPPK':
      return 'Seleksi PPPK';
    case 'BUMN':
      return 'Seleksi BUMN';
  }
}
