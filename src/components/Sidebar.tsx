import React from 'react';
import {
  LayoutDashboard,
  FileSpreadsheet,
  FileBarChart2,
  CalendarDays,
  Shield,
  LogOut,
  Activity,
  GraduationCap,
  Landmark,
  ClipboardCheck,
  ClipboardList,
  Building2,
  HeartPulse,
  FolderDown,
  UserPlus,
  SlidersHorizontal,
  Wallet,
  Table2,
  QrCode,
  BookOpen,
  User,
  UserCheck,
  KeyRound,
  X,
} from 'lucide-react';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';
import { UserRole } from '../types';

export type NavTab =
  | 'overview'
  | 'student-profile'
  | 'attendance'
  | 'attendance-recap'
  | 'rapot'
  | 'rekap-download'
  | 'registrations'
  | 'payments'
  | 'payment-table'
  | 'input-kesamaptaan'
  | 'input-psikotes-tni-polri'
  | 'input-kebugaran-kedinasan'
  | 'input-kedinasan'
  | 'input-cpns'
  | 'input-pppk'
  | 'input-bumn'
  | 'sheets'
  | 'calendar'
  | 'settings-bimbel'
  | 'access'
  | 'branch-permissions'
  | 'teamit-guide';

export function isInputNavTab(tab: NavTab): boolean {
  return (
    tab === 'input-kesamaptaan' ||
    tab === 'input-psikotes-tni-polri' ||
    tab === 'input-kebugaran-kedinasan' ||
    tab === 'input-kedinasan' ||
    tab === 'input-cpns' ||
    tab === 'input-pppk' ||
    tab === 'input-bumn'
  );
}

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  actualRole: UserRole;
  activeRoleView: UserRole;
  isCentralAdmin?: boolean;
  canAdminEditGrades?: boolean;
  canViewFinance?: boolean;
  activeBranchName?: string;
  simulatedBranchId?: string;
  branchOptions?: Array<{ id: string; name: string }>;
  onChangeSimulatedBranch?: (branchId: string) => void;
  onSwitchRoleView?: (role: UserRole) => void;
  authMode?: 'google' | 'temp';
  onOpenPinModal?: () => void;
  onOpenCredentialsModal?: () => void;
  displayName: string;
  email: string;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed?: boolean;
}

const ROLE_LABEL: Record<UserRole, string> = {
  team_it: 'Team IT (Kontrol Penuh)',
  admin: 'Admin (Lihat + Absen)',
  bendahara: 'Bendahara / Biaya',
  pengajar: 'Pengajar / Pembina',
  murid: 'Murid / Siswa',
  orang_tua: 'Orang Tua / Wali',
};

interface NavItemConfig {
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
  group: 'main' | 'input' | 'system';
  requiresFinanceAccess?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  actualRole,
  activeRoleView,
  isCentralAdmin = false,
  canAdminEditGrades = false,
  canViewFinance = false,
  activeBranchName,
  simulatedBranchId = 'ALL',
  branchOptions = [],
  onChangeSimulatedBranch,
  onSwitchRoleView,
  authMode = 'google',
  onOpenPinModal,
  onOpenCredentialsModal,
  displayName,
  email,
  onLogout,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
}) => {
  const effectiveRoleLabel =
    activeRoleView === 'admin' && isCentralAdmin
      ? 'Admin Pusat (Operasional Penuh)'
      : ROLE_LABEL[activeRoleView];
  const navItems: NavItemConfig[] = [
    {
      id: 'overview',
      label: 'Ringkasan Dashboard',
      icon: LayoutDashboard,
      roles: ['team_it', 'admin', 'bendahara', 'pengajar', 'murid', 'orang_tua'],
      group: 'main',
    },
    {
      id: 'student-profile',
      label: 'Profil & Biodata',
      icon: User,
      roles: ['team_it', 'admin', 'pengajar', 'murid', 'orang_tua'],
      group: 'main',
    },
    {
      id: 'attendance',
      label: 'Absensi Barcode',
      icon: QrCode,
      roles: ['team_it', 'admin', 'pengajar', 'murid'],
      group: 'main',
    },
    {
      id: 'attendance-recap',
      label: 'Rekap Kehadiran',
      icon: ClipboardList,
      roles: ['team_it', 'admin', 'pengajar'],
      group: 'main',
    },
    {
      id: 'rapot',
      label: 'Rapot & Grafik PDF',
      icon: FileBarChart2,
      roles: ['team_it', 'admin', 'pengajar', 'murid', 'orang_tua'],
      group: 'main',
    },
    {
      id: 'rekap-download',
      label: 'Unduh Rekapan Nilai',
      icon: FolderDown,
      roles: ['team_it', 'admin', 'pengajar'],
      group: 'main',
    },
    {
      id: 'registrations',
      label: 'Pendaftaran Siswa',
      icon: UserPlus,
      roles: ['team_it', 'admin', 'pengajar'],
      group: 'main',
    },
    {
      id: 'payments',
      label: 'Pembayaran & Biaya',
      icon: Wallet,
      roles: ['team_it', 'bendahara', 'pengajar'],
      group: 'main',
      requiresFinanceAccess: true,
    },
    {
      id: 'payment-table',
      label: 'Tabel Pembayaran',
      icon: Table2,
      roles: ['team_it', 'bendahara', 'pengajar'],
      group: 'main',
      requiresFinanceAccess: true,
    },
    {
      id: 'input-kesamaptaan',
      label: 'Kesamaptaan & Psikotes',
      icon: Activity,
      roles: ['team_it'],
      group: 'input',
    },
    {
      id: 'input-kebugaran-kedinasan',
      label: 'Samaptaan Kebugaran Kedinasan',
      icon: HeartPulse,
      roles: ['team_it'],
      group: 'input',
    },
    {
      id: 'input-kedinasan',
      label: 'Input Kedinasan',
      icon: GraduationCap,
      roles: ['team_it'],
      group: 'input',
    },
    {
      id: 'input-cpns',
      label: 'Input CPNS',
      icon: Landmark,
      roles: ['team_it'],
      group: 'input',
    },
    {
      id: 'input-pppk',
      label: 'Input PPPK',
      icon: ClipboardCheck,
      roles: ['team_it'],
      group: 'input',
    },
    {
      id: 'input-bumn',
      label: 'Input BUMN',
      icon: Building2,
      roles: ['team_it'],
      group: 'input',
    },
    {
      id: 'sheets',
      label: 'Sinkronisasi Sheets & Drive',
      icon: FileSpreadsheet,
      roles: ['team_it', 'pengajar'],
      group: 'system',
    },
    {
      id: 'calendar',
      label: 'Jadwal & Kalender',
      icon: CalendarDays,
      roles: ['team_it', 'bendahara', 'pengajar', 'murid', 'orang_tua'],
      group: 'system',
    },
    {
      id: 'settings-bimbel',
      label: 'Pengaturan Logo & Profil',
      icon: SlidersHorizontal,
      roles: ['team_it'],
      group: 'system',
    },
    {
      id: 'access',
      label: 'Hak Akses & Enkripsi',
      icon: Shield,
      roles: ['team_it'],
      group: 'system',
    },
    {
      id: 'branch-permissions',
      label: 'Izin Admin & Peserta',
      icon: UserCheck,
      roles: ['team_it'],
      group: 'system',
    },
    {
      id: 'teamit-guide',
      label: 'Panduan Team IT',
      icon: BookOpen,
      roles: ['team_it'],
      group: 'system',
    },
  ];

  const isNavVisible = (item: NavItemConfig) => {
    const centralAdminOperational =
      activeRoleView === 'admin' && isCentralAdmin && item.group !== 'system';
    const branchAdminGradeEdit =
      activeRoleView === 'admin' &&
      Boolean(canAdminEditGrades) &&
      item.group === 'input';
    const roleAllowed =
      item.roles.includes(activeRoleView) ||
      centralAdminOperational ||
      branchAdminGradeEdit;
    if (item.requiresFinanceAccess) {
      return (
        activeRoleView !== 'murid' &&
        activeRoleView !== 'orang_tua' &&
        canViewFinance &&
        roleAllowed
      );
    }
    return roleAllowed;
  };

  const visibleMain = navItems.filter(
    (item) => item.group === 'main' && isNavVisible(item)
  );
  const visibleInput = navItems.filter(
    (item) => item.group === 'input' && isNavVisible(item)
  );
  const visibleSystem = navItems.filter(
    (item) => item.group === 'system' && isNavVisible(item)
  );

  const renderNavButton = (item: NavItemConfig) => {
    const Icon = item.icon;
    const isActive =
      activeTab === item.id ||
      (item.id === 'input-kesamaptaan' && activeTab === 'input-psikotes-tni-polri');
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onSelectTab(item.id);
          onCloseMobile();
        }}
        className={`w-full flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors text-left whitespace-nowrap ${
          isActive
            ? 'bg-[#0F4C81] text-white'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 w-[264px] transition-colors">
      {/* Brand Lockup */}
      <div className="px-4 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <BintangCendekiaLogo size="sm" />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Bintang Cendikia
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Portal Rapot Digital
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Sidebar Navigation */}
      <nav className="flex-1 overflow-y-auto custom-scrollbar px-3 py-2.5 space-y-0.5">
        <p className="px-3 pb-1 text-xs font-medium text-slate-400 dark:text-slate-500">
          Menu {effectiveRoleLabel}
        </p>
        {visibleMain.map(renderNavButton)}

        {visibleInput.length > 0 && (
          <div className="pt-2.5 mt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-0.5">
            <p className="px-3 pb-1 text-xs font-medium text-slate-400 dark:text-slate-500">
              Menu Input Nilai
            </p>
            {visibleInput.map(renderNavButton)}
          </div>
        )}

        {visibleSystem.length > 0 && (
          <div className="pt-2.5 mt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-0.5">
            <p className="px-3 pb-1 text-xs font-medium text-slate-400 dark:text-slate-500">
              Integrasi &amp; Sistem
            </p>
            {visibleSystem.map(renderNavButton)}
          </div>
        )}

        {/* Team IT-only Role Dashboard Preview Switcher */}
        {actualRole === 'team_it' && onSwitchRoleView && (
          <div className="pt-2.5 mt-2.5 border-t border-slate-200 dark:border-slate-800 px-2">
            <p className="px-1 pb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              Simulasi Tampilan Peran
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  'team_it',
                  'admin',
                  'bendahara',
                  'pengajar',
                  'murid',
                  'orang_tua',
                ] as UserRole[]
              ).map((roleOption) => (
                <button
                  key={roleOption}
                  type="button"
                  onClick={() => onSwitchRoleView(roleOption)}
                  className={`px-2 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    activeRoleView === roleOption
                      ? 'bg-sky-50 dark:bg-sky-950/60 border-[#0F4C81] dark:border-sky-500 text-[#0F4C81] dark:text-sky-300'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {roleOption === 'team_it'
                    ? 'Team IT'
                    : roleOption === 'orang_tua'
                    ? 'Orang Tua'
                    : roleOption === 'bendahara'
                    ? 'Bendahara'
                    : roleOption.charAt(0).toUpperCase() + roleOption.slice(1)}
                </button>
              ))}
            </div>
            {activeRoleView === 'admin' &&
              onChangeSimulatedBranch &&
              branchOptions.length > 0 && (
                <div className="mt-2">
                  <label
                    htmlFor="sim-admin-branch"
                    className="block px-1 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400"
                  >
                    Simulasi Cabang Admin
                  </label>
                  <select
                    id="sim-admin-branch"
                    value={simulatedBranchId}
                    onChange={(e) => onChangeSimulatedBranch(e.target.value)}
                    className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">Semua Cabang</option>
                    {branchOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
          </div>
        )}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0 bg-slate-50/70 dark:bg-slate-900/80">
        <div className="mb-2 min-w-0">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {displayName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {email}
          </p>
          <p className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 mt-0.5">
            {effectiveRoleLabel}
          </p>
          {activeRoleView === 'admin' && activeBranchName && (
            <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 mt-0.5 truncate">
              Cabang: {activeBranchName}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          {authMode === 'temp' && actualRole === 'team_it' && onOpenPinModal && (
            <button
              type="button"
              onClick={() => {
                onOpenPinModal();
                onCloseMobile();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100/80 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Ubah PIN 6 Angka</span>
            </button>
          )}
          {authMode === 'temp' && actualRole !== 'team_it' && onOpenCredentialsModal && (
            <button
              type="button"
              onClick={() => {
                onOpenCredentialsModal();
                onCloseMobile();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-[#0F4C81] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100/80 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Atur Akun &amp; Password</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar Sesi</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={
          collapsed
            ? 'hidden'
            : 'hidden lg:block shrink-0 h-dvh sticky top-0'
        }
      >
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 dark:bg-slate-950/70"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
