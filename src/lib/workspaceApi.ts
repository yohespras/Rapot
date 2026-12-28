import {
  Assessment,
  AttendanceRecord,
  Student,
  StudentPayment,
  StudentRegistration,
  StudentSensitivePii,
  WorkspaceCalendarEvent,
  WorkspaceSpreadsheet,
} from '../types';

export class WorkspaceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

async function parseGoogleErrorDetail(res: Response): Promise<{
  message: string;
  reasons: string[];
}> {
  const raw = await res.text();
  try {
    const parsed = JSON.parse(raw) as {
      error?: {
        message?: string;
        status?: string;
        errors?: Array<{ reason?: string; message?: string }>;
        details?: Array<{ reason?: string }>;
      };
    };
    const reasons: string[] = [];
    if (parsed.error?.status) reasons.push(parsed.error.status);
    parsed.error?.errors?.forEach((e) => {
      if (e.reason) reasons.push(e.reason);
    });
    parsed.error?.details?.forEach((d) => {
      if (d.reason) reasons.push(d.reason);
    });
    return {
      message: parsed.error?.message || raw,
      reasons,
    };
  } catch {
    return { message: raw, reasons: [] };
  }
}

function buildGoogleAuthErrorMessage(
  status: number,
  detail: { message: string; reasons: string[] }
): string {
  const msg = detail.message || '';
  const reasons = detail.reasons || [];

  if (
    reasons.includes('SERVICE_DISABLED') ||
    reasons.includes('accessNotConfigured') ||
    /has not been used in project|is disabled/i.test(msg)
  ) {
    return `Google Sheets / Drive API belum diaktifkan di Google Cloud Console untuk project ini (${msg}). Aktifkan Google Sheets API & Google Drive API lalu klik "Hubungkan Google Workspace" ulang.`;
  }
  if (
    reasons.includes('insufficientPermissions') ||
    reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') ||
    /insufficient authentication scopes/i.test(msg)
  ) {
    return 'Izin akses Google Drive & Sheets belum dicentang penuh saat login. Klik "Hubungkan Google Workspace" dan centang seluruh kotak izin Drive & Sheets.';
  }
  if (status === 401) {
    return 'Sesi token Google Workspace sudah kedaluwarsa. Klik "Hubungkan Google Workspace" untuk login ulang.';
  }
  return `Akses Google Workspace ditolak (${status}): ${
    msg || 'Pastikan akun Google yang terhubung memiliki akses ke file Spreadsheet.'
  }`;
}

export function extractSpreadsheetId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  return trimmed.split(/[/?#]/)[0].trim();
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string | null,
  init?: RequestInit
): Promise<T> {
  if (!accessToken) {
    throw new WorkspaceAuthError(
      'Sesi akses Google Workspace belum aktif. Silakan klik "Hubungkan Google Workspace" untuk memperoleh izin akses.'
    );
  }

  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    const detail = await parseGoogleErrorDetail(res);
    throw new WorkspaceAuthError(buildGoogleAuthErrorMessage(res.status, detail));
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Workspace API error (${res.status}): ${errText}`);
  }

  if (res.status === 204) {
    return {} as T;
  }

  return (await res.json()) as T;
}

// --- Google Drive API ---
export async function listDriveSpreadsheets(
  accessToken: string | null
): Promise<WorkspaceSpreadsheet[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
  const data = await workspaceFetch<{ files?: WorkspaceSpreadsheet[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=25`,
    accessToken
  );
  return data.files || [];
}

export async function listDriveReports(
  accessToken: string | null
): Promise<WorkspaceSpreadsheet[]> {
  const q = encodeURIComponent(
    "(mimeType='application/pdf' or mimeType='application/vnd.google-apps.document') and trashed=false and name contains 'Bintang Cendekia'"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
  const data = await workspaceFetch<{ files?: WorkspaceSpreadsheet[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=20`,
    accessToken
  );
  return data.files || [];
}

export async function uploadPdfToDrive(
  accessToken: string | null,
  pdfBlob: Blob,
  fileName: string
): Promise<{ id: string; name: string; webViewLink?: string }> {
  if (!accessToken) {
    throw new WorkspaceAuthError('Token Google Workspace belum aktif.');
  }

  const metadata = {
    name: fileName,
    mimeType: 'application/pdf',
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', pdfBlob, fileName);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (res.status === 401 || res.status === 403) {
    const detail = await parseGoogleErrorDetail(res);
    throw new WorkspaceAuthError(buildGoogleAuthErrorMessage(res.status, detail));
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gagal mengunggah PDF ke Google Drive: ${text}`);
  }

  return (await res.json()) as { id: string; name: string; webViewLink?: string };
}

// --- Google Sheets API ---
export async function getSpreadsheetTabs(
  accessToken: string | null,
  spreadsheetId: string
): Promise<{ title: string; sheetTitles: string[] }> {
  const data = await workspaceFetch<{
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,sheets.properties.title`,
    accessToken
  );

  return {
    title: data.properties?.title || 'Spreadsheet Tanpa Judul',
    sheetTitles:
      data.sheets?.map((s) => s.properties?.title || '').filter(Boolean) || [],
  };
}

export async function readSheetValues(
  accessToken: string | null,
  spreadsheetId: string,
  sheetTitle: string,
  rangeSuffix = 'A1:AA500'
): Promise<string[][]> {
  const encodedRange = encodeURIComponent(`'${sheetTitle}'!${rangeSuffix}`);
  const data = await workspaceFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodedRange}`,
    accessToken
  );
  return data.values || [];
}

export async function createMasterSpreadsheet(
  accessToken: string | null,
  title: string,
  sheetTitle: string,
  rows: (string | number)[][]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetTitle: string }> {
  const created = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: { properties?: { title?: string } }[];
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: sheetTitle } }],
    }),
  });

  const actualTab = created.sheets?.[0]?.properties?.title || sheetTitle;
  await writeSheetValues(accessToken, created.spreadsheetId, actualTab, rows);

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitle: actualTab,
  };
}

export async function writeSheetValues(
  accessToken: string | null,
  spreadsheetId: string,
  sheetTitle: string,
  rows: (string | number)[][]
): Promise<void> {
  const range = encodeURIComponent(`'${sheetTitle}'!A1`);
  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range: `'${sheetTitle}'!A1`,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );
}

export const BACKUP_SHEET_TABS = {
  assessments: 'Data_Nilai',
  students: 'Data_Siswa',
  payments: 'Data_Pembayaran',
  registrations: 'Data_Pendaftaran',
  attendance: 'Data_Absensi',
} as const;

export function buildAssessmentBackupRows(
  assessments: Assessment[]
): (string | number)[][] {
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
    'CABANG',
    'RANKING_CABANG',
    'TWK',
    'TIU',
    'TKP',
    'SKD_TOTAL',
    'KEBUGARAN',
    'KESEHATAN',
    'WAWANCARA',
    'STATUS_KELULUSAN',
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
    a.branchName || 'Sekretariat Pusat',
    a.branchRanking ?? a.ranking,
    a.twk ?? '',
    a.tiu ?? '',
    a.tkp ?? '',
    a.skdTotal ?? '',
    a.kebugaran ?? '',
    a.kesehatan ?? '',
    a.wawancara ?? '',
    a.statusKelulusan || '',
  ]);
  return [header, ...body];
}

export async function ensureSpreadsheetTabs(
  accessToken: string | null,
  spreadsheetId: string,
  requiredTabs: string[]
): Promise<string[]> {
  const meta = await getSpreadsheetTabs(accessToken, spreadsheetId);
  const existingSet = new Set(meta.sheetTitles);
  const missing = requiredTabs.filter((t) => t && !existingSet.has(t));
  if (missing.length > 0) {
    await workspaceFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: missing.map((title) => ({
            addSheet: { properties: { title } },
          })),
        }),
      }
    );
  }
  return [...meta.sheetTitles, ...missing];
}

export async function backupAllWorkspaceDataToSheets(params: {
  accessToken: string | null;
  spreadsheetId: string;
  primarySheetName?: string;
  students: Student[];
  piiMap: Record<string, StudentSensitivePii>;
  assessments: Assessment[];
  payments: StudentPayment[];
  registrations: StudentRegistration[];
  attendanceRecords: AttendanceRecord[];
}): Promise<void> {
  const {
    accessToken,
    spreadsheetId,
    primarySheetName,
    students,
    piiMap,
    assessments,
    payments,
    registrations,
    attendanceRecords,
  } = params;

  const targetTabs: string[] = [
    BACKUP_SHEET_TABS.assessments,
    BACKUP_SHEET_TABS.students,
    BACKUP_SHEET_TABS.payments,
    BACKUP_SHEET_TABS.registrations,
    BACKUP_SHEET_TABS.attendance,
  ];
  if (primarySheetName && !targetTabs.includes(primarySheetName)) {
    targetTabs.unshift(primarySheetName);
  }

  await ensureSpreadsheetTabs(accessToken, spreadsheetId, targetTabs);

  const assessmentRows = buildAssessmentBackupRows(assessments);

  const studentRows: (string | number)[][] = [
    [
      'ID_SISWA',
      'NID',
      'NIS',
      'NAMA_SISWA',
      'GENDER',
      'PROGRAM',
      'GELOMBANG',
      'NAMA_ORANG_TUA',
      'NO_HP_ORANG_TUA',
      'ALAMAT',
      'TARGET_AKADEMI',
      'CABANG',
    ],
    ...students.map((s) => {
      const pii = piiMap[s.id];
      return [
        s.id,
        s.nid || '',
        s.nis,
        s.name,
        s.gender,
        s.program,
        s.batch,
        pii?.parentName || '',
        pii?.parentPhone || '',
        pii?.address || '',
        pii?.targetAcademy || '',
        s.branchName || 'Sekretariat Pusat',
      ];
    }),
  ];

  const paymentRows: (string | number)[][] = [
    [
      'NO_INVOICE',
      'ID_SISWA',
      'NAMA_SISWA',
      'NID',
      'PROGRAM',
      'KATEGORI',
      'JUDUL_TAGIHAN',
      'PERIODE',
      'TOTAL_TAGIHAN',
      'SUDAH_DIBAYAR',
      'SISA_TAGIHAN',
      'STATUS',
      'JATUH_TEMPO',
      'TANGGAL_BAYAR',
      'METODE',
    ],
    ...payments.map((p) => [
      p.invoiceNo,
      p.studentId,
      p.studentName,
      p.nid,
      p.program,
      p.category,
      p.title,
      p.period,
      p.totalAmount,
      p.paidAmount,
      p.remainingAmount,
      p.status,
      p.dueDate,
      p.paidDate || '',
      p.paymentMethod,
    ]),
  ];

  const registrationRows: (string | number)[][] = [
    [
      'ID_PENDAFTARAN',
      'NID',
      'NAMA_LENGKAP',
      'PROGRAM',
      'GENDER',
      'NO_HP',
      'NO_HP_ORANG_TUA',
      'EMAIL',
      'STATUS_SEKOLAH',
      'ASAL_SEKOLAH',
      'SUMBER_INFO_BIMBEL',
      'STATUS_PENDAFTARAN',
      'TANGGAL_DAFTAR',
      'CABANG',
    ],
    ...registrations.map((r) => [
      r.id,
      r.nid || '',
      r.fullName,
      r.program,
      r.gender,
      r.phone,
      r.parentPhone,
      r.email,
      r.schoolStatus,
      r.schoolDetail,
      r.referralSource || '',
      r.status,
      r.registeredAtIso || '',
      r.branchName || 'Sekretariat Pusat',
    ]),
  ];

  const attendanceRows: (string | number)[][] = [
    [
      'ID_ABSEN',
      'TANGGAL',
      'ID_SISWA',
      'NAMA_SISWA',
      'NID',
      'PROGRAM',
      'STATUS',
      'METODE',
      'WAKTU_CHECKIN',
      'PERANGKAT',
      'PETUGAS',
    ],
    ...attendanceRecords.map((r) => [
      r.id,
      r.dateKey,
      r.studentId,
      r.studentName,
      r.nid,
      r.program,
      r.status,
      r.method,
      r.checkedInAtIso,
      r.deviceInfo || '',
      r.verifiedByName || '',
    ]),
  ];

  const writes: Array<Promise<void>> = [
    writeSheetValues(accessToken, spreadsheetId, BACKUP_SHEET_TABS.assessments, assessmentRows),
    writeSheetValues(accessToken, spreadsheetId, BACKUP_SHEET_TABS.students, studentRows),
    writeSheetValues(accessToken, spreadsheetId, BACKUP_SHEET_TABS.payments, paymentRows),
    writeSheetValues(accessToken, spreadsheetId, BACKUP_SHEET_TABS.registrations, registrationRows),
    writeSheetValues(accessToken, spreadsheetId, BACKUP_SHEET_TABS.attendance, attendanceRows),
  ];

  if (primarySheetName && primarySheetName !== BACKUP_SHEET_TABS.assessments) {
    writes.push(
      writeSheetValues(accessToken, spreadsheetId, primarySheetName, assessmentRows)
    );
  }

  await Promise.all(writes);
}

// --- Google Docs API ---
export async function createEvaluationGoogleDoc(
  accessToken: string | null,
  title: string,
  paragraphs: string[]
): Promise<{ documentId: string; documentUrl: string }> {
  const doc = await workspaceFetch<{ documentId: string }>(
    'https://docs.googleapis.com/v1/documents',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    }
  );

  const bodyText = paragraphs.join('\n\n') + '\n';
  await workspaceFetch(
    `https://docs.googleapis.com/v1/documents/${doc.documentId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: bodyText,
            },
          },
        ],
      }),
    }
  );

  return {
    documentId: doc.documentId,
    documentUrl: `https://docs.google.com/document/d/${doc.documentId}/edit`,
  };
}

// --- Google Calendar API ---
export async function listUpcomingCalendarEvents(
  accessToken: string | null
): Promise<WorkspaceCalendarEvent[]> {
  const timeMin = encodeURIComponent(new Date().toISOString());
  const data = await workspaceFetch<{ items?: WorkspaceCalendarEvent[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${timeMin}&maxResults=15&singleEvents=true&orderBy=startTime`,
    accessToken
  );
  return data.items || [];
}

export async function createCalendarEvent(
  accessToken: string | null,
  payload: {
    summary: string;
    description: string;
    location: string;
    startIso: string;
    endIso: string;
  }
): Promise<WorkspaceCalendarEvent> {
  return workspaceFetch<WorkspaceCalendarEvent>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: payload.summary,
        description: payload.description,
        location: payload.location,
        start: { dateTime: payload.startIso },
        end: { dateTime: payload.endIso },
      }),
    }
  );
}

export async function deleteCalendarEvent(
  accessToken: string | null,
  eventId: string
): Promise<void> {
  await workspaceFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
      eventId
    )}`,
    accessToken,
    { method: 'DELETE' }
  );
}
