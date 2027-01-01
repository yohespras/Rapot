import React, { useEffect, useState } from 'react';
import {
  Lock,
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
  Sparkles,
  Copy,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { BintangCendekiaLogo } from './BintangCendekiaLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { TempAuthStatus, UserAccount } from '../types';
import {
  fetchTempAuthStatus,
  TempPinChallengeResponse,
} from '../lib/tempAuthApi';
import {
  generateCryptoTempPassword,
  sanitizeUsernameInput,
} from '../lib/studentCredentials';

interface LoginScreenProps {
  onGoogleLogin: () => Promise<void>;
  onTempLogin: (
    username: string,
    password: string,
    portal?: 'teamit' | 'peserta'
  ) => Promise<void>;
  onTempBootstrap: (params: {
    username: string;
    password: string;
    pin: string;
    displayName: string;
    durationHours: number | null;
  }) => Promise<void>;
  pendingPinChallenge?: TempPinChallengeResponse | null;
  onVerifyTempPin?: (challengeToken: string, pin: string) => Promise<void>;
  onCancelPinChallenge?: () => void;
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
  logoUrl?: string;
  participantOnly?: boolean;
  teamItOnly?: boolean;
  allowTeamItBootstrap?: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onGoogleLogin,
  onTempLogin,
  onTempBootstrap,
  pendingPinChallenge = null,
  onVerifyTempPin,
  onCancelPinChallenge,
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
  logoUrl,
  participantOnly = false,
  teamItOnly = false,
  allowTeamItBootstrap = false,
}) => {
  const [authStatus, setAuthStatus] = useState<TempAuthStatus | null>(null);
  const [showBootstrapForm, setShowBootstrapForm] = useState(false);

  // Standard temporary login form state (starts blank, never hardcoded)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  // 2nd-layer 6-digit PIN verification / initial setup state
  const [pinInput, setPinInput] = useState('');
  const [pinConfirmInput, setPinConfirmInput] = useState('');
  const [showPinInput, setShowPinInput] = useState(false);

  // First-run Team IT temporary credential claim form state
  const [bootDisplayName, setBootDisplayName] = useState('Team IT Utama');
  const [bootUsername, setBootUsername] = useState('teamit');
  const [bootPassword, setBootPassword] = useState('');
  const [bootPin, setBootPin] = useState('');
  const [showBootPassword, setShowBootPassword] = useState(false);
  const [bootDurationHours, setBootDurationHours] = useState<number>(0);
  const [copiedBoot, setCopiedBoot] = useState(false);

  // Invite claim state (Google Sign-In pending account)
  const [inviteCode, setInviteCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadStatusWithRetry = async () => {
      try {
        return await fetchTempAuthStatus();
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 450));
        if (!active) return null;
        return await fetchTempAuthStatus();
      }
    };

    loadStatusWithRetry()
      .then((status) => {
        if (!active || !status) return;
        setAuthStatus(status);
        const canBootstrapNow =
          teamItOnly &&
          allowTeamItBootstrap &&
          !participantOnly &&
          status.bootstrapRequired &&
          !status.hasTeamItAccount &&
          !status.envConfigured;
        if (canBootstrapNow) {
          setShowBootstrapForm(true);
        } else {
          setShowBootstrapForm(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        setAuthStatus({
          bootstrapRequired: false,
          envConfigured: false,
          hasTeamItAccount: false,
        });
        setShowBootstrapForm(false);
        setLocalError(
          err instanceof Error
            ? `Layanan login belum merespons (${err.message}). Pastikan API server aktif.`
            : 'Layanan login belum merespons. Pastikan API server aktif.'
        );
      });
    return () => {
      active = false;
    };
  }, [allowTeamItBootstrap, participantOnly, teamItOnly]);

  const canShowTeamItBootstrap = Boolean(
    teamItOnly &&
      allowTeamItBootstrap &&
      !participantOnly &&
      authStatus?.bootstrapRequired &&
      !authStatus?.hasTeamItAccount &&
      !authStatus?.envConfigured
  );

  const handleTempLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoNotice(null);
    const cleanUser = sanitizeUsernameInput(username);
    const cleanPass = password.trim();
    if (!cleanUser || !cleanPass) {
      setLocalError('Masukkan username dan password.');
      return;
    }

    if (canShowTeamItBootstrap) {
      setBootUsername(cleanUser);
      setBootPassword(cleanPass);
      setShowBootstrapForm(true);
      if (cleanPass.length < 6) {
        setLocalError('Password minimal 6 karakter untuk mengaktifkan akun pertama Team IT.');
      } else {
        setInfoNotice(
          'Belum ada akun Team IT di server ini. Periksa data di bawah lalu klik "Aktifkan & Masuk Team IT" (1x saja).'
        );
      }
      return;
    }

    setSubmitting(true);
    try {
      const portal: 'teamit' | 'peserta' =
        teamItOnly && !participantOnly ? 'teamit' : 'peserta';
      await onTempLogin(cleanUser, cleanPass, portal);
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Username atau password salah.'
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
    const cleanPin = bootPin.replace(/\D/g, '').slice(0, 6);
    if (cleanUser.length < 3) {
      setLocalError(
        'Username minimal 3 karakter (hanya huruf kecil dan angka, tanpa simbol).'
      );
      return;
    }
    if (cleanPass.length < 6) {
      setLocalError('Password minimal 6 karakter.');
      return;
    }
    if (!/^\d{6}$/.test(cleanPin)) {
      setLocalError('PIN keamanan ke-2 wajib terdiri dari tepat 6 angka.');
      return;
    }
    setSubmitting(true);
    try {
      await onTempBootstrap({
        username: cleanUser,
        password: cleanPass,
        pin: cleanPin,
        displayName: bootDisplayName.trim() || 'Team IT Utama',
        durationHours: bootDurationHours === 0 ? null : bootDurationHours,
      });
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Gagal membuat akun pertama.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinChallengeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPinChallenge || !onVerifyTempPin) return;
    setLocalError(null);
    const cleanPin = pinInput.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(cleanPin)) {
      setLocalError('PIN keamanan wajib terdiri dari tepat 6 angka.');
      return;
    }
    if (pendingPinChallenge.requiresPinSetup) {
      const cleanConfirm = pinConfirmInput.replace(/\D/g, '').slice(0, 6);
      if (cleanPin !== cleanConfirm) {
        setLocalError('Konfirmasi PIN 6 angka tidak cocok.');
        return;
      }
    }
    setSubmitting(true);
    try {
      await onVerifyTempPin(pendingPinChallenge.challengeToken, cleanPin);
      setPinInput('');
      setPinConfirmInput('');
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Verifikasi PIN 6 angka gagal.'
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
    const cleanUser = sanitizeUsernameInput(bootUsername);
    const cleanPass = bootPassword.trim();
    const cleanPin = bootPin.replace(/\D/g, '').slice(0, 6);
    const text = `Akun Team IT\nUsername: ${cleanUser}\nPassword: ${cleanPass}\nPIN 6 Angka: ${
      cleanPin || '-'
    }\n\nEnvironment Variables Vercel (agar permanen saat restart):\nTEMP_TEAMIT_USERNAME=${cleanUser}\nTEMP_TEAMIT_PASSCODE=${cleanPass}\nTEMP_TEAMIT_PIN=${cleanPin}`;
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
            {!participantOnly && !teamItOnly && onGoToRegister && (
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

          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-8 h-8 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors shrink-0"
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
        </div>

        {/* Centered Bimbel Logo */}
        <div className="login-landscape-brand flex flex-col items-center text-center mb-5">
          <div className="p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl mb-3">
            <BintangCendekiaLogo size="lg" logoUrl={logoUrl} />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight text-balance">
            Rapot Bintang Cendikia
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed max-w-sm">
            Portal Evaluasi Kesamaptaan Jasmani &amp; Seleksi Kedinasan
          </p>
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
            {teamItOnly && !participantOnly && (
              <div className="rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 px-3 py-2 text-center space-y-0.5">
                <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-[#0F4C81] dark:text-sky-300">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>Login Khusus Team IT</span>
                </div>
                {authStatus && (authStatus.hasTeamItAccount || authStatus.envConfigured) ? (
                  <p className="text-[11px] text-teal-700 dark:text-teal-300">
                    Akun Team IT sudah terdaftar (1x). Silakan masuk dengan username, password &amp; PIN 6 angka.
                  </p>
                ) : canShowTeamItBootstrap ? (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Belum ada akun Team IT di server ini. Aktifkan 1x saja di bawah ini.
                  </p>
                ) : null}
              </div>
            )}

            {infoNotice && (
              <div className="p-3 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-lg text-xs text-[#0F4C81] dark:text-sky-300 leading-relaxed">
                {infoNotice}
              </div>
            )}

            {activeError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                {activeError}
              </div>
            )}

            {pendingPinChallenge ? (
              <form
                onSubmit={handlePinChallengeSubmit}
                className="space-y-3.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 p-4"
              >
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#0F4C81] dark:text-sky-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {pendingPinChallenge.requiresPinSetup
                        ? 'Pengaman Ke-2: Buat PIN 6 Angka'
                        : 'Verifikasi Pengaman Ke-2 (PIN 6 Angka)'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    Akun <strong>@{pendingPinChallenge.userPreview.username}</strong> (
                    {pendingPinChallenge.userPreview.displayName}).{' '}
                    {pendingPinChallenge.requiresPinSetup
                      ? 'Akun ini belum memiliki PIN keamanan. Tetapkan PIN 6 angka pribadi untuk login berikutnya.'
                      : 'Masukkan PIN 6 angka Anda untuk melanjutkan masuk ke dasbor.'}
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="login-pin-code"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {pendingPinChallenge.requiresPinSetup
                        ? 'Buat PIN 6 Angka'
                        : 'PIN Keamanan (6 Angka)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPinInput((p) => !p)}
                      className="text-[11px] font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
                    >
                      {showPinInput ? 'Sembunyikan' : 'Tampilkan'}
                    </button>
                  </div>
                  <input
                    id="login-pin-code"
                    type={showPinInput ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) =>
                      setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="••••••"
                    autoComplete="one-time-code"
                    autoFocus
                    className="w-full px-3.5 py-2.5 text-center text-lg tracking-[0.45em] font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    required
                  />
                </div>

                {pendingPinChallenge.requiresPinSetup && (
                  <div>
                    <label
                      htmlFor="login-pin-confirm"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Ulangi PIN 6 Angka
                    </label>
                    <input
                      id="login-pin-confirm"
                      type={showPinInput ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      value={pinConfirmInput}
                      onChange={(e) =>
                        setPinConfirmInput(
                          e.target.value.replace(/\D/g, '').slice(0, 6)
                        )
                      }
                      placeholder="••••••"
                      autoComplete="off"
                      className="w-full px-3.5 py-2.5 text-center text-lg tracking-[0.45em] font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                      required
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || pinInput.length !== 6}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F4C81] text-white text-sm font-semibold rounded-lg hover:bg-[#0c3d68] transition-colors disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Memverifikasi PIN...'
                      : pendingPinChallenge.requiresPinSetup
                      ? 'Simpan PIN & Masuk'
                      : 'Verifikasi PIN & Masuk'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPinInput('');
                    setPinConfirmInput('');
                    setLocalError(null);
                    onCancelPinChallenge?.();
                  }}
                  className="w-full text-center text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Kembali / Ganti Akun
                </button>
              </form>
            ) : canShowTeamItBootstrap && showBootstrapForm ? (
              <form
                onSubmit={handleBootstrapSubmit}
                className="space-y-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 p-3.5 sm:p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#0F4C81] dark:text-sky-300 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Buat Akun Pertama (Team IT)</span>
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Tetapkan username &amp; password pengelola pertama untuk
                      mengakses sistem dan menerbitkan akun staf/murid.
                    </p>
                  </div>
                </div>

                {authStatus?.isServerlessStorage && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                    <strong>Penting (Hosting Serverless / Vercel):</strong> Penyimpanan lokal sementara akan ter-reset saat server restart. Simpan{' '}
                    <code className="font-mono">TEMP_TEAMIT_USERNAME</code>,{' '}
                    <code className="font-mono">TEMP_TEAMIT_PASSCODE</code>, dan{' '}
                    <code className="font-mono">TEMP_TEAMIT_PIN</code> di Environment Variables Vercel agar akun Team IT tersimpan permanen.
                  </div>
                )}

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
                      Username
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
                      value={0}
                      onChange={() => setBootDurationHours(0)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    >
                      <option value={0}>Tanpa Batas (Aktif Selamanya)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label
                      htmlFor="boot-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password (Min. 6 karakter)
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
                      placeholder="Buat password..."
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

                <div>
                  <label
                    htmlFor="boot-pin"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    PIN Pengaman Ke-2 (Wajib 6 Angka)
                  </label>
                  <input
                    id="boot-pin"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    value={bootPin}
                    onChange={(e) =>
                      setBootPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="Contoh: 123456"
                    autoComplete="off"
                    className="w-full px-3 py-2 text-sm font-mono tracking-[0.35em] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                    required
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    PIN 6 angka diminta sebagai pengaman kedua setelah password, dan akun Team IT hanya dibuat 1x.
                  </p>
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
                    setInfoNotice(null);
                  }}
                  className="w-full text-center text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 pt-1"
                >
                  Sudah punya akun? Masuk di sini
                </button>
              </form>
            ) : (
              <form onSubmit={handleTempLoginSubmit} className="space-y-3">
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
                      placeholder={
                        teamItOnly
                          ? 'Username Team IT'
                          : 'Masukkan username'
                      }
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
                      placeholder="Masukkan password"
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
                      : teamItOnly
                      ? 'Masuk Team IT'
                      : 'Masuk'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {canShowTeamItBootstrap && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowBootstrapForm(true);
                        setLocalError(null);
                        setInfoNotice(null);
                      }}
                      className="w-full text-center text-xs font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline pt-1"
                    >
                      Aktivasi akun pertama Team IT (1x saja)
                    </button>
                  )}
              </form>
            )}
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
