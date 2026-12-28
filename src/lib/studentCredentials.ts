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
  fallbackIndex = 0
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

export function suggestStudentPairUsernames(
  student: MinimalCredentialStudent,
  fallbackIndex = 0
): { studentUsername: string; parentUsername: string } {
  const slug = slugifyFirstWord(student.name);
  const seq = resolveSequenceCode(student, fallbackIndex);
  const studentUsername = sanitizeUsernameInput(`${slug}.${seq}`) || `siswa.${seq}`;
  const parentUsername = sanitizeUsernameInput(`ortu.${studentUsername}`);
  return { studentUsername, parentUsername };
}

export function generateEasyStudentPassword(
  student: MinimalCredentialStudent | null | undefined,
  role: 'murid' | 'orang_tua',
  fallbackIndex = 0
): string {
  const seq = student
    ? resolveSequenceCode(student, fallbackIndex)
    : String(Math.max(1, fallbackIndex + 1)).padStart(3, '0');
  const prefix = role === 'orang_tua' ? 'ortu' : 'siswa';
  return `${prefix}${seq}`;
}

export function generateCryptoTempPassword(length = 8): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const safeLen = Math.max(6, Math.min(24, length));
  const bytes = new Uint32Array(safeLen);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < safeLen; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}
