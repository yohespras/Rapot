import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import QRCode from 'qrcode';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Users,
  Settings2,
  Search,
  Eye,
  Pencil,
  Trash2,
  UserPlus,
  Download,
  Plus,
  Save,
  X,
  CheckSquare,
  Printer,
  ArrowUp,
  ArrowDown,
  BarChart2,
  Building2,
  QrCode,
  Copy,
  Check,
} from 'lucide-react';
import {
  EducationHistoryRecord,
  GenderType,
  ProgramType,
  RegistrationFieldConfig,
  RegistrationFieldInputType,
  RegistrationStatus,
  SchoolStatusType,
  SiteConfigData,
  StudentRegistration,
  UserRole,
} from '../types';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';
import { formatNid, parseRegistrationDate, sanitizeNidInput } from '../lib/nid';
import { generateRegistrationBiodataPdf } from '../lib/pdfExport';
import {
  buildBranchFilterOptions,
  PRIMARY_BRANCH_ID,
  resolveBranchSelection,
  resolveRegistrationBranch,
} from '../lib/branches';
import { formatBirthPlaceDate, splitBirthPlaceDate } from '../lib/birthInfo';
import {
  DEFAULT_LOGO_DATA_URI,
  getActiveBrandLogoUrl,
  sanitizeLogoUrl,
} from '../lib/brandLogo';
import { computeMissingKesamaptaan2026Plan } from '../data/kesamaptaan2026Dataset';
import {
  REFERRAL_SOURCE_MAX_LENGTH,
  REFERRAL_SOURCE_OPTIONS,
} from '../data/siteDefaults';
import type { Student } from '../types';

export type RegistrationUpdatePayload = Partial<
  Omit<StudentRegistration, 'id' | 'createdAt' | 'updatedAt'>
>;

interface RegistrationsDashboardPanelProps {
  roleView: UserRole;
  authMode?: 'firebase' | 'temp' | 'none' | null;
  isCentralAdmin?: boolean;
  canAdminEditBiodata?: boolean;
  registrations: StudentRegistration[];
  students?: Student[];
  siteConfig: SiteConfigData;
  lockedBranchId?: string;
  activeBranchName?: string;
  onUpdateRegistration: (
    id: string,
    updates: RegistrationUpdatePayload
  ) => Promise<void>;
  onDeleteRegistration: (id: string) => Promise<void>;
  onPromoteToStudent: (reg: StudentRegistration) => Promise<void>;
  onImportNovember2026Roster?: () => Promise<void>;
  onSaveSiteConfig: (nextConfig: SiteConfigData) => Promise<void>;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
  isDark?: boolean;
}

const STATUS_LABELS: Record<RegistrationStatus, string> = {
  BARU: 'Baru Masuk',
  DITERIMA: 'Diterima',
  CADANGAN: 'Cadangan',
  DITOLAK: 'Ditolak',
};

const MONTH_SHORT_ID: Record<string, string> = {
  '01': 'Jan',
  '02': 'Feb',
  '03': 'Mar',
  '04': 'Apr',
  '05': 'Mei',
  '06': 'Jun',
  '07': 'Jul',
  '08': 'Agu',
  '09': 'Sep',
  '10': 'Okt',
  '11': 'Nov',
  '12': 'Des',
};

const SECTION_LABELS: Record<string, string> = {
  identitas: 'Identitas & Kontak',
  keluarga: 'Data Keluarga',
  pendidikan: 'Pendidikan & Prestasi',
  dokumen: 'Pas Photo',
  tambahan: 'Kolom Tambahan',
};

export const RegistrationsDashboardPanel: React.FC<
  RegistrationsDashboardPanelProps
> = ({
  roleView,
  authMode: _authMode = 'temp',
  isCentralAdmin = false,
  canAdminEditBiodata = false,
  registrations,
  students = [],
  siteConfig,
  lockedBranchId,
  activeBranchName,
  onUpdateRegistration,
  onDeleteRegistration,
  onPromoteToStudent,
  onImportNovember2026Roster,
  onSaveSiteConfig,
  onStatusToast,
  isDark = false,
}) => {
  const canManageForm =
    roleView === 'team_it' || (roleView === 'admin' && Boolean(isCentralAdmin));
  const canDeleteRegistrations =
    roleView === 'team_it' || (roleView === 'admin' && Boolean(isCentralAdmin));
  const canEditBiodata =
    roleView === 'team_it' ||
    (roleView === 'admin' &&
      (Boolean(isCentralAdmin) || Boolean(canAdminEditBiodata)));
  const canMutate =
    roleView === 'team_it' || roleView === 'pengajar' || canEditBiodata;
  const canEditFullBiodata = canEditBiodata;
  const isReadOnlyAdmin =
    roleView === 'admin' && !isCentralAdmin && !canAdminEditBiodata;
  const [activeTab, setActiveTab] = useState<'list' | 'form-settings'>('list');

  // Filter states
  const [branchFilter, setBranchFilter] = useState<string>(
    lockedBranchId || 'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [programFilter, setProgramFilter] = useState('ALL');
  const [genderFilter, setGenderFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  useEffect(() => {
    if (lockedBranchId) {
      setBranchFilter(lockedBranchId);
    } else {
      setBranchFilter('ALL');
    }
  }, [lockedBranchId]);

  // Registration Barcode / QR modal states
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrBranchId, setQrBranchId] = useState<string>(lockedBranchId || 'ALL');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrPosterUrl, setQrPosterUrl] = useState('');
  const [qrGenerating, setQrGenerating] = useState(false);
  const [qrCopied, setQrCopied] = useState(false);

  const registrationQrUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '';
    if (qrBranchId && qrBranchId !== 'ALL') {
      return `${origin}/?view=register&branch=${encodeURIComponent(qrBranchId)}`;
    }
    return `${origin}/?view=register`;
  }, [qrBranchId]);

  const handleCopyQrLink = async () => {
    try {
      await navigator.clipboard.writeText(registrationQrUrl);
      setQrCopied(true);
      onStatusToast('Link pendaftaran berhasil disalin.');
      window.setTimeout(() => setQrCopied(false), 2000);
    } catch {
      onStatusToast('Gagal menyalin link pendaftaran.', 'error');
    }
  };

  // Detail & Biodata Edit modal states
  const [selectedReg, setSelectedReg] = useState<StudentRegistration | null>(null);
  const [isEditingBiodata, setIsEditingBiodata] = useState(false);
  const [modalStatus, setModalStatus] = useState<RegistrationStatus>('BARU');
  const [modalNid, setModalNid] = useState('');
  const [modalBranchId, setModalBranchId] = useState<string>(PRIMARY_BRANCH_ID);
  const [modalNotes, setModalNotes] = useState('');
  const [editFullName, setEditFullName] = useState('');
  const [editProgram, setEditProgram] =
    useState<Exclude<ProgramType, 'TNI/POLRI'>>('TNI');
  const [editGender, setEditGender] = useState<GenderType>('PUTRA');
  const [editBirthPlace, setEditBirthPlace] = useState('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editBirthPlaceDate, setEditBirthPlaceDate] = useState('');
  const [editEthnicity, setEditEthnicity] = useState('');
  const [editReligion, setEditReligion] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editParentPhone, setEditParentPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editFatherName, setEditFatherName] = useState('');
  const [editFatherJob, setEditFatherJob] = useState('');
  const [editMotherName, setEditMotherName] = useState('');
  const [editMotherJob, setEditMotherJob] = useState('');
  const [editSiblingNames, setEditSiblingNames] = useState('');
  const [editSchoolStatus, setEditSchoolStatus] =
    useState<SchoolStatusType>('LULUS');
  const [editSchoolDetail, setEditSchoolDetail] = useState('');
  const [editReferralSource, setEditReferralSource] = useState('');
  const [editEducation, setEditEducation] = useState<EducationHistoryRecord>({
    sd: '',
    sdYear: '',
    smp: '',
    smpYear: '',
    sma: '',
    smaYear: '',
    pt: '',
    ptYear: '',
  });
  const [editCoursesText, setEditCoursesText] = useState('');
  const [editAchievementsText, setEditAchievementsText] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [importingNov2026, setImportingNov2026] = useState(false);
  const [downloadingBiodataId, setDownloadingBiodataId] = useState<string | null>(
    null
  );

  const missingNov2026Count = useMemo(() => {
    const plan = computeMissingKesamaptaan2026Plan({
      students,
      assessments: [],
      registrations,
    });
    return plan.registrationsToCreate.length;
  }, [students, registrations]);

  // Form field settings state
  const [fieldsDraft, setFieldsDraft] = useState<RegistrationFieldConfig[]>(
    siteConfig.formFields
  );
  const [savingFields, setSavingFields] = useState(false);

  // New custom field builder
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] =
    useState<Exclude<RegistrationFieldInputType, 'photo' | 'education_table' | 'string_list'>>('text');
  const [newPlaceholder, setNewPlaceholder] = useState('');
  const [newOptionsText, setNewOptionsText] = useState('');
  const [newEnabled, setNewEnabled] = useState(true);
  const [newRequired, setNewRequired] = useState(false);

  useEffect(() => {
    setFieldsDraft(siteConfig.formFields);
  }, [siteConfig.formFields]);

  useEffect(() => {
    if (!canManageForm && activeTab === 'form-settings') {
      setActiveTab('list');
    }
  }, [canManageForm, activeTab]);

  const branchOptions = useMemo(
    () => buildBranchFilterOptions(siteConfig, registrations),
    [siteConfig, registrations]
  );

  const qrBranchLabel = useMemo(() => {
    if (qrBranchId && qrBranchId !== 'ALL') {
      return (
        branchOptions.find((b) => b.id === qrBranchId)?.name || qrBranchId
      );
    }
    return 'Formulir Pendaftaran Siswa Baru';
  }, [qrBranchId, branchOptions]);

  useEffect(() => {
    if (!qrModalOpen) return;
    let active = true;
    setQrGenerating(true);

    const loadImage = (src: string): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Image load failed'));
        image.src = src;
      });

    const drawRoundedRect = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    const resolvedLogoSrc =
      sanitizeLogoUrl(siteConfig.profile.logoUrl) ||
      getActiveBrandLogoUrl() ||
      DEFAULT_LOGO_DATA_URI;

    QRCode.toDataURL(registrationQrUrl, {
      width: 600,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then(async (rawQrUrl) => {
        if (!active) return;

        // Composite centered logo onto the QR code itself
        let finalQrUrl = rawQrUrl;
        const qrImg = await loadImage(rawQrUrl);
        let logoImg: HTMLImageElement | null = null;
        try {
          logoImg = await loadImage(resolvedLogoSrc);
        } catch {
          if (resolvedLogoSrc !== DEFAULT_LOGO_DATA_URI) {
            try {
              logoImg = await loadImage(DEFAULT_LOGO_DATA_URI);
            } catch {
              logoImg = null;
            }
          }
        }

        const qrCanvas = document.createElement('canvas');
        qrCanvas.width = 600;
        qrCanvas.height = 600;
        const qCtx = qrCanvas.getContext('2d');
        if (qCtx) {
          qCtx.fillStyle = '#FFFFFF';
          qCtx.fillRect(0, 0, 600, 600);
          qCtx.drawImage(qrImg, 0, 0, 600, 600);

          if (logoImg) {
            const badgeSize = 136; // ~22.6% of QR width (safe for errorCorrectionLevel H)
            const badgeX = (600 - badgeSize) / 2;
            const badgeY = (600 - badgeSize) / 2;

            drawRoundedRect(qCtx, badgeX, badgeY, badgeSize, badgeSize, 22);
            qCtx.fillStyle = '#FFFFFF';
            qCtx.fill();
            qCtx.lineWidth = 4;
            qCtx.strokeStyle = '#E2E8F0';
            qCtx.stroke();

            const maxLogo = badgeSize - 20;
            const natW = logoImg.naturalWidth || 1;
            const natH = logoImg.naturalHeight || 1;
            const scale = Math.min(maxLogo / natW, maxLogo / natH);
            const drawW = natW * scale;
            const drawH = natH * scale;
            qCtx.drawImage(
              logoImg,
              (600 - drawW) / 2,
              (600 - drawH) / 2,
              drawW,
              drawH
            );
          }

          finalQrUrl = qrCanvas.toDataURL('image/png');
        }

        if (!active) return;
        setQrDataUrl(finalQrUrl);

        // Build printable branded poster PNG with the logo-centered QR
        const posterCanvas = document.createElement('canvas');
        posterCanvas.width = 760;
        posterCanvas.height = 980;
        const ctx = posterCanvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, posterCanvas.width, posterCanvas.height);

        // Top brand banner
        ctx.fillStyle = '#0F4C81';
        ctx.fillRect(0, 0, posterCanvas.width, 175);

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
        ctx.fillText(siteConfig.profile.name.slice(0, 32), posterCanvas.width / 2, 78);

        ctx.fillStyle = '#BAE6FD';
        ctx.font = '600 22px system-ui, -apple-system, sans-serif';
        ctx.fillText('SCAN UNTUK PENDAFTARAN PESERTA', posterCanvas.width / 2, 126);

        // QR border frame
        drawRoundedRect(ctx, 110, 215, 540, 540, 20);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.drawImage(qrCanvas, 120, 225, 520, 520);

        // Branch / caption
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
        ctx.fillText(qrBranchLabel.slice(0, 38), posterCanvas.width / 2, 815);

        ctx.fillStyle = '#475569';
        ctx.font = '20px system-ui, -apple-system, sans-serif';
        ctx.fillText(
          'Arahkan kamera HP / Google Lens ke barcode di atas',
          posterCanvas.width / 2,
          858
        );

        ctx.fillStyle = '#0F4C81';
        ctx.font = '16px monospace';
        const shortUrl =
          registrationQrUrl.length > 62
            ? `${registrationQrUrl.slice(0, 59)}...`
            : registrationQrUrl;
        ctx.fillText(shortUrl, posterCanvas.width / 2, 910);

        ctx.fillStyle = '#94A3B8';
        ctx.font = '15px system-ui, -apple-system, sans-serif';
        ctx.fillText(
          'Setelah mendaftar, peserta otomatis diarahkan ke halaman Login Peserta',
          posterCanvas.width / 2,
          946
        );

        setQrPosterUrl(posterCanvas.toDataURL('image/png'));
      })
      .catch(() => {
        if (active) {
          setQrDataUrl('');
          setQrPosterUrl('');
        }
      })
      .finally(() => {
        if (active) setQrGenerating(false);
      });
    return () => {
      active = false;
    };
  }, [
    qrModalOpen,
    registrationQrUrl,
    qrBranchLabel,
    siteConfig.profile.name,
    siteConfig.profile.logoUrl,
  ]);

  const branchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    registrations.forEach((reg) => {
      const resolved = resolveRegistrationBranch(reg, siteConfig);
      counts.set(resolved.branchId, (counts.get(resolved.branchId) || 0) + 1);
    });
    return counts;
  }, [registrations, siteConfig]);

  const activeBranchLabel = useMemo(() => {
    if (branchFilter === 'ALL') return 'Semua Cabang';
    return (
      branchOptions.find((b) => b.id === branchFilter)?.name || branchFilter
    );
  }, [branchFilter, branchOptions]);

  const branchScopedRegistrations = useMemo(() => {
    if (branchFilter === 'ALL') return registrations;
    return registrations.filter(
      (reg) => resolveRegistrationBranch(reg, siteConfig).branchId === branchFilter
    );
  }, [registrations, branchFilter, siteConfig]);

  const filteredRegistrations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return branchScopedRegistrations.filter((reg) => {
      if (programFilter !== 'ALL' && reg.program !== programFilter) return false;
      if (genderFilter !== 'ALL' && reg.gender !== genderFilter) return false;
      if (statusFilter !== 'ALL' && reg.status !== statusFilter) return false;
      if (!q) return true;
      const regBranch = resolveRegistrationBranch(reg, siteConfig).branchName;
      return (
        reg.fullName.toLowerCase().includes(q) ||
        (reg.nid || '').toLowerCase().includes(q) ||
        reg.phone.toLowerCase().includes(q) ||
        reg.parentPhone.toLowerCase().includes(q) ||
        reg.schoolDetail.toLowerCase().includes(q) ||
        (reg.referralSource || '').toLowerCase().includes(q) ||
        regBranch.toLowerCase().includes(q) ||
        reg.id.toLowerCase().includes(q)
      );
    });
  }, [
    branchScopedRegistrations,
    searchQuery,
    programFilter,
    genderFilter,
    statusFilter,
    siteConfig,
  ]);

  const stats = useMemo(() => {
    return {
      total: branchScopedRegistrations.length,
      baru: branchScopedRegistrations.filter((r) => r.status === 'BARU').length,
      diterima: branchScopedRegistrations.filter((r) => r.status === 'DITERIMA').length,
      cadangan: branchScopedRegistrations.filter((r) => r.status === 'CADANGAN').length,
      ditolak: branchScopedRegistrations.filter((r) => r.status === 'DITOLAK').length,
      putra: branchScopedRegistrations.filter((r) => r.gender === 'PUTRA').length,
      putri: branchScopedRegistrations.filter((r) => r.gender === 'PUTRI').length,
    };
  }, [branchScopedRegistrations]);

  const programChartData = useMemo(() => {
    const basePrograms = ['TNI', 'POLRI', 'KEDINASAN', 'CPNS', 'PPPK', 'BUMN'];
    const map = new Map<
      string,
      { program: string; Putra: number; Putri: number; Total: number }
    >();
    basePrograms.forEach((p) =>
      map.set(p, { program: p, Putra: 0, Putri: 0, Total: 0 })
    );
    branchScopedRegistrations.forEach((r) => {
      const prog = (r.program || 'LAINNYA').toUpperCase();
      const entry = map.get(prog) || {
        program: prog,
        Putra: 0,
        Putri: 0,
        Total: 0,
      };
      if (r.gender === 'PUTRI') entry.Putri += 1;
      else entry.Putra += 1;
      entry.Total += 1;
      map.set(prog, entry);
    });
    return Array.from(map.values());
  }, [branchScopedRegistrations]);

  const monthlyChartData = useMemo(() => {
    const map = new Map<
      string,
      { key: string; periode: string; Putra: number; Putri: number; Total: number }
    >();
    branchScopedRegistrations.forEach((r) => {
      const regDate = parseRegistrationDate(r.registeredAtIso || r.createdAt);
      const month = String(regDate.getMonth() + 1).padStart(2, '0');
      const year = String(regDate.getFullYear());
      const key = `${year}-${month}`;
      const label = `${MONTH_SHORT_ID[month] || month} ${year}`;
      const entry = map.get(key) || {
        key,
        periode: label,
        Putra: 0,
        Putri: 0,
        Total: 0,
      };
      if (r.gender === 'PUTRI') entry.Putri += 1;
      else entry.Putra += 1;
      entry.Total += 1;
      map.set(key, entry);
    });
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [branchScopedRegistrations]);

  const triggerBlobDownload = (href: string, filename: string) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPhoto = (reg: StudentRegistration) => {
    const src = reg.photoDataUrl;
    if (!src) {
      onStatusToast('Foto 4x6 peserta belum tersedia untuk diunduh.', 'error');
      return;
    }

    const nameSlug = (reg.fullName || 'Pendaftar')
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    const idSlug = (reg.nid || reg.id || 'photo').replace(/[^a-zA-Z0-9-_]+/g, '');
    const filename = `PasPhoto_4x6_${nameSlug}_${idSlug}.jpg`;

    // Direct JPEG data URL can be downloaded immediately
    if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) {
      triggerBlobDownload(src, filename);
      onStatusToast(`Pas photo ${reg.fullName} berhasil diunduh.`, 'success');
      return;
    }

    // Render PNG / SVG data URL onto canvas and export clean 4x6 JPG
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = src.startsWith('data:image/svg+xml')
          ? 450
          : img.naturalWidth || 450;
        const h = src.startsWith('data:image/svg+xml')
          ? 600
          : img.naturalHeight || 600;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          triggerBlobDownload(src, filename);
          return;
        }
        ctx.fillStyle = '#C81E1E';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.94);
        triggerBlobDownload(jpegUrl, filename);
        onStatusToast(`Pas photo ${reg.fullName} berhasil diunduh.`, 'success');
      } catch {
        triggerBlobDownload(src, filename);
      }
    };
    img.onerror = () => {
      triggerBlobDownload(src, filename);
    };
    img.src = src;
  };

  const handleDownloadBiodataPdf = async (reg: StudentRegistration) => {
    setDownloadingBiodataId(reg.id);
    try {
      const { fileName } = await generateRegistrationBiodataPdf(
        reg,
        siteConfig.formFields
      );
      onStatusToast(`Biodata PDF berhasil diunduh (${fileName}).`, 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? err.message
          : 'Gagal membuat file PDF biodata siswa.',
        'error'
      );
    } finally {
      setDownloadingBiodataId(null);
    }
  };

  const openModal = (reg: StudentRegistration, startInEditMode = false) => {
    setSelectedReg(reg);
    setIsEditingBiodata(Boolean(startInEditMode && canEditFullBiodata));
    setModalStatus(reg.status);
    setModalNid(
      reg.nid ||
        formatNid(reg.registrationOrder || 1, reg.registeredAtIso || reg.createdAt)
    );
    setModalBranchId(
      lockedBranchId || resolveRegistrationBranch(reg, siteConfig).branchId
    );
    setModalNotes(reg.adminNotes || '');
    setEditFullName(reg.fullName || '');
    setEditProgram(reg.program || 'TNI');
    setEditGender(reg.gender || 'PUTRA');
    const split = splitBirthPlaceDate(reg);
    setEditBirthPlace(reg.birthPlace || (split.birthPlace !== '-' ? split.birthPlace : ''));
    setEditBirthDate(reg.birthDate || '');
    setEditBirthPlaceDate(reg.birthPlaceDate || '');
    setEditEthnicity(reg.ethnicity || '');
    setEditReligion(reg.religion || '');
    setEditPhone(reg.phone || '');
    setEditParentPhone(reg.parentPhone || '');
    setEditEmail(reg.email || '');
    setEditAddress(reg.address || '');
    setEditFatherName(reg.fatherName || '');
    setEditFatherJob(reg.fatherJob || '');
    setEditMotherName(reg.motherName || '');
    setEditMotherJob(reg.motherJob || '');
    setEditSiblingNames(reg.siblingNames || '');
    setEditSchoolStatus(reg.schoolStatus || '');
    setEditSchoolDetail(reg.schoolDetail || '');
    setEditReferralSource(reg.referralSource || '');
    setEditEducation({
      sd: reg.educationHistory?.sd || '',
      sdYear: reg.educationHistory?.sdYear || '',
      smp: reg.educationHistory?.smp || '',
      smpYear: reg.educationHistory?.smpYear || '',
      sma: reg.educationHistory?.sma || '',
      smaYear: reg.educationHistory?.smaYear || '',
      pt: reg.educationHistory?.pt || '',
      ptYear: reg.educationHistory?.ptYear || '',
    });
    setEditCoursesText((reg.courses || []).join('\n'));
    setEditAchievementsText((reg.achievements || []).join('\n'));
  };

  const handleImportMissingNov2026 = async () => {
    if (!onImportNovember2026Roster || importingNov2026) return;
    setImportingNov2026(true);
    try {
      await onImportNovember2026Roster();
    } catch (err) {
      onStatusToast(
        err instanceof Error
          ? err.message
          : 'Gagal melengkapi biodata peserta Sep–Des 2026.',
        'error'
      );
    } finally {
      setImportingNov2026(false);
    }
  };

  const handleSaveModalStatus = async () => {
    if (!selectedReg || !canMutate) return;
    if (!canEditBiodata) {
      setBusyAction(true);
      try {
        const cleanNotes = modalNotes.trim().slice(0, 1000);
        await onUpdateRegistration(selectedReg.id, {
          status: modalStatus,
          adminNotes: cleanNotes,
        });
        setSelectedReg((prev) =>
          prev
            ? {
                ...prev,
                status: modalStatus,
                adminNotes: cleanNotes,
              }
            : null
        );
        onStatusToast('Status & catatan pendaftaran berhasil diperbarui.', 'success');
      } catch (err) {
        onStatusToast(
          err instanceof Error ? err.message : 'Gagal memperbarui status.',
          'error'
        );
      } finally {
        setBusyAction(false);
      }
      return;
    }

    const cleanNid = sanitizeNidInput(modalNid);
    if (!cleanNid) {
      onStatusToast(
        'NID tidak boleh kosong dan hanya boleh berisi huruf, angka, atau tanda hubung.',
        'error'
      );
      return;
    }
    const resolvedBranch = resolveBranchSelection(siteConfig, modalBranchId);
    setBusyAction(true);
    try {
      await onUpdateRegistration(selectedReg.id, {
        status: modalStatus,
        nid: cleanNid,
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        adminNotes: modalNotes.trim().slice(0, 1000),
      });
      setModalNid(cleanNid);
      setSelectedReg((prev) =>
        prev
          ? {
              ...prev,
              status: modalStatus,
              nid: cleanNid,
              branchId: resolvedBranch.branchId,
              branchName: resolvedBranch.branchName,
              adminNotes: modalNotes.trim(),
            }
          : null
      );
      onStatusToast('Status, cabang, NID & catatan pendaftaran berhasil diperbarui.', 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal memperbarui status.',
        'error'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveFullBiodata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReg || !canEditFullBiodata) return;

    const cleanFullName = editFullName.trim().slice(0, 120);
    if (!cleanFullName) {
      onStatusToast('Nama lengkap peserta wajib diisi.', 'error');
      return;
    }
    const cleanNid = sanitizeNidInput(modalNid);
    if (!cleanNid) {
      onStatusToast(
        'NID tidak boleh kosong dan hanya boleh berisi huruf, angka, atau tanda hubung.',
        'error'
      );
      return;
    }

    const resolvedBranch = resolveBranchSelection(siteConfig, modalBranchId);
    const cleanBirthPlace = editBirthPlace.trim().slice(0, 80);
    const cleanBirthDate = editBirthDate.trim().slice(0, 20);
    const computedBirthPlaceDate = (
      formatBirthPlaceDate(cleanBirthPlace, cleanBirthDate) ||
      editBirthPlaceDate.trim() ||
      cleanBirthPlace ||
      '-'
    ).slice(0, 120);

    const cleanEducation: EducationHistoryRecord = {
      sd: editEducation.sd.trim().slice(0, 160),
      sdYear: editEducation.sdYear.trim().slice(0, 20),
      smp: editEducation.smp.trim().slice(0, 160),
      smpYear: editEducation.smpYear.trim().slice(0, 20),
      sma: editEducation.sma.trim().slice(0, 160),
      smaYear: editEducation.smaYear.trim().slice(0, 20),
      pt: editEducation.pt.trim().slice(0, 160),
      ptYear: editEducation.ptYear.trim().slice(0, 20),
    };

    const cleanCourses = editCoursesText
      .split(/\r?\n/)
      .map((s) => s.trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 10);

    const cleanAchievements = editAchievementsText
      .split(/\r?\n/)
      .map((s) => s.trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 10);

    const updates: RegistrationUpdatePayload = {
      fullName: cleanFullName,
      program: editProgram,
      gender: editGender,
      birthPlace: cleanBirthPlace,
      birthDate: cleanBirthDate,
      birthPlaceDate: computedBirthPlaceDate,
      ethnicity: editEthnicity.trim().slice(0, 60),
      religion: editReligion.trim().slice(0, 40),
      phone: editPhone.trim().slice(0, 32),
      parentPhone: editParentPhone.trim().slice(0, 32),
      email: editEmail.trim().slice(0, 160),
      address: editAddress.trim().slice(0, 400),
      fatherName: editFatherName.trim().slice(0, 120),
      fatherJob: editFatherJob.trim().slice(0, 100),
      motherName: editMotherName.trim().slice(0, 120),
      motherJob: editMotherJob.trim().slice(0, 100),
      siblingNames: editSiblingNames.trim().slice(0, 400),
      schoolStatus: editSchoolStatus,
      schoolDetail: editSchoolDetail.trim().slice(0, 160),
      ...(editReferralSource.trim()
        ? { referralSource: editReferralSource.trim().slice(0, REFERRAL_SOURCE_MAX_LENGTH) }
        : {}),
      educationHistory: cleanEducation,
      courses: cleanCourses,
      achievements: cleanAchievements,
      status: modalStatus,
      nid: cleanNid,
      branchId: resolvedBranch.branchId,
      branchName: resolvedBranch.branchName,
      adminNotes: modalNotes.trim().slice(0, 1000),
    };

    setBusyAction(true);
    try {
      await onUpdateRegistration(selectedReg.id, updates);
      setModalNid(cleanNid);
      setSelectedReg((prev) => (prev ? { ...prev, ...updates } : null));
      setIsEditingBiodata(false);
      onStatusToast(`Biodata ${cleanFullName} berhasil diperbarui.`, 'success');
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal menyimpan perubahan biodata.',
        'error'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handlePromoteClick = async (reg: StudentRegistration) => {
    const cleanModalNid = sanitizeNidInput(modalNid);
    const resolvedBranch = resolveBranchSelection(
      siteConfig,
      modalBranchId || reg.branchId,
      reg.branchName
    );
    const regToPromote: StudentRegistration = {
      ...reg,
      ...(cleanModalNid ? { nid: cleanModalNid } : {}),
      branchId: resolvedBranch.branchId,
      branchName: resolvedBranch.branchName,
    };
    setBusyAction(true);
    try {
      await onPromoteToStudent(regToPromote);
      setSelectedReg(null);
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal menambahkan siswa aktif.',
        'error'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredRegistrations.length === 0) {
      onStatusToast('Tidak ada data pendaftar untuk diunduh.', 'error');
      return;
    }

    const toRows = (list: StudentRegistration[]) =>
      list.map((r, idx) => {
        const resolvedBranch = resolveRegistrationBranch(r, siteConfig);
        const birthSplit = splitBirthPlaceDate(r);
        return {
          No: idx + 1,
          NID: r.nid || '-',
          'Pendaftaran Ke-': r.registrationOrder ?? '-',
          'No. Registrasi': r.id,
          Cabang: resolvedBranch.branchName,
          Program: r.program,
          Kategori: r.gender,
          'Nama Lengkap': r.fullName,
          'Tempat Lahir': birthSplit.birthPlace,
          'Tanggal Lahir': birthSplit.birthDateDisplay,
          Suku: r.ethnicity,
          Agama: r.religion,
          Alamat: r.address,
          'No. HP Siswa': r.phone,
          'No. Telp Orang Tua': r.parentPhone,
          Email: r.email,
          'Nama Ayah': r.fatherName,
          'Pekerjaan Ayah': r.fatherJob,
          'Nama Ibu': r.motherName,
          'Pekerjaan Ibu': r.motherJob,
          'Nama Saudara': r.siblingNames,
          'Status Pendidikan':
            r.schoolStatus === 'LULUS'
              ? 'Lulus'
              : r.schoolStatus === 'MASIH_SEKOLAH'
              ? 'Masih Sekolah'
              : '-',
          'Asal Sekolah / Kelas': r.schoolDetail,
          'Tahu Bimbel Dari': r.referralSource || '-',
          SD: `${r.educationHistory.sd} (${r.educationHistory.sdYear})`,
          SMP: `${r.educationHistory.smp} (${r.educationHistory.smpYear})`,
          SMA: `${r.educationHistory.sma} (${r.educationHistory.smaYear})`,
          PT: `${r.educationHistory.pt} (${r.educationHistory.ptYear})`,
          'Kursus/Pelatihan': r.courses.join('; '),
          Prestasi: r.achievements.join('; '),
          'Foto 4x6': r.photoDataUrl ? 'Terlampir' : 'Belum ada',
          Status: STATUS_LABELS[r.status],
        };
      });

    const wb = XLSX.utils.book_new();
    const putraRows = toRows(
      filteredRegistrations.filter((r) => r.gender === 'PUTRA')
    );
    const putriRows = toRows(
      filteredRegistrations.filter((r) => r.gender === 'PUTRI')
    );

    if (putraRows.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(putraRows),
        'Pendaftar Putra'
      );
    }
    if (putriRows.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(putriRows),
        'Pendaftar Putri'
      );
    }
    const branchSlug =
      branchFilter === 'ALL'
        ? 'Semua_Cabang'
        : activeBranchLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
    XLSX.writeFile(
      wb,
      `Rekap_Pendaftar_${branchSlug}_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    onStatusToast(
      `Rekap pendaftar ${activeBranchLabel} (Putra & Putri) berhasil diunduh.`,
      'success'
    );
  };

  // Form Settings Handlers
  const toggleFieldEnabled = (key: string) => {
    if (key === 'referralSource') return;
    setFieldsDraft((prev) =>
      prev.map((f) => {
        if (f.key !== key) return f;
        const nextEnabled = !f.enabled;
        return {
          ...f,
          enabled: nextEnabled,
          required: nextEnabled ? f.required : false,
        };
      })
    );
  };

  const toggleFieldRequired = (key: string) => {
    if (key === 'referralSource') return;
    setFieldsDraft((prev) =>
      prev.map((f) => {
        if (f.key !== key) return f;
        const nextReq = !f.required;
        return {
          ...f,
          enabled: nextReq ? true : f.enabled,
          required: nextReq,
        };
      })
    );
  };

  const updateFieldLabel = (key: string, label: string) => {
    setFieldsDraft((prev) =>
      prev.map((f) => (f.key === key ? { ...f, label } : f))
    );
  };

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) {
      onStatusToast('Nama kolom tambahan wajib diisi.', 'error');
      return;
    }
    if (fieldsDraft.length >= 60) {
      onStatusToast('Batas maksimal 60 kolom formulir tercapai.', 'error');
      return;
    }

    const slug = newLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .slice(0, 28);
    const key = `custom_${slug}_${Date.now().toString(36)}`;
    const options =
      newType === 'select'
        ? newOptionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    if (newType === 'select' && (!options || options.length === 0)) {
      onStatusToast('Isikan minimal 1 opsi pilihan (pisahkan dengan koma).', 'error');
      return;
    }

    const nextField: RegistrationFieldConfig = {
      key,
      label: newLabel.trim().slice(0, 80),
      type: newType,
      section: 'tambahan',
      enabled: newEnabled || newRequired,
      required: newRequired,
      isCustom: true,
      placeholder: newPlaceholder.trim().slice(0, 120) || undefined,
      options,
    };

    setFieldsDraft((prev) => [...prev, nextField]);
    setNewLabel('');
    setNewType('text');
    setNewPlaceholder('');
    setNewOptionsText('');
    setNewEnabled(true);
    setNewRequired(false);
    onStatusToast(
      'Kolom baru ditambahkan ke daftar. Klik "Simpan Pengaturan Form" untuk menerapkan.',
      'success'
    );
  };

  const moveCustomField = (key: string, dir: -1 | 1) => {
    setFieldsDraft((prev) => {
      const idx = prev.findIndex((f) => f.key === key);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length || !prev[target].isCustom) {
        return prev;
      }
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleSaveFormSettings = async () => {
    setSavingFields(true);
    try {
      await onSaveSiteConfig({
        ...siteConfig,
        formFields: fieldsDraft,
      });
      onStatusToast(
        'Pengaturan kolom & wajib isi formulir pendaftaran berhasil disimpan.',
        'success'
      );
    } catch (err) {
      onStatusToast(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan form.',
        'error'
      );
    } finally {
      setSavingFields(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Dashboard Pendaftaran Siswa Baru
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Kelola biodata pendaftar masuk, verifikasi pas photo 4x6 background merah, dan atur kolom formulir pendaftaran.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              activeTab === 'list'
                ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Daftar Pendaftar ({registrations.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setQrBranchId(lockedBranchId || 'ALL');
              setQrModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <span>Barcode Pendaftaran</span>
          </button>

          {canManageForm && (
            <button
              type="button"
              onClick={() => setActiveTab('form-settings')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                activeTab === 'form-settings'
                  ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Settings2 className="w-4 h-4" />
              <span>Pengaturan Form &amp; Wajib Isi</span>
            </button>
          )}
        </div>
      </div>

      {isReadOnlyAdmin && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          Mode Lihat Saja (Admin Cloud): Anda dapat memeriksa biodata, grafik, serta mengunduh Excel/PDF/Pas Photo. Pada mode cloud, pengubahan data dan pengaturan kolom formulir dilakukan oleh Team IT.
        </div>
      )}
      {roleView === 'pengajar' && (
        <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
          Mode Pembina / Pengajar: Anda dapat meninjau biodata, mengunduh PDF/Excel/Pas Photo, dan memverifikasi status penerimaan. Perubahan profil, biodata, dan NID hanya dapat dilakukan oleh Team IT atau Admin.
        </div>
      )}

      {/* Tab 1: Daftar Pendaftar */}
      {activeTab === 'list' && (
        <div className="space-y-5">
          {canMutate && onImportNovember2026Roster && missingNov2026Count > 0 && (
            <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                <strong className="text-[#0F4C81] dark:text-sky-300">
                  {missingNov2026Count} peserta Tes Kesamaptaan (Sep–Des 2026)
                </strong>{' '}
                belum masuk ke daftar biodata pendaftar. Klik untuk mengisi biodata awal &amp; nilai semua peserta agar dapat diedit kapan saja.
              </div>
              <button
                type="button"
                disabled={importingNov2026}
                onClick={handleImportMissingNov2026}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {importingNov2026
                    ? 'Memasukkan Biodata...'
                    : `Isi ${missingNov2026Count} Biodata Sep–Des 2026`}
                </span>
              </button>
            </div>
          )}

          {/* Pemisahan Pendaftaran per Cabang Bimbel */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Building2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                <span>
                  {lockedBranchId
                    ? 'Cakupan Cabang Admin Terkunci'
                    : 'Pemisahan Pendaftaran per Cabang Bimbel'}
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Aktif:{' '}
                <strong className="text-[#0F4C81] dark:text-sky-300">
                  {lockedBranchId
                    ? activeBranchName || activeBranchLabel
                    : activeBranchLabel}
                </strong>
              </span>
            </div>
            {lockedBranchId ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0F4C81] border border-[#0F4C81] text-white whitespace-nowrap">
                  <span>{activeBranchName || activeBranchLabel}</span>
                  <span className="font-mono opacity-85">
                    ({registrations.length})
                  </span>
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Admin cabang hanya melihat pendaftar yang terdaftar di cabang ini.
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBranchFilter('ALL')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    branchFilter === 'ALL'
                      ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>Semua Cabang</span>
                  <span className="font-mono opacity-85">
                    ({registrations.length})
                  </span>
                </button>
                {branchOptions.map((branch) => {
                  const count = branchCounts.get(branch.id) || 0;
                  const isSelected = branchFilter === branch.id;
                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => setBranchFilter(branch.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span>{branch.name}</span>
                      <span className="font-mono opacity-85">({count})</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Stats Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Pendaftar</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {stats.total}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Putra {stats.putra} · Putri {stats.putri}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Menunggu Verifikasi</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0F4C81] dark:text-sky-400 mt-1">
                {stats.baru}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Status Baru</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Siswa Diterima</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-teal-700 dark:text-teal-400 mt-1">
                {stats.diterima}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Lolos Berkas</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between">
              <p className="text-xs text-slate-500 dark:text-slate-400">Ekspor Rekap</p>
              <button
                type="button"
                onClick={handleExportExcel}
                className="mt-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Excel Pendaftar</span>
              </button>
            </div>
          </div>

          {/* Grafik Total Pendaftar */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2 mb-4">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                    <span>Grafik Total Pendaftar per Program</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Perbandingan jumlah pendaftar Putra, Putri, dan Total di tiap program
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-[#0F4C81] dark:text-sky-400 whitespace-nowrap shrink-0">
                  Total: {stats.total}
                </span>
              </div>

              <div className="h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={programChartData}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={isDark ? '#1e293b' : '#e2e8f0'}
                    />
                    <XAxis
                      dataKey="program"
                      tick={{
                        fill: isDark ? '#94a3b8' : '#475569',
                        fontSize: 11,
                      }}
                      axisLine={{ stroke: isDark ? '#1e293b' : '#e2e8f0' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{
                        fill: isDark ? '#94a3b8' : '#475569',
                        fontSize: 11,
                      }}
                      axisLine={{ stroke: isDark ? '#1e293b' : '#e2e8f0' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: isDark ? '#f1f5f9' : '#0f172a',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="Putra"
                      name="Putra"
                      fill="#0ea5e9"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="Putri"
                      name="Putri"
                      fill="#14b8a6"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="Total"
                      name="Total Pendaftar"
                      fill="#0F4C81"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    <span>Grafik Total Pendaftar per Bulan</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Rekap pendaftar masuk berdasarkan bulan pendaftaran · Baru {stats.baru}, Diterima {stats.diterima}, Cadangan {stats.cadangan}, Ditolak {stats.ditolak}
                  </p>
                </div>
              </div>

              {monthlyChartData.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  Belum ada data pendaftar untuk ditampilkan di grafik bulanan.
                </div>
              ) : (
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={monthlyChartData}
                      margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={isDark ? '#1e293b' : '#e2e8f0'}
                      />
                      <XAxis
                        dataKey="periode"
                        tick={{
                          fill: isDark ? '#94a3b8' : '#475569',
                          fontSize: 11,
                        }}
                        axisLine={{ stroke: isDark ? '#1e293b' : '#e2e8f0' }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{
                          fill: isDark ? '#94a3b8' : '#475569',
                          fontSize: 11,
                        }}
                        axisLine={{ stroke: isDark ? '#1e293b' : '#e2e8f0' }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isDark ? '#0f172a' : '#ffffff',
                          border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: isDark ? '#f1f5f9' : '#0f172a',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar
                        dataKey="Total"
                        name="Total Pendaftar"
                        fill="#0F4C81"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="Putra"
                        name="Putra"
                        fill="#0ea5e9"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="Putri"
                        name="Putri"
                        fill="#14b8a6"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, NID, HP, sekolah..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <select
              value={programFilter}
              onChange={(e) => setProgramFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="ALL">Semua Program</option>
              <option value="TNI">TNI</option>
              <option value="POLRI">POLRI</option>
              <option value="KEDINASAN">KEDINASAN</option>
              <option value="CPNS">CPNS</option>
              <option value="PPPK">PPPK</option>
              <option value="BUMN">BUMN</option>
            </select>
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="ALL">Putra &amp; Putri</option>
              <option value="PUTRA">Putra Saja</option>
              <option value="PUTRI">Putri Saja</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="ALL">Semua Status</option>
              <option value="BARU">Baru Masuk</option>
              <option value="DITERIMA">Diterima</option>
              <option value="CADANGAN">Cadangan</option>
              <option value="DITOLAK">Ditolak</option>
            </select>
          </div>

          {/* Registrations Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredRegistrations.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada data pendaftaran yang sesuai dengan filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Foto</th>
                      <th className="px-4 py-3">Nama Calon Siswa</th>
                      <th className="px-4 py-3">Program &amp; Gender</th>
                      <th className="px-4 py-3">Kontak Siswa / Orang Tua</th>
                      <th className="px-4 py-3">Status Sekolah</th>
                      <th className="px-4 py-3">Sumber Info</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredRegistrations.map((reg) => (
                      <tr
                        key={reg.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1.5">
                            <div className="w-11 aspect-[3/4] rounded overflow-hidden border border-rose-700 bg-[#C81E1E] flex items-center justify-center text-[10px] font-bold text-white shrink-0">
                              {reg.photoDataUrl ? (
                                <img
                                  src={reg.photoDataUrl}
                                  alt={reg.fullName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span>4x6</span>
                              )}
                            </div>
                            {reg.photoDataUrl ? (
                              <button
                                type="button"
                                onClick={() => handleDownloadPhoto(reg)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded hover:bg-[#0F4C81] hover:text-white hover:border-[#0F4C81] dark:hover:bg-[#0F4C81] transition-colors whitespace-nowrap"
                                title={`Unduh pas photo 4x6 ${reg.fullName}`}
                              >
                                <Download className="w-3 h-3" />
                                <span>Unduh</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400">
                                Belum ada
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {reg.fullName || '(Tanpa Nama)'}
                          </p>
                          <p className="text-[11px] font-mono font-semibold text-[#0F4C81] dark:text-sky-400 mt-0.5">
                            NID: {reg.nid || '-'}
                            {reg.registrationOrder ? ` (#${reg.registrationOrder})` : ''}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {reg.birthPlaceDate ||
                              formatBirthPlaceDate(reg.birthPlace, reg.birthDate) ||
                              reg.id}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#0F4C81] dark:text-sky-400">
                            {reg.program} · {reg.gender}
                          </p>
                          <p className="text-xs font-medium text-teal-700 dark:text-teal-400 mt-0.5 flex items-center gap-1">
                            <Building2 className="w-3 h-3 shrink-0" />
                            <span>
                              {resolveRegistrationBranch(reg, siteConfig).branchName}
                            </span>
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-mono">
                          <p className="text-slate-800 dark:text-slate-200">
                            Siswa: {reg.phone || '-'}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">
                            Ortu: {reg.parentPhone || '-'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {reg.schoolStatus === 'LULUS'
                              ? 'Sudah Lulus'
                              : reg.schoolStatus === 'MASIH_SEKOLAH'
                              ? 'Masih Sekolah'
                              : '-'}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                            {reg.schoolDetail || '-'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-slate-800 dark:text-slate-200 max-w-[170px] truncate" title={reg.referralSource || '-'}>
                            {reg.referralSource || '-'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span
                            className={
                              reg.status === 'DITERIMA'
                                ? 'text-teal-700 dark:text-teal-400'
                                : reg.status === 'DITOLAK'
                                ? 'text-rose-700 dark:text-rose-400'
                                : reg.status === 'CADANGAN'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-[#0F4C81] dark:text-sky-400'
                            }
                          >
                            {STATUS_LABELS[reg.status]}
                          </span>
                          {reg.linkedStudentId && (
                            <p className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                              Sudah jadi Siswa Aktif
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => openModal(reg, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-md hover:bg-[#0c3d68] whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Biodata</span>
                            </button>
                            {canEditFullBiodata && (
                              <button
                                type="button"
                                onClick={() => openModal(reg, true)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-md hover:bg-amber-100 dark:hover:bg-amber-900/50 whitespace-nowrap"
                                title={`Edit biodata ${reg.fullName}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={downloadingBiodataId === reg.id}
                              onClick={() => handleDownloadBiodataPdf(reg)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap"
                              title={`Unduh PDF biodata ${reg.fullName}`}
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>
                                {downloadingBiodataId === reg.id
                                  ? 'Membuat...'
                                  : 'Unduh PDF'}
                              </span>
                            </button>
                            {canDeleteRegistrations && (
                              <button
                                type="button"
                                onClick={() => onDeleteRegistration(reg.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/50"
                                aria-label="Hapus pendaftaran"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Pengaturan Form & Wajib Isi (Team IT only) */}
      {activeTab === 'form-settings' && canManageForm && (
        <div className="space-y-6">
          {/* Save Bar */}
          <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              <CheckSquare className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
              <span>
                Centang kolom <strong>Tampilkan di Form</strong> untuk menampilkan pertanyaan di halaman pendaftaran, dan centang <strong>Wajib Diisi</strong> untuk menandai kolom wajib.
              </span>
            </div>
            <button
              type="button"
              onClick={handleSaveFormSettings}
              disabled={savingFields}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingFields ? 'Menyimpan...' : 'Simpan Pengaturan Form'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Field Checklist Table */}
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Daftar Kolom Formulir Biodata Siswa
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Label Kolom di Formulir</th>
                      <th className="px-3 py-3">Bagian</th>
                      <th className="px-3 py-3 text-center">Tampilkan</th>
                      <th className="px-3 py-3 text-center">Wajib Diisi</th>
                      <th className="px-3 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {fieldsDraft.map((field, idx) => (
                      <tr key={field.key}>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) =>
                              updateFieldLabel(field.key, e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {SECTION_LABELS[field.section] || field.section}
                          {field.isCustom && ' (Tambahan)'}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={field.key === 'referralSource' ? true : field.enabled}
                            disabled={field.key === 'referralSource'}
                            onChange={() => toggleFieldEnabled(field.key)}
                            className="w-4 h-4 accent-[#0F4C81] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            aria-label={`Tampilkan ${field.label}`}
                          />
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={field.key === 'referralSource' ? true : field.required}
                            disabled={!field.enabled || field.key === 'referralSource'}
                            onChange={() => toggleFieldRequired(field.key)}
                            className="w-4 h-4 accent-rose-600 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            aria-label={`Wajib isi ${field.label}`}
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {field.isCustom ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => moveCustomField(field.key, -1)}
                                disabled={
                                  idx === 0 || !fieldsDraft[idx - 1]?.isCustom
                                }
                                className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                aria-label="Geser naik"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveCustomField(field.key, 1)}
                                disabled={idx === fieldsDraft.length - 1}
                                className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                aria-label="Geser turun"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFieldsDraft((prev) =>
                                    prev.filter((f) => f.key !== field.key)
                                  )
                                }
                                className="p-1 text-rose-500 hover:text-rose-700"
                                aria-label="Hapus kolom"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Bawaan</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Add Custom Field Builder */}
            <form
              onSubmit={handleAddCustomField}
              className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
            >
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Tambah Kolom Form Baru
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tambahkan pertanyaan baru seperti Tinggi/Berat Badan, Ukuran Baju, atau Asal Info Bimbel.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Kolom / Pertanyaan
                </label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Contoh: Tinggi Badan (cm)"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Jenis Input
                </label>
                <select
                  value={newType}
                  onChange={(e) =>
                    setNewType(
                      e.target.value as Exclude<
                        RegistrationFieldInputType,
                        'photo' | 'education_table' | 'string_list'
                      >
                    )
                  }
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="text">Teks Singkat</option>
                  <option value="textarea">Teks Panjang / Paragraf</option>
                  <option value="number">Angka</option>
                  <option value="date">Tanggal</option>
                  <option value="select">Pilihan Dropdown</option>
                </select>
              </div>

              {newType === 'select' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Opsi Pilihan (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    value={newOptionsText}
                    onChange={(e) => setNewOptionsText(e.target.value)}
                    placeholder="Contoh: S, M, L, XL, XXL"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Teks Bantuan / Placeholder
                </label>
                <input
                  type="text"
                  value={newPlaceholder}
                  onChange={(e) => setNewPlaceholder(e.target.value)}
                  placeholder="Contoh: Masukkan tinggi badan..."
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newEnabled}
                    onChange={(e) => setNewEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#0F4C81]"
                  />
                  <span>Langsung tampilkan di formulir pendaftaran</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRequired}
                    onChange={(e) => setNewRequired(e.target.checked)}
                    className="w-4 h-4 accent-rose-600"
                  />
                  <span>Wajib diisi oleh calon siswa (*)</span>
                </label>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Kolom ke Daftar</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Biodata Siswa Detail & Edit Modal */}
      {selectedReg && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => setSelectedReg(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[90dvh] overflow-y-auto custom-scrollbar bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Official Header */}
            <div className="px-4 sm:px-6 py-4 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-10">
              <div className="flex items-center gap-3 min-w-0">
                <BintangCendekiaLogo size="sm" />
                <div className="min-w-0">
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {isEditingBiodata ? 'EDIT BIODATA' : 'BIODATA SISWA'} ·{' '}
                    {isEditingBiodata ? editFullName || selectedReg.fullName : selectedReg.fullName}
                  </h3>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    NID: {sanitizeNidInput(modalNid) || selectedReg.nid || '-'} · {selectedReg.id} ·{' '}
                    {isEditingBiodata ? editProgram : selectedReg.program} ·{' '}
                    {isEditingBiodata ? editGender : selectedReg.gender} ·{' '}
                    {resolveBranchSelection(siteConfig, modalBranchId, selectedReg.branchName).branchName}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {canEditFullBiodata && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditingBiodata) {
                        openModal(selectedReg, false);
                      } else {
                        setIsEditingBiodata(true);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      isEditingBiodata
                        ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600'
                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{isEditingBiodata ? 'Batal Edit' : 'Edit Biodata'}</span>
                  </button>
                )}
                {!isEditingBiodata && (
                  <>
                    <button
                      type="button"
                      disabled={downloadingBiodataId === selectedReg.id}
                      onClick={() => {
                        const resolvedBranch = resolveBranchSelection(
                          siteConfig,
                          modalBranchId,
                          selectedReg.branchName
                        );
                        handleDownloadBiodataPdf({
                          ...selectedReg,
                          nid: sanitizeNidInput(modalNid) || selectedReg.nid,
                          branchId: resolvedBranch.branchId,
                          branchName: resolvedBranch.branchName,
                          status: modalStatus,
                          adminNotes: modalNotes.trim() || selectedReg.adminNotes,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {downloadingBiodataId === selectedReg.id
                          ? 'Menyiapkan PDF...'
                          : 'Unduh Biodata PDF'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedReg(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                  aria-label="Tutup detail"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isEditingBiodata && canEditFullBiodata ? (
              <form onSubmit={handleSaveFullBiodata} className="p-6 space-y-6">
                <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200">
                  Perbarui biodata lengkap peserta di bawah ini. Jika peserta sudah berstatus Siswa Aktif, nama, NID, gender, cabang, dan kontak wali juga ikut diperbarui.
                </div>

                {/* Identitas & Kontak */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Identitas &amp; Kontak Siswa
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Nama Lengkap
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={editFullName}
                        onChange={(e) => setEditFullName(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        NID Siswa
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={40}
                        value={modalNid}
                        onChange={(e) => setModalNid(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Program Bimbel
                      </label>
                      <select
                        value={editProgram}
                        onChange={(e) =>
                          setEditProgram(
                            e.target.value as Exclude<ProgramType, 'TNI/POLRI'>
                          )
                        }
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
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
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Kategori Gender
                      </label>
                      <select
                        value={editGender}
                        onChange={(e) => setEditGender(e.target.value as GenderType)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      >
                        <option value="PUTRA">PUTRA</option>
                        <option value="PUTRI">PUTRI</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Cabang Bimbel
                      </label>
                      <select
                        value={modalBranchId}
                        disabled={Boolean(lockedBranchId)}
                        onChange={(e) => setModalBranchId(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                      >
                        {branchOptions.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Tempat Lahir
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={editBirthPlace}
                        onChange={(e) => setEditBirthPlace(e.target.value)}
                        placeholder="Kota kelahiran"
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Tanggal Lahir
                      </label>
                      <input
                        type="date"
                        value={editBirthDate}
                        onChange={(e) => setEditBirthDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Suku Bangsa
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={editEthnicity}
                        onChange={(e) => setEditEthnicity(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Agama
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={editReligion}
                        onChange={(e) => setEditReligion(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        No. HP / WhatsApp Siswa
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        No. HP Orang Tua / Wali
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={editParentPhone}
                        onChange={(e) => setEditParentPhone(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Email Peserta
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Alamat Domisili Lengkap
                      </label>
                      <input
                        type="text"
                        maxLength={400}
                        value={editAddress}
                        onChange={(e) => setEditAddress(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Tahu Bimbel Ini dari Mana?
                      </label>
                      <input
                        type="text"
                        list="referral-source-edit-options"
                        maxLength={REFERRAL_SOURCE_MAX_LENGTH}
                        value={editReferralSource}
                        onChange={(e) => setEditReferralSource(e.target.value)}
                        placeholder="Pilih atau ketik sumber informasi (mis. Instagram, Teman / Keluarga)"
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                      <datalist id="referral-source-edit-options">
                        {REFERRAL_SOURCE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>

                {/* Data Keluarga */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Data Orang Tua &amp; Keluarga
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Nama Ayah / Wali
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={editFatherName}
                        onChange={(e) => setEditFatherName(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Pekerjaan Ayah
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={editFatherJob}
                        onChange={(e) => setEditFatherJob(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Nama Ibu / Wali
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={editMotherName}
                        onChange={(e) => setEditMotherName(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Pekerjaan Ibu
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={editMotherJob}
                        onChange={(e) => setEditMotherJob(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Nama Saudara Kandung
                      </label>
                      <input
                        type="text"
                        maxLength={400}
                        value={editSiblingNames}
                        onChange={(e) => setEditSiblingNames(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                {/* Pendidikan, Kursus & Prestasi */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Pendidikan, Pelatihan &amp; Prestasi
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Status Sekolah
                      </label>
                      <select
                        value={editSchoolStatus}
                        onChange={(e) =>
                          setEditSchoolStatus(e.target.value as SchoolStatusType)
                        }
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      >
                        <option value="LULUS">Sudah Lulus</option>
                        <option value="MASIH_SEKOLAH">Masih Sekolah</option>
                        <option value="">Belum Ditentukan</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Asal Sekolah / Tahun Lulus / Kelas
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={editSchoolDetail}
                        onChange={(e) => setEditSchoolDetail(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {(
                      [
                        ['SD', 'sd', 'sdYear'],
                        ['SMP', 'smp', 'smpYear'],
                        ['SMA / SMK / MA', 'sma', 'smaYear'],
                        ['Perguruan Tinggi', 'pt', 'ptYear'],
                      ] as const
                    ).map(([label, nameKey, yearKey]) => (
                      <div
                        key={nameKey}
                        className="grid grid-cols-3 gap-2 p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg"
                      >
                        <div className="col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            {label}
                          </label>
                          <input
                            type="text"
                            maxLength={160}
                            value={editEducation[nameKey]}
                            onChange={(e) =>
                              setEditEducation((prev) => ({
                                ...prev,
                                [nameKey]: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Tahun
                          </label>
                          <input
                            type="text"
                            maxLength={20}
                            value={editEducation[yearKey]}
                            onChange={(e) =>
                              setEditEducation((prev) => ({
                                ...prev,
                                [yearKey]: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Kursus / Pelatihan (1 baris per item)
                      </label>
                      <textarea
                        rows={3}
                        value={editCoursesText}
                        onChange={(e) => setEditCoursesText(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Prestasi (1 baris per item)
                      </label>
                      <textarea
                        rows={3}
                        value={editAchievementsText}
                        onChange={(e) => setEditAchievementsText(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                {/* Status & Catatan */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Status Verifikasi
                    </label>
                    <select
                      value={modalStatus}
                      onChange={(e) =>
                        setModalStatus(e.target.value as RegistrationStatus)
                      }
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      <option value="BARU">Baru Masuk</option>
                      <option value="DITERIMA">Diterima</option>
                      <option value="CADANGAN">Cadangan</option>
                      <option value="DITOLAK">Ditolak</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Catatan Admin / Pembina
                    </label>
                    <input
                      type="text"
                      maxLength={1000}
                      value={modalNotes}
                      onChange={(e) => setModalNotes(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => openModal(selectedReg, false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {busyAction ? 'Menyimpan...' : 'Simpan Perubahan Biodata'}
                    </span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-6 space-y-6">
                {/* Top: Biodata + 4x6 Photo */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                  <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Cabang Bimbel</p>
                      <p className="font-semibold text-teal-700 dark:text-teal-400">
                        {resolveRegistrationBranch(selectedReg, siteConfig).branchName}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Program / Kategori</p>
                      <p className="font-semibold text-[#0F4C81] dark:text-sky-400">
                        {selectedReg.program} · {selectedReg.gender}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Status Pendidikan</p>
                      <p className="font-semibold">
                        {selectedReg.schoolStatus === 'LULUS'
                          ? 'Sudah Lulus'
                          : selectedReg.schoolStatus === 'MASIH_SEKOLAH'
                          ? 'Masih Sekolah'
                          : '-'}{' '}
                        {selectedReg.schoolDetail ? `(${selectedReg.schoolDetail})` : ''}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Tahu Bimbel Ini dari Mana?
                      </p>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {selectedReg.referralSource || '-'}
                      </p>
                    </div>
                    {(() => {
                      const birthSplit = splitBirthPlaceDate(selectedReg);
                      return (
                        <>
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Tempat Lahir</p>
                            <p className="font-medium">{birthSplit.birthPlace}</p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Tanggal Lahir</p>
                            <p className="font-medium">{birthSplit.birthDateDisplay}</p>
                          </div>
                        </>
                      );
                    })()}
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Suku / Agama</p>
                      <p className="font-medium">
                        {selectedReg.ethnicity || '-'} · {selectedReg.religion || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">No. HP Siswa</p>
                      <p className="font-mono">{selectedReg.phone || '-'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Nomor Telepon Orang Tua
                      </p>
                      <p className="font-mono font-semibold text-[#0F4C81] dark:text-sky-400">
                        {selectedReg.parentPhone || '-'}
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Email &amp; Alamat</p>
                      <p className="font-medium">
                        {selectedReg.email || '-'} · {selectedReg.address || '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Ayah &amp; Pekerjaan</p>
                      <p className="font-medium">
                        {selectedReg.fatherName || '-'} ({selectedReg.fatherJob || '-'})
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Ibu &amp; Pekerjaan</p>
                      <p className="font-medium">
                        {selectedReg.motherName || '-'} ({selectedReg.motherJob || '-'})
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Nama Saudara</p>
                      <p className="font-medium">{selectedReg.siblingNames || '-'}</p>
                    </div>
                  </div>

                  <div className="md:col-span-3 flex flex-col items-center">
                    <div className="w-32 aspect-[3/4] rounded-lg overflow-hidden border-2 border-[#B91C1C] bg-[#C81E1E] flex items-center justify-center text-white text-xs font-semibold">
                      {selectedReg.photoDataUrl ? (
                        <img
                          src={selectedReg.photoDataUrl}
                          alt={selectedReg.fullName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>Tidak ada foto</span>
                      )}
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                      Pas Photo 4x6 Merah
                    </span>
                    {selectedReg.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => handleDownloadPhoto(selectedReg)}
                        className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh Foto 4x6</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Education, Courses, Achievements */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Riwayat Pendidikan
                    </h4>
                    <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden text-xs">
                      <table className="w-full">
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {[
                            ['SD', selectedReg.educationHistory.sd, selectedReg.educationHistory.sdYear],
                            ['SMP', selectedReg.educationHistory.smp, selectedReg.educationHistory.smpYear],
                            ['SMA', selectedReg.educationHistory.sma, selectedReg.educationHistory.smaYear],
                            ['PT', selectedReg.educationHistory.pt, selectedReg.educationHistory.ptYear],
                          ].map(([lvl, name, yr]) => (
                            <tr key={lvl}>
                              <td className="px-3 py-2 font-semibold w-14 bg-slate-50 dark:bg-slate-800">
                                {lvl}
                              </td>
                              <td className="px-3 py-2">{name || '-'}</td>
                              <td className="px-3 py-2 font-mono w-20 text-right">
                                {yr || '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Kursus / Pelatihan
                      </h4>
                      {selectedReg.courses.length > 0 ? (
                        <ol className="list-decimal pl-5 text-xs space-y-1">
                          {selectedReg.courses.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-xs text-slate-400">-</p>
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Prestasi
                      </h4>
                      {selectedReg.achievements.length > 0 ? (
                        <ol className="list-decimal pl-5 text-xs space-y-1">
                          {selectedReg.achievements.map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-xs text-slate-400">-</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Custom Fields */}
                {Object.keys(selectedReg.customFields || {}).length > 0 && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Kolom Tambahan
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {Object.entries(selectedReg.customFields).map(([k, v]) => (
                        <div key={k} className="p-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg">
                          <p className="text-slate-500 dark:text-slate-400">{k}</p>
                          <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                            {v}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Staff Decision Box */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4 print:hidden">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Cabang Bimbel
                      </label>
                      <select
                        value={modalBranchId}
                        disabled={!canEditBiodata || Boolean(lockedBranchId)}
                        onChange={(e) => setModalBranchId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                      >
                        {branchOptions.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        NID Siswa (Otomatis · Khusus Team IT / Admin)
                      </label>
                      <input
                        type="text"
                        value={modalNid}
                        disabled={!canEditBiodata}
                        onChange={(e) => setModalNid(e.target.value)}
                        placeholder="031-12-2026"
                        maxLength={40}
                        className="w-full px-3 py-2 text-xs font-mono font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-[#0F4C81] dark:text-sky-300 disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Status Verifikasi
                      </label>
                      <select
                        value={modalStatus}
                        disabled={!canMutate}
                        onChange={(e) =>
                          setModalStatus(e.target.value as RegistrationStatus)
                        }
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                      >
                        <option value="BARU">Baru Masuk</option>
                        <option value="DITERIMA">Diterima</option>
                        <option value="CADANGAN">Cadangan</option>
                        <option value="DITOLAK">Ditolak</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Catatan Admin / Pembina
                      </label>
                      <input
                        type="text"
                        value={modalNotes}
                        disabled={!canMutate}
                        onChange={(e) => setModalNotes(e.target.value)}
                        placeholder="Catatan kelengkapan berkas atau penempatan kelas..."
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Format NID bawaan: urutan pendaftaran - bulan - tahun saat daftar pertama (mis.{' '}
                    <span className="font-mono">031-12-2026</span>). Dapat diedit bila diperlukan sebelum atau sesudah siswa diterima.
                  </p>

                  {canMutate ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={handleSaveModalStatus}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Simpan Status, Cabang &amp; Catatan</span>
                      </button>

                      {!selectedReg.linkedStudentId && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handlePromoteClick(selectedReg)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-60"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Terima ke Daftar Siswa Aktif</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                      Mode Lihat Saja: Pengubahan biodata &amp; NID hanya dapat dilakukan oleh Team IT atau Admin.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Barcode / QR Code Pendaftaran */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-registration-modal-title"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-[#0F4C81] dark:text-sky-300 shrink-0">
                  <QrCode className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    id="qr-registration-modal-title"
                    className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100"
                  >
                    Barcode / QR Code Pendaftaran
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Scan untuk langsung membuka formulir siswa baru
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Tutup modal barcode pendaftaran"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {!lockedBranchId && branchOptions.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Target Cabang di Formulir
                  </label>
                  <select
                    value={qrBranchId}
                    onChange={(e) => setQrBranchId(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  >
                    <option value="ALL">Semua Cabang (Pilih di Form)</option>
                    {branchOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-5">
                {qrGenerating ? (
                  <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-500">
                    Membuat barcode...
                  </div>
                ) : qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR Code Pendaftaran Siswa Baru"
                    className="w-56 h-56 object-contain"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center text-xs text-rose-600 text-center">
                    Gagal membuat barcode pendaftaran.
                  </div>
                )}
                <p className="text-xs font-semibold text-slate-900 mt-2 text-center">
                  {siteConfig.profile.name}
                </p>
                <p className="text-[11px] text-slate-500 text-center">
                  {qrBranchId && qrBranchId !== 'ALL'
                    ? branchOptions.find((b) => b.id === qrBranchId)?.name || qrBranchId
                    : 'Formulir Pendaftaran Siswa Baru'}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Link Tujuan Barcode
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={registrationQrUrl}
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={handleCopyQrLink}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    {qrCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/70 rounded-lg px-3 py-2">
                Setelah pendaftar mengirim formulir dari barcode ini, halaman otomatis diarahkan ke <strong>Login Peserta</strong>.
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {qrPosterUrl && (
                  <a
                    href={qrPosterUrl}
                    download={
                      qrBranchId && qrBranchId !== 'ALL'
                        ? `poster-pendaftaran-${qrBranchId}.png`
                        : 'poster-pendaftaran.png'
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Poster PNG</span>
                  </a>
                )}
                {qrDataUrl && (
                  <a
                    href={qrDataUrl}
                    download={
                      qrBranchId && qrBranchId !== 'ALL'
                        ? `barcode-pendaftaran-${qrBranchId}.png`
                        : 'barcode-pendaftaran.png'
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>QR Polos</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setQrModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
