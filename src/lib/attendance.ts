import { sha256Hex } from './crypto';
import {
  AttendanceRecord,
  AttendanceSession,
  SiteConfigData,
  Student,
} from '../types';
import { PRIMARY_BRANCH_ID, resolveStudentBranch } from './branches';

export const ATTENDANCE_ROTATION_MINUTES = 5;
export const ATTENDANCE_ROTATION_MS = ATTENDANCE_ROTATION_MINUTES * 60 * 1000;
export const DEFAULT_ATTENDANCE_RADIUS_METERS = 150;
export const DEFAULT_ATTENDANCE_OPEN_TIME = '06:30';
export const DEFAULT_ATTENDANCE_LATE_AFTER_TIME = '07:30';
export const DEFAULT_ATTENDANCE_CLOSE_TIME = '09:00';

export const ALLOWED_ROTATION_MINUTES = [1, 2, 3, 5, 10, 15, 30, 60] as const;

export function normalizeRotationMinutes(value?: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return ATTENDANCE_ROTATION_MINUTES;
  return Math.max(1, Math.min(60, Math.round(num)));
}

export function getAttendanceRotationMs(rotationMinutes?: number): number {
  return normalizeRotationMinutes(rotationMinutes) * 60 * 1000;
}

export function generateAttendanceSalt(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getCurrentSlotIndex(
  nowMs = Date.now(),
  rotationMinutes = ATTENDANCE_ROTATION_MINUTES
): number {
  const rotationMs = getAttendanceRotationMs(rotationMinutes);
  return Math.floor(nowMs / rotationMs);
}

export function getSlotRemainingMs(
  nowMs = Date.now(),
  rotationMinutes = ATTENDANCE_ROTATION_MINUTES
): number {
  const rotationMs = getAttendanceRotationMs(rotationMinutes);
  const slot = getCurrentSlotIndex(nowMs, rotationMinutes);
  const nextSlotStartMs = (slot + 1) * rotationMs;
  return Math.max(0, nextSlotStartMs - nowMs);
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatCountdownHhMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(
      2,
      '0'
    )}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSlotWindow(
  slotIndex: number,
  rotationMinutes = ATTENDANCE_ROTATION_MINUTES
): string {
  const rotationMs = getAttendanceRotationMs(rotationMinutes);
  const start = new Date(slotIndex * rotationMs);
  const end = new Date((slotIndex + 1) * rotationMs);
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

export function isValidClockTime(value?: string): boolean {
  if (typeof value !== 'string') return false;
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value.trim());
}

export function parseClockTimeToMinutes(value?: string): number | null {
  if (!isValidClockTime(value)) return null;
  const [hh, mm] = value!.trim().split(':').map(Number);
  return hh * 60 + mm;
}

export function validateAttendanceScheduleInputs(params: {
  scheduleEnabled: boolean;
  openTime: string;
  lateAfterTime?: string;
  closeTime: string;
}): string | null {
  if (!params.scheduleEnabled) return null;
  const openMin = parseClockTimeToMinutes(params.openTime);
  const closeMin = parseClockTimeToMinutes(params.closeTime);
  if (openMin === null || closeMin === null) {
    return 'Jam buka dan jam tutup absensi harus diisi dalam format JJ:MM yang valid.';
  }
  if (closeMin <= openMin) {
    return 'Jam tutup absensi harus lebih akhir daripada jam buka absensi.';
  }
  const trimmedLate = (params.lateAfterTime || '').trim();
  if (trimmedLate) {
    const lateMin = parseClockTimeToMinutes(trimmedLate);
    if (lateMin === null) {
      return 'Batas tepat waktu harus berupa jam JJ:MM yang valid atau dikosongkan.';
    }
    if (lateMin < openMin || lateMin > closeMin) {
      return 'Batas tepat waktu harus berada di antara jam buka dan jam tutup absensi.';
    }
  }
  return null;
}

export type AttendanceScheduleStatus =
  | 'NO_SCHEDULE'
  | 'BEFORE_OPEN'
  | 'OPEN'
  | 'LATE_WINDOW'
  | 'CLOSED';

export interface AttendanceScheduleEvaluation {
  scheduleEnabled: boolean;
  openTime: string;
  closeTime: string;
  lateAfterTime: string;
  status: AttendanceScheduleStatus;
  canCheckIn: boolean;
  isLateNow: boolean;
  lateMinutes: number;
  msUntilOpen: number;
  msUntilClose: number;
  reason?: string;
}

export function evaluateAttendanceSchedule(
  session: AttendanceSession | null | undefined,
  nowMs = Date.now()
): AttendanceScheduleEvaluation {
  const scheduleEnabled = Boolean(session?.scheduleEnabled);
  const openTime = isValidClockTime(session?.openTime)
    ? session!.openTime!.trim()
    : DEFAULT_ATTENDANCE_OPEN_TIME;
  const closeTime = isValidClockTime(session?.closeTime)
    ? session!.closeTime!.trim()
    : DEFAULT_ATTENDANCE_CLOSE_TIME;
  const lateAfterTime = isValidClockTime(session?.lateAfterTime)
    ? session!.lateAfterTime!.trim()
    : '';

  if (!scheduleEnabled) {
    return {
      scheduleEnabled: false,
      openTime,
      closeTime,
      lateAfterTime,
      status: 'NO_SCHEDULE',
      canCheckIn: true,
      isLateNow: false,
      lateMinutes: 0,
      msUntilOpen: 0,
      msUntilClose: 0,
    };
  }

  const openMin = parseClockTimeToMinutes(openTime)!;
  const closeMin = parseClockTimeToMinutes(closeTime)!;
  if (closeMin <= openMin) {
    return {
      scheduleEnabled: true,
      openTime,
      closeTime,
      lateAfterTime,
      status: 'OPEN',
      canCheckIn: true,
      isLateNow: false,
      lateMinutes: 0,
      msUntilOpen: 0,
      msUntilClose: 0,
    };
  }

  const now = new Date(nowMs);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowSecOfDay =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const openSec = openMin * 60;
  const closeSec = closeMin * 60;

  if (nowSecOfDay < openSec) {
    return {
      scheduleEnabled: true,
      openTime,
      closeTime,
      lateAfterTime,
      status: 'BEFORE_OPEN',
      canCheckIn: false,
      isLateNow: false,
      lateMinutes: 0,
      msUntilOpen: Math.max(0, (openSec - nowSecOfDay) * 1000),
      msUntilClose: Math.max(0, (closeSec - nowSecOfDay) * 1000),
      reason: `Waktu absensi belum dibuka. Jadwal absen dibuka pukul ${openTime} – ${closeTime}.`,
    };
  }

  if (nowSecOfDay >= closeSec) {
    return {
      scheduleEnabled: true,
      openTime,
      closeTime,
      lateAfterTime,
      status: 'CLOSED',
      canCheckIn: false,
      isLateNow: false,
      lateMinutes: 0,
      msUntilOpen: 0,
      msUntilClose: 0,
      reason: `Waktu absensi hari ini sudah ditutup pada pukul ${closeTime}. Hubungi Admin atau Pengajar untuk pencatatan manual.`,
    };
  }

  const lateMin = parseClockTimeToMinutes(lateAfterTime);
  const msUntilClose = Math.max(0, (closeSec - nowSecOfDay) * 1000);
  if (lateMin !== null && lateMin >= openMin && lateMin < closeMin && nowMinutes > lateMin) {
    const lateMinutes = Math.max(1, nowMinutes - lateMin);
    return {
      scheduleEnabled: true,
      openTime,
      closeTime,
      lateAfterTime,
      status: 'LATE_WINDOW',
      canCheckIn: true,
      isLateNow: true,
      lateMinutes,
      msUntilOpen: 0,
      msUntilClose,
    };
  }

  return {
    scheduleEnabled: true,
    openTime,
    closeTime,
    lateAfterTime,
    status: 'OPEN',
    canCheckIn: true,
    isLateNow: false,
    lateMinutes: 0,
    msUntilOpen: 0,
    msUntilClose,
  };
}

export function evaluateRecordPunctuality(
  record: AttendanceRecord,
  session?: AttendanceSession | null
): { isLate: boolean; lateMinutes: number; label: string } | null {
  if (record.status !== 'HADIR') return null;

  if (typeof record.isLate === 'boolean') {
    const mins =
      typeof record.lateMinutes === 'number' && Number.isFinite(record.lateMinutes)
        ? Math.max(0, Math.round(record.lateMinutes))
        : 0;
    return record.isLate
      ? {
          isLate: true,
          lateMinutes: Math.max(1, mins),
          label: `Terlambat ${Math.max(1, mins)} mnt`,
        }
      : {
          isLate: false,
          lateMinutes: 0,
          label: 'Tepat Waktu',
        };
  }

  if (
    record.method === 'QR_SCAN' &&
    session?.scheduleEnabled &&
    isValidClockTime(session.lateAfterTime)
  ) {
    const lateMin = parseClockTimeToMinutes(session.lateAfterTime);
    const dt = new Date(record.checkedInAtIso);
    if (lateMin !== null && !Number.isNaN(dt.getTime())) {
      const checkMin = dt.getHours() * 60 + dt.getMinutes();
      if (checkMin > lateMin) {
        const diff = checkMin - lateMin;
        return {
          isLate: true,
          lateMinutes: diff,
          label: `Terlambat ${diff} mnt`,
        };
      }
      return {
        isLate: false,
        lateMinutes: 0,
        label: 'Tepat Waktu',
      };
    }
  }

  return null;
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

  const scheduleCheck = evaluateAttendanceSchedule(session, nowMs);
  if (!scheduleCheck.canCheckIn) {
    return {
      valid: false,
      reason:
        scheduleCheck.reason ||
        'Di luar jam operasional absensi yang telah ditentukan.',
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

  const rotationMinutes = normalizeRotationMinutes(session.rotationMinutes);
  const currentSlot = getCurrentSlotIndex(nowMs, rotationMinutes);
  if (parsedSlot !== currentSlot) {
    return {
      valid: false,
      reason: `Barcode sudah kedaluwarsa (berganti setiap ${rotationMinutes} menit). Silakan scan barcode terbaru yang sedang aktif.`,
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

export interface DeviceGpsResult {
  latitude: number;
  longitude: number;
  accuracy: number;
  usedFallbackAccuracy: boolean;
}

export class DeviceGpsError extends Error {
  code: 'UNSUPPORTED' | 'BLOCKED_BY_FRAME' | 'PERMISSION_DENIED' | 'TIMEOUT' | 'UNAVAILABLE';
  inIframe: boolean;

  constructor(
    code: 'UNSUPPORTED' | 'BLOCKED_BY_FRAME' | 'PERMISSION_DENIED' | 'TIMEOUT' | 'UNAVAILABLE',
    message: string,
    inIframe = false
  ) {
    super(message);
    this.name = 'DeviceGpsError';
    this.code = code;
    this.inIframe = inIframe;
  }
}

function getCurrentPositionPromise(
  options: PositionOptions
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export async function requestDeviceGpsPosition(): Promise<DeviceGpsResult> {
  const inIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new DeviceGpsError(
      'UNSUPPORTED',
      'Browser/perangkat ini tidak mendukung GPS Geolocation.',
      inIframe
    );
  }

  try {
    const pos = await getCurrentPositionPromise({
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 10000,
    });
    return {
      latitude: Number(pos.coords.latitude.toFixed(6)),
      longitude: Number(pos.coords.longitude.toFixed(6)),
      accuracy: Math.round(pos.coords.accuracy || 0),
      usedFallbackAccuracy: false,
    };
  } catch (err) {
    const geoErr = err as GeolocationPositionError | undefined;
    const code = typeof geoErr?.code === 'number' ? geoErr.code : 0;
    const rawMsg = String(geoErr?.message || '').toLowerCase();

    if (code === 1) {
      const blockedByPolicy =
        rawMsg.includes('permissions policy') ||
        rawMsg.includes('feature policy') ||
        inIframe;
      if (blockedByPolicy) {
        throw new DeviceGpsError(
          'BLOCKED_BY_FRAME',
          'Akses GPS diblokir di mode pratinjau/izin situs browser. Aktifkan izin Lokasi pada ikon gembok/setelan Chrome, muat ulang halaman, atau klik "Buka di Tab Baru".',
          inIframe
        );
      }
      throw new DeviceGpsError(
        'PERMISSION_DENIED',
        'Izin lokasi GPS ditolak browser. Aktifkan izin Lokasi pada setelan browser/perangkat Anda lalu coba lagi.',
        inIframe
      );
    }

    // Fallback: retry with standard (Wi-Fi / network) accuracy when high-accuracy GPS times out indoors
    try {
      const fallbackPos = await getCurrentPositionPromise({
        enableHighAccuracy: false,
        maximumAge: 60000,
        timeout: 10000,
      });
      return {
        latitude: Number(fallbackPos.coords.latitude.toFixed(6)),
        longitude: Number(fallbackPos.coords.longitude.toFixed(6)),
        accuracy: Math.round(fallbackPos.coords.accuracy || 0),
        usedFallbackAccuracy: true,
      };
    } catch (fallbackErr) {
      const fb = fallbackErr as GeolocationPositionError | undefined;
      const fbCode = typeof fb?.code === 'number' ? fb.code : code;
      if (fbCode === 3) {
        throw new DeviceGpsError(
          'TIMEOUT',
          'Waktu pencarian sinyal GPS habis. Pastikan GPS perangkat menyala dan coba lagi.',
          inIframe
        );
      }
      throw new DeviceGpsError(
        'UNAVAILABLE',
        'Sinyal lokasi GPS tidak tersedia saat ini. Pastikan layanan Lokasi (GPS) perangkat aktif.',
        inIframe
      );
    }
  }
}

export function parseCoordinatesOrMapsUrl(
  input: string
): { latitude: number; longitude: number } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match @lat,lng or q=lat,lng or plain "lat, lng"
  const patterns = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?)(?:%2C|,)\s*(-?\d+(?:\.\d+)?)/i,
    /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];

  for (const regex of patterns) {
    const m = trimmed.match(regex);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (
        Number.isFinite(lat) &&
        lat >= -90 &&
        lat <= 90 &&
        Number.isFinite(lng) &&
        lng >= -180 &&
        lng <= 180
      ) {
        return {
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
        };
      }
    }
  }
  return null;
}

export function detectAttendanceDeviceLabel(): string {
  if (typeof navigator === 'undefined') {
    return 'Perangkat Web';
  }
  const ua = String(navigator.userAgent || '');
  const uaData = (
    navigator as unknown as {
      userAgentData?: {
        mobile?: boolean;
        platform?: string;
        model?: string;
      };
    }
  ).userAgentData;

  let deviceOs = 'Perangkat Lain';
  if (/iPad/i.test(ua)) {
    deviceOs = 'iPad (iPadOS)';
  } else if (/iPhone/i.test(ua)) {
    deviceOs = 'iPhone (iOS)';
  } else if (/Android/i.test(ua)) {
    const androidModelMatch = ua.match(/Android[^;]*;\s*([^)]+)\)/i);
    const rawModel = androidModelMatch?.[1]
      ? androidModelMatch[1]
          .replace(/Build\/.*$/i, '')
          .replace(/\b(wv|U|Linux|Mobile)\b/gi, '')
          .trim()
      : '';
    const cleanModel =
      rawModel &&
      rawModel.length >= 2 &&
      rawModel.length <= 36 &&
      !/^K$/i.test(rawModel)
        ? rawModel
        : '';
    deviceOs = cleanModel ? `HP Android (${cleanModel})` : 'HP Android';
  } else if (/CrOS/i.test(ua)) {
    deviceOs = 'Chromebook';
  } else if (/Windows/i.test(ua) || /Windows/i.test(uaData?.platform || '')) {
    deviceOs = 'PC/Laptop Windows';
  } else if (/Macintosh|Mac OS X/i.test(ua) || /macOS/i.test(uaData?.platform || '')) {
    deviceOs = 'MacBook / macOS';
  } else if (/Linux/i.test(ua)) {
    deviceOs = uaData?.mobile ? 'HP Linux' : 'PC Linux';
  }

  let browser = 'Browser Web';
  if (/EdgA?|EdgiOS/i.test(ua)) {
    browser = 'Edge';
  } else if (/SamsungBrowser/i.test(ua)) {
    browser = 'Samsung Internet';
  } else if (/OPR|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/MiuiBrowser/i.test(ua)) {
    browser = 'Mi Browser';
  } else if (/Firefox|FxiOS/i.test(ua)) {
    browser = 'Firefox';
  } else if (/CriOS|Chrome/i.test(ua)) {
    browser = 'Chrome';
  } else if (/Safari/i.test(ua)) {
    browser = 'Safari';
  }

  const label = `${deviceOs} · ${browser}`.trim();
  return label.slice(0, 150) || 'Perangkat Web';
}

export function formatManualStaffDeviceLabel(): string {
  return `Input Staf (${detectAttendanceDeviceLabel()})`.slice(0, 160);
}
