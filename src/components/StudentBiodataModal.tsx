import React, { useEffect, useMemo, useState } from 'react';
import { Save, UserCog, X } from 'lucide-react';
import {
  GenderType,
  ProgramType,
  SiteConfigData,
  Student,
  StudentSensitivePii,
} from '../types';
import { buildBranchFilterOptions, resolveStudentBranch } from '../lib/branches';
import { getStudentNid, sanitizeNidInput } from '../lib/nid';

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
}

interface StudentBiodataModalProps {
  open: boolean;
  student: Student | null;
  pii?: StudentSensitivePii;
  siteConfig?: SiteConfigData;
  lockedBranchId?: string;
  lockAdminFields?: boolean;
  onClose: () => void;
  onSave: (studentId: string, payload: StudentBiodataUpdatePayload) => Promise<void>;
}

const PROGRAM_OPTIONS: { value: ProgramType; label: string }[] = [
  { value: 'TNI/POLRI', label: 'TNI / POLRI (Gabungan)' },
  { value: 'TNI', label: 'TNI' },
  { value: 'POLRI', label: 'POLRI' },
  { value: 'KEDINASAN', label: 'Kedinasan' },
  { value: 'CPNS', label: 'CPNS' },
  { value: 'PPPK', label: 'PPPK' },
  { value: 'BUMN', label: 'BUMN' },
];

export const StudentBiodataModal: React.FC<StudentBiodataModalProps> = ({
  open,
  student,
  pii,
  siteConfig,
  lockedBranchId,
  lockAdminFields = false,
  onClose,
  onSave,
}) => {
  const branchOptions = useMemo(() => {
    const discovered = student
      ? [{ branchId: student.branchId, branchName: student.branchName }]
      : [];
    return buildBranchFilterOptions(siteConfig, discovered);
  }, [siteConfig, student]);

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
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !student) return;
    const resolvedNid = getStudentNid(student);
    const resolvedBranch = resolveStudentBranch(student, siteConfig);
    setName(student.name || '');
    setNid(resolvedNid);
    setNis(student.nis || resolvedNid);
    setGender(student.gender || 'PUTRA');
    setProgram(student.program || 'TNI/POLRI');
    setBatch(student.batch || 'Gelombang I 2026');
    setBranchId(lockedBranchId || resolvedBranch.branchId);
    setTargetAcademy(pii?.targetAcademy || '');
    setParentName(pii?.parentName || '');
    setParentPhone(pii?.parentPhone || '');
    setAddress(pii?.address || '');
    setErrorMsg('');
  }, [open, student, pii, siteConfig, lockedBranchId]);

  if (!open || !student) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, 120);
    const cleanNid = sanitizeNidInput(nid);
    const cleanNis = (nis.trim() || cleanNid).slice(0, 40);
    if (!cleanName) {
      setErrorMsg('Nama lengkap siswa wajib diisi.');
      return;
    }
    if (!cleanNid) {
      setErrorMsg('NID hanya boleh berisi huruf, angka, atau tanda hubung.');
      return;
    }

    const pickedBranch = branchOptions.find((b) => b.id === branchId);
    const branchName =
      pickedBranch?.name ||
      resolveStudentBranch(student, siteConfig).branchName ||
      'Sekretariat Pusat';

    setErrorMsg('');
    setSaving(true);
    try {
      await onSave(student.id, {
        name: cleanName,
        nid: cleanNid,
        nis: cleanNis,
        gender,
        program,
        batch: batch.trim().slice(0, 40) || 'Gelombang I 2026',
        branchId: branchId || 'pusat',
        branchName,
        pii: {
          parentName:
            parentName.trim().slice(0, 120) || `Orang Tua / Wali ${cleanName}`.slice(0, 120),
          parentPhone: parentPhone.trim().slice(0, 40) || 'Konfirmasi via Admin',
          address:
            address.trim().slice(0, 300) ||
            'Sekretariat Bintang Cendikia (Dapat diedit)',
          targetAcademy: targetAcademy.trim().slice(0, 120) || program,
        },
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
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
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
                Edit Biodata Peserta Didik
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

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1">
            {errorMsg && (
              <div className="px-3.5 py-2.5 text-xs font-medium bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-lg">
                {errorMsg}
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
                  disabled={lockAdminFields}
                  onChange={(e) => setNid(e.target.value)}
                  placeholder="001-11-2026"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] disabled:opacity-60"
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
                  disabled={lockAdminFields}
                  onChange={(e) => setNis(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] disabled:opacity-60"
                />
              </div>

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
                      ? 'NID, NIS, cabang & gelombang dikelola oleh Team IT.'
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

              <div className="sm:col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2.5">
                  Biodata Wali, Tujuan Seleksi &amp; Domisili
                </p>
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

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Alamat Domisili
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Kota / alamat lengkap"
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                </div>
              </div>
            </div>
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
