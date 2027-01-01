import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LogIn,
  Sun,
  Moon,
  ArrowRight,
  Phone,
  Mail,
  MapPin,
  Clock,
  CheckCircle2,
  Camera,
  AlertTriangle,
  ShieldCheck,
  Award,
  X,
  Plus,
  Trash2,
  FileCheck2,
  Printer,
  ArrowLeft,
  UserPlus,
  Navigation,
  LocateFixed,
  Copy,
  Check,
  ExternalLink,
  Calendar,
  CalendarClock,
  Building2,
  MessageCircle,
  Pause,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';
import { BimbelLocationMap, LatLngPoint } from './BimbelLocationMap';
import { PWAInstallButton } from './PWAInstallButton';
import { requestDeviceGpsPosition } from '../lib/attendance';
import {
  EducationHistoryRecord,
  GenderType,
  ProgramType,
  RegistrationFieldConfig,
  SchoolStatusType,
  SiteConfigData,
  StudentRegistration,
  TrainingGalleryCategory,
  TrainingGalleryItem,
} from '../types';
import {
  REFERRAL_SOURCE_MAX_LENGTH,
  REFERRAL_SOURCE_OPTIONS,
  resolveSiteImageUrl,
} from '../data/siteDefaults';
import {
  checkRedBackgroundPhoto,
  compressImageFile,
  RedBackgroundCheckResult,
} from '../lib/imageUtils';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import {
  getBranchOptions,
  PRIMARY_BRANCH_ID,
  resolveBranchSelection,
} from '../lib/branches';
import {
  formatBirthPlaceDate,
  formatIndonesianBirthDate,
  splitBirthPlaceDate,
} from '../lib/birthInfo';

interface PublicPortalScreenProps {
  siteConfig: SiteConfigData;
  viewMode: 'profile' | 'register';
  onChangeViewMode: (mode: 'profile' | 'register') => void;
  onGoToLogin: () => void;
  onGoToTeamItLogin?: () => void;
  onGoToParticipantLogin?: () => void;
  onSubmitRegistration: (
    payload: Omit<StudentRegistration, 'createdAt' | 'updatedAt'>
  ) => Promise<StudentRegistration>;
  isDark: boolean;
  onToggleTheme: () => void;
}

const EMPTY_EDUCATION: EducationHistoryRecord = {
  sd: '',
  sdYear: '',
  smp: '',
  smpYear: '',
  sma: '',
  smaYear: '',
  pt: '',
  ptYear: '',
};

const TRAINING_CATEGORIES: Array<'ALL' | TrainingGalleryCategory> = [
  'ALL',
  'Fisik & Samapta',
  'Kelas Akademik SKD',
  'Psikotes & Wawancara',
  'Simulasi CAT',
];

const ACTIVITY_KEYWORDS: Array<{ key: string; label: string; pattern: RegExp }> = [
  { key: 'act:pull-up', label: 'Pull-Up', pattern: /\bpull[\s-]?up\b/i },
  { key: 'act:push-up', label: 'Push-Up', pattern: /\bpush[\s-]?up\b/i },
  { key: 'act:sit-up', label: 'Sit-Up', pattern: /\bsit[\s-]?up\b/i },
  { key: 'act:shuttle-run', label: 'Shuttle Run', pattern: /\bshuttle[\s-]?run\b/i },
  { key: 'act:lari', label: 'Lari', pattern: /\blari\b/i },
  { key: 'act:renang', label: 'Renang', pattern: /\brenang\b/i },
  { key: 'act:skd', label: 'SKD', pattern: /\b(skd|twk|tiu|tkp)\b/i },
  { key: 'act:psikotes', label: 'Psikotes', pattern: /\b(psikotes|wawancara)\b/i },
  { key: 'act:cat', label: 'Try Out CAT', pattern: /\b(try[\s-]?out|tryout|cat)\b/i },
];

function getMatchingActivities(item: TrainingGalleryItem): Array<{ key: string; label: string }> {
  const hay = `${item.title || ''} ${item.description || ''} ${item.category || ''}`;
  return ACTIVITY_KEYWORDS.filter((kw) => kw.pattern.test(hay)).map(({ key, label }) => ({
    key,
    label,
  }));
}

export const PublicPortalScreen: React.FC<PublicPortalScreenProps> = ({
  siteConfig,
  viewMode,
  onChangeViewMode,
  onGoToLogin,
  onGoToTeamItLogin,
  onGoToParticipantLogin,
  onSubmitRegistration,
  isDark,
  onToggleTheme,
}) => {
  const {
    profile,
    trainingGallery,
    alumniGallery,
    trainingSchedule = [],
    branches = [],
    formFields,
  } = siteConfig;

  const [galleryTab, setGalleryTab] = useState<'ALL' | 'latihan' | 'alumni'>('ALL');
  const [trainingFilter, setTrainingFilter] = useState<string>('ALL');
  const [alumniFilter, setAlumniFilter] = useState<string>('ALL');
  const [scheduleFilter, setScheduleFilter] = useState<'ALL' | TrainingGalleryCategory>('ALL');
  const [lightboxItem, setLightboxItem] = useState<TrainingGalleryItem | null>(null);
  const [showAllTraining, setShowAllTraining] = useState(false);
  const [showAllAlumni, setShowAllAlumni] = useState(false);

  // Registration Form State
  const [selectedBranchId, setSelectedBranchId] = useState<string>(PRIMARY_BRANCH_ID);
  const [program, setProgram] = useState<Exclude<ProgramType, 'TNI/POLRI'>>('TNI');
  const [gender, setGender] = useState<GenderType>('PUTRA');
  const [fullName, setFullName] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const birthDateInputRef = useRef<HTMLInputElement>(null);
  const [ethnicity, setEthnicity] = useState('');
  const [religion, setReligion] = useState('Islam');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [email, setEmail] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [fatherJob, setFatherJob] = useState('');
  const [motherName, setMotherName] = useState('');
  const [motherJob, setMotherJob] = useState('');
  const [siblingNames, setSiblingNames] = useState('');
  const [schoolStatus, setSchoolStatus] = useState<SchoolStatusType>('MASIH_SEKOLAH');
  const [schoolDetail, setSchoolDetail] = useState('');
  const [educationHistory, setEducationHistory] =
    useState<EducationHistoryRecord>(EMPTY_EDUCATION);
  const [courses, setCourses] = useState<string[]>(['', '', '', '']);
  const [achievements, setAchievements] = useState<string[]>(['', '', '']);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [redCheck, setRedCheck] = useState<RedBackgroundCheckResult | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [referralSource, setReferralSource] = useState('');
  const [referralOther, setReferralOther] = useState('');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [submittedRecord, setSubmittedRecord] = useState<StudentRegistration | null>(null);
  const [redirectSeconds, setRedirectSeconds] = useState(5);
  const [redirectPaused, setRedirectPaused] = useState(false);

  // GPS, Multi-Branch & Visitor Location State
  const [visitorCoords, setVisitorCoords] = useState<LatLngPoint | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [selectedLocationId, setSelectedLocationId] = useState<string>('pusat');

  const campusLat =
    typeof profile.latitude === 'number' && Number.isFinite(profile.latitude)
      ? profile.latitude
      : -7.67925;
  const campusLng =
    typeof profile.longitude === 'number' && Number.isFinite(profile.longitude)
      ? profile.longitude
      : 111.9272;

  const allLocations = useMemo(() => {
    const primary = {
      id: 'pusat',
      name: `${profile.name} (Sekretariat Pusat)`,
      shortName: 'Sekretariat Pusat',
      address: profile.address,
      latitude: campusLat,
      longitude: campusLng,
      mapsUrl: profile.mapsUrl || 'https://maps.app.goo.gl/5vbP8k4FhDkeW5qf9',
      locationNotes: profile.locationNotes,
      phone: profile.phone,
      whatsapp: profile.whatsapp,
      operatingHours: profile.operatingHours,
      isPrimary: true,
    };
    const branchList = (branches || []).map((b) => ({
      id: b.id,
      name: b.name,
      shortName: b.name,
      address: b.address,
      latitude:
        typeof b.latitude === 'number' && Number.isFinite(b.latitude)
          ? b.latitude
          : campusLat,
      longitude:
        typeof b.longitude === 'number' && Number.isFinite(b.longitude)
          ? b.longitude
          : campusLng,
      mapsUrl: '',
      locationNotes: b.locationNotes,
      phone: b.phone || profile.phone,
      whatsapp: b.whatsapp || profile.whatsapp,
      operatingHours: b.operatingHours || profile.operatingHours,
      isPrimary: false,
    }));
    return [primary, ...branchList];
  }, [profile, campusLat, campusLng, branches]);

  const branchOptions = useMemo(
    () => getBranchOptions(siteConfig),
    [siteConfig]
  );

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qBranch = (params.get('branch') || '').trim();
      if (qBranch && branchOptions.some((b) => b.id === qBranch)) {
        setSelectedBranchId(qBranch);
        setSelectedLocationId(qBranch);
      }
    } catch {
      // Ignore URL parse error
    }
  }, [branchOptions]);

  const navigateToParticipantLogin = () => {
    if (onGoToParticipantLogin) {
      onGoToParticipantLogin();
    } else {
      onGoToLogin();
    }
  };

  useEffect(() => {
    if (!submittedRecord || redirectPaused) return;
    if (redirectSeconds <= 0) {
      navigateToParticipantLogin();
      return;
    }
    const timer = window.setTimeout(() => {
      setRedirectSeconds((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submittedRecord, redirectPaused, redirectSeconds]);

  const selectedBranchOption = useMemo(
    () =>
      branchOptions.find((b) => b.id === selectedBranchId) || branchOptions[0],
    [branchOptions, selectedBranchId]
  );

  const activeLocation = useMemo(
    () => allLocations.find((loc) => loc.id === selectedLocationId) || allLocations[0],
    [allLocations, selectedLocationId]
  );

  const calcDistanceKm = (lat: number, lng: number): number | null => {
    if (!visitorCoords) return null;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat - visitorCoords.lat);
    const dLon = toRad(lng - visitorCoords.lng);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(visitorCoords.lat)) *
        Math.cos(toRad(lat)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(2));
  };

  const activeDistanceKm = calcDistanceKm(
    activeLocation.latitude,
    activeLocation.longitude
  );

  const handleDetectVisitorGps = async () => {
    setLocatingGps(true);
    setGpsError(null);
    try {
      const gps = await requestDeviceGpsPosition();
      setVisitorCoords({
        lat: gps.latitude,
        lng: gps.longitude,
      });
    } catch (err) {
      setGpsError(
        err instanceof Error
          ? err.message
          : 'Lokasi GPS perangkat tidak berhasil diambil.'
      );
    } finally {
      setLocatingGps(false);
    }
  };

  const handleCopyCoordinates = async () => {
    const coordText = `${activeLocation.latitude.toFixed(6)}, ${activeLocation.longitude.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(coordText);
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2500);
    } catch {
      setCopiedCoords(false);
    }
  };

  const fieldMap = useMemo(
    () => new Map(formFields.map((f) => [f.key, f])),
    [formFields]
  );

  const customFields = useMemo(
    () => formFields.filter((f) => f.isCustom && f.enabled),
    [formFields]
  );

  const isFieldEnabled = (key: string): boolean => fieldMap.get(key)?.enabled ?? true;
  const isFieldRequired = (key: string): boolean => {
    const f = fieldMap.get(key);
    return Boolean(f && f.enabled && f.required);
  };
  const getFieldLabel = (key: string, fallback: string): string =>
    fieldMap.get(key)?.label || fallback;
  const getFieldPlaceholder = (key: string, fallback = ''): string =>
    fieldMap.get(key)?.placeholder || fallback;

  const trainingActivityOptions = useMemo(() => {
    const counts = new Map<string, { key: string; label: string; count: number }>();
    for (const item of trainingGallery) {
      for (const act of getMatchingActivities(item)) {
        const prev = counts.get(act.key);
        if (prev) {
          prev.count += 1;
        } else {
          counts.set(act.key, { key: act.key, label: act.label, count: 1 });
        }
      }
    }
    return Array.from(counts.values());
  }, [trainingGallery]);

  const filteredTraining = useMemo(() => {
    if (trainingFilter === 'ALL') return trainingGallery;
    if (trainingFilter.startsWith('act:')) {
      const kw = ACTIVITY_KEYWORDS.find((k) => k.key === trainingFilter);
      if (!kw) return trainingGallery;
      return trainingGallery.filter((item) => {
        const hay = `${item.title || ''} ${item.description || ''} ${item.category || ''}`;
        return kw.pattern.test(hay);
      });
    }
    return trainingGallery.filter((item) => item.category === trainingFilter);
  }, [trainingGallery, trainingFilter]);

  const activeTrainingLabel = useMemo(() => {
    if (trainingFilter === 'ALL') return 'Semua Kegiatan';
    if (trainingFilter.startsWith('act:')) {
      return ACTIVITY_KEYWORDS.find((k) => k.key === trainingFilter)?.label || 'Kegiatan';
    }
    return trainingFilter;
  }, [trainingFilter]);

  const alumniProgramOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const alu of alumniGallery) {
      const prog = String(alu.program || '').trim().toUpperCase();
      if (!prog) continue;
      counts.set(prog, (counts.get(prog) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([program, count]) => ({
      program,
      count,
    }));
  }, [alumniGallery]);

  const filteredAlumni = useMemo(() => {
    if (alumniFilter === 'ALL') return alumniGallery;
    return alumniGallery.filter(
      (alu) => String(alu.program || '').trim().toUpperCase() === alumniFilter
    );
  }, [alumniGallery, alumniFilter]);

  const filteredSchedule = useMemo(() => {
    if (scheduleFilter === 'ALL') return trainingSchedule;
    return trainingSchedule.filter((item) => item.category === scheduleFilter);
  }, [trainingSchedule, scheduleFilter]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoUploading(true);
    setFormErrors([]);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 300,
        maxHeight: 400,
        quality: 0.8,
        fillBackgroundColor: '#C81E1E',
      });
      setPhotoDataUrl(compressed);
      const check = await checkRedBackgroundPhoto(compressed);
      setRedCheck(check);
    } catch (err) {
      setFormErrors([
        err instanceof Error ? err.message : 'Gagal memproses file foto.',
      ]);
    } finally {
      setPhotoUploading(false);
    }
  };

  const resetRegistrationForm = () => {
    setSelectedBranchId(
      branchOptions.some((b) => b.id === selectedLocationId)
        ? selectedLocationId
        : PRIMARY_BRANCH_ID
    );
    setFullName('');
    setBirthPlace('');
    setBirthDate('');
    setEthnicity('');
    setReligion('Islam');
    setAddress('');
    setPhone('');
    setParentPhone('');
    setEmail('');
    setFatherName('');
    setFatherJob('');
    setMotherName('');
    setMotherJob('');
    setSiblingNames('');
    setSchoolStatus('MASIH_SEKOLAH');
    setSchoolDetail('');
    setEducationHistory(EMPTY_EDUCATION);
    setCourses(['', '', '', '']);
    setAchievements(['', '', '']);
    setPhotoDataUrl('');
    setRedCheck(null);
    setReferralSource('');
    setReferralOther('');
    setCustomValues({});
    setFormErrors([]);
    setSubmittedRecord(null);
    setRedirectSeconds(5);
    setRedirectPaused(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: string[] = [];

    const checkText = (key: string, val: string, fallback: string) => {
      if (isFieldRequired(key) && !val.trim()) {
        errors.push(`${getFieldLabel(key, fallback)} wajib diisi.`);
      }
    };

    if (isFieldRequired('branchId') && !selectedBranchId.trim()) {
      errors.push(`${getFieldLabel('branchId', 'Pilihan Cabang Bimbel')} wajib dipilih.`);
    }

    checkText('fullName', fullName, 'Nama Lengkap');
    checkText('birthPlace', birthPlace, 'Tempat Lahir');
    checkText('birthDate', birthDate, 'Tanggal Lahir');
    checkText('ethnicity', ethnicity, 'Suku');
    checkText('religion', religion, 'Agama');
    checkText('address', address, 'Alamat Lengkap');
    checkText('phone', phone, 'No. HP Siswa');
    checkText('parentPhone', parentPhone, 'Nomor Telepon Orang Tua');
    checkText('email', email, 'Email');
    checkText('fatherName', fatherName, 'Nama Ayah');
    checkText('fatherJob', fatherJob, 'Pekerjaan Ayah');
    checkText('motherName', motherName, 'Nama Ibu');
    checkText('motherJob', motherJob, 'Pekerjaan Ibu');
    checkText('siblingNames', siblingNames, 'Nama Saudara');
    checkText('schoolStatus', schoolStatus, 'Status Pendidikan');
    checkText('schoolDetail', schoolDetail, 'Asal Sekolah / Kelas');

    if (isFieldRequired('educationHistory')) {
      const hasAnyEdu =
        educationHistory.sd.trim() ||
        educationHistory.smp.trim() ||
        educationHistory.sma.trim() ||
        educationHistory.pt.trim();
      if (!hasAnyEdu) {
        errors.push('Minimal satu baris Riwayat Pendidikan wajib diisi.');
      }
    }

    const cleanCourses = courses.map((c) => c.trim()).filter(Boolean).slice(0, 10);
    if (isFieldRequired('courses') && cleanCourses.length === 0) {
      errors.push(`${getFieldLabel('courses', 'Kursus / Pelatihan')} wajib diisi minimal 1 item.`);
    }

    const cleanAchievements = achievements.map((a) => a.trim()).filter(Boolean).slice(0, 10);
    if (isFieldRequired('achievements') && cleanAchievements.length === 0) {
      errors.push(`${getFieldLabel('achievements', 'Prestasi')} wajib diisi minimal 1 item.`);
    }

    if (isFieldRequired('photoDataUrl') && !photoDataUrl) {
      errors.push('Pas Photo 4x6 Background Merah wajib diunggah.');
    }

    const cleanReferralChoice = referralSource.trim();
    const cleanReferralOther = referralOther.trim();
    if (!cleanReferralChoice) {
      errors.push(`${getFieldLabel('referralSource', 'Tahu Bimbel Ini dari Mana?')} wajib dipilih.`);
    } else if (cleanReferralChoice === 'Lainnya' && !cleanReferralOther) {
      errors.push('Sebutkan sumber informasi lainnya pada kolom "Tahu Bimbel Ini dari Mana?".');
    }

    customFields.forEach((cf) => {
      const val = (customValues[cf.key] || '').trim();
      if (cf.required && !val) {
        errors.push(`${cf.label} wajib diisi.`);
      }
    });

    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }

    setFormErrors([]);
    setSubmitting(true);
    const regId = `reg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const sanitizedCustom: Record<string, string> = {};
    customFields.slice(0, 30).forEach((cf) => {
      const v = (customValues[cf.key] || '').trim().slice(0, 300);
      if (v) sanitizedCustom[cf.label.slice(0, 80)] = v;
    });

    const resolvedBranch = resolveBranchSelection(siteConfig, selectedBranchId);

    const cleanBirthPlace = birthPlace.trim().slice(0, 80);
    const cleanBirthDate = birthDate.trim().slice(0, 20);
    const combinedBirthPlaceDate = formatBirthPlaceDate(
      cleanBirthPlace,
      cleanBirthDate
    ).slice(0, 120);

    const payload: Omit<StudentRegistration, 'createdAt' | 'updatedAt'> = {
      id: regId,
      branchId: resolvedBranch.branchId,
      branchName: resolvedBranch.branchName,
      program,
      gender,
      fullName: fullName.trim().slice(0, 120),
      birthPlace: cleanBirthPlace,
      birthDate: cleanBirthDate,
      birthPlaceDate: combinedBirthPlaceDate,
      ethnicity: ethnicity.trim().slice(0, 60),
      religion: religion.trim().slice(0, 40),
      address: address.trim().slice(0, 400),
      phone: phone.trim().slice(0, 32),
      parentPhone: parentPhone.trim().slice(0, 32),
      email: email.trim().slice(0, 160),
      fatherName: fatherName.trim().slice(0, 120),
      fatherJob: fatherJob.trim().slice(0, 100),
      motherName: motherName.trim().slice(0, 120),
      motherJob: motherJob.trim().slice(0, 100),
      siblingNames: siblingNames.trim().slice(0, 400),
      schoolStatus: isFieldEnabled('schoolStatus') ? schoolStatus : '',
      schoolDetail: schoolDetail.trim().slice(0, 160),
      referralSource: (
        cleanReferralChoice === 'Lainnya'
          ? `Lainnya: ${cleanReferralOther}`
          : cleanReferralChoice
      )
        .trim()
        .slice(0, REFERRAL_SOURCE_MAX_LENGTH),
      educationHistory: {
        sd: educationHistory.sd.trim().slice(0, 160),
        sdYear: educationHistory.sdYear.trim().slice(0, 20),
        smp: educationHistory.smp.trim().slice(0, 160),
        smpYear: educationHistory.smpYear.trim().slice(0, 20),
        sma: educationHistory.sma.trim().slice(0, 160),
        smaYear: educationHistory.smaYear.trim().slice(0, 20),
        pt: educationHistory.pt.trim().slice(0, 160),
        ptYear: educationHistory.ptYear.trim().slice(0, 20),
      },
      courses: cleanCourses,
      achievements: cleanAchievements,
      photoDataUrl,
      customFields: sanitizedCustom,
      status: 'BARU',
      authorizedUids: [],
    };

    try {
      const saved = await onSubmitRegistration(payload);
      setRedirectSeconds(5);
      setRedirectPaused(false);
      setSubmittedRecord(saved);
    } catch (err) {
      setFormErrors([
        err instanceof Error
          ? err.message
          : 'Gagal mengirim pendaftaran. Periksa koneksi internet dan coba lagi.',
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  const renderFieldLabel = (key: string, fallback: string) => {
    const req = isFieldRequired(key);
    return (
      <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
        {getFieldLabel(key, fallback)}{' '}
        {req ? (
          <span className="text-rose-600 dark:text-rose-400 font-semibold">*</span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500 font-normal">(Opsional)</span>
        )}
      </span>
    );
  };

  const renderCustomFieldInput = (cf: RegistrationFieldConfig) => {
    const val = customValues[cf.key] || '';
    const onChange = (nextVal: string) =>
      setCustomValues((prev) => ({ ...prev, [cf.key]: nextVal }));

    return (
      <div key={cf.key} className={cf.type === 'textarea' ? 'sm:col-span-2' : ''}>
        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
          {cf.label}{' '}
          {cf.required ? (
            <span className="text-rose-600 dark:text-rose-400 font-semibold">*</span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500 font-normal">(Opsional)</span>
          )}
        </label>
        {cf.type === 'textarea' ? (
          <textarea
            rows={2}
            value={val}
            onChange={(e) => onChange(e.target.value)}
            placeholder={cf.placeholder || `Masukkan ${cf.label.toLowerCase()}`}
            className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
          />
        ) : cf.type === 'select' ? (
          <select
            value={val}
            onChange={(e) => onChange(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
          >
            <option value="">-- Pilih {cf.label} --</option>
            {(cf.options || []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : (
          <input
            type={cf.type === 'number' ? 'number' : cf.type === 'date' ? 'date' : 'text'}
            value={val}
            onChange={(e) => onChange(e.target.value)}
            placeholder={cf.placeholder || `Masukkan ${cf.label.toLowerCase()}`}
            className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
          />
        )}
      </div>
    );
  };

  return (
    <div className="min-h-dvh bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {viewMode === 'register' ? (
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onChangeViewMode('profile')}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Profil</span>
              </button>
              <div className="hidden sm:flex items-center gap-2.5 min-w-0 pl-2 border-l border-slate-200 dark:border-slate-800">
                <BintangCendekiaLogo size="sm" />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    Pendaftaran Siswa Baru
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {profile.name}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <a href="#profil-bimbel" className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 md:flex-initial">
              <BintangCendekiaLogo size="sm" />
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {profile.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                  Profil Lembaga &amp; Galeri Pembinaan
                </p>
              </div>
            </a>
          )}

          {viewMode === 'profile' ? (
            <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
              <a
                href="#profil-bimbel"
                className="hover:text-[#0F4C81] dark:hover:text-sky-400 transition-colors whitespace-nowrap"
              >
                Profil Bimbel
              </a>
              <a
                href="#jadwal-latihan"
                className="hover:text-[#0F4C81] dark:hover:text-sky-400 transition-colors whitespace-nowrap"
              >
                Jadwal Latihan
              </a>
              <a
                href="#galeri-alumni"
                className="hover:text-[#0F4C81] dark:hover:text-sky-400 transition-colors whitespace-nowrap"
              >
                Galeri &amp; Alumni
              </a>
              <a
                href="#lokasi-gps"
                className="hover:text-[#0F4C81] dark:hover:text-sky-400 transition-colors whitespace-nowrap"
              >
                Lokasi &amp; Cabang
              </a>
              <button
                type="button"
                onClick={() => onChangeViewMode('register')}
                className="inline-flex items-center gap-1.5 text-[#0F4C81] dark:text-sky-400 font-semibold hover:underline whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Daftar Siswa</span>
              </button>
            </nav>
          ) : (
            <p className="hidden md:block text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
              FORMULIR BIODATA SISWA RESMI · {profile.nomorIzin}
            </p>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-8 h-8 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors shrink-0"
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-[#0F4C81]" />
              )}
            </button>
            <button
              type="button"
              onClick={onGoToLogin}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 bg-[#0F4C81] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Masuk Portal</span>
            </button>
          </div>
        </div>
      </header>

      {viewMode === 'profile' ? (
        <>
          {/* Section 1: Hero & Profil Bimbel */}
          <section
            id="profil-bimbel"
            className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60"
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                <div className="lg:col-span-7 space-y-5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-[#0F4C81] dark:text-sky-400">
                      NOMOR IZIN: {profile.nomorIzin}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>SK KEMENKUMHAM RI: {profile.skKemenkumham}</span>
                  </div>

                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.15] text-balance">
                    {profile.name}
                  </h1>

                  <p className="text-base sm:text-lg font-medium text-[#0F4C81] dark:text-sky-400 leading-snug">
                    {profile.tagline}
                  </p>

                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                    {profile.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onChangeViewMode('register')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap"
                    >
                      <span>Daftar Siswa Baru</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onGoToLogin}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                    >
                      <span>Masuk Portal Rapot</span>
                    </button>
                  </div>
                </div>

            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 aspect-[16/10] sm:aspect-[4/3]">
                <img
                  src={resolveSiteImageUrl(profile.heroImageUrl)}
                  alt={`${profile.name} — Pelatihan Terpadu`}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Institutional Key Metrics Strip */}
          {profile.highlights.length > 0 && (
            <div className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-6">
              {profile.highlights.map((stat, idx) => (
                <div key={`${stat.label}-${idx}`}>
                  <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#0F4C81] dark:text-sky-400">
                    {stat.value}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Programs & Contact Overview */}
          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
                Program Pembinaan Resmi
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {profile.programs.map((prog, idx) => (
                  <div
                    key={`${prog}-${idx}`}
                    className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                  >
                    <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                    <span>{prog}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Sekretariat &amp; Informasi Resmi
              </h2>
              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
                  <span>{profile.address}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                  <span className="font-mono tabular-nums">
                    {profile.phone} · WA {profile.whatsapp}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                  <span>{profile.email}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                  <span>{profile.operatingHours}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 1B: Jadwal Latihan Fisik & Akademik (Mengisi Slot Di Bawah Profil) */}
      <section
        id="jadwal-latihan"
        className="border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F4C81] dark:text-sky-400">
                Agenda Pembinaan Mingguan
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                Jadwal Latihan &amp; Kelas Pembinaan
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {TRAINING_CATEGORIES.map((cat) => {
                const active = scheduleFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setScheduleFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat === 'ALL' ? 'Semua Jadwal' : cat}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredSchedule.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Belum ada jadwal latihan untuk kategori ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredSchedule.map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-[#0F4C81]/50 dark:hover:border-sky-500/50 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-[#0F4C81]/10 dark:bg-sky-500/15 text-[#0F4C81] dark:text-sky-300">
                        <CalendarClock className="w-3.5 h-3.5" />
                        <span>{item.dayLabel}</span>
                      </span>
                      <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                        {item.category}
                      </span>
                    </div>

                    <div>
                      <p className="font-mono tabular-nums text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {item.timeRange}
                      </p>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mt-1 leading-snug">
                        {item.title}
                      </h3>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
                      <span>{item.location}</span>
                    </div>
                    {item.coachOrNotes && (
                      <p className="text-slate-500 dark:text-slate-400 pl-5 leading-relaxed">
                        {item.coachOrNotes}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section 2: Galeri & Alumni (Unified Menu) */}
      <section
        id="galeri-alumni"
        className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F4C81] dark:text-sky-400">
                Dokumentasi &amp; Jejak Kelulusan
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                Galeri Latihan &amp; Alumni Berprestasi
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'ALL' as const, label: 'Semua' },
                { id: 'latihan' as const, label: `Galeri Latihan (${trainingGallery.length})` },
                { id: 'alumni' as const, label: `Galeri Alumni (${alumniGallery.length})` },
              ].map((tab) => {
                const active = galleryTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGalleryTab(tab.id)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {(galleryTab === 'ALL' || galleryTab === 'latihan') && (
            <div>
              <div className="flex flex-col gap-4 mb-6">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#0F4C81] dark:text-sky-400">
                      Dokumentasi Pembinaan
                    </p>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                      Galeri Latihan Fisik &amp; Akademik
                    </h3>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {TRAINING_CATEGORIES.map((cat) => {
                      const active = trainingFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setTrainingFilter(cat);
                            setShowAllTraining(cat !== 'ALL');
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {cat === 'ALL' ? 'Semua Kegiatan' : cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {trainingActivityOptions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                      Pilih foto kegiatan:
                    </span>
                    {trainingActivityOptions.map((act) => {
                      const active = trainingFilter === act.key;
                      return (
                        <button
                          key={act.key}
                          type="button"
                          onClick={() => {
                            setTrainingFilter(act.key);
                            setShowAllTraining(true);
                          }}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-sky-600 border-sky-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#0F4C81] hover:text-[#0F4C81] dark:hover:border-sky-400 dark:hover:text-sky-300'
                          }`}
                        >
                          {act.label} ({act.count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {filteredTraining.length === 0 ? (
                <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada dokumentasi latihan untuk menu kegiatan ini.
                </div>
              ) : (
                <div className="space-y-5">
                  {trainingFilter !== 'ALL' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span>
                        Menampilkan semua foto kegiatan{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {activeTrainingLabel}
                        </strong>{' '}
                        ({filteredTraining.length} foto)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setTrainingFilter('ALL');
                          setShowAllTraining(false);
                        }}
                        className="font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                      >
                        Kembali ke 1 Foto Utama
                      </button>
                    </div>
                  )}

                  <div
                    className={
                      showAllTraining || trainingFilter !== 'ALL' || filteredTraining.length <= 1
                        ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
                        : 'grid grid-cols-1 max-w-2xl'
                    }
                  >
                    {(showAllTraining || trainingFilter !== 'ALL'
                      ? filteredTraining
                      : filteredTraining.slice(0, 1)
                    ).map((item) => {
                      const isCollapsedSingle =
                        !showAllTraining &&
                        trainingFilter === 'ALL' &&
                        filteredTraining.length > 1;
                      const itemActivities = getMatchingActivities(item);
                      return (
                        <div
                          key={item.id}
                          className="group text-left bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-[#0F4C81]/60 dark:hover:border-sky-500/60 transition-colors flex flex-col"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (isCollapsedSingle) {
                                setShowAllTraining(true);
                              } else {
                                setLightboxItem(item);
                              }
                            }}
                            className="text-left flex-1 flex flex-col"
                          >
                            <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 relative">
                              <img
                                src={resolveSiteImageUrl(item.imageUrl)}
                                alt={item.title}
                                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                              />
                              {isCollapsedSingle && (
                                <div className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-slate-900/75 text-white text-xs font-semibold backdrop-blur-sm">
                                  +{filteredTraining.length - 1} foto lainnya
                                </div>
                              )}
                            </div>
                            <div className="p-5 pb-3 flex-1 flex flex-col">
                              <p className="text-xs font-medium text-[#0F4C81] dark:text-sky-400">
                                {item.category} · {item.dateLabel}
                              </p>
                              <h4 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mt-1.5 leading-snug">
                                {item.title}
                              </h4>
                              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 line-clamp-3 leading-relaxed">
                                {item.description}
                              </p>
                            </div>
                          </button>

                          <div className="px-5 pb-4 pt-1 flex flex-wrap items-center gap-2">
                            {isCollapsedSingle ? (
                              <button
                                type="button"
                                onClick={() => setShowAllTraining(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F4C81] text-white text-xs font-semibold hover:bg-[#0c3d68] transition-colors"
                              >
                                <span>
                                  Lihat Semua Kegiatan ({filteredTraining.length} foto)
                                </span>
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              itemActivities.slice(0, 2).map((act) => (
                                <button
                                  key={act.key}
                                  type="button"
                                  onClick={() => {
                                    setTrainingFilter(act.key);
                                    setShowAllTraining(true);
                                  }}
                                  className="text-[11px] font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                                >
                                  Lihat semua foto {act.label}
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {trainingFilter === 'ALL' && filteredTraining.length > 1 && showAllTraining && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowAllTraining(false)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <ChevronUp className="w-4 h-4" />
                        <span>Tampilkan 1 Foto Saja</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {(galleryTab === 'ALL' || galleryTab === 'alumni') && (
            <div className={galleryTab === 'ALL' ? 'pt-8 border-t border-slate-200 dark:border-slate-800' : ''}>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                    Jejak Kelulusan Siswa
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                    Galeri Alumni Berprestasi
                  </h3>
                </div>

                {alumniProgramOptions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAlumniFilter('ALL');
                        setShowAllAlumni(false);
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        alumniFilter === 'ALL'
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Semua Alumni
                    </button>
                    {alumniProgramOptions.map((opt) => {
                      const active = alumniFilter === opt.program;
                      return (
                        <button
                          key={opt.program}
                          type="button"
                          onClick={() => {
                            setAlumniFilter(opt.program);
                            setShowAllAlumni(true);
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-teal-700 border-teal-700 text-white'
                              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {opt.program} ({opt.count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {filteredAlumni.length === 0 ? (
                <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada data alumni untuk program ini.
                </div>
              ) : (
                <div className="space-y-5">
                  {alumniFilter !== 'ALL' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span>
                        Menampilkan semua alumni program{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {alumniFilter}
                        </strong>{' '}
                        ({filteredAlumni.length} alumni)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAlumniFilter('ALL');
                          setShowAllAlumni(false);
                        }}
                        className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        Kembali ke 1 Foto Utama
                      </button>
                    </div>
                  )}

                  <div
                    className={
                      showAllAlumni || alumniFilter !== 'ALL' || filteredAlumni.length <= 1
                        ? 'grid grid-cols-1 md:grid-cols-2 gap-6'
                        : 'grid grid-cols-1 max-w-3xl'
                    }
                  >
                    {(showAllAlumni || alumniFilter !== 'ALL'
                      ? filteredAlumni
                      : filteredAlumni.slice(0, 1)
                    ).map((alu) => {
                      const isCollapsedSingle =
                        !showAllAlumni &&
                        alumniFilter === 'ALL' &&
                        filteredAlumni.length > 1;
                      return (
                        <article
                          key={alu.id}
                          onClick={() => {
                            if (isCollapsedSingle) setShowAllAlumni(true);
                          }}
                          onKeyDown={(e) => {
                            if (
                              isCollapsedSingle &&
                              (e.key === 'Enter' || e.key === ' ')
                            ) {
                              e.preventDefault();
                              setShowAllAlumni(true);
                            }
                          }}
                          role={isCollapsedSingle ? 'button' : undefined}
                          tabIndex={isCollapsedSingle ? 0 : undefined}
                          className={`bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 transition-colors ${
                            isCollapsedSingle
                              ? 'cursor-pointer hover:border-teal-600/60 dark:hover:border-teal-400/60 group'
                              : ''
                          }`}
                        >
                          <div className="sm:col-span-5 aspect-[4/3] sm:aspect-auto bg-slate-200 dark:bg-slate-800 overflow-hidden relative">
                            <img
                              src={resolveSiteImageUrl(alu.imageUrl)}
                              alt={alu.name}
                              className={`w-full h-full object-cover ${
                                isCollapsedSingle
                                  ? 'group-hover:scale-[1.02] transition-transform duration-300'
                                  : ''
                              }`}
                            />
                            {isCollapsedSingle && (
                              <div className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-slate-900/75 text-white text-xs font-semibold backdrop-blur-sm">
                                +{filteredAlumni.length - 1} alumni lainnya
                              </div>
                            )}
                          </div>
                          <div className="sm:col-span-7 p-5 flex flex-col justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400">
                                <Award className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {alu.program} · Angkatan {alu.graduationYear}
                                </span>
                              </div>
                              <h4 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                                {alu.name}
                              </h4>
                              <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400 mt-0.5">
                                {alu.acceptedAt}
                              </p>
                              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2.5 leading-relaxed">
                                &ldquo;{alu.quote}&rdquo;
                              </p>
                            </div>
                            <div className="pt-1">
                              {isCollapsedSingle ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowAllAlumni(true);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors"
                                >
                                  <span>
                                    Lihat Semua Alumni ({filteredAlumni.length} foto)
                                  </span>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAlumniFilter(
                                      String(alu.program || '').trim().toUpperCase()
                                    );
                                    setShowAllAlumni(true);
                                  }}
                                  className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                                >
                                  Lihat semua alumni {alu.program}
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {alumniFilter === 'ALL' && filteredAlumni.length > 1 && showAllAlumni && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowAllAlumni(false)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <ChevronUp className="w-4 h-4" />
                        <span>Tampilkan 1 Foto Saja</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Bottom Registration Call-To-Action Band on Profile View */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-[#0F4C81] text-white rounded-2xl p-7 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-200">
              Pendaftaran Peserta Baru
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold">
              Siap Bergabung Bersama {profile.name}?
            </h2>
            <p className="text-sm text-sky-100/90 leading-relaxed">
              Isi formulir biodata resmi calon siswa secara online pada halaman pendaftaran khusus kami.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeViewMode('register')}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-white text-[#0F4C81] text-sm font-bold rounded-xl hover:bg-sky-50 transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Buka Formulir Pendaftaran</span>
          </button>
        </div>
      </section>

      {/* Section 4 (Paling Bawah): Lokasi Sekretariat, Cabang-Cabang Bimbel & Lapangan Pembinaan */}
      <section
        id="lokasi-gps"
        className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F4C81] dark:text-sky-400">
                Alamat Lengkap, Cabang Bimbel &amp; Titik Lokasi GPS
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                Lokasi Sekretariat &amp; Lapangan Pembinaan
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDetectVisitorGps}
              disabled={locatingGps}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-900 text-[#0F4C81] dark:text-sky-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap self-start md:self-auto"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>
                {locatingGps
                  ? 'Mendeteksi GPS Anda...'
                  : 'Deteksi GPS Saya & Hitung Jarak'}
              </span>
            </button>
          </div>

          {/* Selector Pusat & Cabang-Cabang Bimbel */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-6">
            {allLocations.map((loc) => {
              const isSelected = loc.id === activeLocation.id;
              const locDistance = calcDistanceKm(loc.latitude, loc.longitude);
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => {
                    setSelectedLocationId(loc.id);
                    setSelectedBranchId(loc.id);
                  }}
                  className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'bg-[#0F4C81]/5 dark:bg-sky-500/10 border-[#0F4C81] dark:border-sky-400'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
                      <Building2
                        className={`w-3.5 h-3.5 ${
                          loc.isPrimary
                            ? 'text-[#0F4C81] dark:text-sky-400'
                            : 'text-teal-700 dark:text-teal-400'
                        }`}
                      />
                      <span
                        className={
                          loc.isPrimary
                            ? 'text-[#0F4C81] dark:text-sky-400'
                            : 'text-teal-700 dark:text-teal-400'
                        }
                      >
                        {loc.isPrimary ? 'Sekretariat Pusat' : 'Cabang Bimbel'}
                      </span>
                    </div>
                    {locDistance !== null && (
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                        ± {locDistance} km
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {loc.shortName}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                      {loc.address}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {activeLocation.isPrimary
                      ? 'Alamat Sekretariat Pusat'
                      : 'Alamat Cabang Terpilih'}
                  </p>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {activeLocation.name}
                  </h3>
                  <div className="mt-2 flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-1" />
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                      {activeLocation.address}
                    </p>
                  </div>
                  {activeLocation.locationNotes && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed pl-6">
                      {activeLocation.locationNotes}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Koordinat GPS Lokasi
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCoordinates()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                    >
                      {copiedCoords ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin Koordinat</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                    <div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Latitude
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {activeLocation.latitude.toFixed(6)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Longitude
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {activeLocation.longitude.toFixed(6)}
                      </span>
                    </div>
                  </div>
                </div>

                {visitorCoords && (
                  <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-xs space-y-1">
                    <p className="font-semibold text-teal-800 dark:text-teal-300">
                      GPS Perangkat Anda Terdeteksi
                    </p>
                    <p className="font-mono tabular-nums text-teal-700 dark:text-teal-400">
                      {visitorCoords.lat.toFixed(6)}, {visitorCoords.lng.toFixed(6)}
                      {activeDistanceKm !== null
                        ? ` · Jarak ke titik ini ± ${activeDistanceKm} km`
                        : ''}
                    </p>
                  </div>
                )}

                {gpsError && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                    {gpsError}
                  </div>
                )}

                <div className="pt-1 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                    <span>{activeLocation.operatingHours}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                    <span className="font-mono tabular-nums">
                      {activeLocation.phone} · WhatsApp {activeLocation.whatsapp}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <a
                  href={
                    visitorCoords
                      ? `https://www.google.com/maps/dir/?api=1&origin=${visitorCoords.lat},${visitorCoords.lng}&destination=${activeLocation.latitude},${activeLocation.longitude}`
                      : activeLocation.mapsUrl &&
                        /^https?:\/\//i.test(activeLocation.mapsUrl)
                      ? activeLocation.mapsUrl
                      : `https://www.google.com/maps/search/?api=1&query=${activeLocation.latitude},${activeLocation.longitude}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-xs font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>
                    {visitorCoords
                      ? 'Petunjuk Rute ke Lokasi Ini'
                      : 'Buka Lokasi di Google Maps'}
                  </span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-7">
              <BimbelLocationMap
                name={activeLocation.name}
                address={activeLocation.address}
                latitude={activeLocation.latitude}
                longitude={activeLocation.longitude}
                mapsUrl={activeLocation.mapsUrl}
                locations={allLocations}
                activeLocationId={activeLocation.id}
                onSelectMarker={(id) => setSelectedLocationId(id)}
                visitorCoords={visitorCoords}
                isDark={isDark}
                heightClass="h-[340px] sm:h-[440px]"
              />
            </div>
          </div>
        </div>
      </section>
        </>
      ) : (
      /* Dedicated Separate View: Formulir Pendaftaran Resmi (BIODATA SISWA) */
      <section
        id="form-daftar"
        className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12"
      >
        {/* Dedicated Registration Page Header Banner */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0F4C81] dark:text-sky-400">
              Halaman Khusus Pendaftaran Siswa Baru
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              Formulir Biodata Calon Siswa
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
              Kolom bertanda{' '}
              <span className="text-rose-600 dark:text-rose-400 font-semibold">*</span>{' '}
              wajib diisi. Siapkan pas photo 4x6 berlatar belakang merah sebelum mengirim.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeViewMode('profile')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Profil &amp; Galeri</span>
          </button>
        </div>

        {submittedRecord ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    Pendaftaran Biodata Berhasil Dikirim
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                    Nomor Registrasi:{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {submittedRecord.id}
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 print:hidden">
                <button
                  type="button"
                  onClick={navigateToParticipantLogin}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Masuk Login Peserta</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRedirectPaused(true);
                    window.print();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Bukti</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRedirectPaused(true);
                    resetRegistrationForm();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700"
                >
                  <span>Daftar Siswa Lain</span>
                </button>
              </div>
            </div>

            <div className="print:hidden p-4 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-sky-950 dark:text-sky-100">
                {redirectPaused ? (
                  <span>
                    Pengalihan otomatis dijeda. Anda dapat mencetak bukti atau lanjut ke <strong>Login Peserta</strong>.
                  </span>
                ) : (
                  <span>
                    Mengarahkan otomatis ke <strong>Login Peserta</strong> dalam{' '}
                    <span className="font-mono font-bold tabular-nums">{redirectSeconds}</span> detik...
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                {!redirectPaused && (
                  <button
                    type="button"
                    onClick={() => setRedirectPaused(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-700 text-sky-900 dark:text-sky-200 rounded-lg hover:bg-sky-100 dark:hover:bg-slate-700"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Tahan</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={navigateToParticipantLogin}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
                >
                  <span>Lanjut ke Login Peserta</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
              {submittedRecord.photoDataUrl && (
                <div className="sm:col-span-3 flex flex-col items-center">
                  <div className="w-28 aspect-[3/4] rounded-lg overflow-hidden border-2 border-rose-700 bg-[#C81E1E]">
                    <img
                      src={submittedRecord.photoDataUrl}
                      alt="Pas Photo 4x6"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    Pas Photo 4x6
                  </span>
                </div>
              )}
              <div className="sm:col-span-9 space-y-4">
                {submittedRecord.nid && (
                  <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F4C81] dark:text-sky-400">
                        NID Siswa (Otomatis Urutan-Bulan-Tahun Daftar)
                      </p>
                      <p className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                        {submittedRecord.nid}
                      </p>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 sm:text-right">
                      <span className="block font-medium">
                        Pendaftaran ke-{submittedRecord.registrationOrder || '-'}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {submittedRecord.registeredAtIso
                          ? new Date(submittedRecord.registeredAtIso).toLocaleDateString('id-ID', {
                              month: 'long',
                              year: 'numeric',
                            })
                          : ''}
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Nama Lengkap</p>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {submittedRecord.fullName || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tempat / Tanggal Lahir
                    </p>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {(() => {
                        const split = splitBirthPlaceDate(submittedRecord);
                        return `${split.birthPlace}, ${split.birthDateDisplay}`;
                      })()}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Cabang Bimbel Tujuan
                    </p>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {submittedRecord.branchName || 'Sekretariat Pusat'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Program &amp; Kategori
                    </p>
                    <p className="font-semibold text-[#0F4C81] dark:text-sky-400">
                      {submittedRecord.program} · {submittedRecord.gender}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No. HP Siswa / Orang Tua
                    </p>
                    <p className="font-mono text-slate-800 dark:text-slate-200">
                      {submittedRecord.phone || '-'} / {submittedRecord.parentPhone || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Status Pendidikan
                    </p>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {submittedRecord.schoolStatus === 'LULUS'
                        ? 'Lulus'
                        : submittedRecord.schoolStatus === 'MASIH_SEKOLAH'
                        ? 'Masih Sekolah'
                        : '-'}{' '}
                      {submittedRecord.schoolDetail ? `(${submittedRecord.schoolDetail})` : ''}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tahu Bimbel Ini dari Mana?
                    </p>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {submittedRecord.referralSource || '-'}
                    </p>
                  </div>
                </div>

                {(() => {
                  const targetWa =
                    branches.find((b) => b.id === submittedRecord.branchId)?.whatsapp ||
                    profile.whatsapp;
                  const waConfirmUrl = buildWhatsAppUrl(
                    targetWa,
                    [
                      `Halo Admin ${profile.name}, saya baru saja mengirim formulir pendaftaran siswa:`,
                      `Nama: ${submittedRecord.fullName}`,
                      `NID: ${submittedRecord.nid || '-'}`,
                      `Cabang: ${submittedRecord.branchName || 'Sekretariat Pusat'}`,
                      `Program: ${submittedRecord.program} (${submittedRecord.gender})`,
                      `Sumber Info: ${submittedRecord.referralSource || '-'}`,
                      `No. WA Siswa: ${submittedRecord.phone || '-'}`,
                      `No. WA Orang Tua: ${submittedRecord.parentPhone || '-'}`,
                      'Mohon konfirmasi untuk penerbitan username dan password portal. Terima kasih.',
                    ].join('\n')
                  );
                  return (
                    <div className="p-4 rounded-xl bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <MessageCircle className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                        <div className="text-xs text-teal-900 dark:text-teal-100 leading-relaxed">
                          <p className="font-semibold">
                            Pengiriman Username &amp; Password via WhatsApp
                          </p>
                          <p className="text-teal-800 dark:text-teal-200 mt-0.5">
                            Untuk username dan password login portal akan dikirim melalui nomor WhatsApp yang terdaftar (
                            <span className="font-mono font-semibold">
                              {submittedRecord.phone || submittedRecord.parentPhone || 'nomor aktif Anda'}
                            </span>
                            ) setelah data diverifikasi oleh Admin / Team IT.
                          </p>
                        </div>
                      </div>
                      {waConfirmUrl && (
                        <a
                          href={waConfirmUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setRedirectPaused(true)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Konfirmasi ke WhatsApp</span>
                        </a>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm"
          >
            {/* Official Paper Header Strip */}
            <div className="px-6 py-5 bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <BintangCendekiaLogo size="md" />
                <div>
                  <h3 className="font-display text-lg font-bold tracking-wide text-slate-900 dark:text-slate-100 uppercase">
                    {profile.name}
                  </h3>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-400 mt-0.5">
                    NOMOR IZIN : {profile.nomorIzin}
                  </p>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    SK KEMENKUMHAM RI : {profile.skKemenkumham}
                  </p>
                </div>
              </div>
              <div className="sm:text-right">
                <p className="font-display text-sm font-bold tracking-widest text-[#0F4C81] dark:text-sky-400 uppercase">
                  BIODATA SISWA
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Formulir Pendaftaran Resmi
                </p>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-8">
              {/* Top Row: Program/Gender/Identitas + Pas Photo 4x6 Merah */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 space-y-4">
                  {/* Pilihan Cabang Bimbel */}
                  {isFieldEnabled('branchId') && (
                    <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 space-y-2">
                      {renderFieldLabel('branchId', 'Pilihan Cabang Bimbel')}
                      <select
                        value={selectedBranchOption?.id || PRIMARY_BRANCH_ID}
                        onChange={(e) => setSelectedBranchId(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      >
                        {branchOptions.map((branch) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                          </option>
                        ))}
                      </select>
                      {selectedBranchOption?.address && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5 leading-snug">
                          <MapPin className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
                          <span>{selectedBranchOption.address}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Program & Gender */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {isFieldEnabled('program') && (
                      <div>
                        {renderFieldLabel('program', 'Program Bimbingan')}
                        <select
                          value={program}
                          onChange={(e) =>
                            setProgram(e.target.value as Exclude<ProgramType, 'TNI/POLRI'>)
                          }
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        >
                          <option value="TNI">TNI</option>
                          <option value="POLRI">POLRI</option>
                          <option value="KEDINASAN">KEDINASAN</option>
                          <option value="CPNS">CPNS</option>
                          <option value="PPPK">PPPK</option>
                          <option value="BUMN">BUMN</option>
                        </select>
                      </div>
                    )}

                    {isFieldEnabled('gender') && (
                      <div>
                        {renderFieldLabel('gender', 'Kategori (Putra / Putri)')}
                        <div className="grid grid-cols-2 gap-2">
                          {(['PUTRA', 'PUTRI'] as GenderType[]).map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() => setGender(g)}
                              className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                                gender === g
                                  ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                              }`}
                            >
                              {g === 'PUTRA' ? 'Putra' : 'Putri'}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Nama & TTL */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {isFieldEnabled('fullName') && (
                      <div className="sm:col-span-2">
                        {renderFieldLabel('fullName', 'Nama Lengkap')}
                        <input
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={getFieldPlaceholder(
                            'fullName',
                            'Nama lengkap sesuai KTP / Ijazah'
                          )}
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>
                    )}

                    {isFieldEnabled('birthPlace') && (
                      <div className={isFieldEnabled('birthDate') ? '' : 'sm:col-span-2'}>
                        {renderFieldLabel('birthPlace', 'Tempat Lahir')}
                        <input
                          type="text"
                          value={birthPlace}
                          onChange={(e) => setBirthPlace(e.target.value)}
                          placeholder={getFieldPlaceholder(
                            'birthPlace',
                            'Contoh: Pekanbaru'
                          )}
                          maxLength={80}
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>
                    )}

                    {isFieldEnabled('birthDate') && (
                      <div className={isFieldEnabled('birthPlace') ? '' : 'sm:col-span-2'}>
                        {renderFieldLabel('birthDate', 'Tanggal Lahir')}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => {
                              const el = birthDateInputRef.current;
                              if (!el) return;
                              if (typeof el.showPicker === 'function') {
                                try {
                                  el.showPicker();
                                } catch {
                                  el.focus();
                                }
                              } else {
                                el.focus();
                              }
                            }}
                            title="Buka kalender tanggal lahir"
                            aria-label="Buka kalender tanggal lahir"
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#0F4C81] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                          >
                            <Calendar className="w-4 h-4" />
                          </button>
                          <input
                            ref={birthDateInputRef}
                            type="date"
                            value={birthDate}
                            max={new Date().toISOString().slice(0, 10)}
                            onChange={(e) => setBirthDate(e.target.value)}
                            className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {birthDate
                            ? `Terpilih: ${formatIndonesianBirthDate(birthDate)}`
                            : 'Pilih tanggal lahir melalui kalender.'}
                        </p>
                      </div>
                    )}

                    {isFieldEnabled('ethnicity') && (
                      <div>
                        {renderFieldLabel('ethnicity', 'Suku')}
                        <input
                          type="text"
                          value={ethnicity}
                          onChange={(e) => setEthnicity(e.target.value)}
                          placeholder={getFieldPlaceholder('ethnicity', 'Suku bangsa')}
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>
                    )}

                    {isFieldEnabled('religion') && (
                      <div>
                        {renderFieldLabel('religion', 'Agama')}
                        <select
                          value={religion}
                          onChange={(e) => setReligion(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        >
                          {(
                            fieldMap.get('religion')?.options || [
                              'Islam',
                              'Kristen Protestan',
                              'Katolik',
                              'Hindu',
                              'Buddha',
                              'Konghucu',
                            ]
                          ).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>

                {/* Pas Photo 4x6 Background Merah Box */}
                {isFieldEnabled('photoDataUrl') && (
                  <div className="lg:col-span-4 flex flex-col items-center lg:items-end">
                    <div className="w-full max-w-[210px] bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 text-center space-y-3">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {getFieldLabel('photoDataUrl', 'Pas Photo 4x6 Background Merah')}{' '}
                        {isFieldRequired('photoDataUrl') ? (
                          <span className="text-rose-600 dark:text-rose-400">*</span>
                        ) : (
                          <span className="text-slate-400 font-normal">(Opsional)</span>
                        )}
                      </p>

                      <div className="mx-auto w-32 aspect-[3/4] rounded-lg overflow-hidden border-2 border-[#B91C1C] bg-[#C81E1E] flex flex-col items-center justify-center text-white relative">
                        {photoDataUrl ? (
                          <img
                            src={photoDataUrl}
                            alt="Preview Pas Photo 4x6 Background Merah"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="p-3 text-center space-y-1.5">
                            <Camera className="w-6 h-6 mx-auto opacity-90" />
                            <p className="text-[11px] font-semibold leading-tight">
                              Pas Photo 4x6
                            </p>
                            <p className="text-[10px] opacity-90">
                              Background Merah
                            </p>
                          </div>
                        )}
                      </div>

                      <label className="block">
                        <span className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] cursor-pointer transition-colors">
                          <Camera className="w-3.5 h-3.5" />
                          <span>
                            {photoUploading
                              ? 'Memproses...'
                              : photoDataUrl
                              ? 'Ganti Pas Photo'
                              : 'Unggah Foto 4x6'}
                          </span>
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>

                      {redCheck && (
                        <p
                          className={`text-[11px] leading-snug text-left rounded-md px-2.5 py-1.5 border ${
                            redCheck.looksRed
                              ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300'
                              : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {redCheck.message}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Alamat, Kontak Siswa, Kontak Orang Tua, Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                {isFieldEnabled('address') && (
                  <div className="sm:col-span-2">
                    {renderFieldLabel('address', 'Alamat Lengkap')}
                    <textarea
                      rows={2}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder={getFieldPlaceholder(
                        'address',
                        'Jalan, RT/RW, Kelurahan, Kecamatan, Kota/Kabupaten'
                      )}
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                )}

                {isFieldEnabled('phone') && (
                  <div>
                    {renderFieldLabel('phone', 'No. HP Siswa')}
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder={getFieldPlaceholder('phone', '08xxxxxxxxxx')}
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                )}

                {isFieldEnabled('parentPhone') && (
                  <div>
                    {renderFieldLabel('parentPhone', 'Nomor Telepon Orang Tua / Wali')}
                    <input
                      type="tel"
                      value={parentPhone}
                      onChange={(e) => setParentPhone(e.target.value)}
                      placeholder={getFieldPlaceholder(
                        'parentPhone',
                        '08xxxxxxxxxx (Aktif untuk rapot)'
                      )}
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                )}

                {isFieldEnabled('email') && (
                  <div className="sm:col-span-2">
                    {renderFieldLabel('email', 'Email Aktif')}
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={getFieldPlaceholder('email', 'nama@email.com')}
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                )}

                <div className="sm:col-span-2 flex items-start gap-2 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/80 px-3.5 py-2.5 text-xs text-teal-900 dark:text-teal-200">
                  <MessageCircle className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                  <span>
                    Pastikan nomor WhatsApp aktif — untuk <strong>username dan password</strong> login portal siswa/orang tua akan dikirim melalui nomor WhatsApp tersebut.
                  </span>
                </div>
              </div>

              {/* Data Keluarga */}
              {(isFieldEnabled('fatherName') ||
                isFieldEnabled('fatherJob') ||
                isFieldEnabled('motherName') ||
                isFieldEnabled('motherJob') ||
                isFieldEnabled('siblingNames')) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                  {isFieldEnabled('fatherName') && (
                    <div>
                      {renderFieldLabel('fatherName', 'Nama Ayah')}
                      <input
                        type="text"
                        value={fatherName}
                        onChange={(e) => setFatherName(e.target.value)}
                        placeholder={getFieldPlaceholder('fatherName', 'Nama lengkap ayah')}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      />
                    </div>
                  )}

                  {isFieldEnabled('fatherJob') && (
                    <div>
                      {renderFieldLabel('fatherJob', 'Pekerjaan Ayah')}
                      <input
                        type="text"
                        value={fatherJob}
                        onChange={(e) => setFatherJob(e.target.value)}
                        placeholder={getFieldPlaceholder('fatherJob', 'Pekerjaan ayah')}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      />
                    </div>
                  )}

                  {isFieldEnabled('motherName') && (
                    <div>
                      {renderFieldLabel('motherName', 'Nama Ibu')}
                      <input
                        type="text"
                        value={motherName}
                        onChange={(e) => setMotherName(e.target.value)}
                        placeholder={getFieldPlaceholder('motherName', 'Nama lengkap ibu')}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      />
                    </div>
                  )}

                  {isFieldEnabled('motherJob') && (
                    <div>
                      {renderFieldLabel('motherJob', 'Pekerjaan Ibu')}
                      <input
                        type="text"
                        value={motherJob}
                        onChange={(e) => setMotherJob(e.target.value)}
                        placeholder={getFieldPlaceholder('motherJob', 'Pekerjaan ibu')}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      />
                    </div>
                  )}

                  {isFieldEnabled('siblingNames') && (
                    <div className="sm:col-span-2">
                      {renderFieldLabel('siblingNames', 'Nama Saudara')}
                      <textarea
                        rows={2}
                        value={siblingNames}
                        onChange={(e) => setSiblingNames(e.target.value)}
                        placeholder={getFieldPlaceholder(
                          'siblingNames',
                          'Nama saudara kandung (pisahkan dengan koma)'
                        )}
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Status Pendidikan (Lulus / Masih Sekolah) & Riwayat Pendidikan */}
              <div className="space-y-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {isFieldEnabled('schoolStatus') && (
                    <div>
                      {renderFieldLabel(
                        'schoolStatus',
                        'Status Pendidikan Saat Ini (Lulus / Masih Sekolah)'
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { value: 'LULUS' as const, label: 'Sudah Lulus' },
                          { value: 'MASIH_SEKOLAH' as const, label: 'Masih Sekolah' },
                        ].map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setSchoolStatus(opt.value)}
                            className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                              schoolStatus === opt.value
                                ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {isFieldEnabled('schoolDetail') && (
                    <div>
                      {renderFieldLabel(
                        'schoolDetail',
                        'Asal Sekolah / Kelas / Perguruan Tinggi'
                      )}
                      <input
                        type="text"
                        value={schoolDetail}
                        onChange={(e) => setSchoolDetail(e.target.value)}
                        placeholder={getFieldPlaceholder(
                          'schoolDetail',
                          'Contoh: SMAN 1 Pekanbaru (Kelas XII)'
                        )}
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      />
                    </div>
                  )}
                </div>

                {/* Pendidikan Table & Kursus/Pelatihan mirroring the paper form */}
                {(isFieldEnabled('educationHistory') || isFieldEnabled('courses')) && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {isFieldEnabled('educationHistory') && (
                      <div className="lg:col-span-7">
                        {renderFieldLabel(
                          'educationHistory',
                          'Riwayat Pendidikan & Tahun Lulus'
                        )}
                        <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                          <table className="w-full text-sm">
                            <thead className="bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                              <tr>
                                <th className="px-3 py-2 text-left w-16">Jenjang</th>
                                <th className="px-3 py-2 text-left">Nama Sekolah / PT</th>
                                <th className="px-3 py-2 text-left w-28">Tahun Lulus</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {(
                                [
                                  { label: 'SD', nameKey: 'sd', yearKey: 'sdYear' },
                                  { label: 'SMP', nameKey: 'smp', yearKey: 'smpYear' },
                                  { label: 'SMA', nameKey: 'sma', yearKey: 'smaYear' },
                                  { label: 'PT', nameKey: 'pt', yearKey: 'ptYear' },
                                ] as const
                              ).map((row) => (
                                <tr key={row.label}>
                                  <td className="px-3 py-2 font-semibold text-slate-700 dark:text-slate-300">
                                    {row.label}
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      type="text"
                                      value={educationHistory[row.nameKey]}
                                      onChange={(e) =>
                                        setEducationHistory((prev) => ({
                                          ...prev,
                                          [row.nameKey]: e.target.value,
                                        }))
                                      }
                                      placeholder={`Nama ${row.label}`}
                                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-1 focus:ring-[#0F4C81]"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      type="text"
                                      value={educationHistory[row.yearKey]}
                                      onChange={(e) =>
                                        setEducationHistory((prev) => ({
                                          ...prev,
                                          [row.yearKey]: e.target.value,
                                        }))
                                      }
                                      placeholder="Tahun"
                                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-1 focus:ring-[#0F4C81]"
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {isFieldEnabled('courses') && (
                      <div className="lg:col-span-5">
                        {renderFieldLabel('courses', 'Kursus / Pelatihan')}
                        <div className="space-y-2 border border-slate-200 dark:border-slate-700 rounded-xl p-3 bg-slate-50/50 dark:bg-slate-800/40">
                          {courses.map((item, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <span className="text-xs font-mono text-slate-400 w-5">
                                {idx + 1}.
                              </span>
                              <input
                                type="text"
                                value={item}
                                onChange={(e) =>
                                  setCourses((prev) =>
                                    prev.map((c, i) => (i === idx ? e.target.value : c))
                                  )
                                }
                                placeholder={`Kursus / pelatihan ke-${idx + 1}`}
                                className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-1 focus:ring-[#0F4C81]"
                              />
                              {courses.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCourses((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-600"
                                  aria-label="Hapus baris kursus"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                          {courses.length < 8 && (
                            <button
                              type="button"
                              onClick={() => setCourses((prev) => [...prev, ''])}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline pt-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Tambah baris kursus</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Prestasi */}
                {isFieldEnabled('achievements') && (
                  <div>
                    {renderFieldLabel('achievements', 'Prestasi')}
                    <div className="space-y-2">
                      {achievements.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="text-xs font-mono text-slate-400 w-5">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            value={item}
                            onChange={(e) =>
                              setAchievements((prev) =>
                                prev.map((a, i) => (i === idx ? e.target.value : a))
                              )
                            }
                            placeholder={`Prestasi akademik / olahraga / organisasi ke-${idx + 1}`}
                            className="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                          />
                          {achievements.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setAchievements((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1.5 text-slate-400 hover:text-rose-600"
                              aria-label="Hapus baris prestasi"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                      {achievements.length < 8 && (
                        <button
                          type="button"
                          onClick={() => setAchievements((prev) => [...prev, ''])}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline pt-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah baris prestasi</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Dynamic Custom Form Fields Configured by Admin */}
              {customFields.length > 0 && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
                    Informasi Tambahan Pendaftaran
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {customFields.map(renderCustomFieldInput)}
                  </div>
                </div>
              )}

              {/* Mandatory Referral Source Field ("Tahu bimbel ini dari mana?") */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 space-y-3">
                  <div>
                    <label
                      htmlFor="referral-source-select"
                      className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5"
                    >
                      {getFieldLabel('referralSource', 'Tahu Bimbel Ini dari Mana?')}{' '}
                      <span className="text-rose-600 dark:text-rose-400 font-bold">*</span>
                      <span className="ml-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        (Wajib Diisi)
                      </span>
                    </label>
                    <select
                      id="referral-source-select"
                      required
                      value={referralSource}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setReferralSource(nextVal);
                        if (nextVal !== 'Lainnya') setReferralOther('');
                      }}
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    >
                      <option value="">-- Pilih sumber informasi --</option>
                      {(() => {
                        const configuredOptions = fieldMap.get('referralSource')?.options;
                        const opts =
                          configuredOptions && configuredOptions.length > 0
                            ? configuredOptions.includes('Lainnya')
                              ? configuredOptions
                              : [...configuredOptions, 'Lainnya']
                            : [...REFERRAL_SOURCE_OPTIONS];
                        return opts.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ));
                      })()}
                    </select>
                  </div>

                  {referralSource === 'Lainnya' && (
                    <div>
                      <label
                        htmlFor="referral-source-other"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Sebutkan dari mana Anda mengetahui {profile.name}{' '}
                        <span className="text-rose-600 dark:text-rose-400 font-bold">*</span>
                      </label>
                      <input
                        id="referral-source-other"
                        type="text"
                        required
                        maxLength={REFERRAL_SOURCE_MAX_LENGTH - 10}
                        value={referralOther}
                        onChange={(e) => setReferralOther(e.target.value)}
                        placeholder="Contoh: Rekomendasi Kakak / Event Tryout / Grup WhatsApp"
                        className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Validation Errors */}
              {formErrors.length > 0 && (
                <div className="p-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-200 space-y-1">
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Mohon lengkapi kolom wajib berikut:</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {formErrors.map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>
                    Data biodata langsung diterima oleh tim Admin &amp; Pembina {profile.name}.
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <span>{submitting ? 'Mengirim Biodata...' : 'Kirim Formulir Pendaftaran'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </form>
        )}
      </section>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-center text-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>
            <button
              type="button"
              onClick={onGoToTeamItLogin}
              tabIndex={-1}
              className="inline p-1 -m-1 select-none cursor-default bg-transparent border-0 text-inherit leading-none align-baseline focus:outline-none"
            >
              ©
            </button>{' '}
            {new Date().getFullYear()} {profile.name} · Izin {profile.nomorIzin} · SK{' '}
            {profile.skKemenkumham}
          </p>
        </div>
      </footer>

      {/* Training Gallery Lightbox Modal */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="aspect-[16/10] bg-slate-100 dark:bg-slate-800 relative">
              <img
                src={resolveSiteImageUrl(lightboxItem.imageUrl)}
                alt={lightboxItem.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-slate-950/70 text-white flex items-center justify-center hover:bg-slate-950"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6">
              <p className="text-xs font-medium text-[#0F4C81] dark:text-sky-400">
                {lightboxItem.category} · {lightboxItem.dateLabel}
              </p>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                {lightboxItem.title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                {lightboxItem.description}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
