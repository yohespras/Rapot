import React, { useEffect, useState } from 'react';
import {
  Save,
  RotateCcw,
  Plus,
  Trash2,
  Pencil,
  Upload,
  Building2,
  Image as ImageIcon,
  Award,
  CheckCircle2,
  MapPin,
  LocateFixed,
  CalendarClock,
  AlertTriangle,
} from 'lucide-react';
import {
  AlumniGalleryItem,
  BimbelBranch,
  ConfirmDialogState,
  SiteConfigData,
  TrainingGalleryCategory,
  TrainingGalleryItem,
  TrainingScheduleItem,
} from '../types';
import {
  DEFAULT_SITE_CONFIG,
  PRESET_IMAGE_MAP,
  resolveSiteImageUrl,
} from '../data/siteDefaults';
import { compressImageFile, compressLogoFile } from '../lib/imageUtils';
import { DEFAULT_LOGO_DATA_URI } from '../lib/brandLogo';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';
import { BimbelLocationMap } from './BimbelLocationMap';

interface OperationalCountsSummary {
  students: number;
  assessments: number;
  payments: number;
  registrations: number;
  attendanceRecords: number;
}

interface SiteSettingsPanelProps {
  siteConfig: SiteConfigData;
  operationalCounts?: OperationalCountsSummary;
  onSaveSiteConfig: (nextConfig: SiteConfigData) => Promise<void>;
  onResetOperationalData?: () => Promise<void>;
  onRequestConfirm?: (state: ConfirmDialogState) => void;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
  readOnly?: boolean;
}

type SettingsTab = 'profil' | 'cabang' | 'jadwal' | 'galeri';

const PRESET_OPTIONS = [
  { value: 'preset:hero', label: 'Foto Hero Pelatihan' },
  { value: 'preset:lari', label: 'Foto Latihan Lari & Samapta' },
  { value: 'preset:skd', label: 'Foto Kelas Akademik SKD' },
  { value: 'preset:pullup', label: 'Foto Pull-Up & Fisik' },
  { value: 'preset:taruna', label: 'Foto Alumni Taruna & Kedinasan' },
  { value: 'preset:asn', label: 'Foto Alumni CPNS & BUMN' },
];

export const SiteSettingsPanel: React.FC<SiteSettingsPanelProps> = ({
  siteConfig,
  operationalCounts,
  onSaveSiteConfig,
  onResetOperationalData,
  onRequestConfirm,
  onStatusToast,
  readOnly = false,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('profil');
  const [gallerySubTab, setGallerySubTab] = useState<'latihan' | 'alumni'>('latihan');
  const [draft, setDraft] = useState<SiteConfigData>(siteConfig);
  const [saving, setSaving] = useState(false);

  // Training item editor
  const [editingTrainingId, setEditingTrainingId] = useState<string | null>(null);
  const [tTitle, setTTitle] = useState('');
  const [tCategory, setTCategory] =
    useState<TrainingGalleryCategory>('Fisik & Samapta');
  const [tDateLabel, setTDateLabel] = useState('');
  const [tDescription, setTDescription] = useState('');
  const [tImageUrl, setTImageUrl] = useState('preset:lari');

  // Alumni item editor
  const [editingAlumniId, setEditingAlumniId] = useState<string | null>(null);
  const [aName, setAName] = useState('');
  const [aProgram, setAProgram] = useState('POLRI');
  const [aAcceptedAt, setAAcceptedAt] = useState('');
  const [aYear, setAYear] = useState('2025');
  const [aQuote, setAQuote] = useState('');
  const [aImageUrl, setAImageUrl] = useState('preset:taruna');

  // Branch item editor
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [bName, setBName] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bNotes, setBNotes] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bWhatsapp, setBWhatsapp] = useState('');
  const [bHours, setBHours] = useState('Senin – Sabtu · 08.00 – 17.30 WIB');
  const [bLat, setBLat] = useState<number>(siteConfig.profile.latitude ?? 0.507068);
  const [bLng, setBLng] = useState<number>(siteConfig.profile.longitude ?? 101.447779);

  // Schedule item editor
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [sDayLabel, setSDayLabel] = useState('');
  const [sTimeRange, setSTimeRange] = useState('');
  const [sTitle, setSTitle] = useState('');
  const [sCategory, setSCategory] =
    useState<TrainingGalleryCategory>('Fisik & Samapta');
  const [sLocation, setSLocation] = useState('');
  const [sCoachOrNotes, setSCoachOrNotes] = useState('');

  useEffect(() => {
    setDraft(siteConfig);
  }, [siteConfig]);

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      await onSaveSiteConfig(draft);
      onStatusToast('Pengaturan profil bimbel & galeri berhasil disimpan.', 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = () => {
    setDraft((prev) => ({
      ...DEFAULT_SITE_CONFIG,
      formFields: prev.formFields,
    }));
    onStatusToast(
      'Draft profil & galeri dikembalikan ke bawaan. Klik Simpan untuk menerapkan.',
      'success'
    );
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onDone: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 720,
        maxHeight: 540,
        quality: 0.72,
      });
      onDone(compressed);
      onStatusToast('Foto berhasil dikompresi dan dimuat.', 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memproses gambar.',
        'error'
      );
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressedLogo = await compressLogoFile(file);
      const nextDraft: SiteConfigData = {
        ...draft,
        profile: {
          ...draft.profile,
          logoUrl: compressedLogo,
        },
      };
      setDraft(nextDraft);
      setSaving(true);
      try {
        await onSaveSiteConfig(nextDraft);
        onStatusToast(
          'Logo lembaga & icon web berhasil diperbarui.',
          'success'
        );
      } finally {
        setSaving(false);
      }
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memproses file logo.',
        'error'
      );
    }
  };

  const handleResetLogoToDefault = async () => {
    const nextDraft: SiteConfigData = {
      ...draft,
      profile: {
        ...draft.profile,
        logoUrl: '',
      },
    };
    setDraft(nextDraft);
    setSaving(true);
    try {
      await onSaveSiteConfig(nextDraft);
      onStatusToast(
        'Logo lembaga & icon web dikembalikan ke emblem bawaan.',
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal mengembalikan logo bawaan.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  // Training Gallery Handlers
  const resetTrainingForm = () => {
    setEditingTrainingId(null);
    setTTitle('');
    setTCategory('Fisik & Samapta');
    setTDateLabel('');
    setTDescription('');
    setTImageUrl('preset:lari');
  };

  const handleSaveTrainingItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tTitle.trim()) {
      onStatusToast('Judul kegiatan latihan wajib diisi.', 'error');
      return;
    }
    const item: TrainingGalleryItem = {
      id: editingTrainingId || `gal-${Date.now()}`,
      title: tTitle.trim().slice(0, 120),
      category: tCategory,
      dateLabel: tDateLabel.trim().slice(0, 60) || 'Dokumentasi Latihan',
      description: tDescription.trim().slice(0, 500),
      imageUrl: tImageUrl || 'preset:lari',
    };
    setDraft((prev) => ({
      ...prev,
      trainingGallery: editingTrainingId
        ? prev.trainingGallery.map((g) => (g.id === editingTrainingId ? item : g))
        : [item, ...prev.trainingGallery].slice(0, 24),
    }));
    resetTrainingForm();
    onStatusToast(
      'Item galeri latihan diperbarui di draft. Klik Simpan Perubahan.',
      'success'
    );
  };

  const startEditTraining = (item: TrainingGalleryItem) => {
    setEditingTrainingId(item.id);
    setTTitle(item.title);
    setTCategory(item.category);
    setTDateLabel(item.dateLabel);
    setTDescription(item.description);
    setTImageUrl(item.imageUrl);
  };

  // Alumni Gallery Handlers
  const resetAlumniForm = () => {
    setEditingAlumniId(null);
    setAName('');
    setAProgram('POLRI');
    setAAcceptedAt('');
    setAYear('2025');
    setAQuote('');
    setAImageUrl('preset:taruna');
  };

  const handleSaveAlumniItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aName.trim() || !aAcceptedAt.trim()) {
      onStatusToast('Nama alumni dan instansi kelulusan wajib diisi.', 'error');
      return;
    }
    const item: AlumniGalleryItem = {
      id: editingAlumniId || `alu-${Date.now()}`,
      name: aName.trim().slice(0, 100),
      program: aProgram,
      acceptedAt: aAcceptedAt.trim().slice(0, 120),
      graduationYear: aYear.trim().slice(0, 20) || '2025',
      quote: aQuote.trim().slice(0, 500),
      imageUrl: aImageUrl || 'preset:taruna',
    };
    setDraft((prev) => ({
      ...prev,
      alumniGallery: editingAlumniId
        ? prev.alumniGallery.map((a) => (a.id === editingAlumniId ? item : a))
        : [item, ...prev.alumniGallery].slice(0, 30),
    }));
    resetAlumniForm();
    onStatusToast(
      'Item galeri alumni diperbarui di draft. Klik Simpan Perubahan.',
      'success'
    );
  };

  const startEditAlumni = (item: AlumniGalleryItem) => {
    setEditingAlumniId(item.id);
    setAName(item.name);
    setAProgram(item.program);
    setAAcceptedAt(item.acceptedAt);
    setAYear(item.graduationYear);
    setAQuote(item.quote);
    setAImageUrl(item.imageUrl);
  };

  // Branch Handlers
  const resetBranchForm = () => {
    setEditingBranchId(null);
    setBName('');
    setBAddress('');
    setBNotes('');
    setBPhone('');
    setBWhatsapp('');
    setBHours('Senin – Sabtu · 08.00 – 17.30 WIB');
    setBLat(draft.profile.latitude ?? 0.507068);
    setBLng(draft.profile.longitude ?? 101.447779);
  };

  const handleSaveBranchItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim() || !bAddress.trim()) {
      onStatusToast('Nama cabang dan alamat lengkap wajib diisi.', 'error');
      return;
    }
    const item: BimbelBranch = {
      id: editingBranchId || `cabang-${Date.now()}`,
      name: bName.trim().slice(0, 120),
      address: bAddress.trim().slice(0, 400),
      latitude: Number.isFinite(bLat) ? Number(bLat.toFixed(6)) : 0.507068,
      longitude: Number.isFinite(bLng) ? Number(bLng.toFixed(6)) : 101.447779,
      locationNotes: bNotes.trim().slice(0, 300),
      phone: bPhone.trim().slice(0, 40),
      whatsapp: bWhatsapp.trim().slice(0, 40),
      operatingHours: bHours.trim().slice(0, 120),
    };
    const currentBranches = draft.branches || [];
    setDraft((prev) => ({
      ...prev,
      branches: editingBranchId
        ? (prev.branches || []).map((b) => (b.id === editingBranchId ? item : b))
        : [item, ...currentBranches].slice(0, 20),
    }));
    resetBranchForm();
    onStatusToast(
      'Data cabang bimbel diperbarui di draft. Klik Simpan Perubahan.',
      'success'
    );
  };

  const startEditBranch = (branch: BimbelBranch) => {
    setEditingBranchId(branch.id);
    setBName(branch.name);
    setBAddress(branch.address);
    setBNotes(branch.locationNotes || '');
    setBPhone(branch.phone || '');
    setBWhatsapp(branch.whatsapp || '');
    setBHours(branch.operatingHours || 'Senin – Sabtu · 08.00 – 17.30 WIB');
    setBLat(branch.latitude);
    setBLng(branch.longitude);
  };

  // Training Schedule Handlers
  const resetScheduleForm = () => {
    setEditingScheduleId(null);
    setSDayLabel('');
    setSTimeRange('');
    setSTitle('');
    setSCategory('Fisik & Samapta');
    setSLocation('');
    setSCoachOrNotes('');
  };

  const handleSaveScheduleItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sDayLabel.trim() || !sTimeRange.trim() || !sTitle.trim()) {
      onStatusToast('Hari, waktu, dan judul materi latihan wajib diisi.', 'error');
      return;
    }
    const item: TrainingScheduleItem = {
      id: editingScheduleId || `sch-${Date.now()}`,
      dayLabel: sDayLabel.trim().slice(0, 60),
      timeRange: sTimeRange.trim().slice(0, 60),
      title: sTitle.trim().slice(0, 140),
      category: sCategory,
      location: sLocation.trim().slice(0, 140) || 'Sekretariat & Lapangan Pembinaan',
      coachOrNotes: sCoachOrNotes.trim().slice(0, 200),
    };
    const currentSchedule = draft.trainingSchedule || [];
    setDraft((prev) => ({
      ...prev,
      trainingSchedule: editingScheduleId
        ? (prev.trainingSchedule || []).map((s) =>
            s.id === editingScheduleId ? item : s
          )
        : [item, ...currentSchedule].slice(0, 30),
    }));
    resetScheduleForm();
    onStatusToast(
      'Jadwal latihan diperbarui di draft. Klik Simpan Perubahan.',
      'success'
    );
  };

  const startEditSchedule = (item: TrainingScheduleItem) => {
    setEditingScheduleId(item.id);
    setSDayLabel(item.dayLabel);
    setSTimeRange(item.timeRange);
    setSTitle(item.title);
    setSCategory(item.category);
    setSLocation(item.location);
    setSCoachOrNotes(item.coachOrNotes);
  };

  return (
    <div className="space-y-6">
      {/* Header & Primary Save CTA */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Pengaturan Logo, Profil Bimbel &amp; Galeri
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Atur logo lembaga (otomatis menjadi icon web), profil sebelum login, foto hero, galeri latihan, dan galeri alumni.
          </p>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
            </button>
          </div>
        )}
      </div>

      {readOnly && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          Mode Lihat Saja (Admin): Anda dapat memeriksa profil bimbel, cabang, jadwal latihan, galeri latihan, dan galeri alumni. Perubahan dan penyimpanan hanya dapat dilakukan oleh Team IT.
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'profil' as const, label: 'Profil & Pusat', icon: Building2 },
          {
            id: 'cabang' as const,
            label: `Cabang Bimbel (${(draft.branches || []).length})`,
            icon: MapPin,
          },
          {
            id: 'jadwal' as const,
            label: `Jadwal Latihan (${(draft.trainingSchedule || []).length})`,
            icon: CalendarClock,
          },
          {
            id: 'galeri' as const,
            label: `Galeri & Alumni (${draft.trainingGallery.length + draft.alumniGallery.length})`,
            icon: ImageIcon,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <fieldset disabled={readOnly} className="space-y-6 border-0 p-0 m-0 min-w-0">
      {/* Tab 1: Profil & Legalitas Bimbel */}
      {activeTab === 'profil' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Identitas Utama &amp; Legalitas Lembaga
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Lembaga Bimbel
                </label>
                <input
                  type="text"
                  value={draft.profile.name}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, name: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tagline Utama
                </label>
                <input
                  type="text"
                  value={draft.profile.tagline}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, tagline: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Deskripsi Profil Bimbel
                </label>
                <textarea
                  rows={3}
                  value={draft.profile.description}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, description: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nomor Izin Operasional
                </label>
                <input
                  type="text"
                  value={draft.profile.nomorIzin}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, nomorIzin: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  SK Kemenkumham RI
                </label>
                <input
                  type="text"
                  value={draft.profile.skKemenkumham}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, skKemenkumham: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              <div className="sm:col-span-2 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Alamat Lengkap &amp; Titik Lokasi GPS
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!navigator.geolocation) {
                        onStatusToast('Browser tidak mendukung geolokasi GPS.', 'error');
                        return;
                      }
                      navigator.geolocation.getCurrentPosition(
                        (pos) => {
                          const lat = Number(pos.coords.latitude.toFixed(6));
                          const lng = Number(pos.coords.longitude.toFixed(6));
                          setDraft((prev) => ({
                            ...prev,
                            profile: {
                              ...prev.profile,
                              latitude: lat,
                              longitude: lng,
                            },
                          }));
                          onStatusToast(
                            `Koordinat GPS perangkat diterapkan (${lat}, ${lng}). Klik Simpan Perubahan.`,
                            'success'
                          );
                        },
                        () => {
                          onStatusToast(
                            'Gagal mengambil GPS perangkat. Pastikan izin lokasi diaktifkan.',
                            'error'
                          );
                        },
                        { enableHighAccuracy: true, timeout: 10000 }
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-[#0F4C81] dark:text-sky-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>Ambil GPS Perangkat Saat Ini</span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Alamat Lengkap Sekretariat
                  </label>
                  <textarea
                    rows={2}
                    value={draft.profile.address}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        profile: { ...prev.profile, address: e.target.value },
                      }))
                    }
                    placeholder="Jalan, Nomor, Kelurahan, Kecamatan, Kota/Kabupaten, Provinsi"
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Akses / Patokan Lokasi (Opsional)
                  </label>
                  <input
                    type="text"
                    value={draft.profile.locationNotes || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        profile: { ...prev.profile, locationNotes: e.target.value },
                      }))
                    }
                    placeholder="Contoh: Dekat Stadion / Tersedia area parkir & lapangan lari"
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Latitude GPS (-90 s.d. 90)
                    </label>
                    <input
                      type="number"
                      step="0.000001"
                      value={draft.profile.latitude ?? 0.507068}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          profile: {
                            ...prev.profile,
                            latitude: Number.isFinite(val) ? val : 0,
                          },
                        }));
                      }}
                      className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Longitude GPS (-180 s.d. 180)
                    </label>
                    <input
                      type="number"
                      step="0.000001"
                      value={draft.profile.longitude ?? 101.447779}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          profile: {
                            ...prev.profile,
                            longitude: Number.isFinite(val) ? val : 0,
                          },
                        }));
                      }}
                      className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cari alamat di kolom pencarian atau klik / geser pin biru pada peta untuk memperbarui koordinat GPS Bimbel:
                  </p>
                  <BimbelLocationMap
                    name={draft.profile.name}
                    address={draft.profile.address}
                    latitude={
                      typeof draft.profile.latitude === 'number' &&
                      Number.isFinite(draft.profile.latitude)
                        ? draft.profile.latitude
                        : 0.507068
                    }
                    longitude={
                      typeof draft.profile.longitude === 'number' &&
                      Number.isFinite(draft.profile.longitude)
                        ? draft.profile.longitude
                        : 101.447779
                    }
                    editable
                    heightClass="h-[280px]"
                    onSelectLocation={({ lat, lng, formattedAddress }) => {
                      setDraft((prev) => ({
                        ...prev,
                        profile: {
                          ...prev.profile,
                          latitude: lat,
                          longitude: lng,
                          address: formattedAddress || prev.profile.address,
                        },
                      }));
                    }}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Telepon Kantor
                </label>
                <input
                  type="text"
                  value={draft.profile.phone}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, phone: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nomor WhatsApp
                </label>
                <input
                  type="text"
                  value={draft.profile.whatsapp}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, whatsapp: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email Resmi
                </label>
                <input
                  type="email"
                  value={draft.profile.email}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, email: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Jam Operasional
                </label>
                <input
                  type="text"
                  value={draft.profile.operatingHours}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      profile: { ...prev.profile, operatingHours: e.target.value },
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>
            </div>

            {/* Daftar Program */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Daftar Program Pembinaan
                </h3>
                {draft.profile.programs.length < 10 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        profile: {
                          ...prev.profile,
                          programs: [...prev.profile.programs, 'Program Baru'],
                        },
                      }))
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Program</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {draft.profile.programs.map((prog, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={prog}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: {
                            ...prev.profile,
                            programs: prev.profile.programs.map((p, i) =>
                              i === idx ? e.target.value : p
                            ),
                          },
                        }))
                      }
                      className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    {draft.profile.programs.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            profile: {
                              ...prev.profile,
                              programs: prev.profile.programs.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                        className="p-2 text-slate-400 hover:text-rose-600"
                        aria-label="Hapus program"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Logo & Icon Web, Hero Photo & Highlight Stats */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    Pengaturan Logo &amp; Icon Web
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Otomatis diterapkan ke logo aplikasi, halaman login, kop rapot PDF, dan favicon tab browser.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <div className="w-20 h-20 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center p-2 shrink-0">
                  <BintangCendekiaLogo
                    size="md"
                    logoUrl={draft.profile.logoUrl}
                    className="w-16 h-16"
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs">
                    <img
                      src={draft.profile.logoUrl || DEFAULT_LOGO_DATA_URI}
                      alt="Pratinjau Icon Web"
                      className="w-4 h-4 rounded-xs object-contain shrink-0"
                    />
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate max-w-[140px]">
                      {draft.profile.name || 'Rapot Bintang Cendikia'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {draft.profile.logoUrl
                      ? 'Logo kustom aktif & disinkronkan ke icon tab web.'
                      : 'Menggunakan logo emblem bawaan Bintang Cendikia.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block">
                  <span className="inline-flex items-center justify-center gap-2 w-full px-3 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Logo Lembaga (PNG / JPG / SVG)</span>
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    disabled={readOnly || saving}
                    className="hidden"
                  />
                </label>

                {draft.profile.logoUrl && (
                  <button
                    type="button"
                    onClick={handleResetLogoToDefault}
                    disabled={readOnly || saving}
                    className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Kembalikan Logo Bawaan</span>
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Foto Banner Utama
              </h2>
              <div className="aspect-[16/10] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                <img
                  src={resolveSiteImageUrl(draft.profile.heroImageUrl)}
                  alt="Hero Bimbel"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Pilih Preset Gambar
                </label>
                <select
                  value={
                    PRESET_IMAGE_MAP[draft.profile.heroImageUrl]
                      ? draft.profile.heroImageUrl
                      : ''
                  }
                  onChange={(e) => {
                    if (e.target.value) {
                      setDraft((prev) => ({
                        ...prev,
                        profile: { ...prev.profile, heroImageUrl: e.target.value },
                      }));
                    }
                  }}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="">-- Foto Kustom Unggahan --</option>
                  {PRESET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <label className="block">
                  <span className="inline-flex items-center justify-center gap-2 w-full px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Foto Hero Baru</span>
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      handleImageUpload(e, (url) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, heroImageUrl: url },
                        }))
                      )
                    }
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Angka Statistik Keunggulan
              </h2>
              {draft.profile.highlights.map((stat, idx) => (
                <div key={idx} className="grid grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={stat.value}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        profile: {
                          ...prev.profile,
                          highlights: prev.profile.highlights.map((h, i) =>
                            i === idx ? { ...h, value: e.target.value } : h
                          ),
                        },
                      }))
                    }
                    placeholder="Nilai"
                    className="col-span-2 px-2.5 py-2 text-xs font-mono font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={stat.label}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        profile: {
                          ...prev.profile,
                          highlights: prev.profile.highlights.map((h, i) =>
                            i === idx ? { ...h, label: e.target.value } : h
                          ),
                        },
                      }))
                    }
                    placeholder="Keterangan"
                    className="col-span-3 px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              ))}
            </div>
          </div>

          {!readOnly && onResetOperationalData && onRequestConfirm && (
            <div className="lg:col-span-12 bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-900 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <h2 className="font-display text-base font-bold">
                    Reset &amp; Persiapan Peluncuran Web (0-kan Data)
                  </h2>
                </div>
                <p className="text-xs text-rose-900/80 dark:text-rose-200/85 leading-relaxed max-w-3xl">
                  Mengosongkan seluruh data siswa, nilai rapot, pembayaran, pendaftaran baru, catatan absensi, serta mengembalikan urutan NID pendaftar ke <strong className="font-mono">001</strong>. Profil lembaga, cabang, logo, dan akun login tetap aman tersimpan.
                </p>
                {operationalCounts && (
                  <p className="text-xs font-mono text-rose-900 dark:text-rose-200 pt-1">
                    Data aktif: {operationalCounts.students} Siswa · {operationalCounts.assessments} Nilai · {operationalCounts.payments} Tagihan · {operationalCounts.registrations} Pendaftar · {operationalCounts.attendanceRecords} Absensi
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    open: true,
                    title: '0-kan Semua Data Operasional?',
                    description:
                      'Tindakan ini akan menghapus seluruh data operasional uji coba dan mengembalikan penomoran NID ke 001 untuk peluncuran resmi.',
                    details: operationalCounts
                      ? [
                          `Siswa: ${operationalCounts.students} data akan dihapus`,
                          `Nilai Rapot: ${operationalCounts.assessments} data akan dihapus`,
                          `Tagihan & Pembayaran: ${operationalCounts.payments} data akan dihapus`,
                          `Pendaftar Baru: ${operationalCounts.registrations} data akan dihapus`,
                          `Catatan Absensi: ${operationalCounts.attendanceRecords} data akan dihapus`,
                          'Profil lembaga, logo, cabang, jadwal, galeri, dan akun staf tetap dipertahankan.',
                        ]
                      : [
                          'Seluruh data siswa, nilai, pembayaran, pendaftar, absensi, dan counter NID akan direset ke 0.',
                          'Profil lembaga, logo, cabang, jadwal, galeri, dan akun staf tetap dipertahankan.',
                        ],
                    confirmLabel: 'Ya, 0-kan Semua Data',
                    tone: 'danger',
                    onConfirm: onResetOperationalData,
                  })
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                <span>0-kan Semua Data Operasional</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Galeri Latihan & Alumni (Unified Menu) */}
      {activeTab === 'galeri' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setGallerySubTab('latihan')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  gallerySubTab === 'latihan'
                    ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Galeri Latihan ({draft.trainingGallery.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setGallerySubTab('alumni')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  gallerySubTab === 'alumni'
                    ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>Galeri Alumni ({draft.alumniGallery.length})</span>
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kelola foto dokumentasi latihan fisik/akademik dan profil kelulusan alumni dalam satu menu.
            </p>
          </div>

          {gallerySubTab === 'latihan' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveTrainingItem}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {editingTrainingId ? 'Edit Dokumentasi Latihan' : 'Tambah Dokumentasi Latihan'}
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Kegiatan
              </label>
              <input
                type="text"
                value={tTitle}
                onChange={(e) => setTTitle(e.target.value)}
                placeholder="Contoh: Latihan Lari 12 Menit Gelombang Pagi"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Kategori
                </label>
                <select
                  value={tCategory}
                  onChange={(e) =>
                    setTCategory(e.target.value as TrainingGalleryCategory)
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="Fisik & Samapta">Fisik &amp; Samapta</option>
                  <option value="Kelas Akademik SKD">Kelas Akademik SKD</option>
                  <option value="Psikotes & Wawancara">Psikotes &amp; Wawancara</option>
                  <option value="Simulasi CAT">Simulasi CAT</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Label Jadwal / Tanggal
                </label>
                <input
                  type="text"
                  value={tDateLabel}
                  onChange={(e) => setTDateLabel(e.target.value)}
                  placeholder="Contoh: Sesi Pagi"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Keterangan Singkat
              </label>
              <textarea
                rows={3}
                value={tDescription}
                onChange={(e) => setTDescription(e.target.value)}
                placeholder="Deskripsi kegiatan pembinaan..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Foto Dokumentasi
              </label>
              <div className="aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                <img
                  src={resolveSiteImageUrl(tImageUrl)}
                  alt="Preview Latihan"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={PRESET_IMAGE_MAP[tImageUrl] ? tImageUrl : ''}
                  onChange={(e) => {
                    if (e.target.value) setTImageUrl(e.target.value);
                  }}
                  className="flex-1 px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="">-- Unggahan Sendiri --</option>
                  {PRESET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-200/70">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload(e, setTImageUrl)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {editingTrainingId ? 'Perbarui Item Draft' : 'Tambahkan ke Draft'}
                </span>
              </button>
              {editingTrainingId && (
                <button
                  type="button"
                  onClick={resetTrainingForm}
                  className="px-3 py-2.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {draft.trainingGallery.map((item) => (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800">
                  <img
                    src={resolveSiteImageUrl(item.imageUrl)}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#0F4C81] dark:text-sky-400">
                      {item.category} · {item.dateLabel}
                    </p>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                      {item.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => startEditTraining(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          trainingGallery: prev.trainingGallery.filter(
                            (g) => g.id !== item.id
                          ),
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 rounded-md hover:bg-rose-100"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
          )}

          {gallerySubTab === 'alumni' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveAlumniItem}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {editingAlumniId ? 'Edit Profil Alumni' : 'Tambah Alumni Lolos Seleksi'}
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nama Lengkap Alumni
              </label>
              <input
                type="text"
                value={aName}
                onChange={(e) => setAName(e.target.value)}
                placeholder="Contoh: Bripda Raka Pratama"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Program Bimbingan
                </label>
                <select
                  value={aProgram}
                  onChange={(e) => setAProgram(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="TNI">TNI</option>
                  <option value="POLRI">POLRI</option>
                  <option value="KEDINASAN">KEDINASAN</option>
                  <option value="CPNS">CPNS</option>
                  <option value="PPPK">PPPK</option>
                  <option value="BUMN">BUMN</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tahun Lulus
                </label>
                <input
                  type="text"
                  value={aYear}
                  onChange={(e) => setAYear(e.target.value)}
                  placeholder="2025"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Diterima di Instansi / Akademi
              </label>
              <input
                type="text"
                value={aAcceptedAt}
                onChange={(e) => setAAcceptedAt(e.target.value)}
                placeholder="Contoh: Taruna AKPOL / Praja IPDN / CPNS Kemenkeu"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Testimoni Singkat
              </label>
              <textarea
                rows={3}
                value={aQuote}
                onChange={(e) => setAQuote(e.target.value)}
                placeholder="Kesan pembinaan di Bintang Cendekia..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Foto Alumni
              </label>
              <div className="aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                <img
                  src={resolveSiteImageUrl(aImageUrl)}
                  alt="Preview Alumni"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={PRESET_IMAGE_MAP[aImageUrl] ? aImageUrl : ''}
                  onChange={(e) => {
                    if (e.target.value) setAImageUrl(e.target.value);
                  }}
                  className="flex-1 px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="">-- Unggahan Sendiri --</option>
                  {PRESET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-200/70">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload(e, setAImageUrl)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {editingAlumniId ? 'Perbarui Item Draft' : 'Tambahkan ke Draft'}
                </span>
              </button>
              {editingAlumniId && (
                <button
                  type="button"
                  onClick={resetAlumniForm}
                  className="px-3 py-2.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {draft.alumniGallery.map((alu) => (
              <div
                key={alu.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800">
                  <img
                    src={resolveSiteImageUrl(alu.imageUrl)}
                    alt={alu.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      {alu.program} · Angkatan {alu.graduationYear}
                    </p>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {alu.name}
                    </h3>
                    <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                      {alu.acceptedAt}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 line-clamp-2">
                      &ldquo;{alu.quote}&rdquo;
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => startEditAlumni(alu)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          alumniGallery: prev.alumniGallery.filter(
                            (a) => a.id !== alu.id
                          ),
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 rounded-md hover:bg-rose-100"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
          )}
        </div>
      )}

      {/* Tab 4: Cabang-Cabang Bimbel */}
      {activeTab === 'cabang' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveBranchItem}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {editingBranchId ? 'Edit Lokasi Cabang' : 'Tambah Cabang Bimbel'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (!navigator.geolocation) {
                    onStatusToast('Browser tidak mendukung geolokasi GPS.', 'error');
                    return;
                  }
                  navigator.geolocation.getCurrentPosition(
                    (pos) => {
                      const lat = Number(pos.coords.latitude.toFixed(6));
                      const lng = Number(pos.coords.longitude.toFixed(6));
                      setBLat(lat);
                      setBLng(lng);
                      onStatusToast(`GPS perangkat diterapkan (${lat}, ${lng}).`, 'success');
                    },
                    () => {
                      onStatusToast('Gagal mengambil GPS perangkat.', 'error');
                    },
                    { enableHighAccuracy: true, timeout: 10000 }
                  );
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-[#0F4C81] dark:text-sky-400 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-200/70 whitespace-nowrap"
              >
                <LocateFixed className="w-3 h-3" />
                <span>GPS Perangkat</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nama Cabang Bimbel
              </label>
              <input
                type="text"
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                placeholder="Contoh: Cabang Panam (Tampan)"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Alamat Lengkap Cabang
              </label>
              <textarea
                rows={2}
                value={bAddress}
                onChange={(e) => setBAddress(e.target.value)}
                placeholder="Jalan, Nomor, Kelurahan, Kecamatan, Kota"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Patokan / Fasilitas Cabang (Opsional)
              </label>
              <input
                type="text"
                value={bNotes}
                onChange={(e) => setBNotes(e.target.value)}
                placeholder="Contoh: Kelas SKD & Psikotes, dekat simpang empat"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Telepon Cabang
                </label>
                <input
                  type="text"
                  value={bPhone}
                  onChange={(e) => setBPhone(e.target.value)}
                  placeholder="(0761) ..."
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  WhatsApp Cabang
                </label>
                <input
                  type="text"
                  value={bWhatsapp}
                  onChange={(e) => setBWhatsapp(e.target.value)}
                  placeholder="62812..."
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Jam Operasional
              </label>
              <input
                type="text"
                value={bHours}
                onChange={(e) => setBHours(e.target.value)}
                placeholder="Senin – Sabtu · 08.00 – 17.30 WIB"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Latitude
                </label>
                <input
                  type="number"
                  step="0.000001"
                  value={bLat}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setBLat(Number.isFinite(v) ? v : 0);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Longitude
                </label>
                <input
                  type="number"
                  step="0.000001"
                  value={bLng}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setBLng(Number.isFinite(v) ? v : 0);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Cari alamat atau klik / geser pin pada peta untuk menentukan GPS cabang:
              </p>
              <BimbelLocationMap
                name={bName || 'Cabang Bimbel'}
                address={bAddress || 'Pilih titik lokasi cabang'}
                latitude={bLat}
                longitude={bLng}
                editable
                heightClass="h-[220px]"
                onSelectLocation={({ lat, lng, formattedAddress }) => {
                  setBLat(lat);
                  setBLng(lng);
                  if (formattedAddress) setBAddress(formattedAddress);
                }}
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {editingBranchId ? 'Perbarui Cabang Draft' : 'Tambahkan Cabang ke Draft'}
                </span>
              </button>
              {editingBranchId && (
                <button
                  type="button"
                  onClick={resetBranchForm}
                  className="px-3 py-2.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {(draft.branches || []).length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada cabang bimbel ditambahkan. Gunakan formulir di samping untuk menambah cabang baru.
              </div>
            ) : (
              (draft.branches || []).map((branch) => (
                <div
                  key={branch.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                        Cabang Bimbel
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {branch.latitude.toFixed(5)}, {branch.longitude.toFixed(5)}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                      {branch.name}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {branch.address}
                    </p>
                    {branch.locationNotes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {branch.locationNotes}
                      </p>
                    )}
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 pt-1">
                      {branch.phone || '-'} · WA {branch.whatsapp || '-'} ·{' '}
                      {branch.operatingHours || '-'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditBranch(branch)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          branches: (prev.branches || []).filter(
                            (b) => b.id !== branch.id
                          ),
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 rounded-md hover:bg-rose-100"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Jadwal Latihan */}
      {activeTab === 'jadwal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveScheduleItem}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {editingScheduleId ? 'Edit Jadwal Latihan' : 'Tambah Jadwal Latihan'}
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Hari / Sesi
                </label>
                <input
                  type="text"
                  value={sDayLabel}
                  onChange={(e) => setSDayLabel(e.target.value)}
                  placeholder="Contoh: Senin & Kamis"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Rentang Waktu
                </label>
                <input
                  type="text"
                  value={sTimeRange}
                  onChange={(e) => setSTimeRange(e.target.value)}
                  placeholder="06.00 – 08.00 WIB"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Kategori Pembinaan
              </label>
              <select
                value={sCategory}
                onChange={(e) =>
                  setSCategory(e.target.value as TrainingGalleryCategory)
                }
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Fisik & Samapta">Fisik &amp; Samapta</option>
                <option value="Kelas Akademik SKD">Kelas Akademik SKD</option>
                <option value="Psikotes & Wawancara">Psikotes &amp; Wawancara</option>
                <option value="Simulasi CAT">Simulasi CAT</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Materi / Nama Kegiatan Latihan
              </label>
              <input
                type="text"
                value={sTitle}
                onChange={(e) => setSTitle(e.target.value)}
                placeholder="Contoh: Pembinaan Samapta A & B (Lari 12 Menit, Pull-Up)"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Lokasi / Lapangan / Ruang
              </label>
              <input
                type="text"
                value={sLocation}
                onChange={(e) => setSLocation(e.target.value)}
                placeholder="Contoh: Lapangan Utama & Stadion Pembinaan"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Catatan / Perlengkapan Siswa (Opsional)
              </label>
              <textarea
                rows={2}
                value={sCoachOrNotes}
                onChange={(e) => setSCoachOrNotes(e.target.value)}
                placeholder="Contoh: Wajib pakaian olahraga resmi & sepatu lari"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {editingScheduleId ? 'Perbarui Jadwal Draft' : 'Tambahkan Jadwal ke Draft'}
                </span>
              </button>
              {editingScheduleId && (
                <button
                  type="button"
                  onClick={resetScheduleForm}
                  className="px-3 py-2.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 rounded-lg"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {(draft.trainingSchedule || []).length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada jadwal latihan. Gunakan formulir di samping untuk menambahkan jadwal.
              </div>
            ) : (
              (draft.trainingSchedule || []).map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#0F4C81] dark:text-sky-400">
                        {item.dayLabel}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {item.timeRange}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-teal-700 dark:text-teal-400 font-medium">
                        {item.category}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Lokasi: {item.location}
                    </p>
                    {item.coachOrNotes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.coachOrNotes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditSchedule(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          trainingSchedule: (prev.trainingSchedule || []).filter(
                            (s) => s.id !== item.id
                          ),
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 rounded-md hover:bg-rose-100"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      </fieldset>
    </div>
  );
};
