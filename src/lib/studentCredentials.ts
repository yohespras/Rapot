import { StudentPortalOverride } from '../types';
import { getStudentNid } from './nid';

export interface MinimalCredentialStudent {
  id: string;
  name: string;
  nis: string;
  nid?: string;
  registrationOrder?: number;
  registeredAtIso?: string;
  program: string;
  gender: 'PUTRA' | 'PUTRI';
}

export interface UnifiedStudentCredential {
  studentId: string;
  studentName: string;
  nid: string;
  program: string;
  gender: 'PUTRA' | 'PUTRI';
  studentUsername: string;
  studentPassword: string;
  studentEnabled: boolean;
  parentUsername: string;
  parentPassword: string;
  parentEnabled: boolean;
  hasCustomOverride: boolean;
}

function slugifyFirstWord(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = cleaned[0] || 'siswa';
  return first.slice(0, 10);
}

function resolveSequenceCode(
  student: MinimalCredentialStudent,
  fallbackIndex: number
): string {
  if (
    typeof student.registrationOrder === 'number' &&
    Number.isFinite(student.registrationOrder) &&
    student.registrationOrder > 0
  ) {
    return String(Math.floor(student.registrationOrder)).padStart(3, '0');
  }
  const nid = getStudentNid(student);
  const m = nid.match(/^(\d{1,4})/);
  if (m) {
    return m[1].padStart(3, '0');
  }
  return String(fallbackIndex + 1).padStart(3, '0');
}

export function sanitizeUsernameInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '')
    .slice(0, 40);
}

export function buildUnifiedStudentCredentials(
  students: MinimalCredentialStudent[],
  overrides: Record<string, StudentPortalOverride> = {}
): UnifiedStudentCredential[] {
  const usedUsernames = new Set<string>();

  return students.map((student, idx) => {
    const slug = slugifyFirstWord(student.name);
    let seq = resolveSequenceCode(student, idx);
    let defaultStudentUser = `${slug}${seq}`;
    let counter = 1;
    while (usedUsernames.has(defaultStudentUser)) {
      counter += 1;
      seq = `${resolveSequenceCode(student, idx)}${counter}`;
      defaultStudentUser = `${slug}${seq}`;
    }
    usedUsernames.add(defaultStudentUser);

    const defaultParentUser = `ortu.${defaultStudentUser}`;
    const ov = overrides[student.id];

    const customStudentUser = ov?.studentUsername
      ? sanitizeUsernameInput(ov.studentUsername)
      : '';
    const customParentUser = ov?.parentUsername
      ? sanitizeUsernameInput(ov.parentUsername)
      : '';
    const customStudentPass = ov?.studentPassword?.trim() || '';
    const customParentPass = ov?.parentPassword?.trim() || '';

    const studentEnabled = ov?.studentEnabled !== false;
    const parentEnabled = ov?.parentEnabled !== false;

    const hasCustomOverride = Boolean(
      customStudentUser ||
        customParentUser ||
        customStudentPass ||
        customParentPass ||
        !studentEnabled ||
        !parentEnabled
    );

    return {
      studentId: student.id,
      studentName: student.name,
      nid: getStudentNid(student),
      program: student.program,
      gender: student.gender,
      studentUsername: customStudentUser || defaultStudentUser,
      studentPassword: customStudentPass || `mrd${seq}`,
      studentEnabled,
      parentUsername: customParentUser || defaultParentUser,
      parentPassword: customParentPass || `ortu${seq}`,
      parentEnabled,
      hasCustomOverride,
    };
  });
}

export interface MatchedPortalCredential {
  credential: UnifiedStudentCredential;
  role: 'murid' | 'orang_tua';
  enabled: boolean;
}

export function matchUnifiedStudentCredential(
  username: string,
  password: string,
  students: MinimalCredentialStudent[],
  overrides: Record<string, StudentPortalOverride> = {}
): MatchedPortalCredential | null {
  const normalizedUser = username.trim().toLowerCase();
  const rawPass = password.trim();
  if (!normalizedUser || !rawPass) return null;

  const list = buildUnifiedStudentCredentials(students, overrides);
  for (const cred of list) {
    if (
      normalizedUser === cred.studentUsername.toLowerCase() &&
      rawPass === cred.studentPassword
    ) {
      return {
        credential: cred,
        role: 'murid',
        enabled: cred.studentEnabled,
      };
    }
    if (
      normalizedUser === cred.parentUsername.toLowerCase() &&
      rawPass === cred.parentPassword
    ) {
      return {
        credential: cred,
        role: 'orang_tua',
        enabled: cred.parentEnabled,
      };
    }
  }
  return null;
}
