import 'dotenv/config';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  createHash,
  createHmac,
  createVerify,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import {
  SEED_ASSESSMENTS,
  SEED_PAYMENTS,
  SEED_STUDENTS,
} from '../src/data/seedData.ts';
import type {
  Assessment,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  FinanceAccessLevel,
  PaymentMethod,
  PaymentStatus,
  SiteConfigData,
  Student,
  StudentPayment,
  StudentRegistration,
  StudentSensitivePii,
  SyncConfig,
  TemporaryAccount,
  UserRole,
} from '../src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOOTSTRAP_ADMIN_EMAIL = 'bintangcendikia19@gmail.com';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(raw) as FirebaseAppletConfig;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

const FIREBASE_CONFIG = loadFirebaseAppletConfig();

function openDatabase(): DatabaseSync {
  const isServerless = Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const preferredDir = isServerless
    ? path.join('/tmp', 'bintang_cendekia_data')
    : path.resolve(process.cwd(), '.data');

  const candidateDirs = [preferredDir, path.join('/tmp', 'bintang_cendekia_data')];
  for (const dir of candidateDirs) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const db = new DatabaseSync(path.join(dir, 'bintang_cendekia.db'));
      return db;
    } catch {
      // Try next writable directory
    }
  }
  return new DatabaseSync(':memory:');
}

const sqlite = openDatabase();
sqlite.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS temp_accounts (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL,
    finance_access TEXT NOT NULL,
    linked_student_ids TEXT NOT NULL,
    status TEXT NOT NULL,
    expires_at TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );
  CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL,
    pii_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS assessments (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS registrations (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS attendance_session (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS attendance_records (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS app_kv (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
  );
`);

function resolveSessionSecret(): string {
  const fromEnv = (process.env.TEMP_SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  const existingRow = sqlite
    .prepare('SELECT value_json FROM app_kv WHERE key = ?')
    .get('session_secret') as { value_json: string } | undefined;
  if (existingRow?.value_json) {
    try {
      const parsed = JSON.parse(existingRow.value_json);
      if (typeof parsed === 'string' && parsed.length >= 32) {
        return parsed;
      }
    } catch {
      // Regenerate below if corrupted
    }
  }
  const generated = randomBytes(32).toString('hex');
  sqlite
    .prepare('INSERT OR REPLACE INTO app_kv (key, value_json) VALUES (?, ?)')
    .run('session_secret', JSON.stringify(generated));
  return generated;
}

const SESSION_SECRET = resolveSessionSecret();

function seedWorkspaceTablesIfEmpty(): void {
  const countRow = sqlite
    .prepare('SELECT COUNT(*) as cnt FROM students')
    .get() as { cnt: number };
  if (countRow.cnt === 0) {
    const insertStu = sqlite.prepare(
      'INSERT INTO students (id, data_json, pii_json) VALUES (?, ?, ?)'
    );
    for (const s of SEED_STUDENTS) {
      const stu: Student = {
        id: s.id,
        name: s.name,
        nis: s.nis,
        nid: s.nid,
        registrationOrder: s.registrationOrder,
        registeredAtIso: s.registeredAtIso,
        branchId: s.branchId,
        branchName: s.branchName,
        gender: s.gender,
        program: s.program,
        batch: s.batch,
        authorizedUids: ['system'],
        createdBy: 'system',
      };
      const pii: StudentSensitivePii = {
        parentName: s.parentName,
        parentPhone: s.parentPhone,
        address: 'Indonesia',
        targetAcademy: s.targetAcademy,
      };
      insertStu.run(s.id, JSON.stringify(stu), JSON.stringify(pii));
    }
  } else {
    // Idempotent backfill for pre-existing seeded students missing branchId/branchName
    const seedStudentById = new Map(SEED_STUDENTS.map((s) => [s.id, s]));
    const existingRows = sqlite
      .prepare('SELECT id, data_json FROM students')
      .all() as { id: string; data_json: string }[];
    const updateStuStmt = sqlite.prepare('UPDATE students SET data_json = ? WHERE id = ?');
    for (const row of existingRows) {
      const stu = JSON.parse(row.data_json) as Student;
      if (!stu.branchId) {
        const seedMatch = seedStudentById.get(stu.id);
        const nextStu: Student = {
          ...stu,
          branchId: seedMatch?.branchId || 'pusat',
          branchName: seedMatch?.branchName || 'Sekretariat Pusat',
        };
        updateStuStmt.run(JSON.stringify(nextStu), row.id);
      }
    }
  }

  const assRow = sqlite
    .prepare('SELECT COUNT(*) as cnt FROM assessments')
    .get() as { cnt: number };
  if (assRow.cnt === 0) {
    const insertAss = sqlite.prepare(
      'INSERT INTO assessments (id, data_json) VALUES (?, ?)'
    );
    for (const a of SEED_ASSESSMENTS) {
      const ass: Assessment = {
        ...a,
        authorizedUids: ['system'],
        createdBy: 'system',
        updatedBy: 'system',
      };
      insertAss.run(a.id, JSON.stringify(ass));
    }
  } else {
    // Idempotent backfill for pre-existing assessments missing branchId/branchName or branchRanking
    const stuMetaMap = new Map<
      string,
      { branchId: string; branchName: string; program: string }
    >();
    const stuRowsForAss = sqlite
      .prepare('SELECT id, data_json FROM students')
      .all() as { id: string; data_json: string }[];
    for (const sr of stuRowsForAss) {
      const s = JSON.parse(sr.data_json) as Student;
      stuMetaMap.set(s.id, {
        branchId: s.branchId || 'pusat',
        branchName: s.branchName || 'Sekretariat Pusat',
        program: s.program || 'TNI',
      });
    }
    const existingAssRows = sqlite
      .prepare('SELECT id, data_json FROM assessments')
      .all() as { id: string; data_json: string }[];
    const parsedAss = existingAssRows.map((row) => {
      const a = JSON.parse(row.data_json) as Assessment;
      const stuMeta = stuMetaMap.get(a.studentId);
      return {
        ...a,
        branchId: a.branchId || stuMeta?.branchId || 'pusat',
        branchName: a.branchName || stuMeta?.branchName || 'Sekretariat Pusat',
      };
    });

    const needsRankBackfill = parsedAss.some(
      (a, idx) =>
        !JSON.parse(existingAssRows[idx].data_json).branchId ||
        typeof a.branchRanking !== 'number'
    );

    if (needsRankBackfill) {
      const overallGroups = new Map<string, Assessment[]>();
      const branchGroups = new Map<string, Assessment[]>();
      for (const a of parsedAss) {
        const prog = stuMetaMap.get(a.studentId)?.program;
        const isTniPolri =
          prog === 'TNI' || prog === 'POLRI' || prog === 'TNI/POLRI';
        const gKey =
          a.category !== 'KESAMAPTAAN'
            ? `${a.period}::${a.category}`
            : `${a.period}::KESAMAPTAAN::${isTniPolri ? 'TNI_POLRI' : 'KEDINASAN'}::${a.gender}`;
        const oList = overallGroups.get(gKey);
        if (oList) oList.push(a);
        else overallGroups.set(gKey, [a]);

        const bKey = `${gKey}::BRANCH::${a.branchId || 'pusat'}`;
        const bList = branchGroups.get(bKey);
        if (bList) bList.push(a);
        else branchGroups.set(bKey, [a]);
      }
      const sortItems = (items: Assessment[]) =>
        [...items].sort((x, y) => {
          const diff =
            (y.finalScore ?? y.totalNilai ?? 0) -
            (x.finalScore ?? x.totalNilai ?? 0);
          if (Math.abs(diff) > 1e-6) return diff;
          return x.studentName.localeCompare(y.studentName);
        });
      const oRank = new Map<string, number>();
      const bRank = new Map<string, number>();
      overallGroups.forEach((items) =>
        sortItems(items).forEach((item, idx) => oRank.set(item.id, idx + 1))
      );
      branchGroups.forEach((items) =>
        sortItems(items).forEach((item, idx) => bRank.set(item.id, idx + 1))
      );

      const updateAssStmt = sqlite.prepare(
        'UPDATE assessments SET data_json = ? WHERE id = ?'
      );
      for (const a of parsedAss) {
        const nextAss: Assessment = {
          ...a,
          ranking: oRank.get(a.id) ?? a.ranking ?? 1,
          branchRanking: bRank.get(a.id) ?? a.branchRanking ?? a.ranking ?? 1,
        };
        updateAssStmt.run(JSON.stringify(nextAss), a.id);
      }
    }
  }

  const payRow = sqlite
    .prepare('SELECT COUNT(*) as cnt FROM payments')
    .get() as { cnt: number };
  if (payRow.cnt === 0) {
    const insertPay = sqlite.prepare(
      'INSERT INTO payments (id, data_json) VALUES (?, ?)'
    );
    for (const p of SEED_PAYMENTS) {
      const pay: StudentPayment = {
        ...p,
        authorizedUids: ['system'],
        createdBy: 'system',
        updatedBy: 'system',
      };
      insertPay.run(p.id, JSON.stringify(pay));
    }
  }

  const sessRow = sqlite
    .prepare('SELECT id FROM attendance_session WHERE id = ?')
    .get('main');
  if (!sessRow) {
    const initialSession: AttendanceSession = {
      id: 'main',
      isActive: false,
      sessionTitle: 'Absensi Pembinaan Harian Bintang Cendikia',
      activatedByUid: 'system',
      activatedByName: 'System',
      activatedByRole: 'team_it',
      activatedAtIso: '',
      secretSalt: randomBytes(12).toString('hex'),
      rotationMinutes: 5,
      updatedBy: 'system',
    };
    sqlite
      .prepare('INSERT INTO attendance_session (id, data_json) VALUES (?, ?)')
      .run('main', JSON.stringify(initialSession));
  }

  const regRow = sqlite
    .prepare('SELECT COUNT(*) as cnt FROM registrations')
    .get() as { cnt: number };
  if (regRow.cnt === 0) {
    const sampleRegs: StudentRegistration[] = [
      {
        id: 'reg-sample-2026-01',
        nid: '031-11-2026',
        registrationOrder: 31,
        registeredAtIso: '2026-11-18T08:00:00.000Z',
        branchId: 'pusat',
        branchName: 'Sekretariat Pusat',
        program: 'POLRI',
        gender: 'PUTRA',
        fullName: 'Muhammad Farhan Al-Rasyid',
        birthPlaceDate: 'Pekanbaru, 18 Agustus 2006',
        ethnicity: 'Melayu',
        religion: 'Islam',
        address: 'Jl. Arifin Ahmad No. 42, Kec. Marpoyan Damai, Pekanbaru',
        phone: '081268881102',
        parentPhone: '081371220091',
        email: 'farhan.rasyid@example.id',
        fatherName: 'Hendra Wijaya',
        fatherJob: 'Wiraswasta',
        motherName: 'Rina Marlina',
        motherJob: 'Guru',
        siblingNames: 'Nadia Putri (16 th), Raka Pratama (12 th)',
        schoolStatus: 'LULUS',
        schoolDetail: 'SMAN 8 Pekanbaru · Lulus 2025',
        educationHistory: {
          sd: 'SDN 012 Pekanbaru',
          sdYear: '2018',
          smp: 'SMPN 4 Pekanbaru',
          smpYear: '2021',
          sma: 'SMAN 8 Pekanbaru',
          smaYear: '2024',
          pt: '',
          ptYear: '',
        },
        courses: ['Bimbel Matematika Dasar', 'Latihan Renang 50M'],
        achievements: ['Juara 2 Lari 5K Pelajar Provinsi Riau'],
        photoDataUrl: '',
        customFields: {},
        status: 'DITERIMA',
        adminNotes: 'Berkas lengkap, pas foto sesuai ketentuan.',
        authorizedUids: [],
        createdAt: '2026-11-18T08:00:00.000Z',
      },
      {
        id: 'reg-sample-2026-02',
        nid: '032-11-2026',
        registrationOrder: 32,
        registeredAtIso: '2026-11-25T09:30:00.000Z',
        branchId: 'cabang-panam',
        branchName: 'Cabang Panam (Tampan)',
        program: 'KEDINASAN',
        gender: 'PUTRI',
        fullName: 'Putri Salsabila Ramadhani',
        birthPlaceDate: 'Padang, 04 Oktober 2007',
        ethnicity: 'Minang',
        religion: 'Islam',
        address: 'Jl. Soebrantas KM 11, Kel. Tuah Karya, Pekanbaru',
        phone: '082174009211',
        parentPhone: '081275443310',
        email: 'putri.salsa@example.id',
        fatherName: 'Darmawan Putra',
        fatherJob: 'ASN',
        motherName: 'Yuliana Sari',
        motherJob: 'Ibu Rumah Tangga',
        siblingNames: 'Fajar Ramadhan (21 th)',
        schoolStatus: 'MASIH_SEKOLAH',
        schoolDetail: 'SMAN 1 Pekanbaru · Kelas XII IPA 2',
        educationHistory: {
          sd: 'SDN 005 Pekanbaru',
          sdYear: '2019',
          smp: 'SMPN 1 Pekanbaru',
          smpYear: '2022',
          sma: 'SMAN 1 Pekanbaru',
          smaYear: '2026',
          pt: '',
          ptYear: '',
        },
        courses: ['Tryout SKD BKN'],
        achievements: ['Finalis Olimpiade Sains Nasional Geografi'],
        photoDataUrl: '',
        customFields: {},
        status: 'BARU',
        authorizedUids: [],
        createdAt: '2026-11-25T09:30:00.000Z',
      },
    ];
    const insertReg = sqlite.prepare(
      'INSERT INTO registrations (id, data_json) VALUES (?, ?)'
    );
    for (const r of sampleRegs) {
      insertReg.run(r.id, JSON.stringify(r));
    }
  } else {
    const existingRegRows = sqlite
      .prepare('SELECT id, data_json FROM registrations')
      .all() as { id: string; data_json: string }[];
    const updateRegStmt = sqlite.prepare('UPDATE registrations SET data_json = ? WHERE id = ?');
    for (const row of existingRegRows) {
      const reg = JSON.parse(row.data_json) as StudentRegistration;
      if (!reg.branchId) {
        const isSecondSample = row.id === 'reg-sample-2026-02';
        const nextReg: StudentRegistration = {
          ...reg,
          branchId: isSecondSample ? 'cabang-panam' : 'pusat',
          branchName: isSecondSample ? 'Cabang Panam (Tampan)' : 'Sekretariat Pusat',
        };
        updateRegStmt.run(JSON.stringify(nextReg), row.id);
      }
    }
  }
}

seedWorkspaceTablesIfEmpty();

// --- Crypto & Auth Helpers ---
const VALID_ROLES = new Set<UserRole>([
  'team_it',
  'admin',
  'bendahara',
  'pengajar',
  'murid',
  'orang_tua',
]);
const VALID_FINANCE = new Set<FinanceAccessLevel>(['none', 'view', 'manage']);

function defaultFinanceForRole(role: UserRole): FinanceAccessLevel {
  if (role === 'team_it' || role === 'bendahara') return 'manage';
  if (role === 'admin' || role === 'murid' || role === 'orang_tua') {
    return 'view';
  }
  return 'none';
}

function sanitizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '')
    .slice(0, 40);
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function safeEqualStrings(a: string, b: string): boolean {
  const da = createHash('sha256').update(a).digest();
  const dbHash = createHash('sha256').update(b).digest();
  return timingSafeEqual(da, dbHash);
}

interface SessionActor {
  uid: string;
  username: string;
  displayName: string;
  role: UserRole;
  financeAccess: FinanceAccessLevel;
  linkedStudentIds: string[];
  authType: 'temp' | 'env_teamit' | 'firebase';
  expiresAt: string | null;
}

interface SignedTempPayload {
  uid: string;
  username: string;
  displayName: string;
  role: UserRole;
  financeAccess: FinanceAccessLevel;
  linkedStudentIds: string[];
  kind: 'temp' | 'env_teamit';
  exp: number;
}

function signSessionToken(payload: SignedTempPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `bc1.${body}.${sig}`;
}

function verifySessionToken(token: string): SignedTempPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'bc1') return null;
  const [, body, sig] = parts;
  const expectedSig = createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  const bufSig = Buffer.from(sig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (bufSig.length !== bufExpected.length || !timingSafeEqual(bufSig, bufExpected)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as SignedTempPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface TempAccountRow {
  id: string;
  username: string;
  password_hash: string;
  display_name: string;
  role: UserRole;
  finance_access: FinanceAccessLevel;
  linked_student_ids: string;
  status: 'active' | 'disabled';
  expires_at: string | null;
  created_by: string;
  created_at: string;
  last_login_at: string | null;
}

function toPublicTempAccount(row: TempAccountRow): TemporaryAccount {
  let linked: string[] = [];
  try {
    const parsed = JSON.parse(row.linked_student_ids);
    if (Array.isArray(parsed)) {
      linked = parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    linked = [];
  }
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    financeAccess: row.finance_access,
    linkedStudentIds: linked,
    status: row.status,
    expiresAt: row.expires_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

function isRowExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const t = Date.parse(expiresAt);
  return Number.isFinite(t) && t <= Date.now();
}

function getEnvTeamItCreds(): { username: string; passcode: string } | null {
  const passcode = (process.env.TEMP_TEAMIT_PASSCODE || '').trim();
  if (!passcode) return null;
  const username =
    sanitizeUsername(process.env.TEMP_TEAMIT_USERNAME || 'teamit') || 'teamit';
  return { username, passcode };
}

function hasActiveTeamItAccount(): boolean {
  const rows = sqlite
    .prepare(
      "SELECT id, expires_at FROM temp_accounts WHERE role = 'team_it' AND status = 'active'"
    )
    .all() as { id: string; expires_at: string | null }[];
  return rows.some((r) => !isRowExpired(r.expires_at));
}

// --- Firebase ID Token Verification (Google Public Certs, No Admin SDK / No IAM) ---
let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedGoogleCerts.expiresAt && Object.keys(cachedGoogleCerts.certs).length > 0) {
    return cachedGoogleCerts.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) {
    throw new Error('Failed to load Google public certs');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 300000;
  const certs = (await res.json()) as Record<string, string>;
  cachedGoogleCerts = {
    certs,
    expiresAt: Date.now() + Math.max(60000, maxAgeMs),
  };
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<SessionActor | null> {
  if (!FIREBASE_CONFIG?.projectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8')
    ) as { alg?: string; kid?: string };
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (payload.aud !== FIREBASE_CONFIG.projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_CONFIG.projectId}`) {
      return null;
    }
    if (!payload.sub || payload.email_verified !== true) return null;

    const certs = await getGoogleSecureTokenCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureValid = verifier.verify(
      certPem,
      Buffer.from(sigB64, 'base64url')
    );
    if (!signatureValid) return null;

    if (payload.email === BOOTSTRAP_ADMIN_EMAIL) {
      return {
        uid: payload.sub,
        username: payload.email,
        displayName: payload.name || 'Team IT Utama',
        role: 'team_it',
        financeAccess: 'manage',
        linkedStudentIds: [],
        authType: 'firebase',
        expiresAt: null,
      };
    }

    const dbId = FIREBASE_CONFIG.firestoreDatabaseId || '(default)';
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_CONFIG.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/users/${encodeURIComponent(
      payload.sub
    )}`;
    const userRes = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!userRes.ok) return null;
    const docJson = (await userRes.json()) as {
      fields?: {
        role?: { stringValue?: string };
        status?: { stringValue?: string };
        displayName?: { stringValue?: string };
        financeAccess?: { stringValue?: string };
        linkedStudentIds?: {
          arrayValue?: { values?: Array<{ stringValue?: string }> };
        };
      };
    };
    const fields = docJson.fields;
    if (!fields || fields.status?.stringValue !== 'active') return null;
    const roleVal = fields.role?.stringValue as UserRole;
    if (!VALID_ROLES.has(roleVal)) return null;
    const finVal =
      (fields.financeAccess?.stringValue as FinanceAccessLevel) ||
      defaultFinanceForRole(roleVal);
    const linked =
      fields.linkedStudentIds?.arrayValue?.values
        ?.map((v) => v.stringValue || '')
        .filter(Boolean) || [];

    return {
      uid: payload.sub,
      username: payload.email || payload.sub,
      displayName: fields.displayName?.stringValue || payload.name || 'Pengguna',
      role: roleVal,
      financeAccess: roleVal === 'team_it' ? 'manage' : finVal,
      linkedStudentIds: linked,
      authType: 'firebase',
      expiresAt: null,
    };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  actor?: SessionActor;
}

async function resolveBearerActor(req: Request): Promise<SessionActor | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  if (token.startsWith('bc1.')) {
    const parsed = verifySessionToken(token);
    if (!parsed) return null;
    if (parsed.kind === 'env_teamit') {
      const envCred = getEnvTeamItCreds();
      if (!envCred || envCred.username !== parsed.username) return null;
      return {
        uid: parsed.uid,
        username: parsed.username,
        displayName: parsed.displayName,
        role: 'team_it',
        financeAccess: 'manage',
        linkedStudentIds: [],
        authType: 'env_teamit',
        expiresAt: new Date(parsed.exp).toISOString(),
      };
    }

    const row = sqlite
      .prepare('SELECT * FROM temp_accounts WHERE id = ?')
      .get(parsed.uid) as TempAccountRow | undefined;
    if (!row || row.status !== 'active' || isRowExpired(row.expires_at)) {
      return null;
    }
    const pub = toPublicTempAccount(row);
    return {
      uid: pub.id,
      username: pub.username,
      displayName: pub.displayName,
      role: pub.role,
      financeAccess:
        pub.role === 'team_it'
          ? 'manage'
          : pub.role === 'admin'
          ? 'view'
          : pub.financeAccess,
      linkedStudentIds: pub.linkedStudentIds,
      authType: 'temp',
      expiresAt: pub.expiresAt,
    };
  }

  return verifyFirebaseIdToken(token);
}

function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  void resolveBearerActor(req)
    .then((actor) => {
      if (!actor) {
        res.status(401).json({
          error: 'Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.',
        });
        return;
      }
      req.actor = actor;
      next();
    })
    .catch(() => {
      res.status(401).json({ error: 'Gagal memverifikasi otentikasi.' });
    });
}

function computeExpiryIso(durationHours?: unknown): string | null {
  if (durationHours === null || durationHours === undefined || durationHours === 0) {
    return null;
  }
  const hrs = Number(durationHours);
  if (!Number.isFinite(hrs) || hrs <= 0) return null;
  const clamped = Math.min(24 * 365, Math.max(1, hrs));
  return new Date(Date.now() + clamped * 60 * 60 * 1000).toISOString();
}

function getAllFromJsonTable<T>(table: string): T[] {
  const rows = sqlite
    .prepare(`SELECT data_json FROM ${table}`)
    .all() as { data_json: string }[];
  return rows.map((r) => JSON.parse(r.data_json) as T);
}

function formatNidServer(order: number, dateIso: string): string {
  const d = new Date(dateIso);
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const seq = String(Math.max(1, Math.floor(order))).padStart(3, '0');
  const month = String(safeDate.getMonth() + 1).padStart(2, '0');
  const year = String(safeDate.getFullYear());
  return `${seq}-${month}-${year}`;
}

export function createApiApp(): Express {
  const app = express();
  app.use((req: Request & { _body?: boolean }, _res: Response, next: NextFunction) => {
    if (req.body !== undefined && req._body !== true) {
      if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
        try {
          req.body = JSON.parse(req.body);
        } catch {
          // Let express.json handle malformed payloads
        }
      }
      req._body = true;
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  // =========================================================================
  // 1. Temporary Auth Endpoints (Server-Side Scrypt Verification & Bootstrap)
  // =========================================================================
  app.get('/api/temp-auth/status', (_req: Request, res: Response) => {
    const envConfigured = Boolean(getEnvTeamItCreds());
    const bootstrapRequired = !envConfigured && !hasActiveTeamItAccount();
    res.json({ bootstrapRequired, envConfigured });
  });

  app.post('/api/temp-auth/bootstrap', (req: Request, res: Response) => {
    const envCreds = getEnvTeamItCreds();
    if (envCreds || hasActiveTeamItAccount()) {
      res.status(409).json({
        error:
          'Akun Team IT pertama sudah dibuat. Gunakan form masuk atau hubungi Team IT.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const username = sanitizeUsername(body.username);
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    const displayName =
      (typeof body.displayName === 'string' ? body.displayName.trim() : '').slice(
        0,
        120
      ) || 'Team IT Utama';
    const durationHours =
      body.durationHours === undefined ? 24 * 7 : body.durationHours;

    if (username.length < 3) {
      res.status(400).json({
        error:
          'Username minimal 3 karakter (hanya huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({
        error: 'Password minimal 6 karakter dan maksimal 128 karakter.',
      });
      return;
    }

    const duplicate = sqlite
      .prepare('SELECT id FROM temp_accounts WHERE username = ?')
      .get(username);
    if (duplicate) {
      res.status(409).json({ error: 'Username sudah terdaftar.' });
      return;
    }

    const id = `tmp-teamit-${randomBytes(6).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const expiresAt = computeExpiryIso(durationHours);
    const passwordHash = hashPassword(password);

    sqlite
      .prepare(
        `INSERT INTO temp_accounts (
          id, username, password_hash, display_name, role, finance_access,
          linked_student_ids, status, expires_at, created_by, created_at, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        username,
        passwordHash,
        displayName,
        'team_it',
        'manage',
        '[]',
        'active',
        expiresAt,
        'self-bootstrap',
        nowIso,
        nowIso
      );

    const expMs = expiresAt
      ? Math.min(Date.parse(expiresAt), Date.now() + TOKEN_TTL_MS)
      : Date.now() + TOKEN_TTL_MS;

    const token = signSessionToken({
      uid: id,
      username,
      displayName,
      role: 'team_it',
      financeAccess: 'manage',
      linkedStudentIds: [],
      kind: 'temp',
      exp: expMs,
    });

    res.status(201).json({
      token,
      user: {
        uid: id,
        username,
        displayName,
        role: 'team_it',
        financeAccess: 'manage',
        linkedStudentIds: [],
        status: 'active',
        expiresAt,
      },
    });
  });

  app.post('/api/temp-auth/login', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const username = sanitizeUsername(body.username);
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    const portal =
      body.portal === 'teamit'
        ? 'teamit'
        : body.portal === 'peserta'
        ? 'peserta'
        : undefined;

    if (!username || !password) {
      res.status(400).json({ error: 'Masukkan username dan password.' });
      return;
    }

    const envCreds = getEnvTeamItCreds();
    if (
      envCreds &&
      safeEqualStrings(username, envCreds.username) &&
      safeEqualStrings(password, envCreds.passcode)
    ) {
      const uid = `env-teamit-${envCreds.username}`;
      const exp = Date.now() + TOKEN_TTL_MS;
      const token = signSessionToken({
        uid,
        username: envCreds.username,
        displayName: 'Team IT Utama',
        role: 'team_it',
        financeAccess: 'manage',
        linkedStudentIds: [],
        kind: 'env_teamit',
        exp,
      });
      res.json({
        token,
        user: {
          uid,
          username: envCreds.username,
          displayName: 'Team IT Utama',
          role: 'team_it',
          financeAccess: 'manage',
          linkedStudentIds: [],
          status: 'active',
          expiresAt: null,
        },
      });
      return;
    }

    const row = sqlite
      .prepare('SELECT * FROM temp_accounts WHERE username = ?')
      .get(username) as TempAccountRow | undefined;

    if (!row) {
      if (!envCreds && !hasActiveTeamItAccount()) {
        res.status(401).json({
          error:
            'Belum ada akun Team IT aktif di server ini. Klik "Aktivasi akun pertama Team IT" untuk mengaktifkan akun.',
        });
        return;
      }
      res.status(401).json({
        error: 'Username atau password salah.',
      });
      return;
    }

    if (!verifyPasswordHash(password, row.password_hash)) {
      res.status(401).json({
        error: 'Username atau password salah.',
      });
      return;
    }

    if (row.status === 'disabled') {
      res.status(403).json({
        error: 'Akun ini sedang dinonaktifkan oleh Team IT.',
      });
      return;
    }

    if (isRowExpired(row.expires_at)) {
      res.status(403).json({
        error:
          'Masa berlaku akun ini sudah berakhir. Hubungi Team IT untuk perpanjangan.',
      });
      return;
    }

    if (portal === 'teamit' && row.role !== 'team_it') {
      res.status(403).json({
        error: 'Link ini khusus untuk akun Team IT.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    sqlite
      .prepare('UPDATE temp_accounts SET last_login_at = ? WHERE id = ?')
      .run(nowIso, row.id);

    const pub = toPublicTempAccount(row);
    const effectiveFinance: FinanceAccessLevel =
      pub.role === 'team_it'
        ? 'manage'
        : pub.role === 'admin'
        ? 'view'
        : pub.financeAccess;

    const expMs = pub.expiresAt
      ? Math.min(Date.parse(pub.expiresAt), Date.now() + TOKEN_TTL_MS)
      : Date.now() + TOKEN_TTL_MS;

    const token = signSessionToken({
      uid: pub.id,
      username: pub.username,
      displayName: pub.displayName,
      role: pub.role,
      financeAccess: effectiveFinance,
      linkedStudentIds: pub.linkedStudentIds,
      kind: 'temp',
      exp: expMs,
    });

    res.json({
      token,
      user: {
        uid: pub.id,
        username: pub.username,
        displayName: pub.displayName,
        role: pub.role,
        financeAccess: effectiveFinance,
        linkedStudentIds: pub.linkedStudentIds,
        status: 'active',
        expiresAt: pub.expiresAt,
      },
    });
  });

  app.get('/api/temp-auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: req.actor });
  });

  // =========================================================================
  // 2. Temporary Accounts Management (Team IT creates/edits; Admin views)
  // =========================================================================
  app.get(
    '/api/temp-accounts',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'admin') {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      const rows = sqlite
        .prepare('SELECT * FROM temp_accounts ORDER BY created_at DESC')
        .all() as unknown as TempAccountRow[];
      res.json({ accounts: rows.map(toPublicTempAccount) });
    }
  );

  app.post(
    '/api/temp-accounts',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({
          error: 'Hanya Team IT yang dapat membuat akun username & password.',
        });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const username = sanitizeUsername(body.username);
      const password = typeof body.password === 'string' ? body.password.trim() : '';
      const displayName =
        (typeof body.displayName === 'string' ? body.displayName.trim() : '').slice(
          0,
          120
        ) || username;
      const role = body.role as UserRole;
      const rawFinance = body.financeAccess as FinanceAccessLevel | undefined;
      const linkedStudentIds = Array.isArray(body.linkedStudentIds)
        ? body.linkedStudentIds
            .filter((x): x is string => typeof x === 'string')
            .slice(0, 10)
        : [];
      const expiresAt = computeExpiryIso(body.durationHours);

      if (username.length < 3) {
        res.status(400).json({
          error: 'Username minimal 3 karakter (huruf, angka, titik, -, _).',
        });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({
          error: 'Password minimal 6 karakter.',
        });
        return;
      }
      if (!VALID_ROLES.has(role)) {
        res.status(400).json({ error: 'Peran pengguna tidak valid.' });
        return;
      }

      const financeAccess: FinanceAccessLevel =
        role === 'team_it'
          ? 'manage'
          : role === 'admin'
          ? 'view'
          : rawFinance && VALID_FINANCE.has(rawFinance)
          ? rawFinance
          : defaultFinanceForRole(role);

      const exists = sqlite
        .prepare('SELECT id FROM temp_accounts WHERE username = ?')
        .get(username);
      if (exists) {
        res.status(409).json({
          error: `Username "${username}" sudah digunakan. Pilih username lain.`,
        });
        return;
      }

      const id = `tmp-${role}-${randomBytes(6).toString('hex')}`;
      const nowIso = new Date().toISOString();
      const passwordHash = hashPassword(password);

      sqlite
        .prepare(
          `INSERT INTO temp_accounts (
            id, username, password_hash, display_name, role, finance_access,
            linked_student_ids, status, expires_at, created_by, created_at, last_login_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
        )
        .run(
          id,
          username,
          passwordHash,
          displayName,
          role,
          financeAccess,
          JSON.stringify(linkedStudentIds),
          'active',
          expiresAt,
          actor.uid,
          nowIso
        );

      const created = sqlite
        .prepare('SELECT * FROM temp_accounts WHERE id = ?')
        .get(id) as unknown as TempAccountRow;
      res.status(201).json({ account: toPublicTempAccount(created) });
    }
  );

  app.post(
    '/api/temp-accounts/student-pair',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({
          error: 'Hanya Team IT yang dapat membuat paket akun murid & orang tua.',
        });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const studentId =
        typeof body.studentId === 'string' ? body.studentId.trim().slice(0, 128) : '';
      const studentName =
        (typeof body.studentName === 'string' ? body.studentName.trim() : '').slice(
          0,
          100
        ) || 'Siswa';
      const studentUsername = sanitizeUsername(body.studentUsername);
      const studentPassword =
        typeof body.studentPassword === 'string' ? body.studentPassword.trim() : '';
      const parentUsername = sanitizeUsername(body.parentUsername);
      const parentPassword =
        typeof body.parentPassword === 'string' ? body.parentPassword.trim() : '';
      const financeAccess: FinanceAccessLevel =
        body.financeAccess === 'none' ? 'none' : 'view';
      const expiresAt = computeExpiryIso(body.durationHours);

      if (!studentId) {
        res.status(400).json({ error: 'Siswa wajib dipilih.' });
        return;
      }
      if (studentUsername.length < 3 || parentUsername.length < 3) {
        res.status(400).json({
          error: 'Username murid dan orang tua minimal 3 karakter.',
        });
        return;
      }
      if (studentUsername === parentUsername) {
        res.status(400).json({
          error: 'Username murid dan username orang tua harus berbeda.',
        });
        return;
      }
      if (
        studentPassword.length < 6 ||
        parentPassword.length < 6 ||
        studentPassword.length > 128 ||
        parentPassword.length > 128
      ) {
        res.status(400).json({
          error: 'Password murid & orang tua minimal 6 karakter.',
        });
        return;
      }

      const checkDup = sqlite.prepare(
        'SELECT id, linked_student_ids, role FROM temp_accounts WHERE username = ?'
      );
      const dupStudent = checkDup.get(studentUsername) as
        | { id: string; linked_student_ids: string; role: string }
        | undefined;
      if (
        dupStudent &&
        !(
          dupStudent.role === 'murid' &&
          dupStudent.linked_student_ids.includes(`"${studentId}"`)
        )
      ) {
        res.status(409).json({
          error: `Username "${studentUsername}" sudah dipakai akun lain.`,
        });
        return;
      }
      const dupParent = checkDup.get(parentUsername) as
        | { id: string; linked_student_ids: string; role: string }
        | undefined;
      if (
        dupParent &&
        !(
          dupParent.role === 'orang_tua' &&
          dupParent.linked_student_ids.includes(`"${studentId}"`)
        )
      ) {
        res.status(409).json({
          error: `Username "${parentUsername}" sudah dipakai akun lain.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const linkedJson = JSON.stringify([studentId]);

      const upsertOne = (
        role: 'murid' | 'orang_tua',
        uname: string,
        rawPass: string,
        dName: string
      ): TemporaryAccount => {
        const existingRows = sqlite
          .prepare('SELECT * FROM temp_accounts WHERE role = ?')
          .all(role) as unknown as TempAccountRow[];
        const match = existingRows.find((r) => {
          try {
            const arr = JSON.parse(r.linked_student_ids) as string[];
            return arr.includes(studentId);
          } catch {
            return false;
          }
        });
        const hash = hashPassword(rawPass);
        if (match) {
          sqlite
            .prepare(
              `UPDATE temp_accounts
               SET username = ?, password_hash = ?, display_name = ?, finance_access = ?,
                   status = 'active', expires_at = ?
               WHERE id = ?`
            )
            .run(uname, hash, dName, financeAccess, expiresAt, match.id);
          const updated = sqlite
            .prepare('SELECT * FROM temp_accounts WHERE id = ?')
            .get(match.id) as unknown as TempAccountRow;
          return toPublicTempAccount(updated);
        } else {
          const newId = `tmp-${role}-${randomBytes(5).toString('hex')}`;
          sqlite
            .prepare(
              `INSERT INTO temp_accounts (
                id, username, password_hash, display_name, role, finance_access,
                linked_student_ids, status, expires_at, created_by, created_at, last_login_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, NULL)`
            )
            .run(
              newId,
              uname,
              hash,
              dName,
              role,
              financeAccess,
              linkedJson,
              expiresAt,
              actor.uid,
              nowIso
            );
          const created = sqlite
            .prepare('SELECT * FROM temp_accounts WHERE id = ?')
            .get(newId) as unknown as TempAccountRow;
          return toPublicTempAccount(created);
        }
      };

      const studentAcc = upsertOne(
        'murid',
        studentUsername,
        studentPassword,
        studentName
      );
      const parentAcc = upsertOne(
        'orang_tua',
        parentUsername,
        parentPassword,
        `Wali ${studentName}`.slice(0, 120)
      );

      res.status(201).json({ studentAccount: studentAcc, parentAccount: parentAcc });
    }
  );

  app.patch(
    '/api/temp-accounts/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({ error: 'Hanya Team IT yang dapat mengubah akun.' });
        return;
      }

      const id = String(req.params.id || '').trim();
      const row = sqlite
        .prepare('SELECT * FROM temp_accounts WHERE id = ?')
        .get(id) as TempAccountRow | undefined;
      if (!row) {
        res.status(404).json({ error: 'Akun tidak ditemukan.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      if (actor.uid === id && body.status === 'disabled') {
        res.status(400).json({
          error: 'Akun yang sedang Anda pakai tidak dapat dinonaktifkan.',
        });
        return;
      }

      const nextDisplayName =
        typeof body.displayName === 'string' && body.displayName.trim()
          ? body.displayName.trim().slice(0, 120)
          : row.display_name;
      const nextRole: UserRole =
        typeof body.role === 'string' && VALID_ROLES.has(body.role as UserRole)
          ? (body.role as UserRole)
          : row.role;
      const nextStatus: 'active' | 'disabled' =
        body.status === 'active' || body.status === 'disabled'
          ? body.status
          : row.status;
      const nextFinance: FinanceAccessLevel =
        nextRole === 'team_it'
          ? 'manage'
          : nextRole === 'admin'
          ? 'view'
          : typeof body.financeAccess === 'string' &&
            VALID_FINANCE.has(body.financeAccess as FinanceAccessLevel)
          ? (body.financeAccess as FinanceAccessLevel)
          : row.finance_access;
      const nextLinked = Array.isArray(body.linkedStudentIds)
        ? JSON.stringify(
            body.linkedStudentIds
              .filter((x): x is string => typeof x === 'string')
              .slice(0, 10)
          )
        : row.linked_student_ids;

      let nextExpiresAt = row.expires_at;
      if (body.durationHours !== undefined) {
        nextExpiresAt = computeExpiryIso(body.durationHours);
      }

      let nextPasswordHash = row.password_hash;
      if (typeof body.password === 'string' && body.password.trim()) {
        const rawPass = body.password.trim();
        if (rawPass.length < 6 || rawPass.length > 128) {
          res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
          return;
        }
        nextPasswordHash = hashPassword(rawPass);
      }

      sqlite
        .prepare(
          `UPDATE temp_accounts
           SET display_name = ?, role = ?, finance_access = ?, linked_student_ids = ?,
               status = ?, expires_at = ?, password_hash = ?
           WHERE id = ?`
        )
        .run(
          nextDisplayName,
          nextRole,
          nextFinance,
          nextLinked,
          nextStatus,
          nextExpiresAt,
          nextPasswordHash,
          id
        );

      const updated = sqlite
        .prepare('SELECT * FROM temp_accounts WHERE id = ?')
        .get(id) as unknown as TempAccountRow;
      res.json({ account: toPublicTempAccount(updated) });
    }
  );

  app.delete(
    '/api/temp-accounts/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({ error: 'Hanya Team IT yang dapat menghapus akun.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      if (actor.uid === id) {
        res.status(400).json({
          error: 'Akun yang sedang aktif Anda gunakan tidak dapat dihapus.',
        });
        return;
      }
      sqlite.prepare('DELETE FROM temp_accounts WHERE id = ?').run(id);
      res.json({ ok: true });
    }
  );

  // =========================================================================
  // 3. Public Endpoints (Public Profile & Registration Form)
  // =========================================================================
  app.get('/api/public/site-config', (_req: Request, res: Response) => {
    const row = sqlite
      .prepare("SELECT value_json FROM app_kv WHERE key = 'site_config'")
      .get() as { value_json: string } | undefined;
    res.json({ siteConfig: row ? (JSON.parse(row.value_json) as SiteConfigData) : null });
  });

  app.get('/api/public/maps-config', (_req: Request, res: Response) => {
    const apiKey = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();
    res.json({ apiKey: apiKey || null });
  });

  app.post('/api/public/registrations', (req: Request, res: Response) => {
    const payload = req.body as Partial<StudentRegistration>;
    if (!payload || !payload.id || !payload.fullName) {
      res.status(400).json({ error: 'Data pendaftaran tidak lengkap.' });
      return;
    }
    const existingRegs = getAllFromJsonTable<StudentRegistration>('registrations');
    const existingStudents = getAllFromJsonTable<Student>('students');
    let highest = Math.max(SEED_STUDENTS.length, existingStudents.length);
    for (const s of existingStudents) {
      if (s.registrationOrder && s.registrationOrder > highest) {
        highest = s.registrationOrder;
      }
    }
    for (const r of existingRegs) {
      if (r.registrationOrder && r.registrationOrder > highest) {
        highest = r.registrationOrder;
      }
    }
    const nextOrder = highest + 1;
    const nowIso = new Date().toISOString();
    const nid = formatNidServer(nextOrder, nowIso);
    const cleanId =
      String(payload.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) ||
      `reg-${Date.now()}`;

    const cleanBranchId =
      String(payload.branchId || 'pusat')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 80) || 'pusat';
    const cleanBranchName =
      String(payload.branchName || (cleanBranchId === 'pusat' ? 'Sekretariat Pusat' : cleanBranchId))
        .trim()
        .slice(0, 120) || 'Sekretariat Pusat';

    const record: StudentRegistration = {
      id: cleanId,
      nid,
      registrationOrder: nextOrder,
      registeredAtIso: nowIso,
      branchId: cleanBranchId,
      branchName: cleanBranchName,
      program:
        payload.program === 'TNI' ||
        payload.program === 'POLRI' ||
        payload.program === 'KEDINASAN' ||
        payload.program === 'CPNS' ||
        payload.program === 'PPPK' ||
        payload.program === 'BUMN'
          ? payload.program
          : 'TNI',
      gender: payload.gender === 'PUTRI' ? 'PUTRI' : 'PUTRA',
      fullName: String(payload.fullName || '').slice(0, 120),
      birthPlaceDate: String(payload.birthPlaceDate || '').slice(0, 120),
      ethnicity: String(payload.ethnicity || '').slice(0, 60),
      religion: String(payload.religion || '').slice(0, 40),
      address: String(payload.address || '').slice(0, 400),
      phone: String(payload.phone || '').slice(0, 32),
      parentPhone: String(payload.parentPhone || '').slice(0, 32),
      email: String(payload.email || '').slice(0, 160),
      fatherName: String(payload.fatherName || '').slice(0, 120),
      fatherJob: String(payload.fatherJob || '').slice(0, 100),
      motherName: String(payload.motherName || '').slice(0, 120),
      motherJob: String(payload.motherJob || '').slice(0, 100),
      siblingNames: String(payload.siblingNames || '').slice(0, 400),
      schoolStatus:
        payload.schoolStatus === 'LULUS' || payload.schoolStatus === 'MASIH_SEKOLAH'
          ? payload.schoolStatus
          : '',
      schoolDetail: String(payload.schoolDetail || '').slice(0, 160),
      educationHistory: payload.educationHistory || {
        sd: '',
        sdYear: '',
        smp: '',
        smpYear: '',
        sma: '',
        smaYear: '',
        pt: '',
        ptYear: '',
      },
      courses: Array.isArray(payload.courses) ? payload.courses.slice(0, 10) : [],
      achievements: Array.isArray(payload.achievements)
        ? payload.achievements.slice(0, 10)
        : [],
      photoDataUrl: String(payload.photoDataUrl || '').slice(0, 350000),
      customFields:
        payload.customFields && typeof payload.customFields === 'object'
          ? payload.customFields
          : {},
      status: 'BARU',
      authorizedUids: [],
      createdAt: nowIso,
    };

    sqlite
      .prepare('INSERT OR REPLACE INTO registrations (id, data_json) VALUES (?, ?)')
      .run(record.id, JSON.stringify(record));
    res.status(201).json({ registration: record });
  });

  // =========================================================================
  // 4. Authenticated Workspace API (For Temporary Username/Password Sessions)
  // =========================================================================
  app.get(
    '/api/workspace/bootstrap',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const isOperational =
        actor.role === 'team_it' ||
        actor.role === 'admin' ||
        actor.role === 'pengajar';
      const canReadPayments =
        actor.role === 'team_it' ||
        actor.role === 'admin' ||
        actor.role === 'bendahara' ||
        actor.financeAccess === 'view' ||
        actor.financeAccess === 'manage';

      const stuRows = sqlite
        .prepare('SELECT id, data_json, pii_json FROM students')
        .all() as { id: string; data_json: string; pii_json: string }[];

      const allowedStudentSet = new Set(actor.linkedStudentIds);
      const isScopedToLinked =
        actor.role === 'murid' || actor.role === 'orang_tua';

      const students: Student[] = [];
      const piiMap: Record<string, StudentSensitivePii> = {};
      for (const r of stuRows) {
        const s = JSON.parse(r.data_json) as Student;
        if (!isScopedToLinked || allowedStudentSet.has(s.id)) {
          students.push(s);
          piiMap[s.id] = JSON.parse(r.pii_json) as StudentSensitivePii;
        }
      }

      const allAssessments = getAllFromJsonTable<Assessment>('assessments');
      const assessments =
        actor.role === 'bendahara'
          ? []
          : isScopedToLinked
          ? allAssessments.filter(
              (a) => a.published && allowedStudentSet.has(a.studentId)
            )
          : allAssessments;

      const allPayments = getAllFromJsonTable<StudentPayment>('payments');
      const payments = !canReadPayments
        ? []
        : isScopedToLinked
        ? allPayments.filter((p) => allowedStudentSet.has(p.studentId))
        : allPayments.sort((a, b) => b.invoiceNo.localeCompare(a.invoiceNo));

      const registrations = isOperational
        ? getAllFromJsonTable<StudentRegistration>('registrations').sort((a, b) =>
            b.id.localeCompare(a.id)
          )
        : [];

      const sessRow = sqlite
        .prepare('SELECT data_json FROM attendance_session WHERE id = ?')
        .get('main') as { data_json: string } | undefined;
      const attendanceSession = sessRow
        ? (JSON.parse(sessRow.data_json) as AttendanceSession)
        : null;

      const allAtt = getAllFromJsonTable<AttendanceRecord>('attendance_records');
      const attendanceRecords = isOperational
        ? allAtt.sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso))
        : actor.role === 'murid'
        ? allAtt
            .filter(
              (r) =>
                r.studentUid === actor.uid || allowedStudentSet.has(r.studentId)
            )
            .sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso))
        : [];

      const kvRow = sqlite
        .prepare("SELECT value_json FROM app_kv WHERE key = 'site_config'")
        .get() as { value_json: string } | undefined;
      const siteConfig = kvRow ? (JSON.parse(kvRow.value_json) as SiteConfigData) : null;

      const syncKvRow = isOperational
        ? (sqlite
            .prepare("SELECT value_json FROM app_kv WHERE key = 'sync_config'")
            .get() as { value_json: string } | undefined)
        : undefined;
      const syncConfig = syncKvRow ? (JSON.parse(syncKvRow.value_json) as SyncConfig) : null;

      res.json({
        students,
        piiMap,
        assessments,
        payments,
        registrations,
        attendanceSession,
        attendanceRecords,
        siteConfig,
        syncConfig,
      });
    }
  );

  app.put(
    '/api/workspace/assessments/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'pengajar') {
        res.status(403).json({ error: 'Hanya Team IT atau Pengajar yang dapat menyimpan nilai.' });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const body = req.body as Assessment;
      let resolvedBranchId = String(body.branchId || '').trim().slice(0, 80);
      let resolvedBranchName = String(body.branchName || '').trim().slice(0, 120);
      if (!resolvedBranchId && body.studentId) {
        const stuRow = sqlite
          .prepare('SELECT data_json FROM students WHERE id = ?')
          .get(body.studentId) as { data_json: string } | undefined;
        if (stuRow) {
          const stu = JSON.parse(stuRow.data_json) as Student;
          resolvedBranchId = stu.branchId || 'pusat';
          resolvedBranchName = stu.branchName || 'Sekretariat Pusat';
        }
      }
      const item: Assessment = {
        ...body,
        id,
        branchId: resolvedBranchId || 'pusat',
        branchName: resolvedBranchName || 'Sekretariat Pusat',
        authorizedUids: [actor.uid],
        createdBy: body.createdBy || actor.uid,
        updatedBy: actor.uid,
      };
      sqlite
        .prepare('INSERT OR REPLACE INTO assessments (id, data_json) VALUES (?, ?)')
        .run(id, JSON.stringify(item));
      res.json({ assessment: item });
    }
  );

  app.post(
    '/api/workspace/assessments/batch',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'pengajar') {
        res.status(403).json({ error: 'Hanya Team IT atau Pengajar yang dapat mengimpor nilai.' });
        return;
      }
      const items = (req.body as { items?: Assessment[] }).items || [];
      const stuMap = new Map<string, Student>();
      const stuRows = sqlite
        .prepare('SELECT id, data_json FROM students')
        .all() as { id: string; data_json: string }[];
      for (const r of stuRows) {
        stuMap.set(r.id, JSON.parse(r.data_json) as Student);
      }
      const stmt = sqlite.prepare(
        'INSERT OR REPLACE INTO assessments (id, data_json) VALUES (?, ?)'
      );
      for (const item of items) {
        const stu = stuMap.get(item.studentId);
        const clean: Assessment = {
          ...item,
          branchId: String(item.branchId || stu?.branchId || 'pusat').slice(0, 80),
          branchName: String(
            item.branchName || stu?.branchName || 'Sekretariat Pusat'
          ).slice(0, 120),
          authorizedUids: [actor.uid],
          createdBy: item.createdBy || actor.uid,
          updatedBy: actor.uid,
        };
        stmt.run(clean.id, JSON.stringify(clean));
      }
      res.json({ count: items.length });
    }
  );

  app.patch(
    '/api/workspace/assessments/:id/notes',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'pengajar') {
        res.status(403).json({ error: 'Hanya Team IT atau Pengajar yang dapat mengubah catatan.' });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const row = sqlite
        .prepare('SELECT data_json FROM assessments WHERE id = ?')
        .get(id) as { data_json: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Penilaian tidak ditemukan.' });
        return;
      }
      const current = JSON.parse(row.data_json) as Assessment;
      const notes = String((req.body as { teacherNotes?: string }).teacherNotes || '').slice(0, 1500);
      const next: Assessment = {
        ...current,
        teacherNotes: notes,
        updatedBy: actor.uid,
      };
      sqlite
        .prepare('UPDATE assessments SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(next), id);
      res.json({ assessment: next });
    }
  );

  app.put(
    '/api/workspace/students/:id/nid',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'pengajar') {
        res.status(403).json({ error: 'Hanya Team IT atau Pengajar yang dapat mengubah NID.' });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const cleanNid = String((req.body as { nid?: string }).nid || '')
        .trim()
        .slice(0, 40);
      const row = sqlite
        .prepare('SELECT data_json FROM students WHERE id = ?')
        .get(id) as { data_json: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Siswa tidak ditemukan.' });
        return;
      }
      const stu = JSON.parse(row.data_json) as Student;
      const next: Student = { ...stu, nid: cleanNid };
      sqlite
        .prepare('UPDATE students SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(next), id);
      res.json({ student: next });
    }
  );

  app.put(
    '/api/workspace/payments/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const canManageFinance =
        actor.role === 'team_it' ||
        actor.role === 'bendahara' ||
        (actor.role !== 'admin' && actor.financeAccess === 'manage');
      if (!canManageFinance) {
        res.status(403).json({ error: 'Anda hanya memiliki akses lihat saja pada modul pembayaran.' });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const body = req.body as StudentPayment;
      const item: StudentPayment = {
        ...body,
        id,
        authorizedUids: [actor.uid],
        createdBy: body.createdBy || actor.uid,
        updatedBy: actor.uid,
      };
      sqlite
        .prepare('INSERT OR REPLACE INTO payments (id, data_json) VALUES (?, ?)')
        .run(id, JSON.stringify(item));
      res.json({ payment: item });
    }
  );

  app.post(
    '/api/workspace/payments/:id/installment',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const canManageFinance =
        actor.role === 'team_it' ||
        actor.role === 'bendahara' ||
        (actor.role !== 'admin' && actor.financeAccess === 'manage');
      if (!canManageFinance) {
        res.status(403).json({ error: 'Tidak memiliki izin mencatat cicilan pembayaran.' });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const row = sqlite
        .prepare('SELECT data_json FROM payments WHERE id = ?')
        .get(id) as { data_json: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Tagihan tidak ditemukan.' });
        return;
      }
      const target = JSON.parse(row.data_json) as StudentPayment;
      const body = req.body as {
        amount: number;
        paidDate: string;
        paymentMethod: PaymentMethod;
        installmentLog: string;
      };
      const addAmount = Math.max(
        0,
        Math.min(target.remainingAmount, Math.round(Number(body.amount) || 0))
      );
      const nextPaid = Math.min(target.totalAmount, target.paidAmount + addAmount);
      const nextRemaining = Math.max(0, target.totalAmount - nextPaid);
      const nextStatus: PaymentStatus =
        nextRemaining === 0 ? 'LUNAS' : nextPaid > 0 ? 'CICILAN' : 'BELUM_BAYAR';
      const nextLogs = [
        ...(target.installmentLogs || []),
        String(body.installmentLog || '').slice(0, 240),
      ].slice(-20);
      const updated: StudentPayment = {
        ...target,
        paidAmount: nextPaid,
        remainingAmount: nextRemaining,
        status: nextStatus,
        paidDate: String(body.paidDate || target.paidDate || '').slice(0, 40),
        paymentMethod: body.paymentMethod || target.paymentMethod,
        installmentLogs: nextLogs,
        updatedBy: actor.uid,
      };
      sqlite
        .prepare('UPDATE payments SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(updated), id);
      res.json({ payment: updated });
    }
  );

  app.delete(
    '/api/workspace/payments/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const canManageFinance =
        actor.role === 'team_it' ||
        actor.role === 'bendahara' ||
        (actor.role !== 'admin' && actor.financeAccess === 'manage');
      if (!canManageFinance) {
        res.status(403).json({ error: 'Tidak memiliki izin menghapus tagihan.' });
        return;
      }
      sqlite
        .prepare('DELETE FROM payments WHERE id = ?')
        .run(String(req.params.id || '').slice(0, 128));
      res.json({ ok: true });
    }
  );

  app.put(
    '/api/workspace/site-config',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({ error: 'Hanya Team IT yang dapat mengubah pengaturan bimbel.' });
        return;
      }
      const cfg = req.body as SiteConfigData;
      sqlite
        .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('site_config', ?)")
        .run(JSON.stringify(cfg));
      res.json({ siteConfig: cfg });
    }
  );

  app.put(
    '/api/workspace/sync-config',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'pengajar') {
        res.status(403).json({
          error: 'Hanya Team IT atau Pengajar yang dapat menyimpan konfigurasi Google Sheets.',
        });
        return;
      }
      const body = req.body as Partial<SyncConfig>;
      const cleanConfig: SyncConfig = {
        id: 'main',
        spreadsheetId: String(body.spreadsheetId || '').slice(0, 180),
        spreadsheetTitle: String(body.spreadsheetTitle || '').slice(0, 180),
        sheetName: String(body.sheetName || '').slice(0, 120),
        autoSyncEnabled: Boolean(body.autoSyncEnabled),
        autoBackupMidnight:
          body.autoBackupMidnight === undefined ? true : Boolean(body.autoBackupMidnight),
        lastAutoBackupDate: body.lastAutoBackupDate
          ? String(body.lastAutoBackupDate).slice(0, 20)
          : undefined,
        lastSyncedAt: body.lastSyncedAt ? String(body.lastSyncedAt).slice(0, 64) : undefined,
        updatedBy: actor.uid,
      };
      sqlite
        .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('sync_config', ?)")
        .run(JSON.stringify(cleanConfig));
      res.json({ syncConfig: cleanConfig });
    }
  );

  app.patch(
    '/api/workspace/registrations/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'pengajar') {
        res.status(403).json({ error: 'Hanya Team IT atau Pengajar yang dapat mengubah pendaftar.' });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const row = sqlite
        .prepare('SELECT data_json FROM registrations WHERE id = ?')
        .get(id) as { data_json: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Pendaftar tidak ditemukan.' });
        return;
      }
      const current = JSON.parse(row.data_json) as StudentRegistration;
      const updates = req.body as Partial<StudentRegistration>;
      const next: StudentRegistration = {
        ...current,
        ...(updates.status ? { status: updates.status } : {}),
        ...(updates.adminNotes !== undefined ? { adminNotes: updates.adminNotes } : {}),
        ...(updates.linkedStudentId ? { linkedStudentId: updates.linkedStudentId } : {}),
        ...(updates.nid ? { nid: updates.nid } : {}),
        ...(updates.branchId
          ? { branchId: String(updates.branchId).trim().slice(0, 80) }
          : {}),
        ...(updates.branchName
          ? { branchName: String(updates.branchName).trim().slice(0, 120) }
          : {}),
      };
      sqlite
        .prepare('UPDATE registrations SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(next), id);
      res.json({ registration: next });
    }
  );

  app.delete(
    '/api/workspace/registrations/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'pengajar') {
        res.status(403).json({ error: 'Hanya Team IT atau Pengajar yang dapat menghapus pendaftar.' });
        return;
      }
      sqlite
        .prepare('DELETE FROM registrations WHERE id = ?')
        .run(String(req.params.id || '').slice(0, 128));
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/workspace/registrations/:id/promote',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it' && actor.role !== 'pengajar') {
        res.status(403).json({ error: 'Hanya Team IT atau Pengajar yang dapat mempromosikan siswa.' });
        return;
      }
      const regId = String(req.params.id || '').slice(0, 128);
      const regRow = sqlite
        .prepare('SELECT data_json FROM registrations WHERE id = ?')
        .get(regId) as { data_json: string } | undefined;
      if (!regRow) {
        res.status(404).json({ error: 'Pendaftar tidak ditemukan.' });
        return;
      }
      const reg = JSON.parse(regRow.data_json) as StudentRegistration;
      const { student, pii } = req.body as {
        student: Student;
        pii: StudentSensitivePii;
      };
      const finalBranchId = String(student.branchId || reg.branchId || 'pusat').slice(0, 80);
      const finalBranchName = String(
        student.branchName || reg.branchName || 'Sekretariat Pusat'
      ).slice(0, 120);
      const cleanStudent: Student = {
        ...student,
        branchId: finalBranchId,
        branchName: finalBranchName,
      };
      sqlite
        .prepare('INSERT OR REPLACE INTO students (id, data_json, pii_json) VALUES (?, ?, ?)')
        .run(cleanStudent.id, JSON.stringify(cleanStudent), JSON.stringify(pii));
      const updatedReg: StudentRegistration = {
        ...reg,
        status: 'DITERIMA',
        linkedStudentId: cleanStudent.id,
        nid: cleanStudent.nid,
        branchId: finalBranchId,
        branchName: finalBranchName,
      };
      sqlite
        .prepare('UPDATE registrations SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(updatedReg), regId);
      res.json({ student: cleanStudent, pii, registration: updatedReg });
    }
  );

  app.put(
    '/api/workspace/attendance/session',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (
        actor.role !== 'team_it' &&
        actor.role !== 'admin' &&
        actor.role !== 'pengajar'
      ) {
        res.status(403).json({
          error: 'Hanya Team IT, Admin, atau Pengajar yang dapat membuka/menutup absen.',
        });
        return;
      }
      const payload = req.body as AttendanceSession;
      sqlite
        .prepare('INSERT OR REPLACE INTO attendance_session (id, data_json) VALUES (?, ?)')
        .run('main', JSON.stringify(payload));
      res.json({ session: payload });
    }
  );

  app.post(
    '/api/workspace/attendance/check-in',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const sessRow = sqlite
        .prepare('SELECT data_json FROM attendance_session WHERE id = ?')
        .get('main') as { data_json: string } | undefined;
      const session = sessRow
        ? (JSON.parse(sessRow.data_json) as AttendanceSession)
        : null;
      if (!session || !session.isActive) {
        res.status(403).json({
          error: 'Sesi absen belum diaktifkan oleh Admin, Pengajar, atau Team IT.',
        });
        return;
      }
      const record = req.body as AttendanceRecord;
      if (
        actor.role === 'murid' &&
        !actor.linkedStudentIds.includes(record.studentId)
      ) {
        res.status(403).json({
          error: 'Anda hanya dapat mengisi absen untuk akun murid tertaut Anda.',
        });
        return;
      }
      const cleanRecord: AttendanceRecord = {
        ...record,
        studentUid: actor.uid,
        status: 'HADIR',
        method: 'QR_SCAN',
      };
      sqlite
        .prepare('INSERT OR REPLACE INTO attendance_records (id, data_json) VALUES (?, ?)')
        .run(cleanRecord.id, JSON.stringify(cleanRecord));
      res.json({ record: cleanRecord });
    }
  );

  app.put(
    '/api/workspace/attendance/manual',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (
        actor.role !== 'team_it' &&
        actor.role !== 'admin' &&
        actor.role !== 'pengajar'
      ) {
        res.status(403).json({
          error: 'Hanya Team IT, Admin, atau Pengajar yang dapat mencatat kehadiran manual.',
        });
        return;
      }
      const record = req.body as AttendanceRecord & { status: AttendanceStatus };
      sqlite
        .prepare('INSERT OR REPLACE INTO attendance_records (id, data_json) VALUES (?, ?)')
        .run(record.id, JSON.stringify(record));
      res.json({ record });
    }
  );

  return app;
}
