import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  UploadCloud,
  DownloadCloud,
  PlusCircle,
  FolderOpen,
  ExternalLink,
} from 'lucide-react';
import {
  Assessment,
  ConfirmDialogState,
  Student,
  SyncConfig,
  WorkspaceSpreadsheet,
} from '../types';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import {
  createMasterSpreadsheet,
  getSpreadsheetTabs,
  listDriveReports,
  listDriveSpreadsheets,
  readSheetValues,
  writeSheetValues,
  WorkspaceAuthError,
} from '../lib/workspaceApi';

interface SheetsSyncPanelProps {
  students: Student[];
  assessments: Assessment[];
  syncConfig: SyncConfig | null;
  onSaveSyncConfig: (config: {
    spreadsheetId: string;
    spreadsheetTitle: string;
    sheetName: string;
    autoSyncEnabled: boolean;
    lastSyncedAt: string;
  }) => Promise<void>;
  onPullRowsFromSheet: (rows: string[][]) => Promise<number>;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onStatusToast: (msg: string, tone?: 'success' | 'error') => void;
  readOnly?: boolean;
}

export const SheetsSyncPanel: React.FC<SheetsSyncPanelProps> = ({
  students,
  assessments,
  syncConfig,
  onSaveSyncConfig,
  onPullRowsFromSheet,
  onRequestConfirm,
  onStatusToast,
  readOnly = false,
}) => {
  const [spreadsheets, setSpreadsheets] = useState<WorkspaceSpreadsheet[]>([]);
  const [driveFiles, setDriveFiles] = useState<WorkspaceSpreadsheet[]>([]);
  const [selectedId, setSelectedId] = useState(
    syncConfig?.spreadsheetId || ''
  );
  const [selectedTitle, setSelectedTitle] = useState(
    syncConfig?.spreadsheetTitle || ''
  );
  const [sheetTabs, setSheetTabs] = useState<string[]>([]);
  const [selectedTab, setSelectedTab] = useState(syncConfig?.sheetName || '');
  const [autoSync, setAutoSync] = useState(syncConfig?.autoSyncEnabled ?? true);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);

  useEffect(() => {
    if (syncConfig) {
      setSelectedId(syncConfig.spreadsheetId);
      setSelectedTitle(syncConfig.spreadsheetTitle);
      setSelectedTab(syncConfig.sheetName);
      setAutoSync(syncConfig.autoSyncEnabled);
    }
  }, [syncConfig]);

  const buildMasterRows = (): (string | number)[][] => {
    const header = [
      'ID_ASSESSMENT',
      'ID_SISWA',
      'NAMA_SISWA',
      'GENDER',
      'PERIODE',
      'LABEL_PERIODE',
      'KATEGORI',
      'RANKING',
      'LARI',
      'PULL_UP_CHINNING',
      'PUSH_UP',
      'SIT_UP',
      'SHUTTLE_RUN',
      'BATERAI_A',
      'BATERAI_B',
      'TOTAL_NILAI',
      'CATATAN_PEMBINA',
    ];
    const body = assessments.map((a) => [
      a.id,
      a.studentId,
      a.studentName,
      a.gender,
      a.period,
      a.periodLabel,
      a.category,
      a.ranking,
      a.lari ?? '',
      a.pullUpOrChinning ?? '',
      a.pushUp ?? '',
      a.sitUp ?? '',
      a.shuttleRun ?? '',
      a.bateraiA ?? '',
      a.bateraiB ?? '',
      a.totalNilai,
      a.teacherNotes || '',
    ]);
    return [header, ...body];
  };

  const loadDriveFiles = async () => {
    setLoadingDrive(true);
    setNeedsReauth(false);
    try {
      const token = await getAccessToken();
      const [sheets, reports] = await Promise.all([
        listDriveSpreadsheets(token),
        listDriveReports(token),
      ]);
      setSpreadsheets(sheets);
      setDriveFiles(reports);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsReauth(true);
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
      setSheetTabs(meta.sheetTitles);
      setSelectedTab(meta.sheetTitles[0] || '');
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsReauth(true);
      } else {
        onStatusToast(
          err instanceof Error ? err.message : 'Gagal membaca tab spreadsheet.',
          'error'
        );
      }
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
        lastSyncedAt: nowStr,
      });
      onStatusToast(
        `Berhasil menyinkronkan ${count} baris nilai dari Google Sheets.`,
        'success'
      );
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setNeedsReauth(true);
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
      title: 'Perbarui Data Nilai di Google Sheets?',
      description: `Operasi ini akan menulis ${assessments.length} baris data nilai siswa terbaru ke tab "${selectedTab}" pada spreadsheet "${selectedTitle}".`,
      confirmLabel: 'Sinkronkan ke Sheets',
      details: [
        `Spreadsheet: ${selectedTitle}`,
        `Tab Target: ${selectedTab}`,
        `Jumlah Data: ${assessments.length} penilaian (${students.length} siswa)`,
      ],
      onConfirm: async () => {
        setSyncing(true);
        try {
          const token = await getAccessToken();
          await writeSheetValues(token, selectedId, selectedTab, buildMasterRows());
          const nowStr = new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          });
          await onSaveSyncConfig({
            spreadsheetId: selectedId,
            spreadsheetTitle: selectedTitle,
            sheetName: selectedTab,
            autoSyncEnabled: autoSync,
            lastSyncedAt: nowStr,
          });
          onStatusToast(
            'Data nilai berhasil dikirim ke Google Sheets.',
            'success'
          );
        } catch (err) {
          onStatusToast(
            err instanceof Error
              ? err.message
              : 'Gagal menulis ke Google Sheets.',
            'error'
          );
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
        'Aplikasi akan membuat file Google Sheets baru di Google Drive Anda bernama "Rapot Bintang Cendikia - Master Nilai 2026" dan mengisinya dengan data nilai terkini.',
      confirmLabel: 'Buat Spreadsheet',
      details: [
        'Tab Awal: Data_Nilai_2026',
        `Total Baris: ${assessments.length + 1} baris (termasuk header)`,
      ],
      onConfirm: async () => {
        setSyncing(true);
        try {
          const token = await getAccessToken();
          const created = await createMasterSpreadsheet(
            token,
            'Rapot Bintang Cendikia - Master Nilai 2026',
            'Data_Nilai_2026',
            buildMasterRows()
          );
          const nowStr = new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          });
          setSelectedId(created.spreadsheetId);
          setSelectedTitle('Rapot Bintang Cendikia - Master Nilai 2026');
          setSheetTabs([created.sheetTitle]);
          setSelectedTab(created.sheetTitle);
          await onSaveSyncConfig({
            spreadsheetId: created.spreadsheetId,
            spreadsheetTitle: 'Rapot Bintang Cendikia - Master Nilai 2026',
            sheetName: created.sheetTitle,
            autoSyncEnabled: autoSync,
            lastSyncedAt: nowStr,
          });
          await loadDriveFiles();
          onStatusToast(
            'Master Spreadsheet baru berhasil dibuat & ditautkan!',
            'success'
          );
        } catch (err) {
          onStatusToast(
            err instanceof Error
              ? err.message
              : 'Gagal membuat Master Spreadsheet.',
            'error'
          );
        } finally {
          setSyncing(false);
        }
      },
    });
  };

  const handleReauth = async () => {
    try {
      await googleSignIn();
      await loadDriveFiles();
      onStatusToast('Koneksi Google Workspace aktif kembali.', 'success');
    } catch {
      onStatusToast('Autentikasi ulang dibatalkan atau gagal.', 'error');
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
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Sinkronisasi Real-Time Google Sheets &amp; Drive
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Hubungkan Spreadsheet Bintang Cendekia untuk pembaruan nilai dua arah
            dan kelola arsip Drive.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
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

      {needsReauth && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Token Akses Google Workspace Perlu Disegarkan
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
              Demi keamanan, token akses Google hanya disimpan di memori sesi.
              Klik tombol di samping untuk menghubungkan ulang Drive &amp; Sheets.
            </p>
          </div>
          <button
            type="button"
            onClick={handleReauth}
            className="px-4 py-2 bg-amber-700 text-white text-xs font-semibold rounded-lg hover:bg-amber-800 whitespace-nowrap shrink-0"
          >
            Hubungkan Ulang Google Workspace
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Active Sync Configuration */}
        <div className="xl:col-span-2 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Konfigurasi Spreadsheet Tertaut
              </h2>
            </div>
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
                <span>Kirim Nilai ke Sheets</span>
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
