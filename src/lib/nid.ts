import { Student, StudentRegistration } from '../types';

/**
 * Mengurai tanggal pendaftaran dari berbagai bentuk input
 * (ISO string, Date, atau Firestore Timestamp).
 */
export function parseRegistrationDate(input?: unknown): Date {
  if (!input) return new Date();
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? new Date() : input;
  }
  if (typeof input === 'string' || typeof input === 'number') {
    const parsed = new Date(input);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  if (typeof input === 'object' && input !== null) {
    const maybeTs = input as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate();
      return Number.isNaN(d.getTime()) ? new Date() : d;
    }
    if (typeof maybeTs.seconds === 'number') {
      const d = new Date(maybeTs.seconds * 1000);
      return Number.isNaN(d.getTime()) ? new Date() : d;
    }
  }
  return new Date();
}

/**
 * Membuat NID otomatis dengan format:
 *   [urutan pendaftaran 3 digit]-[bulan 2 digit]-[tahun 4 digit]
 * Contoh: 001-12-2026, 031-12-2026
 */
export function formatNid(orderNumber: number, dateInput?: unknown): string {
  const safeOrder = Math.max(1, Math.floor(Number(orderNumber) || 1));
  const d = parseRegistrationDate(dateInput);
  const seqPart = String(safeOrder).padStart(3, '0');
  const monthPart = String(d.getMonth() + 1).padStart(2, '0');
  const yearPart = String(d.getFullYear());
  return `${seqPart}-${monthPart}-${yearPart}`;
}

/**
 * Mengambil nomor urut pendaftaran dari string NID bila berpola XXX-MM-YYYY.
 */
export function extractOrderFromNid(nid?: string | null): number | null {
  if (!nid) return null;
  const trimmed = nid.trim();
  const match = trimmed.match(/^(\d{1,6})[-/]\d{1,2}[-/]\d{4}$/);
  if (match) {
    const n = Number(match[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

/**
 * Menghitung nomor urut pendaftaran berikutnya yang aman & tidak bentrok
 * dengan siswa aktif maupun pendaftar yang sudah ada.
 */
export function computeNextRegistrationOrder(params: {
  students?: Pick<Student, 'nid' | 'registrationOrder'>[];
  registrations?: Pick<StudentRegistration, 'nid' | 'registrationOrder'>[];
  counterTotal?: number;
  minimumBase?: number;
}): number {
  const {
    students = [],
    registrations = [],
    counterTotal = 0,
    minimumBase = 30,
  } = params;

  let highest = Math.max(0, Number(counterTotal) || 0, minimumBase, students.length);

  for (const stu of students) {
    if (typeof stu.registrationOrder === 'number' && stu.registrationOrder > highest) {
      highest = stu.registrationOrder;
    }
    const parsed = extractOrderFromNid(stu.nid);
    if (parsed && parsed > highest) {
      highest = parsed;
    }
  }

  for (const reg of registrations) {
    if (typeof reg.registrationOrder === 'number' && reg.registrationOrder > highest) {
      highest = reg.registrationOrder;
    }
    const parsed = extractOrderFromNid(reg.nid);
    if (parsed && parsed > highest) {
      highest = parsed;
    }
  }

  return highest + 1;
}

/**
 * Mengambil NID siswa untuk ditampilkan (fallback ke NIS bila data lama belum memiliki field nid).
 */
export function getStudentNid(
  student?: Pick<Student, 'nid' | 'nis'> | null
): string {
  if (!student) return '-';
  const nid = (student.nid || '').trim();
  if (nid) return nid;
  const nis = (student.nis || '').trim();
  return nis || '-';
}

/**
 * Memvalidasi input NID saat diedit oleh Admin atau Pengajar.
 */
export function sanitizeNidInput(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9\-_.]/g, '')
    .slice(0, 40);
}
