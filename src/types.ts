export type UserRole =
  | 'team_it'
  | 'admin'
  | 'bendahara'
  | 'pengajar'
  | 'murid'
  | 'orang_tua';

export type AccountStatus = 'active' | 'pending' | 'disabled';

export type FinanceAccessLevel = 'none' | 'view' | 'manage';

export interface StudentPortalOverride {
  studentId: string;
  studentUsername?: string;
  studentPassword?: string;
  parentUsername?: string;
  parentPassword?: string;
  studentEnabled?: boolean;
  parentEnabled?: boolean;
  paymentViewEnabled?: boolean;
  updatedAt?: string;
}

export interface UserAccount {
  uid: string;
  displayName: string;
  role: UserRole;
  financeAccess?: FinanceAccessLevel;
  linkedStudentIds: string[];
  branchId?: string;
  branchName?: string;
  canEditBiodata?: boolean;
  canEditGrades?: boolean;
  status: AccountStatus;
  claimedInviteCode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone?: string;
  encryptedKeyFingerprint?: string;
  updatedAt?: unknown;
}

export type GenderType = 'PUTRA' | 'PUTRI';
export type ProgramType =
  | 'TNI'
  | 'POLRI'
  | 'KEDINASAN'
  | 'CPNS'
  | 'PPPK'
  | 'BUMN'
  | 'TNI/POLRI';
export type AssessmentCategory =
  | 'KESAMAPTAAN'
  | 'PSIKOTES'
  | 'KEDINASAN'
  | 'CPNS'
  | 'PPPK'
  | 'BUMN';
export type GraduationStatus = 'P/L' | 'TL' | 'MS' | 'PROSES';

export interface Student {
  id: string;
  name: string;
  nis: string;
  nid?: string;
  registrationOrder?: number;
  registeredAtIso?: string;
  gender: GenderType;
  program: ProgramType;
  batch: string;
  branchId?: string;
  branchName?: string;
  canSelfEditBiodata?: boolean;
  authorizedUids: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentSensitivePii {
  parentName: string;
  parentPhone: string;
  address: string;
  targetAcademy: string;
}

export interface StudentBiodataRegistrationPayload {
  birthPlace: string;
  birthDate: string;
  ethnicity: string;
  religion: string;
  phone: string;
  email: string;
  fatherName: string;
  fatherJob: string;
  motherName: string;
  motherJob: string;
  siblingNames: string;
  schoolStatus: SchoolStatusType;
  schoolDetail: string;
  educationHistory: EducationHistoryRecord;
  courses: string[];
  achievements: string[];
  photoDataUrl: string;
  customFields: Record<string, string>;
}

export interface Assessment {
  id: string;
  studentId: string;
  studentName: string;
  gender: GenderType;
  period: string; // e.g., '2026-09', '2026-10', '2026-11', '2026-SKD'
  periodLabel: string; // e.g., 'September 2026'
  category: AssessmentCategory;
  ranking: number; // Overall ranking across all branches
  branchRanking?: number; // Ranking within the student's/assessment's branch
  // Kesamaptaan fields
  lari?: number;
  pullUpOrChinning?: number;
  pushUp?: number;
  sitUp?: number;
  shuttleRun?: number;
  bateraiA?: number;
  bateraiB?: number;
  totalNilai: number;
  // Kedinasan SKD & Lanjutan fields + TNI/POLRI Psikotes sub-scores
  twk?: number;
  tiu?: number;
  tkp?: number;
  skdTotal?: number;
  kesehatan?: string;
  psikotes?: string;
  psikotesKecerdasan?: number;
  psikotesKepribadian?: number;
  psikotesKecermatan?: number;
  kebugaran?: number;
  wawancara?: number;
  prestasi?: number;
  finalScore?: number;
  statusKelulusan?: GraduationStatus;
  teacherNotes?: string;
  branchId?: string;
  branchName?: string;
  published: boolean;
  authorizedUids: string[];
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleInvite {
  code: string;
  role: Exclude<UserRole, 'team_it'>;
  financeAccess?: FinanceAccessLevel;
  linkedStudentIds: string[];
  label: string;
  used: boolean;
  usedByUid?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SyncConfig {
  id: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetName: string;
  autoSyncEnabled: boolean;
  autoBackupMidnight?: boolean;
  lastAutoBackupDate?: string;
  lastSyncedAt?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface WorkspaceSpreadsheet {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface WorkspaceCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  htmlLink?: string;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  details?: string[];
  onConfirm: () => Promise<void> | void;
}

export interface BimbelHighlightStat {
  label: string;
  value: string;
}

export interface BimbelProfileConfig {
  name: string;
  tagline: string;
  description: string;
  nomorIzin: string;
  skKemenkumham: string;
  address: string;
  latitude?: number;
  longitude?: number;
  mapsUrl?: string;
  locationNotes?: string;
  phone: string;
  whatsapp: string;
  email: string;
  operatingHours: string;
  heroImageUrl: string;
  logoUrl?: string;
  programs: string[];
  highlights: BimbelHighlightStat[];
}

export type TrainingGalleryCategory =
  | 'Fisik & Samapta'
  | 'Kelas Akademik SKD'
  | 'Psikotes & Wawancara'
  | 'Simulasi CAT';

export interface TrainingGalleryItem {
  id: string;
  title: string;
  category: TrainingGalleryCategory;
  description: string;
  dateLabel: string;
  imageUrl: string;
}

export interface AlumniGalleryItem {
  id: string;
  name: string;
  program: string;
  acceptedAt: string;
  graduationYear: string;
  quote: string;
  imageUrl: string;
}

export type RegistrationFieldInputType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'select'
  | 'photo'
  | 'education_table'
  | 'string_list';

export type RegistrationFieldSection =
  | 'identitas'
  | 'keluarga'
  | 'pendidikan'
  | 'dokumen'
  | 'tambahan';

export interface RegistrationFieldConfig {
  key: string;
  label: string;
  type: RegistrationFieldInputType;
  section: RegistrationFieldSection;
  enabled: boolean;
  required: boolean;
  isCustom: boolean;
  options?: string[];
  placeholder?: string;
  helperText?: string;
}

export interface TrainingScheduleItem {
  id: string;
  dayLabel: string;
  timeRange: string;
  title: string;
  category: TrainingGalleryCategory;
  location: string;
  coachOrNotes: string;
}

export interface BimbelBranch {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  locationNotes?: string;
  phone?: string;
  whatsapp?: string;
  operatingHours?: string;
}

export interface SiteConfigData {
  id: 'public';
  profile: BimbelProfileConfig;
  trainingGallery: TrainingGalleryItem[];
  alumniGallery: AlumniGalleryItem[];
  trainingSchedule: TrainingScheduleItem[];
  branches: BimbelBranch[];
  formFields: RegistrationFieldConfig[];
  updatedBy?: string;
  updatedAt?: unknown;
}

export type RegistrationStatus = 'BARU' | 'DITERIMA' | 'CADANGAN' | 'DITOLAK';
export type SchoolStatusType = 'LULUS' | 'MASIH_SEKOLAH' | '';

export interface EducationHistoryRecord {
  sd: string;
  sdYear: string;
  smp: string;
  smpYear: string;
  sma: string;
  smaYear: string;
  pt: string;
  ptYear: string;
}

export interface StudentRegistration {
  id: string;
  nid?: string;
  registrationOrder?: number;
  registeredAtIso?: string;
  branchId?: string;
  branchName?: string;
  program: Exclude<ProgramType, 'TNI/POLRI'>;
  gender: GenderType;
  fullName: string;
  birthPlace?: string;
  birthDate?: string;
  birthPlaceDate: string;
  ethnicity: string;
  religion: string;
  address: string;
  phone: string;
  parentPhone: string;
  email: string;
  fatherName: string;
  fatherJob: string;
  motherName: string;
  motherJob: string;
  siblingNames: string;
  schoolStatus: SchoolStatusType;
  schoolDetail: string;
  referralSource?: string;
  educationHistory: EducationHistoryRecord;
  courses: string[];
  achievements: string[];
  photoDataUrl: string;
  customFields: Record<string, string>;
  status: RegistrationStatus;
  adminNotes?: string;
  linkedStudentId?: string;
  authorizedUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PaymentCategory =
  | 'PENDAFTARAN'
  | 'PAKET_BIMBEL'
  | 'SPP_BULANAN'
  | 'SERAGAM_PERLENGKAPAN'
  | 'TRYOUT_SELEKSI'
  | 'LAINNYA';

export type PaymentStatus = 'BELUM_BAYAR' | 'CICILAN' | 'LUNAS';
export type PaymentMethod = 'TRANSFER_BANK' | 'TUNAI' | 'QRIS' | 'VA';

export interface StudentPayment {
  id: string;
  invoiceNo: string;
  studentId: string;
  studentName: string;
  nid: string;
  program: ProgramType;
  category: PaymentCategory;
  title: string;
  period: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: PaymentStatus;
  dueDate: string;
  paidDate?: string;
  paymentMethod: PaymentMethod;
  paymentNotes?: string;
  installmentLogs: string[];
  authorizedUids: string[];
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AttendanceStatus = 'HADIR' | 'IZIN' | 'SAKIT';

export type AttendanceLocationMode = 'BRANCH_AUTO' | 'FIXED_POINT';

export interface AttendanceSession {
  id: string;
  isActive: boolean;
  sessionTitle: string;
  activatedByUid: string;
  activatedByName: string;
  activatedByRole: 'team_it' | 'admin' | 'pengajar';
  activatedAtIso: string;
  secretSalt: string;
  rotationMinutes: number;
  scheduleEnabled?: boolean;
  openTime?: string;
  closeTime?: string;
  lateAfterTime?: string;
  requireLocation?: boolean;
  locationMode?: AttendanceLocationMode;
  locationLabel?: string;
  targetLatitude?: number;
  targetLongitude?: number;
  maxRadiusMeters?: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  dateKey: string;
  studentId: string;
  studentName: string;
  nid: string;
  program: ProgramType;
  studentUid: string;
  status: AttendanceStatus;
  slotIndex: number;
  tokenUsed: string;
  checkedInAtIso: string;
  method: 'QR_SCAN' | 'MANUAL';
  verifiedByName?: string;
  isLate?: boolean;
  lateMinutes?: number;
  latitude?: number;
  longitude?: number;
  gpsAccuracyMeters?: number;
  distanceMeters?: number;
  locationVerified?: boolean;
  locationLabel?: string;
  deviceInfo?: string;
  authorizedUids: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TemporaryAccount {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  financeAccess: FinanceAccessLevel;
  linkedStudentIds: string[];
  branchId?: string;
  branchName?: string;
  canEditBiodata?: boolean;
  canEditGrades?: boolean;
  hasPin?: boolean;
  status: 'active' | 'disabled';
  expiresAt: string | null;
  createdBy: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface TemporaryAccountCredentialExport extends TemporaryAccount {
  password: string;
  hasStoredPassword: boolean;
  linkedStudents: Array<{
    id: string;
    name: string;
    nid?: string;
    nis?: string;
    program?: ProgramType;
    branchId?: string;
    branchName?: string;
  }>;
}

export interface TempAuthStatus {
  bootstrapRequired: boolean;
  envConfigured: boolean;
  hasTeamItAccount?: boolean;
  isServerlessStorage?: boolean;
}

