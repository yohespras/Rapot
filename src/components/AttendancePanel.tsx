import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import * as XLSX from 'xlsx';
import {
  QrCode,
  Power,
  PowerOff,
  Clock,
  Camera,
  CameraOff,
  Upload,
  RefreshCw,
  CheckCircle2,
  Lock,
  Download,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  Users,
  Search,
  ShieldCheck,
  AlertCircle,
  MapPin,
  Navigation,
  ExternalLink,
  Save,
  Smartphone,
  Monitor,
} from 'lucide-react';
import {
  AttendanceLocationMode,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  SiteConfigData,
  Student,
  UserRole,
} from '../types';
import {
  ALLOWED_ROTATION_MINUTES,
  buildGoogleMapsPinUrl,
  calculateDistanceMeters,
  DEFAULT_ATTENDANCE_CLOSE_TIME,
  DEFAULT_ATTENDANCE_LATE_AFTER_TIME,
  DEFAULT_ATTENDANCE_OPEN_TIME,
  DEFAULT_ATTENDANCE_RADIUS_METERS,
  detectAttendanceDeviceLabel,
  DeviceGpsError,
  evaluateAttendanceSchedule,
  evaluateRecordPunctuality,
  formatCoordinates,
  formatCountdownHhMmSs,
  formatCountdownMmSs,
  formatSlotWindow,
  generateAttendanceQrPayload,
  getCurrentSlotIndex,
  getSlotRemainingMs,
  getTodayDateKey,
  normalizeRotationMinutes,
  parseCoordinatesOrMapsUrl,
  requestDeviceGpsPosition,
  resolveAttendanceTargetPoint,
  validateAttendanceScheduleInputs,
  verifyAttendanceQrPayload,
} from '../lib/attendance';
import { getStudentNid } from '../lib/nid';
import { BimbelLocationMap } from './BimbelLocationMap';

interface AttendanceLocationConfigPayload {
  requireLocation: boolean;
  locationMode: AttendanceLocationMode;
  locationLabel?: string;
  targetLatitude?: number;
  targetLongitude?: number;
  maxRadiusMeters: number;
}

interface AttendanceTimeConfigPayload {
  rotationMinutes: number;
  scheduleEnabled: boolean;
  openTime: string;
  closeTime: string;
  lateAfterTime?: string;
}

interface AttendancePanelProps {
  roleView: UserRole;
  currentUid: string;
  currentUserName: string;
  session: AttendanceSession;
  records: AttendanceRecord[];
  students: Student[];
  siteConfig?: SiteConfigData;
  linkedStudentIds: string[];
  onToggleSession: (
    nextActive: boolean,
    sessionTitle: string,
    locationConfig?: AttendanceLocationConfigPayload,
    timeConfig?: AttendanceTimeConfigPayload
  ) => Promise<void>;
  onSaveLocationSettings?: (
    sessionTitle: string,
    locationConfig: AttendanceLocationConfigPayload,
    timeConfig?: AttendanceTimeConfigPayload
  ) => Promise<void>;
  onRotateSalt: () => Promise<void>;
  onStudentCheckIn: (params: {
    student: Student;
    slotIndex: number;
    tokenUsed: string;
    latitude?: number;
    longitude?: number;
    gpsAccuracyMeters?: number;
    deviceInfo?: string;
  }) => Promise<void>;
  onManualMarkAttendance: (params: {
    student: Student;
    dateKey: string;
    status: AttendanceStatus;
  }) => Promise<void>;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
}

const STATUS_BADGE: Record<
  AttendanceStatus,
  { label: string; className: string }
> = {
  HADIR: {
    label: 'Hadir',
    className:
      'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800',
  },
  IZIN: {
    label: 'Izin',
    className:
      'bg-sky-50 dark:bg-sky-950/60 text-[#0F4C81] dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  SAKIT: {
    label: 'Sakit',
    className:
      'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
};

const ROLE_DISPLAY: Record<string, string> = {
  team_it: 'Team IT',
  admin: 'Admin',
  pengajar: 'Pengajar',
};

export const AttendancePanel: React.FC<AttendancePanelProps> = ({
  roleView,
  session,
  records,
  students,
  siteConfig,
  linkedStudentIds,
  onToggleSession,
  onSaveLocationSettings,
  onRotateSalt,
  onStudentCheckIn,
  onManualMarkAttendance,
  onStatusToast,
}) => {
  const canManageSession =
    roleView === 'team_it' || roleView === 'admin' || roleView === 'pengajar';
  const isStudentView = roleView === 'murid';

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [currentSignature, setCurrentSignature] = useState<string>('');
  const [sessionTitleInput, setSessionTitleInput] = useState(
    session.sessionTitle || 'Absensi Pembinaan Harian Bintang Cendikia'
  );
  const [toggling, setToggling] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [fullscreenQr, setFullscreenQr] = useState(false);

  // Staff Attendance Time & Schedule Settings
  const [rotationMinutesInput, setRotationMinutesInput] = useState<number>(
    normalizeRotationMinutes(session.rotationMinutes)
  );
  const [scheduleEnabled, setScheduleEnabled] = useState<boolean>(
    Boolean(session.scheduleEnabled)
  );
  const [openTimeInput, setOpenTimeInput] = useState<string>(
    session.openTime || DEFAULT_ATTENDANCE_OPEN_TIME
  );
  const [lateAfterTimeInput, setLateAfterTimeInput] = useState<string>(
    session.lateAfterTime ?? DEFAULT_ATTENDANCE_LATE_AFTER_TIME
  );
  const [closeTimeInput, setCloseTimeInput] = useState<string>(
    session.closeTime || DEFAULT_ATTENDANCE_CLOSE_TIME
  );

  // Staff Anti-Cheat GPS Geofence Controls
  const [requireLocation, setRequireLocation] = useState<boolean>(
    session.requireLocation ?? true
  );
  const [locationMode, setLocationMode] = useState<AttendanceLocationMode>(
    session.locationMode || 'BRANCH_AUTO'
  );
  const [locationLabelInput, setLocationLabelInput] = useState<string>(
    session.locationLabel || 'Lokasi Pembinaan / Lapangan'
  );
  const [targetLatInput, setTargetLatInput] = useState<string>(
    typeof session.targetLatitude === 'number'
      ? String(session.targetLatitude)
      : ''
  );
  const [targetLngInput, setTargetLngInput] = useState<string>(
    typeof session.targetLongitude === 'number'
      ? String(session.targetLongitude)
      : ''
  );
  const [maxRadiusMeters, setMaxRadiusMeters] = useState<number>(
    session.maxRadiusMeters || DEFAULT_ATTENDANCE_RADIUS_METERS
  );
  const [capturingStaffGps, setCapturingStaffGps] = useState(false);
  const [staffGpsError, setStaffGpsError] = useState<{
    message: string;
    inIframe: boolean;
  } | null>(null);
  const [showStaffMapPicker, setShowStaffMapPicker] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  // Staff filter & manual mark
  const [selectedDateKey, setSelectedDateKey] = useState(() =>
    getTodayDateKey()
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [markingStudentId, setMarkingStudentId] = useState<string | null>(null);

  // Student QR Scanner + GPS states
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanningSubmit, setScanningSubmit] = useState(false);
  const [scanResultMsg, setScanResultMsg] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [checkingGps, setCheckingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [studentGps, setStudentGps] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
    distanceMeters: number;
    withinRadius: boolean;
    targetLabel: string;
    maxRadiusMeters: number;
    capturedAtIso: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    setSessionTitleInput(
      session.sessionTitle || 'Absensi Pembinaan Harian Bintang Cendikia'
    );
    setRotationMinutesInput(normalizeRotationMinutes(session.rotationMinutes));
    setScheduleEnabled(Boolean(session.scheduleEnabled));
    setOpenTimeInput(session.openTime || DEFAULT_ATTENDANCE_OPEN_TIME);
    setLateAfterTimeInput(
      session.lateAfterTime ?? DEFAULT_ATTENDANCE_LATE_AFTER_TIME
    );
    setCloseTimeInput(session.closeTime || DEFAULT_ATTENDANCE_CLOSE_TIME);
    setRequireLocation(session.requireLocation ?? true);
    setLocationMode(session.locationMode || 'BRANCH_AUTO');
    setLocationLabelInput(
      session.locationLabel || 'Lokasi Pembinaan / Lapangan'
    );
    setTargetLatInput(
      typeof session.targetLatitude === 'number'
        ? String(session.targetLatitude)
        : ''
    );
    setTargetLngInput(
      typeof session.targetLongitude === 'number'
        ? String(session.targetLongitude)
        : ''
    );
    setMaxRadiusMeters(
      session.maxRadiusMeters || DEFAULT_ATTENDANCE_RADIUS_METERS
    );
  }, [
    session.sessionTitle,
    session.rotationMinutes,
    session.scheduleEnabled,
    session.openTime,
    session.lateAfterTime,
    session.closeTime,
    session.requireLocation,
    session.locationMode,
    session.locationLabel,
    session.targetLatitude,
    session.targetLongitude,
    session.maxRadiusMeters,
  ]);

  // Live 1-second timer to update countdown & trigger automatic barcode rotation
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const effectiveRotationMinutes = normalizeRotationMinutes(
    session.rotationMinutes
  );
  const currentSlot = getCurrentSlotIndex(nowMs, effectiveRotationMinutes);
  const remainingMs = getSlotRemainingMs(nowMs, effectiveRotationMinutes);
  const countdownText = formatCountdownMmSs(remainingMs);
  const slotWindowText = formatSlotWindow(currentSlot, effectiveRotationMinutes);
  const progressPercent = Math.max(
    0,
    Math.min(
      100,
      Math.round((remainingMs / (effectiveRotationMinutes * 60 * 1000)) * 100)
    )
  );
  const scheduleEval = evaluateAttendanceSchedule(session, nowMs);

  // Generate rotating QR barcode image whenever active, salt, or 5-min slot changes
  useEffect(() => {
    let cancelled = false;
    const renderQr = async () => {
      if (!session.isActive) {
        setQrDataUrl('');
        setCurrentSignature('');
        return;
      }
      try {
        const { payload, signature } = await generateAttendanceQrPayload(
          session.id,
          session.secretSalt,
          currentSlot
        );
        const url = await QRCode.toDataURL(payload, {
          width: 340,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#0F172A',
            light: '#FFFFFF',
          },
        });
        if (!cancelled) {
          setQrDataUrl(url);
          setCurrentSignature(signature);
        }
      } catch {
        if (!cancelled) {
          setQrDataUrl('');
        }
      }
    };
    void renderQr();
    return () => {
      cancelled = true;
    };
  }, [session.isActive, session.id, session.secretSalt, currentSlot]);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  // Ensure camera closes automatically if session gets deactivated, outside schedule, or unmounted
  useEffect(() => {
    if (!session.isActive || !isStudentView || !scheduleEval.canCheckIn) {
      stopCamera();
    }
    return () => stopCamera();
  }, [session.isActive, isStudentView, scheduleEval.canCheckIn]);

  const currentStudent = useMemo(() => {
    if (linkedStudentIds.length > 0) {
      const match = students.find((s) => linkedStudentIds.includes(s.id));
      if (match) return match;
    }
    return students[0] || null;
  }, [students, linkedStudentIds]);

  const todayKey = getTodayDateKey(new Date(nowMs));

  const todayStudentRecord = useMemo(() => {
    if (!currentStudent) return null;
    return (
      records.find(
        (r) => r.dateKey === todayKey && r.studentId === currentStudent.id
      ) || null
    );
  }, [records, todayKey, currentStudent]);

  const studentTargetPoint = useMemo(
    () => resolveAttendanceTargetPoint(session, currentStudent, siteConfig),
    [session, currentStudent, siteConfig]
  );

  const buildCurrentLocationConfig = (): AttendanceLocationConfigPayload | null => {
    const cleanRadius = Math.max(
      20,
      Math.min(
        5000,
        Math.round(
          Number.isFinite(Number(maxRadiusMeters))
            ? Number(maxRadiusMeters)
            : DEFAULT_ATTENDANCE_RADIUS_METERS
        )
      )
    );
    if (locationMode === 'FIXED_POINT') {
      const parsedLat = Number(targetLatInput.trim().replace(',', '.'));
      const parsedLng = Number(targetLngInput.trim().replace(',', '.'));
      if (
        !Number.isFinite(parsedLat) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        !Number.isFinite(parsedLng) ||
        parsedLng < -180 ||
        parsedLng > 180
      ) {
        onStatusToast(
          'Untuk mode Titik Lokasi Khusus, isi koordinat Latitude (-90..90) dan Longitude (-180..180) yang valid atau klik "Ambil GPS Saya Sekarang".',
          'error'
        );
        return null;
      }
      return {
        requireLocation,
        locationMode: 'FIXED_POINT',
        locationLabel:
          locationLabelInput.trim().slice(0, 120) || 'Titik Lokasi Pembina',
        targetLatitude: Number(parsedLat.toFixed(6)),
        targetLongitude: Number(parsedLng.toFixed(6)),
        maxRadiusMeters: cleanRadius,
      };
    }

    return {
      requireLocation,
      locationMode: 'BRANCH_AUTO',
      maxRadiusMeters: cleanRadius,
    };
  };

  const buildCurrentTimeConfig = (): AttendanceTimeConfigPayload | null => {
    const rot = normalizeRotationMinutes(rotationMinutesInput);
    const cleanOpen = openTimeInput.trim() || DEFAULT_ATTENDANCE_OPEN_TIME;
    const cleanClose = closeTimeInput.trim() || DEFAULT_ATTENDANCE_CLOSE_TIME;
    const cleanLate = lateAfterTimeInput.trim();
    const err = validateAttendanceScheduleInputs({
      scheduleEnabled,
      openTime: cleanOpen,
      lateAfterTime: cleanLate,
      closeTime: cleanClose,
    });
    if (err) {
      onStatusToast(err, 'error');
      return null;
    }
    return {
      rotationMinutes: rot,
      scheduleEnabled,
      openTime: cleanOpen,
      closeTime: cleanClose,
      lateAfterTime: cleanLate,
    };
  };

  const handleCaptureStaffGps = async () => {
    setCapturingStaffGps(true);
    setStaffGpsError(null);
    try {
      const gps = await requestDeviceGpsPosition();
      setLocationMode('FIXED_POINT');
      setTargetLatInput(String(gps.latitude));
      setTargetLngInput(String(gps.longitude));
      if (!locationLabelInput.trim()) {
        setLocationLabelInput('Titik Lokasi Pembina Saat Ini');
      }
      onStatusToast(
        `Titik koordinat pembina berhasil diambil (${gps.latitude.toFixed(
          6
        )}, ${gps.longitude.toFixed(6)} · ±${gps.accuracy} m).`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mendapatkan titik GPS saat ini. Pastikan GPS perangkat aktif.';
      const inIframe =
        err instanceof DeviceGpsError
          ? err.inIframe || err.code === 'BLOCKED_BY_FRAME'
          : false;
      setStaffGpsError({ message: msg, inIframe });
      onStatusToast(msg, 'error');
    } finally {
      setCapturingStaffGps(false);
    }
  };

  const requestFreshStudentGps = async (): Promise<{
    latitude: number;
    longitude: number;
    gpsAccuracyMeters: number;
    distanceMeters: number;
    withinRadius: boolean;
  }> => {
    try {
      const gps = await requestDeviceGpsPosition();
      const distanceMeters = calculateDistanceMeters(
        gps.latitude,
        gps.longitude,
        studentTargetPoint.latitude,
        studentTargetPoint.longitude
      );
      const withinRadius = distanceMeters <= studentTargetPoint.maxRadiusMeters;

      setStudentGps({
        lat: gps.latitude,
        lng: gps.longitude,
        accuracy: gps.accuracy,
        distanceMeters,
        withinRadius,
        targetLabel: studentTargetPoint.label,
        maxRadiusMeters: studentTargetPoint.maxRadiusMeters,
        capturedAtIso: new Date().toISOString(),
      });
      setGpsError(null);
      return {
        latitude: gps.latitude,
        longitude: gps.longitude,
        gpsAccuracyMeters: gps.accuracy,
        distanceMeters,
        withinRadius,
      };
    } catch (err) {
      const reason =
        err instanceof Error
          ? err.message
          : 'Sinyal GPS tidak tersedia saat ini. Pastikan GPS perangkat dalam keadaan menyala.';
      setGpsError(reason);
      throw new Error(reason);
    }
  };

  const handleCheckStudentGpsOnly = async () => {
    setCheckingGps(true);
    setGpsError(null);
    try {
      const gps = await requestFreshStudentGps();
      if (gps.withinRadius) {
        onStatusToast(
          `GPS terverifikasi! Jarak Anda ${gps.distanceMeters} m dari ${studentTargetPoint.label} (dalam batas ${studentTargetPoint.maxRadiusMeters} m).`,
          'success'
        );
      } else {
        onStatusToast(
          `Anda berjarak ${gps.distanceMeters} m dari ${studentTargetPoint.label} (batas maksimal ${studentTargetPoint.maxRadiusMeters} m). Mendekatlah ke lokasi bimbel/pembina sebelum scan QR.`,
          'error'
        );
      }
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal membaca GPS.',
        'error'
      );
    } finally {
      setCheckingGps(false);
    }
  };

  const processDecodedQr = async (rawText: string) => {
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    setScanningSubmit(true);
    setScanResultMsg(null);
    try {
      const check = await verifyAttendanceQrPayload(
        rawText,
        session,
        Date.now()
      );
      if (!check.valid) {
        setScanResultMsg({ tone: 'error', text: check.reason });
        onStatusToast(check.reason, 'error');
        return;
      }
      if (!currentStudent) {
        const msg = 'Profil siswa belum tertaut dengan akun ini.';
        setScanResultMsg({ tone: 'error', text: msg });
        onStatusToast(msg, 'error');
        return;
      }

      const mustVerifyLocation = Boolean(session.requireLocation);
      let gpsData: {
        latitude: number;
        longitude: number;
        gpsAccuracyMeters: number;
        distanceMeters: number;
        withinRadius: boolean;
      } | null = null;

      try {
        setCheckingGps(true);
        gpsData = await requestFreshStudentGps();
      } catch (gpsErr) {
        if (mustVerifyLocation) {
          const msg =
            gpsErr instanceof Error
              ? gpsErr.message
              : 'Koordinat GPS wajib aktif untuk melakukan absensi.';
          setScanResultMsg({ tone: 'error', text: msg });
          onStatusToast(msg, 'error');
          stopCamera();
          return;
        }
      } finally {
        setCheckingGps(false);
      }

      if (mustVerifyLocation && gpsData && !gpsData.withinRadius) {
        const msg = `Absen ditolak (anti-curang): posisi GPS Anda berjarak ${gpsData.distanceMeters} m dari ${studentTargetPoint.label}, melebihi batas radius ${studentTargetPoint.maxRadiusMeters} m.`;
        setScanResultMsg({ tone: 'error', text: msg });
        onStatusToast(msg, 'error');
        stopCamera();
        return;
      }

      const detectedDevice = detectAttendanceDeviceLabel();
      await onStudentCheckIn({
        student: currentStudent,
        slotIndex: check.slotIndex,
        tokenUsed: check.signature,
        latitude: gpsData?.latitude,
        longitude: gpsData?.longitude,
        gpsAccuracyMeters: gpsData?.gpsAccuracyMeters,
        deviceInfo: detectedDevice,
      });
      stopCamera();
      const postSchedule = evaluateAttendanceSchedule(session, Date.now());
      const lateNote = postSchedule.isLateNow
        ? ` · Terlambat ${postSchedule.lateMinutes} menit`
        : '';
      setScanResultMsg({
        tone: 'success',
        text: gpsData
          ? `Absen HADIR tercatat untuk ${currentStudent.name} (${getStudentNid(
              currentStudent
            )}) · Terverifikasi GPS ${gpsData.distanceMeters} m dari ${
              studentTargetPoint.label
            }${lateNote}.`
          : `Absen HADIR tercatat untuk ${currentStudent.name} (${getStudentNid(
              currentStudent
            )})${lateNote}.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memproses absensi.';
      setScanResultMsg({ tone: 'error', text: msg });
    } finally {
      setScanningSubmit(false);
      setTimeout(() => {
        scanLockRef.current = false;
      }, 1500);
    }
  };

  const startCameraScanner = async () => {
    if (!session.isActive) {
      onStatusToast(
        'Absensi belum diaktifkan oleh Admin, Pengajar, atau Team IT.',
        'error'
      );
      return;
    }
    if (!scheduleEval.canCheckIn) {
      onStatusToast(
        scheduleEval.reason || 'Di luar jam jadwal absensi yang aktif.',
        'error'
      );
      return;
    }
    setCameraError(null);
    setScanResultMsg(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Unggah Gambar Barcode QR.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      requestAnimationFrame(() => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        void videoRef.current.play();

        const tick = () => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || !streamRef.current) return;

          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth || 480;
            canvas.height = video.videoHeight || 360;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(
                0,
                0,
                canvas.width,
                canvas.height
              );
              const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (decoded && decoded.data) {
                void processDecodedQr(decoded.data);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      });
    } catch {
      setCameraError(
        'Izin kamera ditolak atau kamera tidak tersedia. Silakan izinkan kamera browser atau unggah foto/screenshot QR barcode.'
      );
      stopCamera();
    }
  };

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!session.isActive) {
      onStatusToast(
        'Absensi belum diaktifkan oleh Admin, Pengajar, atau Team IT.',
        'error'
      );
      return;
    }
    if (!scheduleEval.canCheckIn) {
      onStatusToast(
        scheduleEval.reason || 'Di luar jam jadwal absensi yang aktif.',
        'error'
      );
      return;
    }

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 400;
        canvas.height = img.naturalHeight || 400;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height);
        if (!decoded || !decoded.data) {
          const msg =
            'Barcode QR tidak terbaca dari gambar tersebut. Pastikan gambar QR jelas dan tidak terpotong.';
          setScanResultMsg({ tone: 'error', text: msg });
          onStatusToast(msg, 'error');
          return;
        }
        void processDecodedQr(decoded.data);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      onStatusToast('File gambar tidak dapat dibaca.', 'error');
    };
    img.src = objectUrl;
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `QR_Absensi_BC_${todayKey}_Slot_${currentSlot}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onStatusToast('Gambar QR Barcode berhasil diunduh.', 'success');
  };

  const recordsForSelectedDate = useMemo(
    () => records.filter((r) => r.dateKey === selectedDateKey),
    [records, selectedDateKey]
  );

  const recordByStudentOnDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    recordsForSelectedDate.forEach((r) => map.set(r.studentId, r));
    return map;
  }, [recordsForSelectedDate]);

  const filteredStaffStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        getStudentNid(s).toLowerCase().includes(q) ||
        s.program.toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery]);

  const dailyStats = useMemo(() => {
    let hadir = 0;
    let izinSakit = 0;
    students.forEach((s) => {
      const rec = recordByStudentOnDate.get(s.id);
      if (!rec) return;
      if (rec.status === 'HADIR') hadir += 1;
      else izinSakit += 1;
    });
    const belum = Math.max(0, students.length - hadir - izinSakit);
    return { total: students.length, hadir, izinSakit, belum };
  }, [students, recordByStudentOnDate]);

  const handleExportAttendanceExcel = () => {
    const rows = filteredStaffStudents.map((stu, idx) => {
      const rec = recordByStudentOnDate.get(stu.id);
      const punctuality = rec ? evaluateRecordPunctuality(rec, session) : null;
      return {
        No: idx + 1,
        Tanggal: selectedDateKey,
        NID: getStudentNid(stu),
        'Nama Siswa': stu.name,
        Program: stu.program,
        Status: rec ? STATUS_BADGE[rec.status].label : 'Belum Absen',
        Metode: rec
          ? rec.method === 'QR_SCAN'
            ? 'Scan Barcode QR'
            : 'Manual Staf'
          : '-',
        'Waktu Check-in': rec
          ? new Date(rec.checkedInAtIso).toLocaleTimeString('id-ID')
          : '-',
        'Keterangan Waktu': punctuality ? punctuality.label : '-',
        'Titik Koordinat Siswa': rec
          ? formatCoordinates(rec.latitude, rec.longitude)
          : '-',
        'Jarak dari Lokasi (m)':
          rec?.distanceMeters !== undefined ? rec.distanceMeters : '-',
        'Akurasi GPS (m)':
          rec?.gpsAccuracyMeters !== undefined ? rec.gpsAccuracyMeters : '-',
        'Verifikasi Lokasi':
          rec?.locationVerified === true
            ? 'Dalam Radius'
            : rec?.locationVerified === false
            ? 'Luar Radius'
            : '-',
        'Lokasi Target': rec?.locationLabel || '-',
        'Perangkat (Device)': rec?.deviceInfo || '-',
        'Diverifikasi Oleh': rec?.verifiedByName || '-',
      };
    });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 15 },
      { wch: 24 },
      { wch: 12 },
      { wch: 14 },
      { wch: 18 },
      { wch: 16 },
      { wch: 18 },
      { wch: 24 },
      { wch: 18 },
      { wch: 15 },
      { wch: 16 },
      { wch: 24 },
      { wch: 28 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Absensi Siswa');
    const fileName = `Absensi_Bintang_Cendekia_${selectedDateKey}.xlsx`;
    XLSX.writeFile(wb, fileName);
    onStatusToast(`Rekap absensi Excel diunduh (${fileName}).`, 'success');
  };

  const studentHistoryRecords = useMemo(() => {
    if (!currentStudent) return [];
    return records
      .filter((r) => r.studentId === currentStudent.id)
      .sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso));
  }, [records, currentStudent]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-md border ${
                session.isActive
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>
                {session.isActive
                  ? `Sesi Absen Aktif · Rotasi ${effectiveRotationMinutes} Menit`
                  : 'Sesi Absen Belum Diaktifkan'}
              </span>
            </span>
            {session.scheduleEnabled && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-md border bg-sky-50 dark:bg-sky-950/50 text-[#0F4C81] dark:text-sky-300 border-sky-200 dark:border-sky-800">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  Jadwal {scheduleEval.openTime} – {scheduleEval.closeTime}
                  {scheduleEval.lateAfterTime
                    ? ` (Batas Tepat Waktu ${scheduleEval.lateAfterTime})`
                    : ''}
                </span>
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Absensi Barcode &amp; Pengaturan Waktu
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {canManageSession
              ? `Atur interval rotasi barcode (${effectiveRotationMinutes} menit), jam buka/tutup absensi, dan batas tepat waktu. Siswa hanya bisa scan saat sesi diaktifkan.`
              : `Scan barcode QR yang ditampilkan pembina/admin untuk mencatat kehadiran hari ini. Barcode berganti otomatis setiap ${effectiveRotationMinutes} menit.`}
          </p>
        </div>

        {canManageSession && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={toggling}
              onClick={async () => {
                const nextActive = !session.isActive;
                const locCfg = nextActive ? buildCurrentLocationConfig() : undefined;
                if (nextActive && !locCfg) return;
                const timeCfg = nextActive ? buildCurrentTimeConfig() : undefined;
                if (nextActive && !timeCfg) return;
                setToggling(true);
                try {
                  await onToggleSession(
                    nextActive,
                    sessionTitleInput,
                    locCfg || undefined,
                    timeCfg || undefined
                  );
                } finally {
                  setToggling(false);
                }
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 ${
                session.isActive
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-teal-600 hover:bg-teal-700 text-white'
              }`}
            >
              {session.isActive ? (
                <>
                  <PowerOff className="w-4 h-4" />
                  <span>{toggling ? 'Memproses...' : 'Nonaktifkan Absen'}</span>
                </>
              ) : (
                <>
                  <Power className="w-4 h-4" />
                  <span>{toggling ? 'Mengaktifkan...' : 'Aktifkan Absen Siswa'}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* STAFF VIEW: Rotating QR Generator & Attendance Recap */}
      {canManageSession && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* QR Barcode Presenter Card */}
            <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                    <span>QR Barcode Absensi</span>
                  </h2>
                  {session.isActive && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono font-bold rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      <Clock className="w-3 h-3" />
                      <span>{countdownText}</span>
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Judul Kegiatan / Sesi Latihan
                  </label>
                  <input
                    type="text"
                    value={sessionTitleInput}
                    onChange={(e) => setSessionTitleInput(e.target.value)}
                    maxLength={160}
                    placeholder="Absensi Pembinaan Harian Bintang Cendikia"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>

                {/* Attendance Time & Schedule Settings */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <Clock className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
                      <span>Pengaturan Waktu &amp; Jadwal Absensi</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Rotasi {rotationMinutesInput} mnt
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Interval Ganti Barcode QR
                    </label>
                    <select
                      value={rotationMinutesInput}
                      onChange={(e) =>
                        setRotationMinutesInput(Number(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                    >
                      {ALLOWED_ROTATION_MINUTES.map((mins) => (
                        <option key={mins} value={mins}>
                          {mins} menit
                          {mins === 5 ? ' (Disarankan)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pt-1 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <input
                        type="checkbox"
                        checked={scheduleEnabled}
                        onChange={(e) => setScheduleEnabled(e.target.checked)}
                        className="rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                      />
                      <span>Batasi Jam Buka &amp; Tutup Absensi</span>
                    </label>

                    {scheduleEnabled && (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTimeInput('06:30');
                              setLateAfterTimeInput('07:30');
                              setCloseTimeInput('09:00');
                            }}
                            className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                          >
                            Preset: Pagi (06:30–09:00)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTimeInput('13:00');
                              setLateAfterTimeInput('13:30');
                              setCloseTimeInput('15:30');
                            }}
                            className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                          >
                            Preset: Siang (13:00–15:30)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTimeInput('15:30');
                              setLateAfterTimeInput('16:00');
                              setCloseTimeInput('18:00');
                            }}
                            className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                          >
                            Preset: Sore (15:30–18:00)
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Jam Buka
                            </label>
                            <input
                              type="time"
                              value={openTimeInput}
                              onChange={(e) => setOpenTimeInput(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Batas Tepat Waktu
                            </label>
                            <input
                              type="time"
                              value={lateAfterTimeInput}
                              onChange={(e) =>
                                setLateAfterTimeInput(e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                              Jam Tutup
                            </label>
                            <input
                              type="time"
                              value={closeTimeInput}
                              onChange={(e) =>
                                setCloseTimeInput(e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          Scan di luar jam buka/tutup ditolak otomatis. Scan lewat{' '}
                          <strong>Batas Tepat Waktu</strong> (kosongkan jika tidak perlu) tetap diterima namun ditandai{' '}
                          <strong>Terlambat</strong>.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Anti-Cheat GPS Geofence Controls */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <input
                        type="checkbox"
                        checked={requireLocation}
                        onChange={(e) => setRequireLocation(e.target.checked)}
                        className="rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                      />
                      <MapPin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>Wajib Titik Koordinat GPS Siswa (Anti-Curang)</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Mode Lokasi Target
                      </label>
                      <select
                        value={locationMode}
                        onChange={(e) =>
                          setLocationMode(
                            e.target.value as AttendanceLocationMode
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                      >
                        <option value="BRANCH_AUTO">
                          Sesuai Cabang Siswa (Otomatis)
                        </option>
                        <option value="FIXED_POINT">
                          Titik Koordinat Khusus (GPS Pembina/Lapangan)
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Radius Maksimal di Lokasi
                      </label>
                      <select
                        value={maxRadiusMeters}
                        onChange={(e) =>
                          setMaxRadiusMeters(Number(e.target.value))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                      >
                        <option value={50}>50 meter (Sangat Ketat)</option>
                        <option value={100}>100 meter</option>
                        <option value={150}>150 meter (Disarankan)</option>
                        <option value={250}>250 meter (Lapangan Luas)</option>
                        <option value={500}>500 meter</option>
                        <option value={1000}>1.000 meter</option>
                      </select>
                    </div>
                  </div>

                  {locationMode === 'FIXED_POINT' && (
                    <div className="space-y-2 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Titik Koordinat Khusus
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowStaffMapPicker((v) => !v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100"
                          >
                            <MapPin className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                            <span>{showStaffMapPicker ? 'Tutup Peta' : 'Pilih di Peta'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={capturingStaffGps}
                            onClick={() => void handleCaptureStaffGps()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-sky-50 dark:bg-sky-950/60 text-[#0F4C81] dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-md hover:bg-sky-100 disabled:opacity-60"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>
                              {capturingStaffGps
                                ? 'Mengambil GPS...'
                                : 'Ambil GPS Saya Sekarang'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {staffGpsError && (
                        <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200 space-y-2">
                          <p className="leading-relaxed">{staffGpsError.message}</p>
                          <div className="flex flex-wrap items-center gap-2">
                            {typeof window !== 'undefined' && (
                              <a
                                href={window.location.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0F4C81] text-white font-semibold hover:bg-[#0c3d68]"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Buka Aplikasi di Tab Baru</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowStaffMapPicker(true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-semibold hover:bg-amber-100"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>Pilih Manual di Peta</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {siteConfig && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setLocationLabelInput('Sekretariat Pusat');
                              setTargetLatInput(
                                String(siteConfig.profile.latitude ?? 0.507068)
                              );
                              setTargetLngInput(
                                String(
                                  siteConfig.profile.longitude ?? 101.447779
                                )
                              );
                              setStaffGpsError(null);
                            }}
                            className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                          >
                            Preset: Pusat
                          </button>
                          {(siteConfig.branches || [])
                            .filter(
                              (b) =>
                                typeof b.latitude === 'number' &&
                                typeof b.longitude === 'number'
                            )
                            .map((b) => (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => {
                                  setLocationLabelInput(b.name);
                                  setTargetLatInput(String(b.latitude));
                                  setTargetLngInput(String(b.longitude));
                                  setStaffGpsError(null);
                                }}
                                className="px-2 py-0.5 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                              >
                                Preset: {b.name}
                              </button>
                            ))}
                        </div>
                      )}

                      <input
                        type="text"
                        maxLength={120}
                        value={locationLabelInput}
                        onChange={(e) => setLocationLabelInput(e.target.value)}
                        placeholder="Nama Lokasi (mis. MAN 3 Nganjuk / Lapangan Latihan)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={targetLatInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            const parsed = parseCoordinatesOrMapsUrl(val);
                            if (parsed) {
                              setTargetLatInput(String(parsed.latitude));
                              setTargetLngInput(String(parsed.longitude));
                              setStaffGpsError(null);
                            } else {
                              setTargetLatInput(val);
                            }
                          }}
                          placeholder="Latitude / Paste link Maps"
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={targetLngInput}
                          onChange={(e) => setTargetLngInput(e.target.value)}
                          placeholder="Longitude (101.38...)"
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                        />
                      </div>

                      {showStaffMapPicker && (
                        <div className="pt-1">
                          <BimbelLocationMap
                            name={locationLabelInput || 'Titik Lokasi Absensi'}
                            address="Klik atau geser pin di peta untuk menentukan titik koordinat absensi"
                            latitude={
                              Number.isFinite(Number(targetLatInput)) && targetLatInput.trim() !== ''
                                ? Number(targetLatInput)
                                : siteConfig?.profile.latitude ?? 0.507068
                            }
                            longitude={
                              Number.isFinite(Number(targetLngInput)) && targetLngInput.trim() !== ''
                                ? Number(targetLngInput)
                                : siteConfig?.profile.longitude ?? 101.447779
                            }
                            editable
                            heightClass="h-[240px]"
                            onSelectLocation={({ lat, lng, formattedAddress }) => {
                              setTargetLatInput(String(lat));
                              setTargetLngInput(String(lng));
                              setStaffGpsError(null);
                              if (formattedAddress && !locationLabelInput.trim()) {
                                setLocationLabelInput(formattedAddress.slice(0, 120));
                              }
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {onSaveLocationSettings && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingLocation}
                        onClick={async () => {
                          const locCfg = buildCurrentLocationConfig();
                          if (!locCfg) return;
                          const timeCfg = buildCurrentTimeConfig();
                          if (!timeCfg) return;
                          setSavingLocation(true);
                          try {
                            await onSaveLocationSettings(
                              sessionTitleInput,
                              locCfg,
                              timeCfg
                            );
                          } finally {
                            setSavingLocation(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-60"
                      >
                        <Save className="w-3 h-3" />
                        <span>
                          {savingLocation
                            ? 'Menyimpan...'
                            : 'Simpan Pengaturan Waktu & Lokasi'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {session.isActive ? (
                <div className="flex flex-col items-center text-center py-3 space-y-3">
                  {scheduleEval.scheduleEnabled && (
                    <div
                      className={`w-full px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                        !scheduleEval.canCheckIn
                          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                          : scheduleEval.isLateNow
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                          : 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200'
                      }`}
                    >
                      <span className="font-semibold">
                        {scheduleEval.status === 'BEFORE_OPEN'
                          ? `Menunggu Jam Buka (${scheduleEval.openTime})`
                          : scheduleEval.status === 'CLOSED'
                          ? `Jadwal Hari Ini Ditutup (${scheduleEval.closeTime})`
                          : scheduleEval.status === 'LATE_WINDOW'
                          ? `Masa Terlambat (Lewat ${scheduleEval.lateAfterTime})`
                          : `Jadwal Aktif (${scheduleEval.openTime}–${scheduleEval.closeTime})`}
                      </span>
                      <span className="font-mono text-[11px]">
                        {scheduleEval.status === 'BEFORE_OPEN'
                          ? `Buka dlm ${formatCountdownHhMmSs(scheduleEval.msUntilOpen)}`
                          : scheduleEval.canCheckIn
                          ? `Tutup dlm ${formatCountdownHhMmSs(scheduleEval.msUntilClose)}`
                          : 'Scan siswa terkunci'}
                      </span>
                    </div>
                  )}

                  <div className="p-3 bg-white rounded-2xl border-2 border-slate-200 shadow-sm">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="QR Code Absensi Bintang Cendekia"
                        className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
                      />
                    ) : (
                      <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400">
                        Menyiapkan QR Barcode...
                      </div>
                    )}
                  </div>

                  {/* Configurable Rotation Countdown Bar */}
                  <div className="w-full max-w-xs space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        Jendela Aktif: <strong className="text-slate-800 dark:text-slate-200">{slotWindowText}</strong>
                      </span>
                      <span className="font-mono font-bold text-[#0F4C81] dark:text-sky-400">
                        {countdownText}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F4C81] dark:bg-sky-500 transition-all duration-700"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Barcode berganti otomatis setiap {effectiveRotationMinutes} menit · Kode Sesi:{' '}
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {currentSignature.slice(0, 8)}
                      </span>
                    </p>
                    <p className="text-[11px] text-teal-700 dark:text-teal-400">
                      Diaktifkan oleh {session.activatedByName} (
                      {ROLE_DISPLAY[session.activatedByRole] || session.activatedByRole})
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={rotating}
                      onClick={async () => {
                        setRotating(true);
                        try {
                          await onRotateSalt();
                        } finally {
                          setRotating(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`}
                      />
                      <span>Acak Ulang Barcode</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadQrPng}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh QR PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFullscreenQr(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Tampilkan Besar</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                  <Lock className="w-8 h-8 text-slate-400 mx-auto" />
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      Barcode Absensi Saat Ini Nonaktif
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto">
                      Klik tombol <strong>Aktifkan Absen Siswa</strong> di atas agar barcode QR muncul dan siswa dapat melakukan scan absensi.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Staff Daily Attendance List & Manual Control */}
            <div className="xl:col-span-7 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Total Siswa
                  </p>
                  <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                    {dailyStats.total}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hadir
                  </p>
                  <p className="text-xl font-bold font-mono text-teal-700 dark:text-teal-400 mt-1">
                    {dailyStats.hadir}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Izin / Sakit
                  </p>
                  <p className="text-xl font-bold font-mono text-[#0F4C81] dark:text-sky-400 mt-1">
                    {dailyStats.izinSakit}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum Absen
                  </p>
                  <p className="text-xl font-bold font-mono text-rose-600 dark:text-rose-400 mt-1">
                    {dailyStats.belum}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                    <span>Rekap Kehadiran Siswa ({selectedDateKey})</span>
                  </h2>
                  <button
                    type="button"
                    onClick={handleExportAttendanceExcel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 whitespace-nowrap self-start sm:self-auto"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    <span>Unduh Excel Absensi</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama, NID, program..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <input
                    type="date"
                    value={selectedDateKey}
                    onChange={(e) => setSelectedDateKey(e.target.value)}
                    className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="overflow-x-auto custom-scrollbar max-h-[420px]">
                  <table className="w-full text-left border-collapse text-xs min-w-[900px]">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                      <tr>
                        <th className="px-3 py-2.5">Siswa &amp; NID</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Metode &amp; Waktu</th>
                        <th className="px-3 py-2.5">Perangkat (Device)</th>
                        <th className="px-3 py-2.5">Titik Koordinat GPS</th>
                        <th className="px-3 py-2.5 text-right">Ubah Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredStaffStudents.map((stu) => {
                        const rec = recordByStudentOnDate.get(stu.id);
                        const isBusy = markingStudentId === stu.id;
                        const mapUrl = rec
                          ? buildGoogleMapsPinUrl(rec.latitude, rec.longitude)
                          : null;
                        const isMobileDevice = Boolean(
                          rec?.deviceInfo &&
                            /(Android|iPhone|iPad|Mobile)/i.test(rec.deviceInfo)
                        );
                        return (
                          <tr
                            key={stu.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-3 py-2.5">
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                {stu.name}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                NID {getStudentNid(stu)} · {stu.program}
                              </p>
                            </td>
                            <td className="px-3 py-2.5">
                              {rec ? (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                                    STATUS_BADGE[rec.status].className
                                  }`}
                                >
                                  {STATUS_BADGE[rec.status].label}
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700">
                                  Belum Absen
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                              {rec ? (
                                <div className="space-y-0.5">
                                  <p className="font-medium">
                                    {rec.method === 'QR_SCAN'
                                      ? 'Scan Barcode'
                                      : 'Manual Staf'}
                                  </p>
                                  <p className="text-[11px] text-slate-400 font-mono">
                                    {new Date(
                                      rec.checkedInAtIso
                                    ).toLocaleTimeString('id-ID', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit',
                                    })}
                                  </p>
                                  {(() => {
                                    const p = evaluateRecordPunctuality(rec, session);
                                    if (!p) return null;
                                    return (
                                      <span
                                        className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                                          p.isLate
                                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                            : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                        }`}
                                      >
                                        {p.label}
                                      </span>
                                    );
                                  })()}
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {rec ? (
                                rec.deviceInfo ? (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                                    {isMobileDevice ? (
                                      <Smartphone className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                                    ) : (
                                      <Monitor className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                                    )}
                                    <span>{rec.deviceInfo}</span>
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">
                                    Tidak tercatat
                                  </span>
                                )
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {rec &&
                              rec.latitude !== undefined &&
                              rec.longitude !== undefined ? (
                                <div className="space-y-0.5">
                                  {mapUrl ? (
                                    <a
                                      href={mapUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                                    >
                                      <MapPin className="w-3 h-3 shrink-0" />
                                      <span>
                                        {formatCoordinates(
                                          rec.latitude,
                                          rec.longitude
                                        )}
                                      </span>
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    </a>
                                  ) : (
                                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                      {formatCoordinates(
                                        rec.latitude,
                                        rec.longitude
                                      )}
                                    </span>
                                  )}
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {rec.distanceMeters !== undefined
                                      ? `${rec.distanceMeters} m`
                                      : '-'}
                                    {rec.locationLabel
                                      ? ` · ${rec.locationLabel}`
                                      : ''}
                                    {rec.gpsAccuracyMeters !== undefined
                                      ? ` · ±${rec.gpsAccuracyMeters} m`
                                      : ''}
                                  </p>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  {rec?.method === 'MANUAL'
                                    ? 'Dicatat manual staf'
                                    : '-'}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                {(['HADIR', 'IZIN', 'SAKIT'] as const).map(
                                  (st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      disabled={isBusy}
                                      onClick={async () => {
                                        setMarkingStudentId(stu.id);
                                        try {
                                          await onManualMarkAttendance({
                                            student: stu,
                                            dateKey: selectedDateKey,
                                            status: st,
                                          });
                                        } finally {
                                          setMarkingStudentId(null);
                                        }
                                      }}
                                      className={`px-2 py-1 text-[11px] font-semibold rounded border transition-colors ${
                                        rec?.status === st
                                          ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                                      }`}
                                    >
                                      {STATUS_BADGE[st].label}
                                    </button>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* STUDENT VIEW: Scan Barcode Only When Session Activated by Admin / Pengajar / Team IT */}
      {isStudentView && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Scan Barcode Absensi
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Siswa:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {currentStudent?.name || '-'}
                  </strong>{' '}
                  {currentStudent && `(NID ${getStudentNid(currentStudent)})`}
                </p>
              </div>
              {todayStudentRecord && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    Sudah Absen ({STATUS_BADGE[todayStudentRecord.status].label})
                  </span>
                </span>
              )}
            </div>

            {!session.isActive ? (
              <div className="py-10 px-5 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 space-y-3">
                <Lock className="w-10 h-10 text-slate-400 mx-auto" />
                <div>
                  <p className="text-base font-bold text-slate-800 dark:text-slate-100">
                    Absensi Barcode Belum Diaktifkan
                  </p>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto leading-relaxed">
                    Anda hanya dapat melakukan scan barcode absensi setelah sesi absen diaktifkan oleh <strong>Admin</strong>, <strong>Pengajar</strong>, atau <strong>Team IT</strong>.
                  </p>
                </div>
              </div>
            ) : !scheduleEval.canCheckIn ? (
              <div className="py-10 px-5 text-center rounded-xl border border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 space-y-3">
                <Clock className="w-10 h-10 text-amber-600 dark:text-amber-400 mx-auto" />
                <div>
                  <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {scheduleEval.status === 'BEFORE_OPEN'
                      ? 'Jadwal Absensi Belum Dibuka'
                      : 'Waktu Absensi Hari Ini Sudah Berakhir'}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-md mx-auto leading-relaxed">
                    {scheduleEval.reason}
                  </p>
                  <p className="text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 mt-2">
                    {scheduleEval.status === 'BEFORE_OPEN'
                      ? `Dibuka dalam ${formatCountdownHhMmSs(scheduleEval.msUntilOpen)} (Pukul ${scheduleEval.openTime})`
                      : `Jadwal hari ini: ${scheduleEval.openTime} – ${scheduleEval.closeTime}`}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-[#0F4C81] dark:text-sky-300 font-semibold">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{session.sessionTitle} · Aktif</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-mono">
                    <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Ganti barcode dalam {countdownText}</span>
                  </div>
                </div>

                {scheduleEval.scheduleEnabled && (
                  <div
                    className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                      scheduleEval.isLateNow
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                        : 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200'
                    }`}
                  >
                    <div>
                      <span className="font-semibold">
                        Jadwal Absen: {scheduleEval.openTime} – {scheduleEval.closeTime}
                      </span>
                      {scheduleEval.isLateNow ? (
                        <span>
                          {' '}
                          · Lewat batas tepat waktu ({scheduleEval.lateAfterTime}), scan dicatat{' '}
                          <strong>Terlambat {scheduleEval.lateMinutes} menit</strong>
                        </span>
                      ) : scheduleEval.lateAfterTime ? (
                        <span> · Batas tepat waktu s/d {scheduleEval.lateAfterTime}</span>
                      ) : null}
                    </div>
                    <span className="font-mono font-semibold">
                      Sisa {formatCountdownHhMmSs(scheduleEval.msUntilClose)}
                    </span>
                  </div>
                )}

                {/* Anti-Cheat Student GPS Verification Box */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                      <span>
                        Verifikasi Titik Koordinat GPS (
                        {session.requireLocation ? 'Wajib' : 'Opsional'})
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={checkingGps}
                      onClick={() => void handleCheckStudentGpsOnly()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#0F4C81] dark:text-sky-300 rounded-md hover:bg-slate-100 disabled:opacity-60"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>
                        {checkingGps ? 'Membaca GPS...' : 'Cek Titik GPS Saya'}
                      </span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Lokasi Target:{' '}
                    <strong>{studentTargetPoint.label}</strong> · Batas radius{' '}
                    <strong className="font-mono">
                      {studentTargetPoint.maxRadiusMeters} m
                    </strong>{' '}
                    ({formatCoordinates(
                      studentTargetPoint.latitude,
                      studentTargetPoint.longitude
                    )})
                  </p>

                  {studentGps && (
                    <div
                      className={`px-3 py-2 rounded-lg border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                        studentGps.withinRadius
                          ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200'
                          : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      <div>
                        <span className="font-semibold">
                          {studentGps.withinRadius
                            ? 'Di dalam radius lokasi'
                            : 'Di luar batas radius'}
                        </span>{' '}
                        · Jarak:{' '}
                        <strong className="font-mono">
                          {studentGps.distanceMeters} m
                        </strong>
                        {studentGps.accuracy !== undefined
                          ? ` (±${studentGps.accuracy} m)`
                          : ''}
                      </div>
                      {buildGoogleMapsPinUrl(studentGps.lat, studentGps.lng) && (
                        <a
                          href={
                            buildGoogleMapsPinUrl(
                              studentGps.lat,
                              studentGps.lng
                            ) || '#'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono font-semibold underline"
                        >
                          <span>
                            {formatCoordinates(studentGps.lat, studentGps.lng)}
                          </span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {gpsError && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">
                      {gpsError}
                    </p>
                  )}
                </div>

                {scanResultMsg && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex items-start gap-2 ${
                      scanResultMsg.tone === 'success'
                        ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200'
                        : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    {scanResultMsg.tone === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{scanResultMsg.text}</span>
                  </div>
                )}

                {cameraError && (
                  <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
                    {cameraError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  {!cameraActive ? (
                    <button
                      type="button"
                      disabled={scanningSubmit}
                      onClick={() => void startCameraScanner()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Buka Kamera Scan Barcode</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 transition-colors"
                    >
                      <CameraOff className="w-4 h-4" />
                      <span>Tutup Kamera</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={scanningSubmit}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Unggah Gambar QR</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadQrImage}
                    className="hidden"
                  />
                </div>

                {cameraActive && (
                  <div className="relative rounded-xl overflow-hidden border-2 border-[#0F4C81] bg-black aspect-video max-h-80 w-full flex items-center justify-center">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-44 h-44 border-2 border-teal-400/90 rounded-2xl shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
                    </div>
                  </div>
                )}
                <canvas ref={canvasRef} className="hidden" />
              </div>
            )}
          </div>

          {/* Student Attendance History */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Riwayat Absensi Saya
            </h2>
            {studentHistoryRecords.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                Belum ada riwayat absensi tercatat.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto custom-scrollbar">
                {studentHistoryRecords.map((rec) => {
                  const p = evaluateRecordPunctuality(rec, session);
                  return (
                    <div
                      key={rec.id}
                      className="py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {rec.dateKey} ·{' '}
                          {new Date(rec.checkedInAtIso).toLocaleTimeString(
                            'id-ID',
                            {
                              hour: '2-digit',
                              minute: '2-digit',
                            }
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {rec.method === 'QR_SCAN'
                            ? 'Scan Barcode QR'
                            : 'Dicatat Staf'}
                          {rec.deviceInfo ? ` · ${rec.deviceInfo}` : ''}
                          {rec.distanceMeters !== undefined
                            ? ` · ${rec.distanceMeters} m`
                            : ''}
                          {p ? ` · ${p.label}` : ''}
                        </p>
                        {rec.latitude !== undefined &&
                          rec.longitude !== undefined && (
                            <p className="text-[10px] font-mono text-slate-400">
                              {formatCoordinates(rec.latitude, rec.longitude)}
                            </p>
                          )}
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${
                          STATUS_BADGE[rec.status].className
                        }`}
                      >
                        {STATUS_BADGE[rec.status].label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen QR Presentation Modal */}
      {fullscreenQr && session.isActive && qrDataUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setFullscreenQr(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 sm:p-8 max-w-md w-full text-center space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0F4C81] dark:text-sky-400">
                Absensi Barcode {effectiveRotationMinutes} Menit
              </span>
              <button
                type="button"
                onClick={() => setFullscreenQr(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {session.sessionTitle}
            </p>
            {scheduleEval.scheduleEnabled && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Jadwal: {scheduleEval.openTime} – {scheduleEval.closeTime}
                {scheduleEval.lateAfterTime
                  ? ` · Tepat Waktu s/d ${scheduleEval.lateAfterTime}`
                  : ''}
              </p>
            )}
            <div className="p-4 bg-white rounded-2xl border border-slate-200 inline-block mx-auto">
              <img
                src={qrDataUrl}
                alt="QR Barcode Absensi Layar Penuh"
                className="w-72 h-72 object-contain"
              />
            </div>
            <div className="space-y-1">
              <p className="text-lg font-mono font-bold text-[#0F4C81] dark:text-sky-400">
                Berganti dalam {countdownText}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Jendela Waktu: {slotWindowText} · Kode {currentSignature.slice(0, 8)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
