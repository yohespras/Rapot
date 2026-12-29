import type {
  Assessment,
  AttendanceRecord,
  AttendanceSession,
  FinanceAccessLevel,
  PaymentMethod,
  SiteConfigData,
  Student,
  StudentPayment,
  StudentRegistration,
  StudentSensitivePii,
  SyncConfig,
  TempAuthStatus,
  TemporaryAccount,
  TemporaryAccountCredentialExport,
  UserRole,
} from '../types';

export interface TempSessionUser {
  uid: string;
  username: string;
  displayName: string;
  role: UserRole;
  financeAccess: FinanceAccessLevel;
  linkedStudentIds: string[];
  branchId?: string;
  branchName?: string;
  canEditBiodata?: boolean;
  canEditGrades?: boolean;
  hasPin?: boolean;
  status: 'active';
  expiresAt: string | null;
}

export interface TempPinChallengeResponse {
  requiresPin: true;
  requiresPinSetup: boolean;
  challengeToken: string;
  userPreview: {
    uid: string;
    username: string;
    displayName: string;
    role: UserRole;
  };
}

export type TempLoginResponse =
  | { token: string; user: TempSessionUser; requiresPin?: false }
  | TempPinChallengeResponse;

export interface WorkspaceBootstrapData {
  students: Student[];
  piiMap: Record<string, StudentSensitivePii>;
  assessments: Assessment[];
  payments: StudentPayment[];
  registrations: StudentRegistration[];
  attendanceSession: AttendanceSession | null;
  attendanceRecords: AttendanceRecord[];
  siteConfig: SiteConfigData | null;
  syncConfig: SyncConfig | null;
}

async function apiJson<T>(
  url: string,
  options: RequestInit = {},
  bearerToken?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (bearerToken) {
    headers.set('Authorization', `Bearer ${bearerToken}`);
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }
  if (!res.ok) {
    const message =
      typeof parsed.error === 'string'
        ? parsed.error
        : `Permintaan gagal (HTTP ${res.status})`;
    throw new Error(message);
  }
  return parsed as unknown as T;
}

export async function fetchTempAuthStatus(): Promise<TempAuthStatus> {
  return apiJson<TempAuthStatus>('/api/temp-auth/status');
}

export async function bootstrapTempTeamIt(params: {
  username: string;
  password: string;
  pin: string;
  displayName: string;
  durationHours: number | null;
}): Promise<{ token: string; user: TempSessionUser }> {
  return apiJson<{ token: string; user: TempSessionUser }>(
    '/api/temp-auth/bootstrap',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function loginWithTempAccount(
  username: string,
  password: string,
  portal?: 'teamit' | 'peserta'
): Promise<TempLoginResponse> {
  return apiJson<TempLoginResponse>('/api/temp-auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password, ...(portal ? { portal } : {}) }),
  });
}

export async function verifyTempPin(
  challengeToken: string,
  pin: string
): Promise<{ token: string; user: TempSessionUser }> {
  return apiJson<{ token: string; user: TempSessionUser }>(
    '/api/temp-auth/verify-pin',
    {
      method: 'POST',
      body: JSON.stringify({ challengeToken, pin }),
    }
  );
}

export async function updateOwnTempPin(
  bearerToken: string,
  payload: {
    currentPassword?: string;
    currentPin?: string;
    newPin: string;
  }
): Promise<{ ok: boolean }> {
  return apiJson<{ ok: boolean }>(
    '/api/temp-auth/pin',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    bearerToken
  );
}

export async function updateOwnTempCredentials(
  bearerToken: string,
  payload: {
    currentPassword?: string;
    newUsername?: string;
    newPassword?: string;
    keepCurrent?: boolean;
  }
): Promise<{
  ok: boolean;
  unchanged: boolean;
  token: string;
  user: TempSessionUser;
}> {
  return apiJson<{
    ok: boolean;
    unchanged: boolean;
    token: string;
    user: TempSessionUser;
  }>(
    '/api/temp-auth/credentials',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    bearerToken
  );
}

export async function fetchTempSessionMe(
  bearerToken: string
): Promise<{ user: TempSessionUser }> {
  return apiJson<{ user: TempSessionUser }>(
    '/api/temp-auth/me',
    { method: 'GET' },
    bearerToken
  );
}

export async function fetchTempAccounts(
  bearerToken: string
): Promise<TemporaryAccount[]> {
  const data = await apiJson<{ accounts: TemporaryAccount[] }>(
    '/api/temp-accounts',
    { method: 'GET' },
    bearerToken
  );
  return data.accounts || [];
}

export async function fetchTempAccountsExport(
  bearerToken: string,
  branchId?: string
): Promise<TemporaryAccountCredentialExport[]> {
  const qs =
    branchId && branchId !== 'ALL'
      ? `?branchId=${encodeURIComponent(branchId)}`
      : '';
  const data = await apiJson<{ accounts: TemporaryAccountCredentialExport[] }>(
    `/api/temp-accounts/export${qs}`,
    { method: 'GET' },
    bearerToken
  );
  return data.accounts || [];
}

export async function createTempAccount(
  bearerToken: string,
  payload: {
    username: string;
    password: string;
    displayName: string;
    role: UserRole;
    financeAccess?: FinanceAccessLevel;
    linkedStudentIds?: string[];
    branchId?: string;
    branchName?: string;
    canEditBiodata?: boolean;
    canEditGrades?: boolean;
    pin?: string;
    durationHours?: number | null;
  }
): Promise<TemporaryAccount> {
  const data = await apiJson<{ account: TemporaryAccount }>(
    '/api/temp-accounts',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    bearerToken
  );
  return data.account;
}

export async function createTempStudentPair(
  bearerToken: string,
  payload: {
    studentId: string;
    studentName: string;
    studentUsername: string;
    studentPassword: string;
    parentUsername: string;
    parentPassword: string;
    financeAccess?: FinanceAccessLevel;
    branchId?: string;
    branchName?: string;
    durationHours?: number | null;
  }
): Promise<{
  studentAccount: TemporaryAccount;
  parentAccount: TemporaryAccount;
}> {
  return apiJson<{
    studentAccount: TemporaryAccount;
    parentAccount: TemporaryAccount;
  }>(
    '/api/temp-accounts/student-pair',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    bearerToken
  );
}

export async function generateAllStudentAccounts(
  bearerToken: string
): Promise<{
  ok: boolean;
  createdCount: number;
  normalizedCount: number;
  skippedCount: number;
  totalStudents: number;
}> {
  return apiJson<{
    ok: boolean;
    createdCount: number;
    normalizedCount: number;
    skippedCount: number;
    totalStudents: number;
  }>(
    '/api/temp-accounts/generate-all-students',
    {
      method: 'POST',
    },
    bearerToken
  );
}

export async function updateTempAccount(
  bearerToken: string,
  id: string,
  patch: {
    displayName?: string;
    role?: UserRole;
    financeAccess?: FinanceAccessLevel;
    linkedStudentIds?: string[];
    branchId?: string;
    branchName?: string;
    canEditBiodata?: boolean;
    canEditGrades?: boolean;
    status?: 'active' | 'disabled';
    durationHours?: number | null;
    password?: string;
    pin?: string;
  }
): Promise<TemporaryAccount> {
  const data = await apiJson<{ account: TemporaryAccount }>(
    `/api/temp-accounts/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
    bearerToken
  );
  return data.account;
}

export async function deleteTempAccount(
  bearerToken: string,
  id: string
): Promise<void> {
  await apiJson<{ ok: boolean }>(
    `/api/temp-accounts/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    bearerToken
  );
}

export async function fetchPublicSiteConfig(): Promise<SiteConfigData | null> {
  const data = await apiJson<{ siteConfig: SiteConfigData | null }>(
    '/api/public/site-config'
  );
  return data.siteConfig;
}

export async function submitPublicRegistration(
  payload: Omit<StudentRegistration, 'createdAt' | 'updatedAt'>
): Promise<StudentRegistration> {
  const data = await apiJson<{ registration: StudentRegistration }>(
    '/api/public/registrations',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return data.registration;
}

export async function fetchWorkspaceBootstrap(
  bearerToken: string
): Promise<WorkspaceBootstrapData> {
  return apiJson<WorkspaceBootstrapData>(
    '/api/workspace/bootstrap',
    { method: 'GET' },
    bearerToken
  );
}

export async function saveWorkspaceAssessment(
  bearerToken: string,
  assessment: Assessment
): Promise<Assessment> {
  const data = await apiJson<{ assessment: Assessment }>(
    `/api/workspace/assessments/${encodeURIComponent(assessment.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(assessment),
    },
    bearerToken
  );
  return data.assessment;
}

export async function batchWorkspaceAssessments(
  bearerToken: string,
  items: Assessment[]
): Promise<number> {
  const data = await apiJson<{ count: number }>(
    '/api/workspace/assessments/batch',
    {
      method: 'POST',
      body: JSON.stringify({ items }),
    },
    bearerToken
  );
  return data.count;
}

export async function saveWorkspaceTeacherNote(
  bearerToken: string,
  assessmentId: string,
  teacherNotes: string
): Promise<Assessment> {
  const data = await apiJson<{ assessment: Assessment }>(
    `/api/workspace/assessments/${encodeURIComponent(assessmentId)}/notes`,
    {
      method: 'PATCH',
      body: JSON.stringify({ teacherNotes }),
    },
    bearerToken
  );
  return data.assessment;
}

export async function deleteWorkspaceAssessment(
  bearerToken: string,
  assessmentId: string
): Promise<void> {
  await apiJson<{ ok: boolean }>(
    `/api/workspace/assessments/${encodeURIComponent(assessmentId)}`,
    { method: 'DELETE' },
    bearerToken
  );
}

export async function updateWorkspaceStudentNid(
  bearerToken: string,
  studentId: string,
  nid: string
): Promise<Student> {
  const data = await apiJson<{ student: Student }>(
    `/api/workspace/students/${encodeURIComponent(studentId)}/nid`,
    {
      method: 'PUT',
      body: JSON.stringify({ nid }),
    },
    bearerToken
  );
  return data.student;
}

export async function updateWorkspaceStudentBiodata(
  bearerToken: string,
  studentId: string,
  payload: {
    name: string;
    nis: string;
    nid: string;
    gender: Student['gender'];
    program: Student['program'];
    batch: string;
    branchId: string;
    branchName: string;
    pii: StudentSensitivePii;
    registration?: import('../types').StudentBiodataRegistrationPayload;
  }
): Promise<{
  student: Student;
  pii: StudentSensitivePii;
  updatedAssessments: Assessment[];
  updatedPayments: StudentPayment[];
  updatedRegistration?: StudentRegistration | null;
}> {
  return apiJson<{
    student: Student;
    pii: StudentSensitivePii;
    updatedAssessments: Assessment[];
    updatedPayments: StudentPayment[];
    updatedRegistration?: StudentRegistration | null;
  }>(
    `/api/workspace/students/${encodeURIComponent(studentId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    bearerToken
  );
}

export async function toggleWorkspaceStudentSelfEdit(
  bearerToken: string,
  studentId: string,
  canSelfEditBiodata: boolean
): Promise<Student> {
  const data = await apiJson<{ student: Student }>(
    `/api/workspace/students/${encodeURIComponent(studentId)}/self-edit`,
    {
      method: 'PATCH',
      body: JSON.stringify({ canSelfEditBiodata }),
    },
    bearerToken
  );
  return data.student;
}

export async function importWorkspaceNovember2026(
  bearerToken: string
): Promise<{
  ok: boolean;
  addedStudents: number;
  addedAssessments: number;
  addedRegistrations: number;
}> {
  return apiJson<{
    ok: boolean;
    addedStudents: number;
    addedAssessments: number;
    addedRegistrations: number;
  }>(
    '/api/workspace/import-november-2026',
    {
      method: 'POST',
    },
    bearerToken
  );
}

export async function saveWorkspacePayment(
  bearerToken: string,
  payment: StudentPayment
): Promise<StudentPayment> {
  const data = await apiJson<{ payment: StudentPayment }>(
    `/api/workspace/payments/${encodeURIComponent(payment.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payment),
    },
    bearerToken
  );
  return data.payment;
}

export async function recordWorkspaceInstallment(
  bearerToken: string,
  paymentId: string,
  payload: {
    amount: number;
    paidDate: string;
    paymentMethod: PaymentMethod;
    installmentLog: string;
  }
): Promise<StudentPayment> {
  const data = await apiJson<{ payment: StudentPayment }>(
    `/api/workspace/payments/${encodeURIComponent(paymentId)}/installment`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    bearerToken
  );
  return data.payment;
}

export async function deleteWorkspacePayment(
  bearerToken: string,
  paymentId: string
): Promise<void> {
  await apiJson<{ ok: boolean }>(
    `/api/workspace/payments/${encodeURIComponent(paymentId)}`,
    { method: 'DELETE' },
    bearerToken
  );
}

export async function saveWorkspaceSiteConfig(
  bearerToken: string,
  siteConfig: SiteConfigData
): Promise<SiteConfigData> {
  const data = await apiJson<{ siteConfig: SiteConfigData }>(
    '/api/workspace/site-config',
    {
      method: 'PUT',
      body: JSON.stringify(siteConfig),
    },
    bearerToken
  );
  return data.siteConfig;
}

export async function saveWorkspaceSyncConfig(
  bearerToken: string,
  syncConfig: {
    spreadsheetId: string;
    spreadsheetTitle: string;
    sheetName: string;
    autoSyncEnabled: boolean;
    autoBackupMidnight?: boolean;
    lastAutoBackupDate?: string;
    lastSyncedAt: string;
  }
): Promise<SyncConfig> {
  const data = await apiJson<{ syncConfig: SyncConfig }>(
    '/api/workspace/sync-config',
    {
      method: 'PUT',
      body: JSON.stringify(syncConfig),
    },
    bearerToken
  );
  return data.syncConfig;
}

export async function updateWorkspaceRegistration(
  bearerToken: string,
  id: string,
  updates: Partial<Omit<StudentRegistration, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<{
  registration: StudentRegistration;
  updatedStudent?: Student | null;
  updatedPii?: StudentSensitivePii | null;
  updatedAssessments?: Assessment[];
  updatedPayments?: StudentPayment[];
}> {
  return apiJson<{
    registration: StudentRegistration;
    updatedStudent?: Student | null;
    updatedPii?: StudentSensitivePii | null;
    updatedAssessments?: Assessment[];
    updatedPayments?: StudentPayment[];
  }>(
    `/api/workspace/registrations/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    },
    bearerToken
  );
}

export async function deleteWorkspaceRegistration(
  bearerToken: string,
  id: string
): Promise<void> {
  await apiJson<{ ok: boolean }>(
    `/api/workspace/registrations/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    bearerToken
  );
}

export async function promoteWorkspaceRegistration(
  bearerToken: string,
  regId: string,
  student: Student,
  pii: StudentSensitivePii
): Promise<{
  student: Student;
  pii: StudentSensitivePii;
  registration: StudentRegistration;
}> {
  return apiJson<{
    student: Student;
    pii: StudentSensitivePii;
    registration: StudentRegistration;
  }>(
    `/api/workspace/registrations/${encodeURIComponent(regId)}/promote`,
    {
      method: 'POST',
      body: JSON.stringify({ student, pii }),
    },
    bearerToken
  );
}

export async function saveWorkspaceAttendanceSession(
  bearerToken: string,
  session: AttendanceSession
): Promise<AttendanceSession> {
  const data = await apiJson<{ session: AttendanceSession }>(
    '/api/workspace/attendance/session',
    {
      method: 'PUT',
      body: JSON.stringify(session),
    },
    bearerToken
  );
  return data.session;
}

export async function checkInWorkspaceAttendance(
  bearerToken: string,
  record: AttendanceRecord
): Promise<AttendanceRecord> {
  const data = await apiJson<{ record: AttendanceRecord }>(
    '/api/workspace/attendance/check-in',
    {
      method: 'POST',
      body: JSON.stringify(record),
    },
    bearerToken
  );
  return data.record;
}

export async function manualMarkWorkspaceAttendance(
  bearerToken: string,
  record: AttendanceRecord
): Promise<AttendanceRecord> {
  const data = await apiJson<{ record: AttendanceRecord }>(
    '/api/workspace/attendance/manual',
    {
      method: 'PUT',
      body: JSON.stringify(record),
    },
    bearerToken
  );
  return data.record;
}

export async function resetWorkspaceLaunchData(
  bearerToken: string
): Promise<{ ok: boolean; session: AttendanceSession }> {
  return apiJson<{ ok: boolean; session: AttendanceSession }>(
    '/api/workspace/reset-launch-data',
    {
      method: 'POST',
    },
    bearerToken
  );
}
