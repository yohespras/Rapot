import heroImg from '../assets/images/hero_bintang_cendekia_1796249656824.jpg';
import lariImg from '../assets/images/latihan_kesamaptaan_lari_1796249659670.jpg';
import skdImg from '../assets/images/latihan_kelas_skd_1796249658577.jpg';
import pullupImg from '../assets/images/latihan_pullup_fisik_1796249658724.jpg';
import tarunaImg from '../assets/images/alumni_taruna_kedinasan_1796249659382.jpg';
import asnImg from '../assets/images/alumni_asn_bumn_1796249660020.jpg';
import {
  BimbelBranch,
  RegistrationFieldConfig,
  SiteConfigData,
  StudentRegistration,
  TrainingScheduleItem,
} from '../types';
import { sanitizeLogoUrl } from '../lib/brandLogo';

export const PRESET_IMAGE_MAP: Record<string, string> = {
  'preset:hero': heroImg,
  'preset:lari': lariImg,
  'preset:skd': skdImg,
  'preset:pullup': pullupImg,
  'preset:taruna': tarunaImg,
  'preset:asn': asnImg,
};

export function resolveSiteImageUrl(url?: string): string {
  if (!url) return heroImg;
  return PRESET_IMAGE_MAP[url] || url;
}

export const DEFAULT_FORM_FIELDS: RegistrationFieldConfig[] = [
  {
    key: 'branchId',
    label: 'Pilihan Cabang Bimbel',
    type: 'select',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    helperText: 'Pilih lokasi Sekretariat Pusat atau Cabang Bintang Cendekia tempat pembinaan.',
  },
  {
    key: 'program',
    label: 'Program Bimbingan',
    type: 'select',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    options: ['TNI', 'POLRI', 'KEDINASAN', 'CPNS', 'PPPK', 'BUMN'],
    helperText: 'Pilih jalur seleksi tujuan sesuai target pendaftaran.',
  },
  {
    key: 'gender',
    label: 'Kategori Siswa (Putra / Putri)',
    type: 'select',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    options: ['PUTRA', 'PUTRI'],
  },
  {
    key: 'fullName',
    label: 'Nama Lengkap',
    type: 'text',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: 'Sesuai ijazah / KTP / KK',
  },
  {
    key: 'birthPlace',
    label: 'Tempat Lahir',
    type: 'text',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: 'Kota / Kabupaten kelahiran (mis. Pekanbaru)',
  },
  {
    key: 'birthDate',
    label: 'Tanggal Lahir',
    type: 'date',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: 'Pilih tanggal lahir melalui kalender',
  },
  {
    key: 'ethnicity',
    label: 'Suku',
    type: 'text',
    section: 'identitas',
    enabled: true,
    required: false,
    isCustom: false,
    placeholder: 'Contoh: Melayu / Jawa / Minang / Batak',
  },
  {
    key: 'religion',
    label: 'Agama',
    type: 'select',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    options: ['Islam', 'Kristen Protestan', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'],
  },
  {
    key: 'address',
    label: 'Alamat Lengkap',
    type: 'textarea',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: 'Jalan, RT/RW, Kelurahan, Kecamatan, Kota/Kabupaten',
  },
  {
    key: 'phone',
    label: 'No. HP Siswa (WhatsApp)',
    type: 'text',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: '08xxxxxxxxxx',
  },
  {
    key: 'parentPhone',
    label: 'Nomor Telepon Orang Tua / Wali',
    type: 'text',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: '08xxxxxxxxxx (Aktif untuk laporan rapot)',
  },
  {
    key: 'email',
    label: 'Email Aktif',
    type: 'text',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: 'nama@email.com',
  },
  {
    key: 'referralSource',
    label: 'Tahu Bimbel Dari Mana?',
    type: 'select',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    options: [
      'Instagram',
      'TikTok',
      'Facebook',
      'WhatsApp / Broadcast',
      'Teman / Keluarga / Alumni',
      'Sekolah / Guru',
      'Spanduk / Brosur',
      'Google / Website',
      'Lainnya',
    ],
    placeholder: 'Sebutkan sumber informasi lainnya',
    helperText: 'Wajib diisi agar kami mengetahui saluran informasi pendaftaran.',
  },
  {
    key: 'fatherName',
    label: 'Nama Ayah',
    type: 'text',
    section: 'keluarga',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: 'Nama lengkap ayah kandung / wali',
  },
  {
    key: 'fatherJob',
    label: 'Pekerjaan Ayah',
    type: 'text',
    section: 'keluarga',
    enabled: true,
    required: false,
    isCustom: false,
    placeholder: 'PNS / TNI / POLRI / Wiraswasta / Karyawan Swasta',
  },
  {
    key: 'motherName',
    label: 'Nama Ibu',
    type: 'text',
    section: 'keluarga',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: 'Nama lengkap ibu kandung',
  },
  {
    key: 'motherJob',
    label: 'Pekerjaan Ibu',
    type: 'text',
    section: 'keluarga',
    enabled: true,
    required: false,
    isCustom: false,
    placeholder: 'Ibu Rumah Tangga / Guru / Wiraswasta',
  },
  {
    key: 'siblingNames',
    label: 'Nama Saudara',
    type: 'textarea',
    section: 'keluarga',
    enabled: true,
    required: false,
    isCustom: false,
    placeholder: 'Tuliskan nama saudara kandung (jika ada)',
  },
  {
    key: 'schoolStatus',
    label: 'Status Pendidikan Saat Ini (Lulus / Masih Sekolah)',
    type: 'select',
    section: 'pendidikan',
    enabled: true,
    required: true,
    isCustom: false,
    options: ['LULUS', 'MASIH_SEKOLAH'],
  },
  {
    key: 'schoolDetail',
    label: 'Asal Sekolah / Kelas / Perguruan Tinggi Terakhir',
    type: 'text',
    section: 'pendidikan',
    enabled: true,
    required: false,
    isCustom: false,
    placeholder: 'Contoh: SMAN 1 Pekanbaru (Kelas XII) / Alumni S1 Teknik',
  },
  {
    key: 'educationHistory',
    label: 'Riwayat Pendidikan (SD, SMP, SMA, PT & Tahun Lulus)',
    type: 'education_table',
    section: 'pendidikan',
    enabled: true,
    required: false,
    isCustom: false,
  },
  {
    key: 'courses',
    label: 'Kursus / Pelatihan yang Pernah Diikuti',
    type: 'string_list',
    section: 'pendidikan',
    enabled: true,
    required: false,
    isCustom: false,
  },
  {
    key: 'achievements',
    label: 'Prestasi Akademik / Non-Akademik',
    type: 'string_list',
    section: 'pendidikan',
    enabled: true,
    required: false,
    isCustom: false,
  },
  {
    key: 'photoDataUrl',
    label: 'Pas Photo 4x6 Background Merah',
    type: 'photo',
    section: 'dokumen',
    enabled: true,
    required: true,
    isCustom: false,
    helperText: 'Wajib unggah pas photo resmi ukuran 4x6 dengan latar belakang merah.',
  },
  {
    key: 'referralSource',
    label: 'Tahu Bimbel Ini dari Mana?',
    type: 'select',
    section: 'identitas',
    enabled: true,
    required: true,
    isCustom: false,
    placeholder: 'Pilih sumber informasi mengetahui Bintang Cendekia',
    options: [
      'Instagram',
      'TikTok',
      'Facebook',
      'YouTube',
      'Google / Website',
      'Teman / Keluarga',
      'Alumni Bintang Cendekia',
      'Sekolah / Guru BK',
      'Brosur / Spanduk / Event',
      'Lainnya',
    ],
  },
];

export const REFERRAL_SOURCE_MAX_LENGTH = 160;

export const REFERRAL_SOURCE_OPTIONS = [
  'Instagram',
  'TikTok',
  'Facebook',
  'YouTube',
  'Google / Website',
  'Teman / Keluarga',
  'Alumni Bintang Cendekia',
  'Sekolah / Guru BK',
  'Brosur / Spanduk / Event',
  'Lainnya',
] as const;

export const DEFAULT_SITE_CONFIG: SiteConfigData = {
  id: 'public',
  profile: {
    name: 'Bintang Cendekia',
    tagline:
      'Lembaga Bimbingan Belajar & Pembinaan Terpadu TNI, POLRI, Sekolah Kedinasan, CPNS, PPPK, dan BUMN',
    description:
      'Bintang Cendekia mendampingi calon taruna, praja kedinasan, dan peserta seleksi ASN/BUMN melalui kurikulum terstruktur: pembinaan jasmani kesamaptaan terukur, kelas SKD & akademik berbasis CAT, simulasi psikotes-wawancara, serta rapot evaluasi digital yang transparan bagi siswa dan orang tua.',
    nomorIzin: '170123003720',
    skKemenkumham: 'AHU-0030069-AH.01.16',
    address:
      'Jl. Srigading, RT 3, RW 4, Ds. Pacekulon, Kec. Pace, Kabupaten Nganjuk, Jawa Timur 64472',
    latitude: -7.67925,
    longitude: 111.9272,
    mapsUrl: 'https://maps.app.goo.gl/5vbP8k4FhDkeW5qf9',
    locationNotes:
      'Sekretariat pusat & tempat pembinaan Bintang Cendekia (Bimbingan Belajar TNI, POLRI & Kedinasan) — Jl. Srigading, RT 3, RW 4, Ds. Pacekulon, Kec. Pace, Kabupaten Nganjuk, Jawa Timur 64472.',
    phone: '(0761) 841-9200',
    whatsapp: '6281270001920',
    email: 'bintangcendikia19@gmail.com',
    operatingHours: 'Senin – Sabtu · 07.00 – 17.30 WIB',
    heroImageUrl: 'preset:hero',
    programs: [
      'TNI (AD / AL / AU)',
      'POLRI (AKPOL / Bintara / Tamtama)',
      'Sekolah Kedinasan (IPDN, STIN, STAN, STIS, Poltekip)',
      'Seleksi CPNS & CASN',
      'Seleksi PPPK',
      'Rekrutmen Bersama BUMN',
    ],
    highlights: [
      { label: 'Alumni Lolos Seleksi', value: '850+' },
      { label: 'Pembina Jasmani & Akademik', value: '24 Pembina' },
      { label: 'Program Persiapan Terpadu', value: '6 Jalur' },
      { label: 'Evaluasi Rapot Berkala', value: 'Bulanan' },
    ],
  },
  trainingGallery: [
    {
      id: 'gal-1',
      title: 'Latihan Lari 12 Menit & Daya Tahan Samapta A',
      category: 'Fisik & Samapta',
      description:
        'Pengukuran pace, VO2Max, dan daya tahan kardiovaskular di lintasan lari standar seleksi TNI, POLRI, dan Sekolah Kedinasan.',
      dateLabel: 'Sesi Pagi Rutin',
      imageUrl: 'preset:lari',
    },
    {
      id: 'gal-2',
      title: 'Pendalaman Materi SKD (TWK, TIU, TKP) & Penalaran',
      category: 'Kelas Akademik SKD',
      description:
        'Pembahasan soal HOTS terbaru dengan strategi manajemen waktu untuk mencapai passing grade tertinggi.',
      dateLabel: 'Kelas Intensif',
      imageUrl: 'preset:skd',
    },
    {
      id: 'gal-3',
      title: 'Pembinaan Samapta B: Pull-Up, Push-Up, Sit-Up & Shuttle Run',
      category: 'Fisik & Samapta',
      description:
        'Latihan koreksi postur dan penguatan otot inti bersama pelatih bersertifikat agar gerakan sah dinilai tim penguji.',
      dateLabel: 'Sesi Lapangan',
      imageUrl: 'preset:pullup',
    },
    {
      id: 'gal-4',
      title: 'Try Out CAT Nasional & Evaluasi Rapot Bulanan',
      category: 'Simulasi CAT',
      description:
        'Simulasi ujian berbasis komputer berkala lengkap dengan pemetaan peringkat putra-putri dan laporan orang tua.',
      dateLabel: 'Evaluasi Bulanan',
      imageUrl: 'preset:skd',
    },
  ],
  alumniGallery: [
    {
      id: 'alu-1',
      name: 'Bripda Raka Pratama',
      program: 'POLRI',
      acceptedAt: 'Taruna Akademi Kepolisian (AKPOL)',
      graduationYear: '2025',
      quote:
        'Latihan kesamaptaan yang terukur tiap minggu dan pantauan grafik rapot membuat progres fisik dan nilai akademik saya terarah hingga pantukhir.',
      imageUrl: 'preset:taruna',
    },
    {
      id: 'alu-2',
      name: 'Nadia Kusuma Wardani',
      program: 'KEDINASAN',
      acceptedAt: 'Praja IPDN · Kemendagri',
      graduationYear: '2025',
      quote:
        'Pembinaan SKD dari dasar hingga simulasi wawancara sangat membantu saat menghadapi tes bertahap Sekolah Kedinasan.',
      imageUrl: 'preset:taruna',
    },
    {
      id: 'alu-3',
      name: 'Dimas Aditya Putra',
      program: 'CPNS',
      acceptedAt: 'ASN Kementerian Keuangan RI',
      graduationYear: '2025',
      quote:
        'Drill TIU logika numerik dan evaluasi skor SKD mingguan Bintang Cendekia membantu saya menembus formasi pusat.',
      imageUrl: 'preset:asn',
    },
    {
      id: 'alu-4',
      name: 'Siti Rahmawati, S.E.',
      program: 'BUMN',
      acceptedAt: 'Officer Development Program · Bank Mandiri',
      graduationYear: '2025',
      quote:
        'Persiapan TKD BUMN, AKHLAK, dan simulasi FGD bersama mentor sangat praktis dan langsung tepat sasaran.',
      imageUrl: 'preset:asn',
    },
  ],
  trainingSchedule: [
    {
      id: 'sch-1',
      dayLabel: 'Senin & Kamis',
      timeRange: '06.00 – 08.00 WIB',
      title: 'Pembinaan Samapta A & B (Lari 12 Menit, Pull-Up, Push-Up, Sit-Up, Shuttle Run)',
      category: 'Fisik & Samapta',
      location: 'Lapangan Pembinaan Sekretariat Pusat',
      coachOrNotes: 'Wajib mengenakan pakaian olahraga resmi & sepatu lari',
    },
    {
      id: 'sch-2',
      dayLabel: 'Senin & Rabu',
      timeRange: '14.30 – 17.00 WIB',
      title: 'Kelas Akademik SKD (TWK, TIU & TKP) Berbasis Modul HOTS',
      category: 'Kelas Akademik SKD',
      location: 'Ruang Kelas Utama · Pusat & Cabang',
      coachOrNotes: 'Membawa modul SKD Bintang Cendekia & alat tulis',
    },
    {
      id: 'sch-3',
      dayLabel: 'Selasa & Jumat',
      timeRange: '15.00 – 17.30 WIB',
      title: 'Pendalaman Psikotes Kecerdasan, Kepribadian & Simulasi Wawancara',
      category: 'Psikotes & Wawancara',
      location: 'Ruang Pembinaan Akademik',
      coachOrNotes: 'Fokus ketelitian Pauli/Kraepelin dan kesiapan mental',
    },
    {
      id: 'sch-4',
      dayLabel: 'Jumat',
      timeRange: '06.00 – 08.00 WIB',
      title: 'Latihan Renang 50M, Daya Tahan & Koreksi Postur Fisik',
      category: 'Fisik & Samapta',
      location: 'Kolam Renang & Lintasan Pembinaan',
      coachOrNotes: 'Didampingi tim pelatih jasmani Putra & Putri terpisah',
    },
    {
      id: 'sch-5',
      dayLabel: 'Sabtu',
      timeRange: '08.00 – 12.00 WIB',
      title: 'Try Out CAT Nasional & Evaluasi Pemeringkatan Mingguan',
      category: 'Simulasi CAT',
      location: 'Lab Komputer CAT Bintang Cendekia',
      coachOrNotes: 'Hasil nilai langsung direkap ke Rapot Digital Siswa & Orang Tua',
    },
  ],
  branches: [
    {
      id: 'man-3-nganjuk',
      name: 'MAN 3 Nganjuk',
      address:
        '7XWX+6JF, Jl. Bolawi No.49, Baleturi, Kec. Prambon, Kabupaten Nganjuk, Jawa Timur 64484',
      latitude: -7.704497,
      longitude: 111.999002,
      locationNotes:
        'Cabang MAN 3 Nganjuk — Jl. Bolawi No.49, Baleturi, Kec. Prambon, Kabupaten Nganjuk, Jawa Timur 64484.',
      phone: '-',
      whatsapp: '',
      operatingHours: 'Senin – Sabtu · 07.00 – 17.30 WIB',
    },
  ],
  formFields: DEFAULT_FORM_FIELDS,
};

export function mergeSiteConfig(raw?: Partial<SiteConfigData> | null): SiteConfigData {
  if (!raw) return DEFAULT_SITE_CONFIG;
  const savedFields = Array.isArray(raw.formFields) ? raw.formFields : [];
  const savedMap = new Map(savedFields.map((f) => [f.key, f]));

  const legacyBirthOverride = savedMap.get('birthPlaceDate');

  // Ensure every built-in field exists while honoring admin edits & custom fields
  const mergedBuiltins = DEFAULT_FORM_FIELDS.map((def) => {
    const override = savedMap.get(def.key);
    if (override) {
      if (def.key === 'referralSource') {
        return {
          ...def,
          ...override,
          enabled: true,
          required: true,
          isCustom: false,
        };
      }
      return { ...def, ...override, isCustom: false };
    }
    if (
      (def.key === 'birthPlace' || def.key === 'birthDate') &&
      legacyBirthOverride
    ) {
      return {
        ...def,
        enabled: legacyBirthOverride.enabled,
        required: legacyBirthOverride.required,
        isCustom: false,
      };
    }
    return def;
  });
  const customFields = savedFields.filter(
    (f) =>
      f.key !== 'birthPlaceDate' &&
      (f.isCustom || !DEFAULT_FORM_FIELDS.some((def) => def.key === f.key))
  );

  const rawLat = raw.profile?.latitude;
  const rawLng = raw.profile?.longitude;
  const validLat =
    typeof rawLat === 'number' && Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90
      ? rawLat
      : DEFAULT_SITE_CONFIG.profile.latitude;
  const validLng =
    typeof rawLng === 'number' && Number.isFinite(rawLng) && rawLng >= -180 && rawLng <= 180
      ? rawLng
      : DEFAULT_SITE_CONFIG.profile.longitude;

  const sanitizedSchedule: TrainingScheduleItem[] = Array.isArray(raw.trainingSchedule)
    ? raw.trainingSchedule
    : DEFAULT_SITE_CONFIG.trainingSchedule;

  const rawBranches = Array.isArray(raw.branches) ? raw.branches : null;
  const hasLegacyTemplateBranches = Boolean(
    rawBranches?.some(
      (b) => b?.id === 'cabang-panam' || b?.id === 'cabang-marpoyan'
    )
  );
  const hasMan3Nganjuk = Boolean(
    rawBranches?.some((b) => b?.id === 'man-3-nganjuk')
  );
  const normalizedBranches = rawBranches
    ? hasLegacyTemplateBranches && !hasMan3Nganjuk
      ? [
          ...DEFAULT_SITE_CONFIG.branches,
          ...rawBranches.filter(
            (b) => b?.id !== 'cabang-panam' && b?.id !== 'cabang-marpoyan'
          ),
        ]
      : rawBranches
    : DEFAULT_SITE_CONFIG.branches;

  const sanitizedBranches: BimbelBranch[] = normalizedBranches.map((b) => ({
    ...b,
    latitude:
      typeof b.latitude === 'number' &&
      Number.isFinite(b.latitude) &&
      b.latitude >= -90 &&
      b.latitude <= 90
        ? b.latitude
        : DEFAULT_SITE_CONFIG.branches[0]?.latitude ?? -7.704497,
    longitude:
      typeof b.longitude === 'number' &&
      Number.isFinite(b.longitude) &&
      b.longitude >= -180 &&
      b.longitude <= 180
        ? b.longitude
        : DEFAULT_SITE_CONFIG.branches[0]?.longitude ?? 111.999002,
  }));

  const rawAddress = String(raw.profile?.address || '');
  const isLegacyPrimaryCoords =
    typeof rawLat === 'number' &&
    typeof rawLng === 'number' &&
    Math.abs(rawLat - 0.507068) < 0.001 &&
    Math.abs(rawLng - 101.447779) < 0.001;
  const isLegacyPrimaryAddress =
    /pekanbaru|pendidikan terpadu no\.\s*19/i.test(rawAddress);
  const useDefaultPrimaryLocation =
    isLegacyPrimaryCoords || isLegacyPrimaryAddress;

  const rawMapsUrl =
    typeof raw.profile?.mapsUrl === 'string' ? raw.profile.mapsUrl.trim() : '';
  const safeMapsUrl =
    rawMapsUrl && /^https?:\/\//i.test(rawMapsUrl)
      ? rawMapsUrl
      : DEFAULT_SITE_CONFIG.profile.mapsUrl;

  return {
    id: 'public',
    profile: {
      ...DEFAULT_SITE_CONFIG.profile,
      ...(raw.profile || {}),
      logoUrl: sanitizeLogoUrl(raw.profile?.logoUrl) || '',
      address:
        useDefaultPrimaryLocation || !rawAddress.trim()
          ? DEFAULT_SITE_CONFIG.profile.address
          : raw.profile?.address || DEFAULT_SITE_CONFIG.profile.address,
      latitude: useDefaultPrimaryLocation
        ? DEFAULT_SITE_CONFIG.profile.latitude
        : validLat,
      longitude: useDefaultPrimaryLocation
        ? DEFAULT_SITE_CONFIG.profile.longitude
        : validLng,
      mapsUrl: safeMapsUrl,
      locationNotes:
        useDefaultPrimaryLocation || typeof raw.profile?.locationNotes !== 'string'
          ? DEFAULT_SITE_CONFIG.profile.locationNotes
          : raw.profile.locationNotes,
      programs:
        raw.profile?.programs && raw.profile.programs.length > 0
          ? raw.profile.programs
          : DEFAULT_SITE_CONFIG.profile.programs,
      highlights:
        raw.profile?.highlights && raw.profile.highlights.length > 0
          ? raw.profile.highlights
          : DEFAULT_SITE_CONFIG.profile.highlights,
    },
    trainingGallery: Array.isArray(raw.trainingGallery)
      ? raw.trainingGallery
      : DEFAULT_SITE_CONFIG.trainingGallery,
    alumniGallery: Array.isArray(raw.alumniGallery)
      ? raw.alumniGallery
      : DEFAULT_SITE_CONFIG.alumniGallery,
    trainingSchedule: sanitizedSchedule,
    branches: sanitizedBranches,
    formFields: [...mergedBuiltins, ...customFields],
    updatedBy: raw.updatedBy,
    updatedAt: raw.updatedAt,
  };
}

export const DEMO_SAMPLE_REGISTRATIONS: StudentRegistration[] = [];
