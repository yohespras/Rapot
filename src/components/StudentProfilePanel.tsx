import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  UserCog,
  FileBarChart2,
  Wallet,
  Lock,
  Search,
  Building2,
  Phone,
  Mail,
  MapPin,
  GraduationCap,
  Users,
  Award,
  Calendar,
  KeyRound,
} from 'lucide-react';
import {
  SiteConfigData,
  Student,
  StudentRegistration,
  StudentSensitivePii,
  UserRole,
} from '../types';
import { resolveStudentBranch } from '../lib/branches';
import { getStudentNid, parseRegistrationDate } from '../lib/nid';
import { splitBirthPlaceDate } from '../lib/birthInfo';
import { buildNovember2026RegistrationId } from '../data/november2026Students';
import {
  StudentBiodataModal,
  StudentBiodataUpdatePayload,
} from './StudentBiodataModal';
import { NavTab } from './Sidebar';

interface StudentProfilePanelProps {
  roleView: UserRole;
  authMode?: 'firebase' | 'temp' | 'none' | null;
  students: Student[];
  piiMap: Record<string, StudentSensitivePii>;
  registrations: StudentRegistration[];
  siteConfig: SiteConfigData;
  linkedStudentIds: string[];
  lockedBranchId?: string;
  canViewFinance?: boolean;
  isCentralAdmin?: boolean;
  canAdminEditBiodata?: boolean;
  initialStudentId?: string;
  authUsername?: string;
  onOpenCredentialsModal?: () => void;
  onUpdateStudentBiodata?: (
    studentId: string,
    payload: StudentBiodataUpdatePayload
  ) => Promise<void>;
  onNavigate: (
    tab: NavTab,
    studentId?: string,
    section?: 'directory' | 'top' | 'grafik'
  ) => void;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'BC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export const StudentProfilePanel: React.FC<StudentProfilePanelProps> = ({
  roleView,
  authMode = 'temp',
  students,
  piiMap,
  registrations,
  siteConfig,
  linkedStudentIds,
  lockedBranchId,
  canViewFinance = false,
  isCentralAdmin = false,
  canAdminEditBiodata = false,
  initialStudentId,
  authUsername,
  onOpenCredentialsModal,
  onUpdateStudentBiodata,
  onNavigate,
}) => {
  const isLearnerSide = roleView === 'murid' || roleView === 'orang_tua';
  const canStaffEditProfile =
    roleView === 'team_it' ||
    (roleView === 'admin' && (isCentralAdmin || Boolean(canAdminEditBiodata)));
  const isAdminWithoutEditPermission =
    roleView === 'admin' && !isCentralAdmin && !canAdminEditBiodata;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    initialStudentId || ''
  );
  const [editingModalOpen, setEditingModalOpen] = useState(false);

  const accessibleStudents = useMemo(() => {
    const base = isLearnerSide
      ? linkedStudentIds.length > 0
        ? students.filter((s) => linkedStudentIds.includes(s.id))
        : students.slice(0, 1)
      : students;

    return [...base].sort((a, b) => {
      const ao = a.registrationOrder ?? 999999;
      const bo = b.registrationOrder ?? 999999;
      if (ao !== bo) return ao - bo;
      return a.name.localeCompare(b.name);
    });
  }, [isLearnerSide, students, linkedStudentIds]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || isLearnerSide) return accessibleStudents;
    return accessibleStudents.filter((s) => {
      const nid = getStudentNid(s).toLowerCase();
      const branch = resolveStudentBranch(s, siteConfig).branchName.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        nid.includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        s.program.toLowerCase().includes(q) ||
        branch.includes(q)
      );
    });
  }, [accessibleStudents, searchQuery, isLearnerSide, siteConfig]);

  useEffect(() => {
    if (
      initialStudentId &&
      accessibleStudents.some((s) => s.id === initialStudentId)
    ) {
      setSelectedStudentId(initialStudentId);
      return;
    }
    if (
      !selectedStudentId ||
      !accessibleStudents.some((s) => s.id === selectedStudentId)
    ) {
      setSelectedStudentId(accessibleStudents[0]?.id || '');
    }
  }, [initialStudentId, accessibleStudents, selectedStudentId]);

  const selectedStudent = useMemo(() => {
    if (!selectedStudentId) return accessibleStudents[0] || null;
    return (
      accessibleStudents.find((s) => s.id === selectedStudentId) ||
      accessibleStudents[0] ||
      null
    );
  }, [accessibleStudents, selectedStudentId]);

  const linkedRegistration = useMemo(() => {
    if (!selectedStudent) return null;
    const fallbackRegId = buildNovember2026RegistrationId(selectedStudent.id);
    return (
      registrations.find(
        (r) =>
          r.linkedStudentId === selectedStudent.id || r.id === fallbackRegId
      ) || null
    );
  }, [selectedStudent, registrations]);

  if (!selectedStudent) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 text-center space-y-2">
        <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-500 dark:text-slate-400">
          <User className="w-5 h-5" />
        </div>
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          Profil Peserta Belum Tersedia
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Akun ini belum terhubung ke data peserta didik. Hubungi Team IT atau Admin Bintang Cendikia untuk penautan akun.
        </p>
      </div>
    );
  }

  const pii = piiMap[selectedStudent.id];
  const resolvedBranch = resolveStudentBranch(selectedStudent, siteConfig);
  const nid = getStudentNid(selectedStudent);
  const birthInfo = linkedRegistration
    ? splitBirthPlaceDate(linkedRegistration)
    : { birthPlace: '-', birthDateDisplay: '-' };
  const birthPlaceDateLabel =
    birthInfo.birthPlace !== '-' && birthInfo.birthDateDisplay !== '-'
      ? `${birthInfo.birthPlace}, ${birthInfo.birthDateDisplay}`
      : birthInfo.birthPlace !== '-'
      ? birthInfo.birthPlace
      : birthInfo.birthDateDisplay !== '-'
      ? birthInfo.birthDateDisplay
      : linkedRegistration?.birthPlaceDate || '-';
  const registeredDate = selectedStudent.registeredAtIso
    ? parseRegistrationDate(selectedStudent.registeredAtIso)
    : null;
  const registeredDateLabel =
    registeredDate && !Number.isNaN(registeredDate.getTime())
      ? registeredDate.toLocaleDateString('id-ID', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
      : '-';

  const phoneStudent = linkedRegistration?.phone || '-';
  const emailStudent = linkedRegistration?.email || '-';
  const parentName =
    pii?.parentName ||
    linkedRegistration?.fatherName ||
    linkedRegistration?.motherName ||
    '-';
  const parentPhone =
    pii?.parentPhone || linkedRegistration?.parentPhone || '-';
  const addressText = pii?.address || linkedRegistration?.address || '-';
  const targetAcademy =
    pii?.targetAcademy || selectedStudent.program || '-';

  const schoolStatusLabel =
    linkedRegistration?.schoolStatus === 'LULUS'
      ? 'Lulus / Alumni Sekolah'
      : linkedRegistration?.schoolStatus === 'MASIH_SEKOLAH'
      ? 'Masih Sekolah'
      : '-';

  const edu = linkedRegistration?.educationHistory;

  const canLearnerSelfEdit =
    isLearnerSide && Boolean(selectedStudent.canSelfEditBiodata);
  const canEditProfile = canStaffEditProfile || canLearnerSelfEdit;

  return (
    <div className="space-y-6">
      {canEditProfile && onUpdateStudentBiodata && (
        <StudentBiodataModal
          open={editingModalOpen}
          student={selectedStudent}
          pii={pii}
          registration={linkedRegistration}
          siteConfig={siteConfig}
          lockedBranchId={lockedBranchId}
          lockAdminFields={authMode === 'firebase' && canLearnerSelfEdit && !canStaffEditProfile}
          lockNidNis={canLearnerSelfEdit && !canStaffEditProfile}
          onClose={() => setEditingModalOpen(false)}
          onSave={onUpdateStudentBiodata}
        />
      )}

      {/* Top Selector & Action Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              {roleView === 'orang_tua'
                ? 'Profil & Biodata Putra-Putri'
                : 'Profil & Biodata Peserta Didik'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              {canEditProfile
                ? 'Periksa dan perbarui identitas peserta didik, NID, cabang pembinaan, serta kontak orang tua/wali.'
                : 'Informasi resmi identitas peserta didik dan kontak wali yang terdaftar di Bintang Cendikia.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canEditProfile && onUpdateStudentBiodata && (
              <button
                type="button"
                onClick={() => setEditingModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0"
              >
                <UserCog className="w-4 h-4" />
                <span>Edit Profil &amp; Biodata</span>
              </button>
            )}
            {isLearnerSide && authMode === 'temp' && onOpenCredentialsModal && (
              <button
                type="button"
                onClick={onOpenCredentialsModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[#0F4C81] dark:text-sky-300 rounded-lg hover:bg-sky-100/80 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-4 h-4" />
                <span>Atur Akun &amp; Password</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('rapot', selectedStudent.id, 'top')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileBarChart2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
              <span>Buka Rapot</span>
            </button>
            {canViewFinance && (
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Pembayaran</span>
              </button>
            )}
          </div>
        </div>

        {/* Switcher when staff OR multi-student parent/learner */}
        {(!isLearnerSide || accessibleStudents.length > 1) && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!isLearnerSide && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, NID, program, atau cabang..."
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>
            )}
            <div className={!isLearnerSide ? '' : 'sm:col-span-2'}>
              <select
                value={selectedStudent.id}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                aria-label="Pilih peserta didik"
                className="w-full px-3 py-2 text-xs sm:text-sm font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              >
                {(filteredStudents.length > 0 ? filteredStudents : accessibleStudents).map(
                  (s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · NID {getStudentNid(s)} ({s.program})
                    </option>
                  )
                )}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Active Self-Edit Permission Banner for Students/Parents */}
      {isLearnerSide && authMode === 'temp' && onOpenCredentialsModal && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 text-xs text-slate-700 dark:text-slate-200">
          <div className="flex items-start gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Akun Login Aktif{authUsername ? ` (${authUsername})` : ''}:</strong> Anda dapat tetap menggunakan username &amp; password ini, atau menggantinya sendiri kapan saja (huruf &amp; angka tanpa simbol).
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCredentialsModal}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F4C81] dark:text-sky-300 bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-700 rounded-lg hover:bg-sky-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <span>Ganti / Tetap Akun</span>
          </button>
        </div>
      )}

      {canLearnerSelfEdit && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
          <UserCog className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Izin Ubah Data Aktif:</strong> Team IT telah memberikan akses penuh untuk akun ini. Anda dapat mengedit seluruh identitas, pas photo, kontak, data keluarga, hingga riwayat pendidikan melalui tombol <strong>Edit Profil &amp; Biodata</strong>.
          </p>
        </div>
      )}

      {/* Strict Edit Policy Notice for View-Only Roles */}
      {!canEditProfile && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs text-slate-600 dark:text-slate-300">
          <Lock className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {isAdminWithoutEditPermission
              ? authMode === 'firebase'
                ? 'Mode Admin Cloud (Lihat Saja): Izin edit biodata belum diaktifkan oleh Team IT.'
                : 'Mode Lihat Saja (Admin Cabang): Izin edit biodata untuk akun Admin Cabang ini belum diaktifkan oleh Team IT.'
              : roleView === 'pengajar'
              ? 'Akses Pembina / Pengajar bersifat lihat-saja pada profil siswa. Perubahan biodata atau NID hanya dapat dilakukan oleh Team IT atau Admin Cabang berizin.'
              : 'Data profil dan biodata bersifat baca-saja. Perubahan biodata oleh peserta hanya dapat dilakukan apabila Team IT mengaktifkan izin ubah biodata untuk peserta ini.'}
          </p>
        </div>
      )}

      {/* Identity Overview Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {/* Pas Photo 4x6 or Initials Monogram */}
          <div className="w-24 h-32 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
            {linkedRegistration?.photoDataUrl ? (
              <img
                src={linkedRegistration.photoDataUrl}
                alt={`Pas photo ${selectedStudent.name}`}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-[#0F4C81]/10 dark:bg-sky-950/60 text-[#0F4C81] dark:text-sky-300">
                <span className="font-display text-2xl font-bold tracking-tight">
                  {getInitials(selectedStudent.name)}
                </span>
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                  Peserta Aktif
                </span>
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Identitas Resmi Peserta Bintang Cendikia
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                {selectedStudent.name}
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  NID (Nomor Induk)
                </p>
                <p className="text-sm font-bold font-mono tabular-nums text-[#0F4C81] dark:text-sky-300 mt-0.5">
                  {nid}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Program Seleksi
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedStudent.program} · {selectedStudent.gender}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cabang Pembinaan
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                  {resolvedBranch.branchName}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Gelombang / Angkatan
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                  {selectedStudent.batch || 'Gelombang I 2026'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2-Column Structured Biodata Details */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Identitas & Kontak Peserta */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
          <div className="flex items-center gap-2 pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
            <User className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Identitas &amp; Kontak Peserta
            </h3>
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                NIS / Nomor Peserta
              </dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 text-right">
                {selectedStudent.nis || nid}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                Tempat, Tanggal Lahir
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {birthPlaceDateLabel}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                Suku / Agama
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {linkedRegistration?.ethnicity || '-'} /{' '}
                {linkedRegistration?.religion || '-'}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0 inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" />
                <span>No. HP Siswa</span>
              </dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 text-right">
                {phoneStudent}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0 inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" />
                <span>Email</span>
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right break-all">
                {emailStudent}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0 inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>Tanggal Terdaftar</span>
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right tabular-nums">
                {registeredDateLabel}
                {selectedStudent.registrationOrder
                  ? ` (Urutan #${selectedStudent.registrationOrder})`
                  : ''}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>Alamat Domisili</span>
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right max-w-xs">
                {addressText}
              </dd>
            </div>
          </dl>
        </section>

        {/* Data Keluarga, Wali & Target Seleksi */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
          <div className="flex items-center gap-2 pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
            <Users className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Data Keluarga, Wali &amp; Tujuan Seleksi
            </h3>
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                Target Akademi / Tujuan
              </dt>
              <dd className="font-semibold text-[#0F4C81] dark:text-sky-300 text-right">
                {targetAcademy}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0 inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5" />
                <span>Cabang Bimbel</span>
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {resolvedBranch.branchName}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                Tahu Bimbel Dari
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right max-w-xs">
                {linkedRegistration?.referralSource || '-'}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                Nama Orang Tua / Wali
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {parentName}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                No. HP / WhatsApp Wali
              </dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 text-right">
                {parentPhone}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                Nama &amp; Pekerjaan Ayah
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {linkedRegistration?.fatherName || '-'}
                {linkedRegistration?.fatherJob
                  ? ` (${linkedRegistration.fatherJob})`
                  : ''}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                Nama &amp; Pekerjaan Ibu
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {linkedRegistration?.motherName || '-'}
                {linkedRegistration?.motherJob
                  ? ` (${linkedRegistration.motherJob})`
                  : ''}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                Saudara Kandung
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right max-w-xs">
                {linkedRegistration?.siblingNames || '-'}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Education & Achievements Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Riwayat Pendidikan, Kursus &amp; Prestasi
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Status: <strong className="text-slate-800 dark:text-slate-200">{schoolStatusLabel}</strong>
            {linkedRegistration?.schoolDetail
              ? ` · ${linkedRegistration.schoolDetail}`
              : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          {[
            { label: 'SD / Sederajat', school: edu?.sd, year: edu?.sdYear },
            { label: 'SMP / Sederajat', school: edu?.smp, year: edu?.smpYear },
            { label: 'SMA / SMK / MA', school: edu?.sma, year: edu?.smaYear },
            { label: 'Perguruan Tinggi', school: edu?.pt, year: edu?.ptYear },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {item.label}
              </p>
              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {item.school || '-'}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                Tahun: {item.year || '-'}
              </p>
            </div>
          ))}
        </div>

        {(linkedRegistration?.courses?.length ||
          linkedRegistration?.achievements?.length) ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Kursus / Pelatihan Tambahan
              </p>
              {linkedRegistration.courses.length > 0 ? (
                <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                  {linkedRegistration.courses.map((c, idx) => (
                    <li key={`${c}-${idx}`}>{c}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-400">Belum ada data kursus.</p>
              )}
            </div>
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5 inline-flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Prestasi Non-Akademik / Akademik</span>
              </p>
              {linkedRegistration.achievements.length > 0 ? (
                <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                  {linkedRegistration.achievements.map((a, idx) => (
                    <li key={`${a}-${idx}`}>{a}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-400">Belum ada catatan prestasi.</p>
              )}
            </div>
          </div>
        ) : null}

        {linkedRegistration?.customFields &&
          Object.entries(linkedRegistration.customFields).some(([, v]) =>
            String(v || '').trim()
          ) && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                Informasi Tambahan
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {Object.entries(linkedRegistration.customFields)
                  .filter(([, v]) => String(v || '').trim())
                  .map(([key, val]) => {
                    const label =
                      siteConfig.formFields.find((f) => f.key === key)?.label ||
                      key;
                    return (
                      <div
                        key={key}
                        className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3"
                      >
                        <span className="text-slate-500 dark:text-slate-400">
                          {label}
                        </span>
                        <span className="font-medium text-slate-900 dark:text-slate-100 text-right">
                          {val}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
      </section>
    </div>
  );
};
