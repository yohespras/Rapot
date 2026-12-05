import React, { useEffect, useState } from 'react';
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
  UserX,
  Clock,
  Sparkles,
  Copy,
  Check,
} from 'lucide-react';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';
import { TempAuthStatus, UserAccount } from '../types';
import { fetchTempAuthStatus } from '../lib/tempAuthApi';
import {
  generateCryptoTempPassword,
  sanitizeUsernameInput,
} from '../lib/studentCredentials';

interface LoginScreenProps {
  onGoogleLogin: () => Promise<void>;
  onTempLogin: (username: string, password: string) => Promise<void>;
  onTempBootstrap: (params: {
    username: string;
    password: string;
    displayName: string;
    durationHours: number | null;
  }) => Promise<void>;
  isLoading: boolean;
  errorMessage: string | null;
  pendingAccount?: UserAccount | null;
  userEmail?: string | null;
  onClaimInviteCode?: (code: string) => Promise<void>;
  onLogout?: () => Promise<void>;
  onBackToPublic?: () => void;
  onGoToRegister?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onGoogleLogin,
  onTempLogin,
  onTempBootstrap,
  isLoading,
  errorMessage,
  pendingAccount,
  userEmail,
  onClaimInviteCode,
  onLogout,
  onBackToPublic,
  onGoToRegister,
  isDark,
  onToggleTheme,
}) => {
  const [authStatus, setAuthStatus] = useState<TempAuthStatus | null>(null);
  const [showBootstrapForm, setShowBootstrapForm] = useState(false);

  // Standard temporary login form state (starts blank, never hardcoded)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // First-run Team IT temporary credential claim form state
  const [bootDisplayName, setBootDisplayName] = useState('Team IT Utama');
  const [bootUsername, setBootUsername] = useState('teamit');
  const [bootPassword, setBootPassword] = useState('');
  const [showBootPassword, setShowBootPassword] = useState(false);
  const [bootDurationHours, setBootDurationHours] = useState<number>(24 * 7);
  const [copiedBoot, setCopiedBoot] = useState(false);

  // Invite claim state (Google Sign-In pending account)
  const [inviteCode, setInviteCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchTempAuthStatus()
      .then((status) => {
        if (!active) return;
        setAuthStatus(status);
        setShowBootstrapForm(status.bootstrapRequired);
      })
      .catch((err) => {
        if (!active) return;
        setAuthStatus({ bootstrapRequired: false, envConfigured: false });
        setShowBootstrapForm(false);
        setLocalError(
          err instanceof Error
            ? `Layanan login sementara belum merespons (${err.message}). Pastikan API server aktif atau gunakan Akun Google.`
            : 'Layanan login sementara belum merespons. Pastikan API server aktif.'
        );
      });
    return () => {
      active = false;
    };
  }, []);

  const handleTempLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanUser = sanitizeUsernameInput(username);
    if (!cleanUser || !password.trim()) {
      setLocalError('Masukkan username dan password sementara.');
      return;
    }
    setSubmitting(true);
    try {
      await onTempLogin(cleanUser, password.trim());
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Username atau password sementara salah.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanUser = sanitizeUsernameInput(bootUsername);
    const cleanPass = bootPassword.trim();
    if (cleanUser.length < 3) {
      setLocalError(
        'Username minimal 3 karakter (huruf kecil, angka, titik, -, _).'
      );
      return;
    }
    if (cleanPass.length < 6) {
      setLocalError('Password sementara minimal 6 karakter.');
      return;
    }
    setSubmitting(true);
    try {
      await onTempBootstrap({
        username: cleanUser,
        password: cleanPass,
        displayName: bootDisplayName.trim() || 'Team IT Utama',
        durationHours: bootDurationHours === 0 ? null : bootDurationHours,
      });
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Gagal membuat akun sementara pertama.'
      );
    } finally {
      setSubmitting(false);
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

  const handleGenerateBootPass = () => {
    const generated = generateCryptoTempPassword(10);
    setBootPassword(generated);
    setShowBootPassword(true);
    setCopiedBoot(false);
  };

  const handleCopyBootCreds = async () => {
    const text = `Akun Sementara Team IT\nUsername: ${sanitizeUsernameInput(
      bootUsername
    )}\nPassword: ${bootPassword.trim()}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBoot(true);
      setTimeout(() => setCopiedBoot(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const activeError = localError || errorMessage;
  const busy = isLoading || submitting;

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
            <span>Team IT</span>
            <span aria-hidden="true">·</span>
            <span>Admin</span>
            <span aria-hidden="true">·</span>
            <span>Pengajar</span>
            <span aria-hidden="true">·</span>
            <span>Bendahara</span>
            <span aria-hidden="true">·</span>
            <span>Murid &amp; Ortu</span>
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
                saat ini dinonaktifkan oleh Team IT Bintang Cendekia. Hubungi
                Team IT untuk mengaktifkan kembali akses dasbor.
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
                Kode Undangan Peran dari Team IT Bintang Cendekia untuk membuka
                dasbor Pengajar, Murid, atau Orang Tua.
              </p>
            </div>

            <form onSubmit={handleClaim} className="space-y-4">
              <div>
                <label
                  htmlFor="invite-code"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Kode Aktivasi Peran (dari Team IT)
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
          <div className="space-y-4">
            {activeError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                {activeError}
              </div>
            )}

            {authStatus?.bootstrapRequired && showBootstrapForm ? (
              <form
                onSubmit={handleBootstrapSubmit}
                className="space-y-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 p-3.5 sm:p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#0F4C81] dark:text-sky-300 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Buat Akun Sementara Pertama (Team IT)</span>
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Akun demo telah dihapus. Tetapkan username &amp; password
                      sementara pengelola pertama untuk mengakses sistem dan
                      menerbitkan akun staf/murid.
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="boot-display-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Nama Pengelola
                  </label>
                  <input
                    id="boot-display-name"
                    type="text"
                    value={bootDisplayName}
                    onChange={(e) => setBootDisplayName(e.target.value)}
                    placeholder="Team IT Utama"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="boot-username"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Username Sementara
                    </label>
                    <input
                      id="boot-username"
                      type="text"
                      value={bootUsername}
                      onChange={(e) =>
                        setBootUsername(sanitizeUsernameInput(e.target.value))
                      }
                      placeholder="teamit"
                      autoComplete="username"
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="boot-duration"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Masa Berlaku
                    </label>
                    <select
                      id="boot-duration"
                      value={bootDurationHours}
                      onChange={(e) =>
                        setBootDurationHours(Number(e.target.value))
                      }
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    >
                      <option value={24}>24 Jam</option>
                      <option value={72}>3 Hari</option>
                      <option value={24 * 7}>7 Hari</option>
                      <option value={24 * 30}>30 Hari</option>
                      <option value={0}>Tanpa Batas</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label
                      htmlFor="boot-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password Sementara (Min. 6 karakter)
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateBootPass}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Acak Kuat</span>
                      </button>
                      {bootPassword.trim().length >= 6 && (
                        <button
                          type="button"
                          onClick={handleCopyBootCreds}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                        >
                          {copiedBoot ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Disalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Salin</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="boot-password"
                      type={showBootPassword ? 'text' : 'password'}
                      value={bootPassword}
                      onChange={(e) => setBootPassword(e.target.value)}
                      placeholder="Buat password sementara..."
                      autoComplete="new-password"
                      className="w-full pl-9 pr-24 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowBootPassword((p) => !p)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 rounded-md"
                    >
                      {showBootPassword ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Tutup</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Menyimpan & Masuk...'
                      : 'Aktifkan & Masuk Team IT'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowBootstrapForm(false);
                    setLocalError(null);
                  }}
                  className="w-full text-center text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 pt-1"
                >
                  Sudah punya akun sementara? Masuk di sini
                </button>
              </form>
            ) : (
              <form onSubmit={handleTempLoginSubmit} className="space-y-3">
                <div className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5">
                  <div className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      Masuk menggunakan <strong>Username &amp; Password Sementara</strong>{' '}
                      yang diterbitkan oleh Team IT (berlaku untuk Team IT, Admin,
                      Pengajar, Bendahara, Murid, &amp; Orang Tua).
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Username Sementara
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan username dari Team IT"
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
                    Password Sementara
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password sementara"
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
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Memverifikasi Akun...'
                      : 'Masuk Akun Sementara'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {authStatus?.bootstrapRequired && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowBootstrapForm(true);
                      setLocalError(null);
                    }}
                    className="w-full text-center text-xs font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline pt-1"
                  >
                    Belum ada Team IT sementara? Buat akun pertama di sini
                  </button>
                )}
              </form>
            )}

            {/* Divider */}
            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
              <span className="shrink mx-3 text-xs text-slate-400 whitespace-nowrap">
                atau masuk dengan Akun Google
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
            </div>

            {/* Official Google Sign-In Button for Live Sheets/Drive/Calendar/Docs */}
            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={busy}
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
              <span>Verifikasi Server Scrypt &amp; Enkripsi AES-256-GCM Aktif</span>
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
