import { sha256Hex } from './crypto';
import { AttendanceSession, SiteConfigData, Student } from '../types';
import { PRIMARY_BRANCH_ID, resolveStudentBranch } from './branches';

export const ATTENDANCE_ROTATION_MINUTES = 5;
export const ATTENDANCE_ROTATION_MS = ATTENDANCE_ROTATION_MINUTES * 60 * 1000;
export const DEFAULT_ATTENDANCE_RADIUS_METERS = 150;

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

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000; // Earth radius in meters
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export interface AttendanceGeofenceTarget {
  label: string;
  latitude: number;
  longitude: number;
  maxRadiusMeters: number;
}

export function resolveAttendanceTargetPoint(
  session: AttendanceSession | null | undefined,
  student: Student | null | undefined,
  siteConfig: SiteConfigData | null | undefined
): AttendanceGeofenceTarget {
  const rawRadius = Number(session?.maxRadiusMeters);
  const maxRadiusMeters =
    Number.isFinite(rawRadius) && rawRadius >= 20
      ? Math.min(5000, Math.round(rawRadius))
      : DEFAULT_ATTENDANCE_RADIUS_METERS;

  if (
    session?.locationMode === 'FIXED_POINT' &&
    typeof session.targetLatitude === 'number' &&
    Number.isFinite(session.targetLatitude) &&
    typeof session.targetLongitude === 'number' &&
    Number.isFinite(session.targetLongitude)
  ) {
    return {
      label: (session.locationLabel || 'Titik Lokasi Absensi').trim(),
      latitude: session.targetLatitude,
      longitude: session.targetLongitude,
      maxRadiusMeters,
    };
  }

  const pusatLat =
    typeof siteConfig?.profile?.latitude === 'number' &&
    Number.isFinite(siteConfig.profile.latitude)
      ? siteConfig.profile.latitude
      : 0.507068;
  const pusatLng =
    typeof siteConfig?.profile?.longitude === 'number' &&
    Number.isFinite(siteConfig.profile.longitude)
      ? siteConfig.profile.longitude
      : 101.447779;

  const resolvedBranch = resolveStudentBranch(student, siteConfig);
  if (resolvedBranch.branchId !== PRIMARY_BRANCH_ID) {
    const matchedBranch = (siteConfig?.branches || []).find(
      (b) => b.id === resolvedBranch.branchId
    );
    if (
      matchedBranch &&
      typeof matchedBranch.latitude === 'number' &&
      Number.isFinite(matchedBranch.latitude) &&
      typeof matchedBranch.longitude === 'number' &&
      Number.isFinite(matchedBranch.longitude)
    ) {
      return {
        label: matchedBranch.name || resolvedBranch.branchName,
        latitude: matchedBranch.latitude,
        longitude: matchedBranch.longitude,
        maxRadiusMeters,
      };
    }
  }

  return {
    label: 'Sekretariat Pusat',
    latitude: pusatLat,
    longitude: pusatLng,
    maxRadiusMeters,
  };
}

export function formatCoordinates(lat?: number, lng?: number): string {
  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    typeof lng !== 'number' ||
    !Number.isFinite(lng)
  ) {
    return '-';
  }
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function buildGoogleMapsPinUrl(
  lat?: number,
  lng?: number
): string | null {
  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    typeof lng !== 'number' ||
    !Number.isFinite(lng)
  ) {
    return null;
  }
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

