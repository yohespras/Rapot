import React, { useMemo, useState } from 'react';
import {
  Lock,
  ShieldCheck,
  KeyRound,
  ArrowRight,
  Eye,
  EyeOff,
  Sun,
  Moon,
  User,
  ArrowLeft,
  UserPlus,
  Search,
  Users,
  Check,
  UserX,
} from 'lucide-react';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';
import { StudentPortalOverride, UserAccount, UserRole } from '../types';
import { SEED_STUDENTS } from '../data/seedData';
import {
  buildUnifiedStudentCredentials,
  UnifiedStudentCredential,
} from '../lib/studentCredentials';

export interface DemoAccountPreset {
  username: string;
  password: string;
  role: UserRole;
  displayName: string;
  email: string;
  linkedStudentIds: string[];
  roleLabel: string;
}

export const DEMO_ACCOUNTS: DemoAccountPreset[] = [
  {
    username: 'admin',
    password: 'demo123',
    role: 'admin',
    displayName: 'Admin Bintang Cendekia',
    email: 'admin.demo@bintangcendekia.id',
    linkedStudentIds: [],
    roleLabel: 'Admin',
  },
  {
    username: 'pengajar',
    password: 'demo123',
    role: 'pengajar',
    displayName: 'Pembina Jasmani & SKD',
    email: 'pengajar.demo@bintangcendekia.id',
    linkedStudentIds: [],
    roleLabel: 'Pengajar',
  },
  {
    username: 'murid',
    password: 'demo123',
    role: 'murid',
    displayName: 'Sadewa M. A.',
    email: 'sadewa.demo@bintangcendekia.id',
    linkedStudentIds: ['stu-sadewa-ma'],
    roleLabel: 'Murid',
  },
  {
    username: 'orangtua',
    password: 'demo123',
    role: 'orang_tua',
    displayName: 'Bpk. Hendra Amaga (Wali)',
    email: 'wali.sadewa@bintangcendekia.id',
    linkedStudentIds: ['stu-sadewa-ma'],
    roleLabel: 'Orang Tua',
  },
];

type QuickRoleMode = 'admin' | 'pengajar' | 'murid_ortu';

interface LoginScreenProps {
  onGoogleLogin: () => Promise<void>;
  onDemoLogin: (username: string, password: string) => Promise<void>;
  isLoading: boolean;
  errorMessage: string | null;
  pendingAccount?: UserAccount | null;
  userEmail?: string | null;
  portalOverrides?: Record<string, StudentPortalOverride>;
  onClaimInviteCode?: (code: string) => Promise<void>;
  onLogout?: () => Promise<void>;
  onBackToPublic?: () => void;
  onGoToRegister?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onGoogleLogin,
  onDemoLogin,
  isLoading,
  errorMessage,
  pendingAccount,
  userEmail,
  portalOverrides = {},
  onClaimInviteCode,
  onLogout,
  onBackToPublic,
  onGoToRegister,
  isDark,
  onToggleTheme,
}) => {
  const unifiedStudentCreds = useMemo(
    () => buildUnifiedStudentCredentials(SEED_STUDENTS, portalOverrides),
    [portalOverrides]
  );

  const [quickMode, setQuickMode] = useState<QuickRoleMode>('admin');
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    unifiedStudentCreds[0]?.studentId || ''
  );
  const [selectedPairRole, setSelectedPairRole] = useState<'murid' | 'orang_tua'>(
    'murid'
  );

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('demo123');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [inviteCode, setInviteCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const filteredStudentCreds = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return unifiedStudentCreds;
    return unifiedStudentCreds.filter(
      (c) =>
        c.studentName.toLowerCase().includes(q) ||
        c.nid.toLowerCase().includes(q) ||
        c.program.toLowerCase().includes(q) ||
        c.studentUsername.toLowerCase().includes(q) ||
        c.parentUsername.toLowerCase().includes(q)
    );
  }, [unifiedStudentCreds, studentSearch]);

  const activeStudentCred = useMemo(
    () =>
      unifiedStudentCreds.find((c) => c.studentId === selectedStudentId) ||
      unifiedStudentCreds[0] ||
      null,
    [unifiedStudentCreds, selectedStudentId]
  );

  const applyStudentPair = (
    cred: UnifiedStudentCredential,
    role: 'murid' | 'orang_tua'
  ) => {
    setSelectedStudentId(cred.studentId);
    setSelectedPairRole(role);
    if (role === 'murid') {
      setUsername(cred.studentUsername);
      setPassword(cred.studentPassword);
    } else {
      setUsername(cred.parentUsername);
      setPassword(cred.parentPassword);
    }
    setLocalError(null);
  };

  const handleSelectQuickMode = (mode: QuickRoleMode) => {
    setQuickMode(mode);
    setLocalError(null);
    if (mode === 'admin') {
      setUsername('admin');
      setPassword('demo123');
    } else if (mode === 'pengajar') {
      setUsername('pengajar');
      setPassword('demo123');
    } else if (activeStudentCred) {
      applyStudentPair(activeStudentCred, selectedPairRole);
    }
  };

  const handleDemoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!username.trim() || !password.trim()) {
      setLocalError('Masukkan username dan password.');
      return;
    }
    try {
      await onDemoLogin(username.trim(), password);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Username atau password demo salah.'
      );
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onClaimInviteCode || !inviteCode.trim()) return;
    setClaimError(null);
    setClaiming(true);
    try {
      await onClaimInviteCode(inviteCode.trim());
    } catch (err) {
      setClaimError(
        err instanceof Error
          ? err.message
          : 'Kode aktivasi tidak valid atau sudah digunakan.'
      );
    } finally {
      setClaiming(false);
    }
  };

  const activeError = localError || errorMessage;

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center px-3 sm:px-4 py-3 sm:py-6 transition-colors">
      <div className="login-landscape-card relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-7 shadow-sm">
        {/* Top Bar Inside Card: Menu Kembali + Daftar + Theme Toggle */}
        <div className="col-span-full flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {onBackToPublic && (
              <button
                type="button"
                onClick={onBackToPublic}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Kembali ke Profil</span>
              </button>
            )}
            {onGoToRegister && (
              <button
                type="button"
                onClick={onGoToRegister}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-[#0F4C81] dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100/70 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>Daftar Siswa</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="ml-auto w-8 h-8 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors shrink-0"
            aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            title={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-[#0F4C81]" />
            )}
          </button>
        </div>

        {/* Centered Bimbel Logo */}
        <div className="login-landscape-brand flex flex-col items-center text-center mb-5">
          <div className="p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl mb-3">
            <BintangCendekiaLogo size="lg" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight text-balance">
            Rapot Bintang Cendikia
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed max-w-sm">
            Portal Evaluasi Kesamaptaan Jasmani &amp; Seleksi Kedinasan
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>Admin</span>
            <span aria-hidden="true">·</span>
            <span>Pengajar</span>
            <span aria-hidden="true">·</span>
            <span>Murid &amp; Orang Tua</span>
          </div>
        </div>

        {pendingAccount && pendingAccount.status === 'disabled' ? (
          <div className="space-y-4">
            <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-semibold text-sm mb-1">
                <UserX className="w-4 h-4 shrink-0" />
                <span>Akun Dinonaktifkan</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Akun <strong>{userEmail || pendingAccount.displayName}</strong>{' '}
                saat ini dinonaktifkan oleh Admin Bintang Cendekia. Hubungi
                Admin untuk mengaktifkan kembali akses dasbor.
              </p>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors"
              >
                Keluar dan gunakan akun lain
              </button>
            )}
          </div>
        ) : pendingAccount && pendingAccount.status === 'pending' ? (
          <div className="space-y-5">
            <div className="p-4 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl">
              <div className="flex items-center gap-2 text-[#0F4C81] dark:text-sky-300 font-semibold text-sm mb-1">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>Aktivasi Hak Akses Peran</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Akun <strong>{userEmail}</strong> telah terautentikasi. Masukkan
                Kode Undangan Peran dari Admin Bintang Cendekia untuk membuka
                dasbor Pengajar, Murid, atau Orang Tua.
              </p>
            </div>

            <form onSubmit={handleClaim} className="space-y-4">
              <div>
                <label
                  htmlFor="invite-code"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Kode Aktivasi Peran (dari Admin)
                </label>
                <input
                  id="invite-code"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Contoh: MURID-A1B2C3"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  required
                />
              </div>

              {claimError && (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                  {claimError}
                </p>
              )}

              <button
                type="submit"
                disabled={claiming}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
              >
                <span>
                  {claiming ? 'Memverifikasi...' : 'Aktifkan Akses Dashboard'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                Keluar dan gunakan akun lain
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            {activeError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                {activeError}
              </div>
            )}

            {/* Simple 3-Option Demo Role Switcher (Murid & Ortu Unified) */}
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Pilih Akun Demo (Klik untuk isi otomatis)
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'admin', label: 'Admin' },
                    { id: 'pengajar', label: 'Pengajar' },
                    { id: 'murid_ortu', label: 'Murid & Ortu' },
                  ] as const
                ).map((item) => {
                  const selected = quickMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectQuickMode(item.id)}
                      className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Unified Student & Parent Picker: Click Nama Murid -> Show Murid + Ortu Username & Password */}
            {quickMode === 'murid_ortu' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
                    <span>Tekan Nama Murid untuk Lihat Akun</span>
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {filteredStudentCreds.length} siswa
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Cari nama murid atau NID..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  />
                </div>

                <div className="max-h-32 overflow-y-auto custom-scrollbar space-y-1 pr-0.5">
                  {filteredStudentCreds.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-3">
                      Nama murid tidak ditemukan.
                    </p>
                  ) : (
                    filteredStudentCreds.map((cred) => {
                      const isPicked = cred.studentId === activeStudentCred?.studentId;
                      const bothOff = !cred.studentEnabled && !cred.parentEnabled;
                      return (
                        <button
                          key={cred.studentId}
                          type="button"
                          onClick={() => applyStudentPair(cred, selectedPairRole)}
                          className={`w-full px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                            isPicked
                              ? 'bg-[#0F4C81] border-[#0F4C81] text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="text-xs font-semibold truncate flex items-center gap-1.5">
                            <span className="truncate">{cred.studentName}</span>
                            {bothOff && (
                              <span className="px-1 py-0.5 text-[9px] font-bold rounded bg-rose-600 text-white shrink-0">
                                Nonaktif
                              </span>
                            )}
                          </span>
                          <span
                            className={`text-[10px] font-mono shrink-0 ${
                              isPicked
                                ? 'text-sky-100'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {cred.program} · {cred.nid}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                {activeStudentCred && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => applyStudentPair(activeStudentCred, 'murid')}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        !activeStudentCred.studentEnabled
                          ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 opacity-80'
                          : selectedPairRole === 'murid' &&
                            username === activeStudentCred.studentUsername
                          ? 'bg-sky-50 dark:bg-sky-950/60 border-[#0F4C81] dark:border-sky-500'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-[#0F4C81]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[11px] font-bold text-[#0F4C81] dark:text-sky-400 uppercase tracking-wide">
                          Akun Murid
                        </span>
                        {!activeStudentCred.studentEnabled ? (
                          <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                            Nonaktif
                          </span>
                        ) : (
                          selectedPairRole === 'murid' &&
                          username === activeStudentCred.studentUsername && (
                            <Check className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
                          )
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                        User:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {activeStudentCred.studentUsername}
                        </strong>
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                        Pass:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {activeStudentCred.studentPassword}
                        </strong>
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyStudentPair(activeStudentCred, 'orang_tua')}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        !activeStudentCred.parentEnabled
                          ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 opacity-80'
                          : selectedPairRole === 'orang_tua' &&
                            username === activeStudentCred.parentUsername
                          ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-700 dark:border-teal-500'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-teal-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[11px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wide">
                          Akun Orang Tua
                        </span>
                        {!activeStudentCred.parentEnabled ? (
                          <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                            Nonaktif
                          </span>
                        ) : (
                          selectedPairRole === 'orang_tua' &&
                          username === activeStudentCred.parentUsername && (
                            <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          )
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                        User:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {activeStudentCred.parentUsername}
                        </strong>
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                        Pass:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {activeStudentCred.parentPassword}
                        </strong>
                      </p>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Username & Password Form */}
            <form onSubmit={handleDemoSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin / pengajar / username murid atau ortu"
                    autoComplete="username"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Password
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    autoComplete="current-password"
                    className="w-full pl-10 pr-28 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-pressed={showPassword}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600 rounded-md transition-colors whitespace-nowrap shrink-0"
                    aria-label={
                      showPassword
                        ? 'Sembunyikan password'
                        : 'Tampilkan password'
                    }
                  >
                    {showPassword ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Sembunyikan</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Tampilkan</span>
                      </>
                    )}
                  </button>
                </div>
                {quickMode !== 'murid_ortu' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    Password demo Admin/Pengajar:{' '}
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                      demo123
                    </span>
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
              >
                <span>Masuk dengan Akun Demo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Divider */}
            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
              <span className="shrink mx-3 text-xs text-slate-400 whitespace-nowrap">
                atau sinkronisasi penuh Workspace
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
            </div>

            {/* Official Google Sign-In Button for Live Sheets/Drive/Calendar/Docs */}
            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={isLoading}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-state"></div>
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isLoading ? 'Menghubungkan Akun...' : 'Sign in with Google'}
                </span>
              </div>
            </button>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>Enkripsi AES-256-GCM &amp; Verifikasi SHA-256 Aktif</span>
            </div>
          </div>
        )}
      </div>

      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 text-center">
        Lembaga Bimbingan Belajar Bintang Cendekia · TNI, POLRI &amp; Sekolah
        Kedinasan
      </p>
    </div>
  );
};
