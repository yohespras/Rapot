import { sha256Hex } from './crypto';
import { AttendanceSession } from '../types';

export const ATTENDANCE_ROTATION_MINUTES = 5;
export const ATTENDANCE_ROTATION_MS = ATTENDANCE_ROTATION_MINUTES * 60 * 1000;

export function generateAttendanceSalt(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getCurrentSlotIndex(nowMs = Date.now()): number {
  return Math.floor(nowMs / ATTENDANCE_ROTATION_MS);
}

export function getSlotRemainingMs(nowMs = Date.now()): number {
  const slot = getCurrentSlotIndex(nowMs);
  const nextSlotStartMs = (slot + 1) * ATTENDANCE_ROTATION_MS;
  return Math.max(0, nextSlotStartMs - nowMs);
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSlotWindow(slotIndex: number): string {
  const start = new Date(slotIndex * ATTENDANCE_ROTATION_MS);
  const end = new Date((slotIndex + 1) * ATTENDANCE_ROTATION_MS);
  const fmt = (d: Date) =>
    d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  return `${fmt(start)} – ${fmt(end)}`;
}

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function generateAttendanceQrPayload(
  sessionId: string,
  secretSalt: string,
  slotIndex: number
): Promise<{ payload: string; signature: string }> {
  const rawHash = await sha256Hex(`${secretSalt}|${sessionId}|${slotIndex}`);
  const signature = rawHash.slice(0, 14).toUpperCase();
  const payload = `BC-ABSEN|${sessionId}|${slotIndex}|${signature}`;
  return { payload, signature };
}

export async function verifyAttendanceQrPayload(
  rawText: string,
  session: AttendanceSession | null,
  nowMs = Date.now()
): Promise<
  | { valid: true; slotIndex: number; signature: string }
  | { valid: false; reason: string }
> {
  if (!session || !session.isActive) {
    return {
      valid: false,
      reason:
        'Absensi belum diaktifkan oleh Admin, Pengajar, atau Team IT. Scan barcode tidak diizinkan.',
    };
  }

  const trimmed = rawText.trim();
  const parts = trimmed.split('|');
  if (parts.length !== 4 || parts[0] !== 'BC-ABSEN') {
    return {
      valid: false,
      reason: 'Format barcode tidak dikenali sebagai QR Absensi Bintang Cendekia.',
    };
  }

  const [, parsedSessionId, slotStr, parsedSig] = parts;
  if (parsedSessionId !== session.id) {
    return {
      valid: false,
      reason: 'Barcode tidak sesuai dengan sesi absensi aktif saat ini.',
    };
  }

  const parsedSlot = Number(slotStr);
  if (!Number.isInteger(parsedSlot) || parsedSlot <= 0) {
    return {
      valid: false,
      reason: 'Slot waktu barcode tidak valid.',
    };
  }

  const currentSlot = getCurrentSlotIndex(nowMs);
  if (parsedSlot !== currentSlot) {
    return {
      valid: false,
      reason:
        'Barcode sudah kedaluwarsa (berganti setiap 5 menit). Silakan scan barcode terbaru yang sedang aktif.',
    };
  }

  const expected = await generateAttendanceQrPayload(
    session.id,
    session.secretSalt,
    parsedSlot
  );
  if (parsedSig.toUpperCase() !== expected.signature) {
    return {
      valid: false,
      reason:
        'Tanda tangan digital barcode tidak valid atau sesi telah direset ulang.',
    };
  }

  return {
    valid: true,
    slotIndex: parsedSlot,
    signature: expected.signature,
  };
}
