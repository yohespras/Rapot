import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  GraduationCap,
  Save,
  Trash2,
  User,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  EducationHistoryRecord,
  GenderType,
  ProgramType,
  SchoolStatusType,
  SiteConfigData,
  Student,
  StudentBiodataRegistrationPayload,
  StudentRegistration,
  StudentSensitivePii,
} from '../types';
import { buildBranchFilterOptions, resolveStudentBranch } from '../lib/branches';
import { getStudentNid, sanitizeNidInput } from '../lib/nid';
import { splitBirthPlaceDate } from '../lib/birthInfo';
import { checkRedBackgroundPhoto, compressImageFile } from '../lib/imageUtils';

export interface StudentBiodataUpdatePayload {
  name: string;
  nis: string;
  nid: string;
  gender: GenderType;
  program: ProgramType;
  batch: string;
  branchId: string;
  branchName: string;
  pii: StudentSensitivePii;
  registration?: StudentBiodataRegistrationPayload;
}

interface StudentBiodataModalProps {
  open: boolean;
  student: Student | null;
  pii?: StudentSensitivePii;
  registration?: StudentRegistration | null;
  siteConfig?: SiteConfigData;
  lockedBranchId?: string;
  lockAdminFields?: boolean;
  lockNidNis?: boolean;
  onClose: () => void;
  onSave: (studentId: string, payload: StudentBiodataUpdatePayload) => Promise<void>;
}

type ModalTab = 'identitas' | 'keluarga' | 'pendidikan';

const PROGRAM_OPTIONS: { value: ProgramType; label: string }[] = [
  { value: 'TNI/POLRI', label: 'TNI / POLRI (Gabungan)' },
  { value: 'TNI', label: 'TNI' },
  { value: 'POLRI', label: 'POLRI' },
  { value: 'KEDINASAN', label: 'Kedinasan' },
  { value: 'CPNS', label: 'CPNS' },
  { value: 'PPPK', label: 'PPPK' },
  { value: 'BUMN', label: 'BUMN' },
];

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

function parseLinesToArray(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10);
}

export const StudentBiodataModal: React.FC<StudentBiodataModalProps> = ({
  open,
  student,
  pii,
  registration,
  siteConfig,
  lockedBranchId,
  lockAdminFields = false,
  lockNidNis = false,
  onClose,
  onSave,
}) => {
  const nidNisLocked = lockNidNis || lockAdminFields;
  const showFullRegistration = registration !== undefined;

  const branchOptions = useMemo(() => {
    const discovered = student
      ? [{ branchId: student.branchId, branchName: student.branchName }]
      : [];
    return buildBranchFilterOptions(siteConfig, discovered);
  }, [siteConfig, student]);

  const customFieldConfigs = useMemo(() => {
    const configured = (siteConfig?.formFields || []).filter(
      (f) => f.isCustom && f.enabled
    );
    const knownKeys = new Set(configured.map((f) => f.key));
    const extraKeys = Object.keys(registration?.customFields || {}).filter(
      (k) => !knownKeys.has(k)
    );
    return { configured, extraKeys };
  }, [siteConfig, registration]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<ModalTab>('identitas');
  const [name, setName] = useState('');
  const [nid, setNid] = useState('');
  const [nis, setNis] = useState('');
  const [gender, setGender] = useState<GenderType>('PUTRA');
  const [program, setProgram] = useState<ProgramType>('TNI/POLRI');
  const [batch, setBatch] = useState('Gelombang I 2026');
  const [branchId, setBranchId] = useState('pusat');
  const [targetAcademy, setTargetAcademy] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [address, setAddress] = useState('');

  // Extended registration biodata fields
  const [birthPlace, setBirthPlace] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [ethnicity, setEthnicity] = useState('');
  const [religion, setReligion] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [fatherJob, setFatherJob] = useState('');
  const [motherName, setMotherName] = useState('');
  const [motherJob, setMotherJob] = useState('');
  const [siblingNames, setSiblingNames] = useState('');
  const [schoolStatus, setSchoolStatus] = useState<SchoolStatusType>('');
  const [schoolDetail, setSchoolDetail] = useState('');
  const [educationHistory, setEducationHistory] =
    useState<EducationHistoryRecord>(EMPTY_EDUCATION);
  const [coursesText, setCoursesText] = useState('');
  const [achievementsText, setAchievementsText] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoHint, setPhotoHint] = useState('');
  const [customFields, setCustomFields] = useState<Record<string, string>>({});

  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !student) return;
    const resolvedNid = getStudentNid(student);
    const resolvedBranch = resolveStudentBranch(student, siteConfig);
    setActiveTab('identitas');
    setName(student.name || '');
    setNid(resolvedNid);
    setNis(student.nis || resolvedNid);
    setGender(student.gender || 'PUTRA');
    setProgram(student.program || 'TNI/POLRI');
    setBatch(student.batch || 'Gelombang I 2026');
    setBranchId(lockedBranchId || resolvedBranch.branchId);
    setTargetAcademy(pii?.targetAcademy || '');
    setParentName(pii?.parentName || registration?.fatherName || '');
    setParentPhone(pii?.parentPhone || registration?.parentPhone || '');
    setAddress(pii?.address || registration?.address || '');

    const splitBirth = registration
      ? splitBirthPlaceDate(registration)
      : { birthPlace: '', birthDateDisplay: '' };
    setBirthPlace(
      registration?.birthPlace ||
        (splitBirth.birthPlace !== '-' ? splitBirth.birthPlace : '')
    );
    setBirthDate(registration?.birthDate || '');
    setEthnicity(registration?.ethnicity || '');
    setReligion(registration?.religion || '');
    setPhone(registration?.phone || '');
    setEmail(registration?.email || '');
    setFatherName(registration?.fatherName || '');
    setFatherJob(registration?.fatherJob || '');
    setMotherName(registration?.motherName || '');
    setMotherJob(registration?.motherJob || '');
    setSiblingNames(registration?.siblingNames || '');
    setSchoolStatus(registration?.schoolStatus || '');
    setSchoolDetail(registration?.schoolDetail || '');
    setEducationHistory({
      sd: registration?.educationHistory?.sd || '',
      sdYear: registration?.educationHistory?.sdYear || '',
      smp: registration?.educationHistory?.smp || '',
      smpYear: registration?.educationHistory?.smpYear || '',
      sma: registration?.educationHistory?.sma || '',
      smaYear: registration?.educationHistory?.smaYear || '',
      pt: registration?.educationHistory?.pt || '',
      ptYear: registration?.educationHistory?.ptYear || '',
    });
    setCoursesText((registration?.courses || []).join('\n'));
    setAchievementsText((registration?.achievements || []).join('\n'));
    setPhotoDataUrl(registration?.photoDataUrl || '');
    setPhotoHint('');
    setCustomFields({ ...(registration?.customFields || {}) });
    setErrorMsg('');
  }, [open, student, pii, registration, siteConfig, lockedBranchId]);

  if (!open || !student) return null;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 480,
        maxHeight: 640,
        quality: 0.78,
      });
      setPhotoDataUrl(compressed);
      const bgCheck = await checkRedBackgroundPhoto(compressed);
      setPhotoHint(bgCheck.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses pas photo.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, 120);
    const cleanNid = sanitizeNidInput(nid);
    const cleanNis = (nis.trim() || cleanNid).slice(0, 40);
    if (!cleanName) {
      setActiveTab('identitas');
      setErrorMsg('Nama lengkap siswa wajib diisi.');
      return;
    }
    const lockedBaseNid = sanitizeNidInput(getStudentNid(student));
    const effectiveNid = nidNisLocked ? lockedBaseNid : cleanNid;
    const effectiveNis = nidNisLocked
      ? (student.nis || lockedBaseNid).trim().slice(0, 40)
      : cleanNis;
    if (!effectiveNid) {
      setActiveTab('identitas');
      setErrorMsg('NID hanya boleh berisi huruf, angka, atau tanda hubung.');
      return;
    }

    const pickedBranch = branchOptions.find((b) => b.id === branchId);
    const branchName =
      pickedBranch?.name ||
      resolveStudentBranch(student, siteConfig).branchName ||
      'Sekretariat Pusat';

    const cleanParentName =
      parentName.trim().slice(0, 120) ||
      fatherName.trim().slice(0, 120) ||
      motherName.trim().slice(0, 120) ||
      `Orang Tua / Wali ${cleanName}`.slice(0, 120);
    const cleanParentPhone =
      parentPhone.trim().slice(0, 40) || 'Konfirmasi via Admin';
    const cleanAddress =
      address.trim().slice(0, 300) ||
      'Sekretariat Bintang Cendikia (Dapat diedit)';

    const registrationPayload: StudentBiodataRegistrationPayload | undefined =
      showFullRegistration
        ? {
            birthPlace: birthPlace.trim().slice(0, 80),
            birthDate: birthDate.trim().slice(0, 20),
            ethnicity: ethnicity.trim().slice(0, 60),
            religion: religion.trim().slice(0, 40),
            phone: phone.trim().slice(0, 32),
            email: email.trim().slice(0, 160),
            fatherName: (fatherName.trim() || parentName.trim()).slice(0, 120),
            fatherJob: fatherJob.trim().slice(0, 100),
            motherName: motherName.trim().slice(0, 120),
            motherJob: motherJob.trim().slice(0, 100),
            siblingNames: siblingNames.trim().slice(0, 400),
            schoolStatus,
            schoolDetail: schoolDetail.trim().slice(0, 160),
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
            courses: parseLinesToArray(coursesText),
            achievements: parseLinesToArray(achievementsText),
            photoDataUrl,
            customFields: Object.fromEntries(
              Object.entries(customFields).map(([k, v]) => [
                k.slice(0, 80),
                String(v || '').trim().slice(0, 300),
              ])
            ),
          }
        : undefined;

    setErrorMsg('');
    setSaving(true);
    try {
      await onSave(student.id, {
        name: cleanName,
        nid: effectiveNid,
        nis: effectiveNis,
        gender,
        program,
        batch: batch.trim().slice(0, 40) || 'Gelombang I 2026',
        branchId: branchId || 'pusat',
        branchName,
        pii: {
          parentName: cleanParentName,
          parentPhone: cleanParentPhone,
          address: cleanAddress,
          targetAcademy: targetAcademy.trim().slice(0, 120) || program,
        },
        registration: registrationPayload,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memperbarui biodata siswa.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-biodata-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-[#0F4C81] dark:text-sky-300 shrink-0">
              <UserCog className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="edit-biodata-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                Edit Profil &amp; Biodata Lengkap
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {student.name} · NID {getStudentNid(student)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Tutup modal edit biodata"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showFullRegistration && (
          <div className="px-5 pt-3 pb-0 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {[
              { id: 'identitas' as ModalTab, label: 'Identitas & Foto', icon: User },
              { id: 'keluarga' as ModalTab, label: 'Keluarga & Wali', icon: Users },
              {
                id: 'pendidikan' as ModalTab,
                label: 'Pendidikan & Prestasi',
                icon: GraduationCap,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#0F4C81] text-[#0F4C81] dark:border-sky-400 dark:text-sky-300 bg-sky-50/70 dark:bg-sky-950/30'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1">
            {errorMsg && (
              <div className="px-3.5 py-2.5 text-xs font-medium bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-lg">
                {errorMsg}
              </div>
            )}

            {(!showFullRegistration || activeTab === 'identitas') && (
              <div className="space-y-4">
                {showFullRegistration && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                    <div className="w-20 h-26 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                      {photoDataUrl ? (
                        <img
                          src={photoDataUrl}
                          alt="Pas Photo 4x6"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Camera className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Pas Photo 4x6 Peserta
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Unggah pas photo resmi (latar merah disarankan). Otomatis dikompres agar tersimpan cepat.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoSelect}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>{photoDataUrl ? 'Ganti Pas Photo' : 'Unggah Pas Photo'}</span>
                        </button>
                        {photoDataUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoDataUrl('');
                              setPhotoHint('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus Foto</span>
                          </button>
                        )}
                      </div>
                      {photoHint && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {photoHint}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Nama Lengkap Peserta
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      NID (Nomor Induk Digital)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={nid}
                      disabled={nidNisLocked}
                      onChange={(e) => setNid(e.target.value)}
                      placeholder="001-11-2026"
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      NIS / Nomor Peserta
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={nis}
                      disabled={nidNisLocked}
                      onChange={(e) => setNis(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>
                  {nidNisLocked && (
                    <p className="sm:col-span-2 text-[11px] text-amber-700 dark:text-amber-300 -mt-1.5">
                      NID &amp; NIS hanya dapat diubah oleh Team IT atau Admin.
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Kategori Gender
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as GenderType)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    >
                      <option value="PUTRA">PUTRA</option>
                      <option value="PUTRI">PUTRI</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Program Seleksi
                    </label>
                    <select
                      value={program}
                      onChange={(e) => setProgram(e.target.value as ProgramType)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    >
                      {PROGRAM_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Cabang Pembinaan
                    </label>
                    <select
                      value={branchId}
                      disabled={Boolean(lockedBranchId) || lockAdminFields}
                      onChange={(e) => setBranchId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] disabled:opacity-60"
                    >
                      {branchOptions.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    {(lockedBranchId || lockAdminFields) && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {lockAdminFields
                          ? 'NID, NIS, cabang & gelombang dikelola oleh Team IT pada mode Cloud.'
                          : 'Terkunci sesuai cabang Admin aktif.'}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Gelombang / Angkatan
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={batch}
                      disabled={lockAdminFields}
                      onChange={(e) => setBatch(e.target.value)}
                      placeholder="Gelombang I 2026"
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] disabled:opacity-60"
                    />
                  </div>

                  {showFullRegistration && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Tempat Lahir
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={birthPlace}
                          onChange={(e) => setBirthPlace(e.target.value)}
                          placeholder="Misal: Nganjuk"
                          className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Tanggal Lahir
                        </label>
                        <input
                          type="date"
                          value={birthDate}
                          onChange={(e) => setBirthDate(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Suku Bangsa
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={ethnicity}
                          onChange={(e) => setEthnicity(e.target.value)}
                          placeholder="Misal: Jawa"
                          className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Agama
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          value={religion}
                          onChange={(e) => setReligion(e.target.value)}
                          placeholder="Islam / Kristen / Katolik / Hindu / Buddha"
                          className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          No. HP / WhatsApp Siswa
                        </label>
                        <input
                          type="text"
                          maxLength={32}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="0812-xxxx-xxxx"
                          className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Email Peserta
                        </label>
                        <input
                          type="email"
                          maxLength={160}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="nama@email.com"
                          className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>
                    </>
                  )}

                  <div className="sm:col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Target Akademi / Tujuan
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={targetAcademy}
                          onChange={(e) => setTargetAcademy(e.target.value)}
                          placeholder="Misal: AKMIL, AKPOL, BINTARA POLRI, IPDN"
                          className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Alamat Domisili
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Alamat lengkap domisili"
                          className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                        />
                      </div>

                      {!showFullRegistration && (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                              Nama Orang Tua / Wali
                            </label>
                            <input
                              type="text"
                              maxLength={120}
                              value={parentName}
                              onChange={(e) => setParentName(e.target.value)}
                              placeholder="Nama ayah/ibu/wali"
                              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                              No. HP / WhatsApp Wali
                            </label>
                            <input
                              type="text"
                              maxLength={40}
                              value={parentPhone}
                              onChange={(e) => setParentPhone(e.target.value)}
                              placeholder="0812-xxxx-xxxx"
                              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {showFullRegistration && activeTab === 'keluarga' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Nama Orang Tua / Wali Utama
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    placeholder="Nama ayah/ibu/wali"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    No. HP / WhatsApp Wali
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={parentPhone}
                    onChange={(e) => setParentPhone(e.target.value)}
                    placeholder="0812-xxxx-xxxx"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Nama Ayah Kandung
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    placeholder="Nama lengkap ayah"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Pekerjaan Ayah
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={fatherJob}
                    onChange={(e) => setFatherJob(e.target.value)}
                    placeholder="Misal: PNS / TNI / Wiraswasta"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Nama Ibu Kandung
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    placeholder="Nama lengkap ibu"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Pekerjaan Ibu
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={motherJob}
                    onChange={(e) => setMotherJob(e.target.value)}
                    placeholder="Misal: Ibu Rumah Tangga / Guru"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Nama Saudara Kandung
                  </label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={siblingNames}
                    onChange={(e) => setSiblingNames(e.target.value)}
                    placeholder="Tuliskan nama saudara kandung (pisahkan dengan koma atau baris baru)"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>
              </div>
            )}

            {showFullRegistration && activeTab === 'pendidikan' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Status Sekolah Saat Ini
                    </label>
                    <select
                      value={schoolStatus}
                      onChange={(e) =>
                        setSchoolStatus(e.target.value as SchoolStatusType)
                      }
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    >
                      <option value="">Pilih Status</option>
                      <option value="MASIH_SEKOLAH">Masih Sekolah</option>
                      <option value="LULUS">Lulus / Alumni Sekolah</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Asal Sekolah / Kelas / Tahun Lulus
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={schoolDetail}
                      onChange={(e) => setSchoolDetail(e.target.value)}
                      placeholder="Misal: MAN 3 Nganjuk · Kelas XII"
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Riwayat Pendidikan Formal
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        {
                          label: 'SD / Sederajat',
                          nameKey: 'sd',
                          yearKey: 'sdYear',
                        },
                        {
                          label: 'SMP / Sederajat',
                          nameKey: 'smp',
                          yearKey: 'smpYear',
                        },
                        {
                          label: 'SMA / SMK / MA',
                          nameKey: 'sma',
                          yearKey: 'smaYear',
                        },
                        {
                          label: 'Perguruan Tinggi',
                          nameKey: 'pt',
                          yearKey: 'ptYear',
                        },
                      ] as const
                    ).map((lvl) => (
                      <div
                        key={lvl.nameKey}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2"
                      >
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {lvl.label}
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            maxLength={160}
                            value={educationHistory[lvl.nameKey]}
                            onChange={(e) =>
                              setEducationHistory((prev) => ({
                                ...prev,
                                [lvl.nameKey]: e.target.value,
                              }))
                            }
                            placeholder="Nama sekolah"
                            className="col-span-2 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            maxLength={20}
                            value={educationHistory[lvl.yearKey]}
                            onChange={(e) =>
                              setEducationHistory((prev) => ({
                                ...prev,
                                [lvl.yearKey]: e.target.value,
                              }))
                            }
                            placeholder="Tahun"
                            className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Kursus / Pelatihan Tambahan (1 per baris)
                    </label>
                    <textarea
                      rows={3}
                      value={coursesText}
                      onChange={(e) => setCoursesText(e.target.value)}
                      placeholder="Contoh:&#10;Bimbel Bahasa Inggris&#10;Pelatihan Renang"
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Prestasi Akademik / Non-Akademik (1 per baris)
                    </label>
                    <textarea
                      rows={3}
                      value={achievementsText}
                      onChange={(e) => setAchievementsText(e.target.value)}
                      placeholder="Contoh:&#10;Juara 1 Lari 5K Tingkat Kabupaten&#10;Paskibraka Kabupaten 2025"
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                </div>

                {(customFieldConfigs.configured.length > 0 ||
                  customFieldConfigs.extraKeys.length > 0) && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Informasi Tambahan
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {customFieldConfigs.configured.map((field) => (
                        <div key={field.key}>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            {field.label}
                          </label>
                          <input
                            type="text"
                            maxLength={300}
                            value={customFields[field.key] || ''}
                            onChange={(e) =>
                              setCustomFields((prev) => ({
                                ...prev,
                                [field.key]: e.target.value,
                              }))
                            }
                            placeholder={field.placeholder || ''}
                            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      ))}
                      {customFieldConfigs.extraKeys.map((key) => (
                        <div key={key}>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            {key}
                          </label>
                          <input
                            type="text"
                            maxLength={300}
                            value={customFields[key] || ''}
                            onChange={(e) =>
                              setCustomFields((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F4C81] hover:bg-[#0c3d68] rounded-lg disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Biodata'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
