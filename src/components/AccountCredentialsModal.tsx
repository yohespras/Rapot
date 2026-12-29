import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react';
import { sanitizeUsernameInput } from '../lib/studentCredentials';

interface AccountCredentialsModalProps {
  open: boolean;
  currentUsername: string;
  displayName: string;
  roleLabel?: string;
  onClose: () => void;
  onKeepCurrent: () => void;
  onSave: (payload: {
    currentPassword: string;
    newUsername: string;
    newPassword: string;
  }) => Promise<void>;
}

export const AccountCredentialsModal: React.FC<AccountCredentialsModalProps> = ({
  open,
  currentUsername,
  displayName,
  roleLabel,
  onClose,
  onKeepCurrent,
  onSave,
}) => {
  const cleanCurrent = sanitizeUsernameInput(currentUsername);
  const [newUsername, setNewUsername] = useState(cleanCurrent);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNewUsername(sanitizeUsernameInput(currentUsername));
      setNewPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setErrorMsg(null);
    }
  }, [open, currentUsername]);

  if (!open) return null;

  const usernameChanged =
    sanitizeUsernameInput(newUsername) !== sanitizeUsernameInput(currentUsername);
  const passwordChanged = newPassword.length > 0;
  const hasAnyChange = usernameChanged || passwordChanged;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!hasAnyChange) {
      onKeepCurrent();
      return;
    }

    const cleanNextUser = sanitizeUsernameInput(newUsername);
    if (cleanNextUser.length < 3) {
      setErrorMsg(
        'Username minimal 3 karakter dan hanya boleh huruf kecil serta angka tanpa simbol.'
      );
      return;
    }
    if (passwordChanged) {
      if (newPassword.trim().length < 6 || newPassword.trim().length > 128) {
        setErrorMsg('Password baru minimal 6 karakter.');
        return;
      }
      if (/[^a-zA-Z0-9]/.test(newPassword.trim())) {
        setErrorMsg(
          'Password hanya boleh menggunakan huruf dan angka tanpa simbol atau spasi.'
        );
        return;
      }
      if (newPassword.trim() !== confirmPassword.trim()) {
        setErrorMsg('Konfirmasi password baru tidak cocok.');
        return;
      }
    }
    if (!currentPassword.trim()) {
      setErrorMsg(
        'Masukkan password saat ini untuk mengonfirmasi perubahan akun.'
      );
      return;
    }

    setSaving(true);
    try {
      await onSave({
        currentPassword: currentPassword.trim(),
        newUsername: cleanNextUser,
        newPassword: passwordChanged ? newPassword.trim() : '',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memperbarui username atau password.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/70 flex items-center justify-center p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
              <span>Atur Username &amp; Password</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {displayName}
              {roleLabel ? ` · ${roleLabel}` : ''}. Anda dapat tetap memakai akun saat ini atau menggantinya dengan huruf &amp; angka tanpa simbol.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg shrink-0"
            aria-label="Tutup pengaturan akun"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Username Aktif Saat Ini
            </p>
            <p className="text-sm font-bold font-mono text-slate-900 dark:text-slate-100 truncate">
              {cleanCurrent || '-'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            Tanpa simbol
          </span>
        </div>

        {errorMsg && (
          <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label
              htmlFor="self-cred-username"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Username (huruf kecil &amp; angka, tanpa simbol)
            </label>
            <input
              id="self-cred-username"
              type="text"
              value={newUsername}
              onChange={(e) =>
                setNewUsername(sanitizeUsernameInput(e.target.value))
              }
              placeholder={cleanCurrent || 'contoh001'}
              autoComplete="username"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
            />
          </div>

          <div>
            <label
              htmlFor="self-cred-new-password"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Password Baru (kosongkan jika tetap)
            </label>
            <div className="relative">
              <input
                id="self-cred-new-password"
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) =>
                  setNewPassword(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))
                }
                placeholder="Minimal 6 huruf/angka tanpa simbol"
                autoComplete="new-password"
                className="w-full pl-3 pr-10 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label={
                  showNew ? 'Sembunyikan password baru' : 'Tampilkan password baru'
                }
              >
                {showNew ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {passwordChanged && (
            <div>
              <label
                htmlFor="self-cred-confirm-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Konfirmasi Password Baru
              </label>
              <input
                id="self-cred-confirm-password"
                type={showNew ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) =>
                  setConfirmPassword(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))
                }
                placeholder="Ulangi password baru"
                autoComplete="new-password"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              />
            </div>
          )}

          {hasAnyChange && (
            <div>
              <label
                htmlFor="self-cred-current-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Password Saat Ini (wajib untuk verifikasi)
              </label>
              <div className="relative">
                <input
                  id="self-cred-current-password"
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Masukkan password Anda saat ini"
                  autoComplete="current-password"
                  className="w-full pl-3 pr-10 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label={
                    showCurrent
                      ? 'Sembunyikan password saat ini'
                      : 'Tampilkan password saat ini'
                  }
                >
                  {showCurrent ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onKeepCurrent}
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60"
          >
            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Tetap Pakai Saat Ini</span>
          </button>
          <button
            type="submit"
            disabled={saving || !hasAnyChange}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] disabled:opacity-50"
          >
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
