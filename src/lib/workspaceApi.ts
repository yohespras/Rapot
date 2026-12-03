import { WorkspaceCalendarEvent, WorkspaceSpreadsheet } from '../types';

export class WorkspaceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string | null,
  init?: RequestInit
): Promise<T> {
  if (!accessToken) {
    throw new WorkspaceAuthError(
      'Sesi akses Google Workspace belum aktif. Silakan klik "Hubungkan Ulang Google Workspace" untuk memperoleh izin akses.'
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
    throw new WorkspaceAuthError(
      'Token Google Workspace kedaluwarsa atau izin tidak mencukupi. Silakan masuk ulang dengan akun Google Anda.'
    );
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
    throw new WorkspaceAuthError('Token Google Drive kedaluwarsa. Silakan autentikasi ulang.');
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
  rangeSuffix = 'A1:U300'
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
