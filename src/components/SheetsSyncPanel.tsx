import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  UploadCloud,
  DownloadCloud,
  PlusCircle,
  FolderOpen,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import {
  Assessment,
  AttendanceRecord,
  ConfirmDialogState,
  Student,
  StudentPayment,
  StudentRegistration,
  StudentSensitivePii,
  SyncConfig,
  WorkspaceSpreadsheet,
} from '../types';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import {
  BACKUP_SHEET_TABS,
  backupAllWorkspaceDataToSheets,
  buildAssessmentBackupRows,
  createMasterSpreadsheet,
  extractSpreadsheetId,
  getSpreadsheetTabs,
  listDriveReports,
  listDriveSpreadsheets,
  readSheetValues,
  WorkspaceAuthError,
} from '../lib/workspaceApi';

interface SheetsSyncPanelProps {
  students: Student[];
  piiMap: Record<string, StudentSensitivePii>;
  assessments: Assessment[];
  payments: StudentPayment[];
  registrations: StudentRegistration[];
  attendanceRecords: AttendanceRecord[];
  syncConfig: SyncConfig | null;
  onSaveSyncConfig: (config: {
    spreadsheetId: string;
    spreadsheetTitle: string;
    sheetName: string;
    autoSyncEnabled: boolean;
    autoBackupMidnight?: boolean;
    lastAutoBackupDate?: string;
    lastSyncedAt: string;
  }) => Promise<void>;
  onPullRowsFromSheet: (rows: string[][]) => Promise<number>;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
  readOnly?: boolean;
  authMode?: 'google' | 'temp';
  workspaceConnected?: boolean;
  onWorkspaceConnected?: () => void;
}

export const SheetsSyncPanel: React.FC<SheetsSyncPanelProps> = ({
  students,
  piiMap,
  assessments,
  payments,
  registrations,
  attendanceRecords,
  syncConfig,
  onSaveSyncConfig,
  onPullRowsFromSheet,
  onRequestConfirm,
  onStatusToast,
  readOnly = false,
  authMode = 'google',
  workspaceConnected = false,
  onWorkspaceConnected,
}) => {
  const [spreadsheets, setSpreadsheets] = useState<WorkspaceSpreadsheet[]>([]);
  const [driveFiles, setDriveFiles] = useState<WorkspaceSpreadsheet[]>([]);
  const [selectedId, setSelectedId] = useState(
    syncConfig?.spreadsheetId || ''
  );
  const [selectedTitle, setSelectedTitle] = useState(
    syncConfig?.spreadsheetTitle || ''
  );
  const [manualSheetInput, setManualSheetInput] = useState('');
  const [sheetTabs, setSheetTabs] = useState<string[]>([]);
  const [selectedTab, setSelectedTab] = useState(syncConfig?.sheetName || '');
  const [autoSync, setAutoSync] = useState(syncConfig?.autoSyncEnabled ?? true);
  const [autoBackupMidnight, setAutoBackupMidnight] = useState(
    syncConfig?.autoBackupMidnight ?? true
  );
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reauthError, setReauthError] = useState<string | null>(null);

  useEffect(() => {
    if (syncConfig) {
      setSelectedId(syncConfig.spreadsheetId);
      setSelectedTitle(syncConfig.spreadsheetTitle);
      setSelectedTab(syncConfig.sheetName);
      setAutoSync(syncConfig.autoSyncEnabled);
      setAutoBackupMidnight(syncConfig.autoBackupMidnight ?? true);
    }
  }, [syncConfig]);

  const loadDriveFiles = async () => {
    setLoadingDrive(true);
    setNeedsReauth(false);
    setReauthError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setNeedsReauth(true);
        return;
      }
      const [sheets, reports] = await Promise.all([
        listDriveSpreadsheets(token),
        listDriveReports(token),
      ]);
      setSpreadsheets(sheets);
      setDriveFiles(reports);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsReauth(true);
        setReauthError(err.message);
        onStatusToast(err.message, 'error');
      } else {
        onStatusToast(
          err instanceof Error
            ? err.message
            : 'Gagal memuat daftar file Google Drive.',
          'error'
        );
      }
    } finally {
      setLoadingDrive(false);
    }
  };

  useEffect(() => {
    void loadDriveFiles();
  }, []);

  const handleSelectSpreadsheet = async (sheetId: string, title: string) => {
    setSelectedId(sheetId);
    setSelectedTitle(title);
    try {
      const token = await getAccessToken();
      const meta = await getSpreadsheetTabs(token, sheetId);
      const resolvedTitle = meta.title || title || 'Master Data Bintang Cendikia';
      setSelectedTitle(resolvedTitle);
      setSheetTabs(meta.sheetTitles);
      const firstTab = meta.sheetTitles[0] || BACKUP_SHEET_TABS.assessments;
      setSelectedTab(firstTab);
      if (!readOnly) {
        await onSaveSyncConfig({
          spreadsheetId: sheetId,
          spreadsheetTitle: resolvedTitle,
          sheetName: firstTab,
          autoSyncEnabled: autoSync,
          autoBackupMidnight,
          lastAutoBackupDate: syncConfig?.lastAutoBackupDate,
          lastSyncedAt: syncConfig?.lastSyncedAt || '',
        });
      }
      onStatusToast(`Spreadsheet "${resolvedTitle}" berhasil ditautkan.`, 'success');
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsReauth(true);
        setReauthError(err.message);
        onStatusToast(err.message, 'error');
      } else {
        onStatusToast(
          err instanceof Error ? err.message : 'Gagal membaca tab spreadsheet.',
          'error'
        );
      }
    }
  };

  const handleLinkManualSpreadsheet = async () => {
    const parsedId = extractSpreadsheetId(manualSheetInput);
    if (!parsedId) {
      onStatusToast(
        'Tempelkan Link Google Spreadsheet atau ID Spreadsheet yang valid.',
        'error'
      );
      return;
    }
    setSyncing(true);
    try {
      await handleSelectSpreadsheet(parsedId, 'Spreadsheet Tertaut');
      setManualSheetInput('');
    } finally {
      setSyncing(false);
    }
  };

  const handlePullFromSheets = async () => {
    if (!selectedId || !selectedTab) {
      onStatusToast('Pilih Spreadsheet dan Tab Sheet terlebih dahulu.', 'error');
      return;
    }
    setSyncing(true);
    try {
      const token = await getAccessToken();
      const rows = await readSheetValues(token, selectedId, selectedTab);
      const count = await onPullRowsFromSheet(rows);
      const nowStr = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
      await onSaveSyncConfig({
        spreadsheetId: selectedId,
        spreadsheetTitle: selectedTitle || 'Master Nilai Bintang Cendekia',
        sheetName: selectedTab,
        autoSyncEnabled: autoSync,
        autoBackupMidnight,
        lastAutoBackupDate: syncConfig?.lastAutoBackupDate,
        lastSyncedAt: nowStr,
      });
      onStatusToast(
        `Berhasil menyinkronkan ${count} baris nilai dari Google Sheets.`,
        'success'
      );
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsReauth(true);
        setReauthError(err.message);
        onStatusToast(err.message, 'error');
      } else {
        onStatusToast(
          err instanceof Error
            ? err.message
            : 'Gagal menarik data dari Google Sheets.',
          'error'
        );
      }
    } finally {
      setSyncing(false);
    }
  };

  const handlePushToSheets = () => {
    if (!selectedId || !selectedTab) {
      onStatusToast('Pilih Spreadsheet dan Tab Sheet tujuan terlebih dahulu.', 'error');
      return;
    }
    onRequestConfirm({
      open: true,
      title: 'Simpan Semua Data ke Google Sheets?',
      description: `Operasi ini akan menyinkronkan seluruh data (Nilai, Siswa, Pembayaran, Pendaftaran, & Absensi) ke spreadsheet "${selectedTitle}".`,
      confirmLabel: 'Simpan Semua Data',
      details: [
        `Spreadsheet: ${selectedTitle}`,
        `Tab Nilai Utama: ${selectedTab}`,
        `Cakupan: ${assessments.length} nilai · ${students.length} siswa · ${payments.length} tagihan · ${registrations.length} pendaftar · ${attendanceRecords.length} absensi`,
      ],
      onConfirm: async () => {
        setSyncing(true);
        try {
          const token = await getAccessToken();
          await backupAllWorkspaceDataToSheets({
            accessToken: token,
            spreadsheetId: selectedId,
            primarySheetName: selectedTab,
            students,
            piiMap,
            assessments,
            payments,
            registrations,
            attendanceRecords,
          });
          const nowStr = new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          });
          await onSaveSyncConfig({
            spreadsheetId: selectedId,
            spreadsheetTitle: selectedTitle,
            sheetName: selectedTab,
            autoSyncEnabled: autoSync,
            autoBackupMidnight,
            lastAutoBackupDate: syncConfig?.lastAutoBackupDate,
            lastSyncedAt: nowStr,
          });
          onStatusToast(
            'Seluruh data berhasil disimpan ke Google Sheets.',
            'success'
          );
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            setNeedsReauth(true);
            setReauthError(err.message);
            onStatusToast(err.message, 'error');
          } else {
            onStatusToast(
              err instanceof Error
                ? err.message
                : 'Gagal menulis ke Google Sheets.',
              'error'
            );
          }
        } finally {
          setSyncing(false);
        }
      },
    });
  };

  const handleCreateMasterSheet = () => {
    onRequestConfirm({
      open: true,
      title: 'Buat Master Google Spreadsheet Baru?',
      description:
        'Aplikasi akan membuat file Google Sheets baru di Google Drive Anda bernama "Rapot Bintang Cendikia - Master Data 2026" berisi seluruh data (Nilai, Siswa, Pembayaran, Pendaftaran, & Absensi).',
      confirmLabel: 'Buat Spreadsheet',
      details: [
        'Tab Otomatis: Data_Nilai, Data_Siswa, Data_Pembayaran, Data_Pendaftaran, Data_Absensi',
        `Total Nilai: ${assessments.length} · Siswa: ${students.length}`,
      ],
      onConfirm: async () => {
        setSyncing(true);
        try {
          const token = await getAccessToken();
          const created = await createMasterSpreadsheet(
            token,
            'Rapot Bintang Cendikia - Master Data 2026',
            BACKUP_SHEET_TABS.assessments,
            buildAssessmentBackupRows(assessments)
          );
          await backupAllWorkspaceDataToSheets({
            accessToken: token,
            spreadsheetId: created.spreadsheetId,
            primarySheetName: created.sheetTitle,
            students,
            piiMap,
            assessments,
            payments,
            registrations,
            attendanceRecords,
          });
          const nowStr = new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          });
          setSelectedId(created.spreadsheetId);
          setSelectedTitle('Rapot Bintang Cendikia - Master Data 2026');
          setSheetTabs([
            BACKUP_SHEET_TABS.assessments,
            BACKUP_SHEET_TABS.students,
            BACKUP_SHEET_TABS.payments,
            BACKUP_SHEET_TABS.registrations,
            BACKUP_SHEET_TABS.attendance,
          ]);
          setSelectedTab(created.sheetTitle);
          await onSaveSyncConfig({
            spreadsheetId: created.spreadsheetId,
            spreadsheetTitle: 'Rapot Bintang Cendikia - Master Data 2026',
            sheetName: created.sheetTitle,
            autoSyncEnabled: autoSync,
            autoBackupMidnight,
            lastAutoBackupDate: syncConfig?.lastAutoBackupDate,
            lastSyncedAt: nowStr,
          });
          await loadDriveFiles();
          onStatusToast(
            'Master Spreadsheet lengkap berhasil dibuat & ditautkan!',
            'success'
          );
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            setNeedsReauth(true);
            setReauthError(err.message);
            onStatusToast(err.message, 'error');
          } else {
            onStatusToast(
              err instanceof Error
                ? err.message
                : 'Gagal membuat Master Spreadsheet.',
              'error'
            );
          }
        } finally {
          setSyncing(false);
        }
      },
    });
  };

  const handleReauth = async () => {
    setReauthError(null);
    try {
      await googleSignIn();
      onWorkspaceConnected?.();
      await loadDriveFiles();
      onStatusToast('Koneksi Google Workspace aktif kembali.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Autentikasi ulang dibatalkan atau gagal.';
      setReauthError(msg);
      onStatusToast(msg, 'error');
    }
  };

  // Real-time auto-polling sync when autoSync & active sheet are configured
  useEffect(() => {
    if (readOnly || !autoSync || !selectedId || !selectedTab || needsReauth) return;
    const timer = setInterval(async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        const rows = await readSheetValues(token, selectedId, selectedTab);
        if (rows.length > 1) {
          await onPullRowsFromSheet(rows);
        }
      } catch {
        // Silent background retry on transient polling errors
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [readOnly, autoSync, selectedId, selectedTab, needsReauth]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Sinkronisasi Real-Time Google Sheets &amp; Drive
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Hubungkan Spreadsheet Bintang Cendekia untuk pembaruan nilai dua arah
            dan kelola arsip Drive.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadDriveFiles}
            disabled={loadingDrive}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`w-4 h-4 ${loadingDrive ? 'animate-spin' : ''}`}
            />
            <span>Muat Ulang Drive</span>
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={handleCreateMasterSheet}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F4C81] text-white text-sm font-medium rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Buat Master Sheet Baru</span>
            </button>
          )}
        </div>
      </div>

      {readOnly && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          Mode Lihat Saja (Admin): Anda dapat melihat konfigurasi tautan spreadsheet dan daftar arsip Drive. Pembuatan sheet, tarik data, dan kirim nilai hanya dilakukan oleh Team IT atau Pengajar.
        </div>
      )}

      {(needsReauth || (authMode === 'temp' && !workspaceConnected)) && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {authMode === 'temp'
                    ? 'Akun Login Username/Password Belum Terhubung ke Google Workspace'
                    : 'Token Akses Google Workspace Perlu Disegarkan'}
                </span>
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                {authMode === 'temp'
                  ? 'Masuk via username & password hanya membuat sesi internal aplikasi dan tidak membawa token Google Drive/Sheets. Klik tombol di samping untuk menghubungkan akun Google Drive/Sheets Anda.'
                  : 'Demi keamanan, token akses Google hanya disimpan di memori sesi. Klik tombol di samping untuk menghubungkan ulang Drive & Sheets.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleReauth}
              className="px-4 py-2 bg-amber-700 text-white text-xs font-semibold rounded-lg hover:bg-amber-800 whitespace-nowrap shrink-0"
            >
              Hubungkan Google Workspace
            </button>
          </div>
          {reauthError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 space-y-1.5">
              <p className="font-semibold">Penyebab Koneksi Google Gagal:</p>
              <p>{reauthError}</p>
              {typeof window !== 'undefined' && (
                <p className="text-[11px] text-rose-700 dark:text-rose-300">
                  Domain aktif saat ini:{' '}
                  <code className="font-mono font-semibold">{window.location.hostname}</code>.{' '}
                  Pastikan domain ini sudah terdaftar di Firebase Console → Authentication → Authorized domains, pop-up browser diizinkan, dan email Gmail pengelola sudah ditambahkan ke Test Users OAuth Consent Screen (jika aplikasi OAuth masih mode Testing).
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Active Sync Configuration */}
        <div className="xl:col-span-2 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Konfigurasi Spreadsheet Tertaut
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoBackupMidnight}
                  disabled={readOnly}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoBackupMidnight(checked);
                    if (selectedId && selectedTab) {
                      void onSaveSyncConfig({
                        spreadsheetId: selectedId,
                        spreadsheetTitle: selectedTitle || 'Master Data Bintang Cendikia',
                        sheetName: selectedTab,
                        autoSyncEnabled: autoSync,
                        autoBackupMidnight: checked,
                        lastAutoBackupDate: syncConfig?.lastAutoBackupDate,
                        lastSyncedAt: syncConfig?.lastSyncedAt || '',
                      });
                    }
                  }}
                  className="rounded border-slate-300 dark:border-slate-600 text-[#0F4C81] focus:ring-[#0F4C81] disabled:opacity-50"
                />
                <span>Simpan Otomatis Semua Data 00:00 (Tanpa Notifikasi)</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSync}
                  disabled={readOnly}
                  onChange={(e) => setAutoSync(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-[#0F4C81] focus:ring-[#0F4C81] disabled:opacity-50"
                />
                <span>Auto-Sync 30 Detik</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Pilih File Spreadsheet dari Google Drive
              </label>
              <select
                value={selectedId}
                disabled={readOnly}
                onChange={(e) => {
                  const found = spreadsheets.find((s) => s.id === e.target.value);
                  if (found) {
                    void handleSelectSpreadsheet(found.id, found.name);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                <option value="">-- Pilih Spreadsheet --</option>
                {selectedId && !spreadsheets.some((s) => s.id === selectedId) && (
                  <option value={selectedId}>
                    {selectedTitle || `Spreadsheet (${selectedId.slice(0, 12)}...)`}
                  </option>
                )}
                {spreadsheets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Pilih Tab Sheet (Dinamis)
              </label>
              <select
                value={selectedTab}
                disabled={readOnly}
                onChange={(e) => setSelectedTab(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                {sheetTabs.length === 0 && selectedTab && (
                  <option value={selectedTab}>{selectedTab}</option>
                )}
                {sheetTabs.length === 0 && !selectedTab && (
                  <option value="">-- Pilih Tab --</option>
                )}
                {sheetTabs.map((tab) => (
                  <option key={tab} value={tab}>
                    {tab}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!readOnly && (
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Atau Tautkan Langsung via Link / ID Google Spreadsheet
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={manualSheetInput}
                  onChange={(e) => setManualSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/... atau ID Spreadsheet"
                  className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={syncing || !manualSheetInput.trim()}
                  onClick={handleLinkManualSpreadsheet}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] disabled:opacity-50 whitespace-nowrap"
                >
                  Tautkan Link / ID
                </button>
              </div>
            </div>
          )}

          {!readOnly && (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handlePullFromSheets}
                disabled={syncing || !selectedId}
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-sm font-medium rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <DownloadCloud className="w-4 h-4" />
                <span>Tarik Data dari Sheets</span>
              </button>
              <button
                type="button"
                onClick={handlePushToSheets}
                disabled={syncing || !selectedId}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <UploadCloud className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                <span>Simpan Semua Data ke Sheets</span>
              </button>
            </div>
          )}

          {syncConfig?.lastSyncedAt && (
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              Sinkronisasi terakhir pada {syncConfig.lastSyncedAt} · File:{' '}
              {syncConfig.spreadsheetTitle} ({syncConfig.sheetName})
            </p>
          )}
        </div>

        {/* Google Drive Archive List */}
        <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center gap-2 mb-4">
            <FolderOpen className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Arsip PDF &amp; Docs di Drive
            </h2>
          </div>

          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto custom-scrollbar max-h-64">
            {driveFiles.map((file) => (
              <div
                key={file.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {file.name}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {file.modifiedTime
                      ? new Date(file.modifiedTime).toLocaleDateString('id-ID')
                      : 'Google Drive'}
                  </p>
                </div>
                {file.webViewLink && (
                  <a
                    href={file.webViewLink}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0F4C81] dark:hover:text-sky-400 shrink-0"
                    title="Buka di Google Drive"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ))}
            {driveFiles.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                Belum ada file arsip Bintang Cendekia di Google Drive Anda.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
