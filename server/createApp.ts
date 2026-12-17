import 'dotenv/config';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createVerify,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { type CompatDatabase, openCompatDatabase } from './compatDb.ts';
import type {
  Assessment,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  FinanceAccessLevel,
  GenderType,
  PaymentMethod,
  PaymentStatus,
  ProgramType,
  SiteConfigData,
  Student,
  StudentPayment,
  StudentRegistration,
  StudentSensitivePii,
  SyncConfig,
  TemporaryAccount,
  TemporaryAccountCredentialExport,
  UserRole,
} from '../src/types.ts';
import { formatBirthPlaceDate } from '../src/lib/birthInfo.ts';
import {
  PRIMARY_BRANCH_ID,
  PRIMARY_BRANCH_LABEL,
  isCentralBranchId,
  resolveBranchSelection,
  resolveRegistrationBranch,
  resolveStudentBranch,
} from '../src/lib/branches.ts';
import {
  buildKesamaptaan2026AssessmentRecord,
  buildKesamaptaan2026DefaultPii,
  buildKesamaptaan2026RegistrationId,
  buildKesamaptaan2026RegistrationRecord,
  buildKesamaptaan2026StudentRecord,
  computeMissingKesamaptaan2026Plan,
} from '../src/data/kesamaptaan2026Dataset.ts';
import { isCompetencyCategory } from '../src/lib/categories.ts';
import { recomputeAllAssessmentRankings } from '../src/lib/rankings.ts';
import {
  buildMan3NganjukDec2026Assessments,
  buildMan3NganjukNov2026Bundle,
  MAN3_NGANJUK_BRANCH_ID,
  MAN3_NGANJUK_BRANCH_NAME,
} from '../src/data/man3NganjukNov2026.ts';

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

let sqlite: CompatDatabase;
let SESSION_SECRET = '';

function resolveSessionSecret(db: CompatDatabase): string {
  const fromEnv = (process.env.TEMP_SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  const existingRow = db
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
  db
    .prepare('INSERT OR REPLACE INTO app_kv (key, value_json) VALUES (?, ?)')
    .run('session_secret', JSON.stringify(generated));
  return generated;
}

function initializeDatabaseSchema(db: CompatDatabase): void {
  db.exec(`
  CREATE TABLE IF NOT EXISTS temp_accounts (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    encrypted_password TEXT,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL,
    finance_access TEXT NOT NULL,
    linked_student_ids TEXT NOT NULL,
    branch_id TEXT,
    branch_name TEXT,
    can_edit_biodata INTEGER NOT NULL DEFAULT 0,
    can_edit_grades INTEGER NOT NULL DEFAULT 0,
    pin_hash TEXT,
    encrypted_pin TEXT,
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
}

function ensureWorkspaceTablesInitialized(): void {
  const cleanEmptyRow = sqlite
    .prepare("SELECT value_json FROM app_kv WHERE key = 'clean_empty_data_2026_v2'")
    .get() as { value_json: string } | undefined;

  if (!cleanEmptyRow) {
    sqlite.exec(`
      DELETE FROM students;
      DELETE FROM assessments;
      DELETE FROM payments;
      DELETE FROM registrations;
      DELETE FROM attendance_records;
      UPDATE temp_accounts SET linked_student_ids = '[]';
    `);
    const existingSessRow = sqlite
      .prepare('SELECT data_json FROM attendance_session WHERE id = ?')
      .get('main') as { data_json: string } | undefined;
    if (existingSessRow?.data_json) {
      try {
        const parsedSess = JSON.parse(existingSessRow.data_json) as AttendanceSession;
        const resetSess: AttendanceSession = {
          ...parsedSess,
          isActive: false,
          activatedAtIso: '',
          updatedBy: 'system',
        };
        sqlite
          .prepare('UPDATE attendance_session SET data_json = ? WHERE id = ?')
          .run(JSON.stringify(resetSess), 'main');
      } catch {
        // Re-created below if corrupted
      }
    }
    const existingCfgRow = sqlite
      .prepare("SELECT value_json FROM app_kv WHERE key = 'site_config'")
      .get() as { value_json: string } | undefined;
    if (existingCfgRow?.value_json) {
      try {
        const parsedCfg = JSON.parse(existingCfgRow.value_json) as SiteConfigData;
        if (Array.isArray(parsedCfg.branches)) {
          const hasLegacy = parsedCfg.branches.some(
            (b) => b?.id === 'cabang-panam' || b?.id === 'cabang-marpoyan'
          );
          if (hasLegacy) {
            const nextBranches = [
              {
                id: 'man-3-nganjuk',
                name: 'MAN 3 Nganjuk',
                address:
                  '7XWX+6JF, Jl. Bolawi No.49, Baleturi, Kec. Prambon, Kabupaten Nganjuk, Jawa Timur 64484',
                latitude: -7.704497,
                longitude: 111.999002,
                locationNotes:
                  'Cabang MAN 3 Nganjuk — Jl. Bolawi No.49, Baleturi, Kec. Prambon, Kabupaten Nganjuk, Jawa Timur 64484.',
                phone: '-',
                whatsapp: '',
                operatingHours: 'Senin – Sabtu · 07.00 – 17.30 WIB',
              },
              ...parsedCfg.branches.filter(
                (b) =>
                  b?.id !== 'cabang-panam' &&
                  b?.id !== 'cabang-marpoyan' &&
                  b?.id !== 'man-3-nganjuk'
              ),
            ];
            sqlite
              .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('site_config', ?)")
              .run(JSON.stringify({ ...parsedCfg, branches: nextBranches }));
          }
        }
      } catch {
        // Ignore invalid stored site_config JSON
      }
    }
    sqlite
      .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('launch_zeroed_2026_v1', ?)")
      .run(JSON.stringify(true));
    sqlite
      .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('clean_empty_data_2026_v2', ?)")
      .run(JSON.stringify(true));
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
      scheduleEnabled: false,
      openTime: '06:30',
      closeTime: '09:00',
      lateAfterTime: '07:30',
      requireLocation: true,
      locationMode: 'BRANCH_AUTO',
      maxRadiusMeters: 150,
      updatedBy: 'system',
    };
    sqlite
      .prepare('INSERT INTO attendance_session (id, data_json) VALUES (?, ?)')
      .run('main', JSON.stringify(initialSession));
  }

  const tempCols = sqlite
    .prepare('PRAGMA table_info(temp_accounts)')
    .all() as Array<{ name: string }>;
  const existingColNames = new Set(tempCols.map((c) => c.name));
  if (!existingColNames.has('encrypted_password')) {
    sqlite.exec('ALTER TABLE temp_accounts ADD COLUMN encrypted_password TEXT');
  }
  if (!existingColNames.has('branch_id')) {
    sqlite.exec('ALTER TABLE temp_accounts ADD COLUMN branch_id TEXT');
  }
  if (!existingColNames.has('branch_name')) {
    sqlite.exec('ALTER TABLE temp_accounts ADD COLUMN branch_name TEXT');
  }
  if (!existingColNames.has('can_edit_biodata')) {
    sqlite.exec(
      'ALTER TABLE temp_accounts ADD COLUMN can_edit_biodata INTEGER NOT NULL DEFAULT 0'
    );
  }
  if (!existingColNames.has('can_edit_grades')) {
    sqlite.exec(
      'ALTER TABLE temp_accounts ADD COLUMN can_edit_grades INTEGER NOT NULL DEFAULT 0'
    );
  }
  if (!existingColNames.has('pin_hash')) {
    sqlite.exec('ALTER TABLE temp_accounts ADD COLUMN pin_hash TEXT');
  }
  if (!existingColNames.has('encrypted_pin')) {
    sqlite.exec('ALTER TABLE temp_accounts ADD COLUMN encrypted_pin TEXT');
  }

  // Automatic startup seeding of old 2026 demo dataset remains disabled.
  const man3NganjukSeedRow = sqlite
    .prepare("SELECT value_json FROM app_kv WHERE key = 'man3_nganjuk_nov_2026_v1'")
    .get() as { value_json: string } | undefined;

  if (!man3NganjukSeedRow) {
    const bundle = buildMan3NganjukNov2026Bundle('system-import');
    const insertStuStmt = sqlite.prepare(
      'INSERT OR IGNORE INTO students (id, data_json, pii_json) VALUES (?, ?, ?)'
    );
    const insertRegStmt = sqlite.prepare(
      'INSERT OR IGNORE INTO registrations (id, data_json) VALUES (?, ?)'
    );
    const upsertAssStmt = sqlite.prepare(
      'INSERT OR REPLACE INTO assessments (id, data_json) VALUES (?, ?)'
    );
    for (const stu of bundle.students) {
      const pii = bundle.piiMap[stu.id];
      insertStuStmt.run(stu.id, JSON.stringify(stu), JSON.stringify(pii));
    }
    for (const reg of bundle.registrations) {
      insertRegStmt.run(reg.id, JSON.stringify(reg));
    }
    for (const ass of bundle.assessments) {
      upsertAssStmt.run(ass.id, JSON.stringify(ass));
    }
    sqlite
      .prepare(
        "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('man3_nganjuk_nov_2026_v1', ?)"
      )
      .run(JSON.stringify(true));
  }

  const unlimitedAccountsRow = sqlite
    .prepare("SELECT value_json FROM app_kv WHERE key = 'temp_accounts_unlimited_v1'")
    .get() as { value_json: string } | undefined;

  if (!unlimitedAccountsRow) {
    sqlite.exec('UPDATE temp_accounts SET expires_at = NULL WHERE expires_at IS NOT NULL');
    sqlite
      .prepare(
        "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('temp_accounts_unlimited_v1', ?)"
      )
      .run(JSON.stringify(true));
  }

  // Idempotent import of December 2026 Kesamaptaan scores for matching participants
  const man3DecRow = sqlite
    .prepare("SELECT value_json FROM app_kv WHERE key = 'man3_nganjuk_dec_2026_v1'")
    .get() as { value_json: string } | undefined;

  if (!man3DecRow) {
    const allStudents = getAllFromJsonTable<Student>('students');
    const studentIdSet = new Set(allStudents.map((s) => s.id));
    const existingAssessments = getAllFromJsonTable<Assessment>('assessments');
    const mergedMap = new Map<string, Assessment>(
      existingAssessments.map((a) => [a.id, a])
    );
    const decAssessments = buildMan3NganjukDec2026Assessments('system-import').filter(
      (a) => studentIdSet.has(a.studentId)
    );
    for (const decAss of decAssessments) {
      mergedMap.set(decAss.id, decAss);
    }
    const rankedAll = recomputeAllAssessmentRankings(
      Array.from(mergedMap.values()),
      allStudents
    );
    const upsertAssStmt = sqlite.prepare(
      'INSERT OR REPLACE INTO assessments (id, data_json) VALUES (?, ?)'
    );
    for (const ass of rankedAll) {
      upsertAssStmt.run(ass.id, JSON.stringify(ass));
    }
    sqlite
      .prepare(
        "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('man3_nganjuk_dec_2026_v1', ?)"
      )
      .run(JSON.stringify(true));
  }

  // Idempotent provisioning of Admin Cabang MAN 3 Nganjuk + Murid & Orang Tua accounts
  const man3AccountsRow = sqlite
    .prepare("SELECT value_json FROM app_kv WHERE key = 'man3_nganjuk_accounts_v1'")
    .get() as { value_json: string } | undefined;

  if (!man3AccountsRow) {
    const generateReadablePassword = (length = 8): string => {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
      const bytes = randomBytes(length);
      let out = '';
      for (let i = 0; i < length; i += 1) {
        out += alphabet[bytes[i] % alphabet.length];
      }
      return out;
    };

    const pickStudentSlug = (name: string): string => {
      const words = name
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const meaningful =
        words.find((w) => w.length > 1 && w !== 'muhammad' && w !== 'moh' && w !== 'moch') ||
        words.find((w) => w.length > 1) ||
        words[0] ||
        'peserta';
      return meaningful.slice(0, 12);
    };

    const existingRows = sqlite
      .prepare('SELECT username, role, linked_student_ids FROM temp_accounts')
      .all() as Array<{ username: string; role: string; linked_student_ids: string }>;
    const usedUsernames = new Set(existingRows.map((r) => r.username));
    const existingStudentPairs = new Set<string>();
    for (const r of existingRows) {
      if (r.role === 'murid' || r.role === 'orang_tua') {
        for (const sid of parseLinkedIds(r.linked_student_ids)) {
          existingStudentPairs.add(`${r.role}:${sid}`);
        }
      }
    }

    const insertAccountStmt = sqlite.prepare(
      `INSERT INTO temp_accounts (
        id, username, password_hash, encrypted_password, display_name, role, finance_access,
        linked_student_ids, branch_id, branch_name, can_edit_biodata, can_edit_grades,
        pin_hash, encrypted_pin, status, expires_at, created_by, created_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'active', NULL, 'system-import', ?, NULL)`
    );
    const nowIso = new Date().toISOString();

    const ensureUniqueUsername = (base: string): string => {
      let candidate = sanitizeUsername(base) || 'akun';
      let suffix = 2;
      while (usedUsernames.has(candidate)) {
        candidate = sanitizeUsername(`${base}.${suffix}`);
        suffix += 1;
      }
      usedUsernames.add(candidate);
      return candidate;
    };

    // 1. Admin Cabang MAN 3 Nganjuk (if not already created)
    const hasMan3Admin = existingRows.some(
      (r) => r.role === 'admin' && r.username.includes('man3nganjuk')
    );
    if (!hasMan3Admin && !usedUsernames.has('admin.man3nganjuk')) {
      const adminUsername = ensureUniqueUsername('admin.man3nganjuk');
      const adminPass = generateReadablePassword(8);
      insertAccountStmt.run(
        `tmp-admin-${randomBytes(5).toString('hex')}`,
        adminUsername,
        hashPassword(adminPass),
        encryptTempPassword(adminPass),
        `Admin Cabang ${MAN3_NGANJUK_BRANCH_NAME}`,
        'admin',
        'none',
        '[]',
        MAN3_NGANJUK_BRANCH_ID,
        MAN3_NGANJUK_BRANCH_NAME,
        0,
        0,
        nowIso
      );
    }

    // 2. Murid & Orang Tua accounts for every student
    const allStudents = getAllFromJsonTable<Student>('students').sort((a, b) => {
      const ao = a.registrationOrder ?? 999999;
      const bo = b.registrationOrder ?? 999999;
      if (ao !== bo) return ao - bo;
      return a.name.localeCompare(b.name);
    });
    const siteCfg = getSiteConfigFromDb();

    allStudents.forEach((stu, idx) => {
      const seq =
        typeof stu.registrationOrder === 'number' && stu.registrationOrder > 0
          ? String(Math.floor(stu.registrationOrder)).padStart(3, '0')
          : String(idx + 1).padStart(3, '0');
      const slug = pickStudentSlug(stu.name);
      const branch = resolveStudentBranch(stu, siteCfg);

      if (!existingStudentPairs.has(`murid:${stu.id}`)) {
        const stuUsername = ensureUniqueUsername(`${slug}.${seq}`);
        const stuPass = generateReadablePassword(8);
        insertAccountStmt.run(
          `tmp-murid-${randomBytes(5).toString('hex')}`,
          stuUsername,
          hashPassword(stuPass),
          encryptTempPassword(stuPass),
          stu.name,
          'murid',
          'none',
          JSON.stringify([stu.id]),
          branch.branchId,
          branch.branchName,
          0,
          0,
          nowIso
        );
      }

      if (!existingStudentPairs.has(`orang_tua:${stu.id}`)) {
        const parentUsername = ensureUniqueUsername(`ortu.${slug}.${seq}`);
        const parentPass = generateReadablePassword(8);
        insertAccountStmt.run(
          `tmp-orang_tua-${randomBytes(5).toString('hex')}`,
          parentUsername,
          hashPassword(parentPass),
          encryptTempPassword(parentPass),
          `Wali ${stu.name}`.slice(0, 120),
          'orang_tua',
          'none',
          JSON.stringify([stu.id]),
          branch.branchId,
          branch.branchName,
          0,
          0,
          nowIso
        );
      }
    });

    sqlite
      .prepare(
        "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('man3_nganjuk_accounts_v1', ?)"
      )
      .run(JSON.stringify(true));
  }
}

function syncKesamaptaan2026IntoSqlite(actorUid: string): {
  addedStudents: number;
  addedAssessments: number;
  addedRegistrations: number;
} {
  const existingStudents: Student[] = [];
  for (const row of sqlite.prepare('SELECT data_json FROM students').all() as Array<{
    data_json: string;
  }>) {
    try {
      existingStudents.push(JSON.parse(row.data_json) as Student);
    } catch {
      // Ignore malformed rows
    }
  }

  const existingAssessments: Assessment[] = [];
  for (const row of sqlite.prepare('SELECT data_json FROM assessments').all() as Array<{
    data_json: string;
  }>) {
    try {
      existingAssessments.push(JSON.parse(row.data_json) as Assessment);
    } catch {
      // Ignore malformed rows
    }
  }

  const existingRegistrations: StudentRegistration[] = [];
  for (const row of sqlite.prepare('SELECT data_json FROM registrations').all() as Array<{
    data_json: string;
  }>) {
    try {
      existingRegistrations.push(JSON.parse(row.data_json) as StudentRegistration);
    } catch {
      // Ignore malformed rows
    }
  }

  const plan = computeMissingKesamaptaan2026Plan({
    students: existingStudents,
    assessments: existingAssessments,
    registrations: existingRegistrations,
  });

  const insertStuStmt = sqlite.prepare(
    'INSERT OR IGNORE INTO students (id, data_json, pii_json) VALUES (?, ?, ?)'
  );
  const insertRegStmt = sqlite.prepare(
    'INSERT OR IGNORE INTO registrations (id, data_json) VALUES (?, ?)'
  );
  const upsertAssStmt = sqlite.prepare(
    'INSERT OR REPLACE INTO assessments (id, data_json) VALUES (?, ?)'
  );

  const nextStudents = [...existingStudents];
  let addedStudents = 0;
  for (const meta of plan.studentsToCreate) {
    const stu = buildKesamaptaan2026StudentRecord(meta, actorUid);
    const pii = buildKesamaptaan2026DefaultPii(meta);
    const sRes = insertStuStmt.run(stu.id, JSON.stringify(stu), JSON.stringify(pii));
    if (Number(sRes.changes || 0) > 0) {
      addedStudents += 1;
      nextStudents.push(stu);
    }
  }

  let addedRegistrations = 0;
  for (const item of plan.registrationsToCreate) {
    const baseReg = buildKesamaptaan2026RegistrationRecord(item.meta, [actorUid]);
    const reg: StudentRegistration = {
      ...baseReg,
      linkedStudentId: item.linkedStudentId,
    };
    const rRes = insertRegStmt.run(reg.id, JSON.stringify(reg));
    if (Number(rRes.changes || 0) > 0) {
      addedRegistrations += 1;
    }
  }

  const newAssessments = plan.assessmentsToCreate.map((item) =>
    buildKesamaptaan2026AssessmentRecord(item.grade, actorUid, item.resolvedStudent)
  );
  const newAssIdSet = new Set(newAssessments.map((a) => a.id));
  const kesTotalByStuPeriod = new Map(
    newAssessments.map((a) => [`${a.studentId}::${a.period}`, a.totalNilai])
  );

  const syncedExistingAssessments = existingAssessments.map((a) => {
    if (!isCompetencyCategory(a.category) || a.kebugaran !== undefined) return a;
    const kesTotal = kesTotalByStuPeriod.get(`${a.studentId}::${a.period}`);
    if (kesTotal === undefined) return a;
    const keb = Number(kesTotal.toFixed(2));
    const skd = a.skdTotal ?? (a.twk ?? 0) + (a.tiu ?? 0) + (a.tkp ?? 0);
    const waw = a.wawancara ?? 0;
    const newFinal = Number(
      (0.6 * ((skd * 100) / 550) + (0.15 * keb + 0.15 * waw)).toFixed(3)
    );
    return {
      ...a,
      kebugaran: keb,
      finalScore: newFinal,
      totalNilai: newFinal,
      updatedBy: actorUid,
    };
  });

  const combinedRanked = recomputeAllAssessmentRankings(
    [...syncedExistingAssessments, ...newAssessments],
    nextStudents
  );
  const prevById = new Map(existingAssessments.map((a) => [a.id, a]));

  for (const ass of combinedRanked) {
    const prev = prevById.get(ass.id);
    if (
      newAssIdSet.has(ass.id) ||
      !prev ||
      prev.ranking !== ass.ranking ||
      prev.branchRanking !== ass.branchRanking ||
      prev.kebugaran !== ass.kebugaran ||
      prev.totalNilai !== ass.totalNilai
    ) {
      upsertAssStmt.run(ass.id, JSON.stringify(ass));
    }
  }

  return {
    addedStudents,
    addedAssessments: newAssessments.length,
    addedRegistrations,
  };
}

let serverDbInitialized = false;

function ensureServerDatabaseReady(): void {
  if (serverDbInitialized && sqlite) return;
  const db = openCompatDatabase();
  sqlite = db;
  initializeDatabaseSchema(db);
  SESSION_SECRET = resolveSessionSecret(db);
  ensureWorkspaceTablesInitialized();
  serverDbInitialized = true;
}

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

const TEMP_CREDENTIAL_KEY = createHash('sha256')
  .update(`bc-temp-cred-key:${SESSION_SECRET}`)
  .digest();

function encryptTempPassword(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', TEMP_CREDENTIAL_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptTempPassword(stored?: string | null): string {
  if (!stored || typeof stored !== 'string') return '';
  const parts = stored.split(':');
  if (parts.length !== 4 || parts[0] !== 'gcm') return '';
  try {
    const [, ivHex, tagHex, encHex] = parts;
    const decipher = createDecipheriv(
      'aes-256-gcm',
      TEMP_CREDENTIAL_KEY,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

function sanitizeOptionalBranch(
  rawId: unknown,
  rawName: unknown
): { branchId?: string; branchName?: string } {
  const branchId =
    typeof rawId === 'string' ? rawId.trim().slice(0, 80) : '';
  const branchName =
    typeof rawName === 'string' ? rawName.trim().slice(0, 120) : '';
  return {
    ...(branchId ? { branchId } : {}),
    ...(branchName ? { branchName } : {}),
  };
}

function safeEqualStrings(a: string, b: string): boolean {
  const da = createHash('sha256').update(a).digest();
  const dbHash = createHash('sha256').update(b).digest();
  return timingSafeEqual(da, dbHash);
}

function getSiteConfigFromDb(): SiteConfigData | null {
  const kvRow = sqlite
    .prepare("SELECT value_json FROM app_kv WHERE key = 'site_config'")
    .get() as { value_json: string } | undefined;
  if (!kvRow?.value_json) return null;
  try {
    return JSON.parse(kvRow.value_json) as SiteConfigData;
  } catch {
    return null;
  }
}

function isCentralAdminActor(
  actor: Pick<SessionActor, 'role' | 'branchId' | 'branchName'>,
  siteConfig?: SiteConfigData | null
): boolean {
  if (actor.role !== 'admin') return false;
  const resolved = resolveBranchSelection(siteConfig, actor.branchId, actor.branchName);
  return isCentralBranchId(resolved.branchId);
}

function resolveActorAdminBranch(
  actor: Pick<SessionActor, 'role' | 'branchId' | 'branchName'>,
  siteConfig?: SiteConfigData | null
): { branchId: string; branchName: string } | null {
  if (actor.role !== 'admin') return null;
  const resolved = resolveBranchSelection(siteConfig, actor.branchId, actor.branchName);
  if (isCentralBranchId(resolved.branchId)) return null;
  return resolved;
}

const PIN_REGEX = /^\d{6}$/;
const PIN_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const PIN_RATE_LIMIT_MAX_ATTEMPTS = 5;
const PIN_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const pinAttemptTracker = new Map<string, { count: number; resetAt: number }>();

function sanitizeSixDigitPin(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return PIN_REGEX.test(trimmed) ? trimmed : '';
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'local';
}

function checkPinRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const entry = pinAttemptTracker.get(key);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (Date.now() >= entry.resetAt) {
    pinAttemptTracker.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= PIN_RATE_LIMIT_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordPinFailure(key: string): number {
  const now = Date.now();
  const existing = pinAttemptTracker.get(key);
  if (!existing || now >= existing.resetAt) {
    pinAttemptTracker.set(key, {
      count: 1,
      resetAt: now + PIN_RATE_LIMIT_WINDOW_MS,
    });
    return PIN_RATE_LIMIT_MAX_ATTEMPTS - 1;
  }
  existing.count += 1;
  pinAttemptTracker.set(key, existing);
  return Math.max(0, PIN_RATE_LIMIT_MAX_ATTEMPTS - existing.count);
}

function clearPinFailures(key: string): void {
  pinAttemptTracker.delete(key);
}

function getEnvTeamItPinHash(): string | null {
  const kvRow = sqlite
    .prepare("SELECT value_json FROM app_kv WHERE key = 'env_teamit_pin_hash'")
    .get() as { value_json: string } | undefined;
  if (!kvRow?.value_json) return null;
  try {
    const parsed = JSON.parse(kvRow.value_json);
    return typeof parsed === 'string' && parsed.startsWith('scrypt:') ? parsed : null;
  } catch {
    return null;
  }
}

function setEnvTeamItPinHash(pinHash: string): void {
  sqlite
    .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('env_teamit_pin_hash', ?)")
    .run(JSON.stringify(pinHash));
}

interface SignedPinChallengePayload {
  kind: 'temp' | 'env_teamit';
  uid: string;
  username: string;
  requiresPinSetup: boolean;
  exp: number;
}

function signPinChallengeToken(payload: SignedPinChallengePayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', SESSION_SECRET).update(`pin:${body}`).digest('base64url');
  return `bc1pin.${body}.${sig}`;
}

function verifyPinChallengeToken(token: string): SignedPinChallengePayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'bc1pin') return null;
  const [, body, sig] = parts;
  const expectedSig = createHmac('sha256', SESSION_SECRET)
    .update(`pin:${body}`)
    .digest('base64url');
  const bufSig = Buffer.from(sig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (bufSig.length !== bufExpected.length || !timingSafeEqual(bufSig, bufExpected)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as SignedPinChallengePayload;
    if (!parsed.uid || !parsed.username || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface SessionActor {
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
  branchId?: string;
  branchName?: string;
  canEditBiodata?: boolean;
  canEditGrades?: boolean;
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
  encrypted_password: string | null;
  display_name: string;
  role: UserRole;
  finance_access: FinanceAccessLevel;
  linked_student_ids: string;
  branch_id: string | null;
  branch_name: string | null;
  can_edit_biodata?: number | null;
  can_edit_grades?: number | null;
  pin_hash?: string | null;
  encrypted_pin?: string | null;
  status: 'active' | 'disabled';
  expires_at: string | null;
  created_by: string;
  created_at: string;
  last_login_at: string | null;
}

function parseLinkedIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    // Ignore parse error
  }
  return [];
}

function toPublicTempAccount(row: TempAccountRow): TemporaryAccount {
  const linked = parseLinkedIds(row.linked_student_ids);
  const isCentral = row.role === 'admin' && isCentralBranchId(row.branch_id);
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    financeAccess:
      row.role === 'team_it' || isCentral
        ? 'manage'
        : row.role === 'admin'
        ? 'none'
        : row.finance_access,
    linkedStudentIds: linked,
    ...(row.branch_id ? { branchId: row.branch_id } : {}),
    ...(row.branch_name ? { branchName: row.branch_name } : {}),
    canEditBiodata:
      row.role === 'team_it' || isCentral
        ? true
        : row.role === 'admin'
        ? Boolean(row.can_edit_biodata)
        : false,
    canEditGrades:
      row.role === 'team_it' || isCentral
        ? true
        : row.role === 'admin'
        ? Boolean(row.can_edit_grades)
        : false,
    hasPin: Boolean(row.pin_hash),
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

function hasAnyTeamItAccount(): boolean {
  if (getEnvTeamItCreds()) return true;
  const row = sqlite
    .prepare("SELECT id FROM temp_accounts WHERE role = 'team_it' LIMIT 1")
    .get() as { id: string } | undefined;
  return Boolean(row);
}

function issueTempAccountSession(row: TempAccountRow) {
  const pub = toPublicTempAccount(row);
  const siteCfg = getSiteConfigFromDb();
  const resolvedBranch =
    pub.role === 'admin'
      ? resolveBranchSelection(siteCfg, pub.branchId, pub.branchName)
      : sanitizeOptionalBranch(pub.branchId, pub.branchName);
  const isCentral =
    pub.role === 'admin' && isCentralBranchId(resolvedBranch.branchId);
  const effectiveFinance: FinanceAccessLevel =
    pub.role === 'team_it' || isCentral
      ? 'manage'
      : pub.role === 'admin'
      ? 'none'
      : pub.financeAccess;
  const canEditBiodata =
    pub.role === 'team_it' || isCentral
      ? true
      : pub.role === 'admin'
      ? Boolean(pub.canEditBiodata)
      : false;
  const canEditGrades =
    pub.role === 'team_it' || isCentral
      ? true
      : pub.role === 'admin'
      ? Boolean(pub.canEditGrades)
      : false;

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
    ...(resolvedBranch.branchId ? { branchId: resolvedBranch.branchId } : {}),
    ...(resolvedBranch.branchName ? { branchName: resolvedBranch.branchName } : {}),
    canEditBiodata,
    canEditGrades,
    kind: 'temp',
    exp: expMs,
  });

  return {
    token,
    user: {
      uid: pub.id,
      username: pub.username,
      displayName: pub.displayName,
      role: pub.role,
      financeAccess: effectiveFinance,
      linkedStudentIds: pub.linkedStudentIds,
      ...(resolvedBranch.branchId ? { branchId: resolvedBranch.branchId } : {}),
      ...(resolvedBranch.branchName ? { branchName: resolvedBranch.branchName } : {}),
      canEditBiodata,
      canEditGrades,
      hasPin: Boolean(row.pin_hash),
      status: 'active' as const,
      expiresAt: pub.expiresAt,
    },
  };
}

function issueEnvTeamItSession(envCreds: { username: string; passcode: string }) {
  const uid = `env-teamit-${envCreds.username}`;
  const exp = Date.now() + TOKEN_TTL_MS;
  const token = signSessionToken({
    uid,
    username: envCreds.username,
    displayName: 'Team IT Utama',
    role: 'team_it',
    financeAccess: 'manage',
    linkedStudentIds: [],
    branchId: PRIMARY_BRANCH_ID,
    branchName: PRIMARY_BRANCH_LABEL,
    canEditBiodata: true,
    canEditGrades: true,
    kind: 'env_teamit',
    exp,
  });
  return {
    token,
    user: {
      uid,
      username: envCreds.username,
      displayName: 'Team IT Utama',
      role: 'team_it' as const,
      financeAccess: 'manage' as const,
      linkedStudentIds: [] as string[],
      branchId: PRIMARY_BRANCH_ID,
      branchName: PRIMARY_BRANCH_LABEL,
      canEditBiodata: true,
      canEditGrades: true,
      hasPin: Boolean(getEnvTeamItPinHash()),
      status: 'active' as const,
      expiresAt: null,
    },
  };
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
        branchId?: { stringValue?: string };
        branchName?: { stringValue?: string };
        canEditBiodata?: { booleanValue?: boolean };
        canEditGrades?: { booleanValue?: boolean };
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
    const fbBranch =
      roleVal === 'admin'
        ? resolveBranchSelection(
            getSiteConfigFromDb(),
            fields.branchId?.stringValue,
            fields.branchName?.stringValue
          )
        : sanitizeOptionalBranch(
            fields.branchId?.stringValue,
            fields.branchName?.stringValue
          );
    const isFbCentralAdmin =
      roleVal === 'admin' && isCentralBranchId(fbBranch.branchId);

    return {
      uid: payload.sub,
      username: payload.email || payload.sub,
      displayName: fields.displayName?.stringValue || payload.name || 'Pengguna',
      role: roleVal,
      financeAccess:
        roleVal === 'team_it' || isFbCentralAdmin
          ? 'manage'
          : roleVal === 'admin' || roleVal === 'murid' || roleVal === 'orang_tua'
          ? 'none'
          : finVal,
      linkedStudentIds: linked,
      ...(fbBranch.branchId ? { branchId: fbBranch.branchId } : {}),
      ...(fbBranch.branchName ? { branchName: fbBranch.branchName } : {}),
      canEditBiodata:
        roleVal === 'team_it' || isFbCentralAdmin
          ? true
          : roleVal === 'admin'
          ? Boolean(fields.canEditBiodata?.booleanValue)
          : false,
      canEditGrades:
        roleVal === 'team_it' || isFbCentralAdmin
          ? true
          : roleVal === 'admin'
          ? Boolean(fields.canEditGrades?.booleanValue)
          : false,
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
        branchId: PRIMARY_BRANCH_ID,
        branchName: PRIMARY_BRANCH_LABEL,
        canEditBiodata: true,
        canEditGrades: true,
        hasPin: Boolean(getEnvTeamItPinHash()),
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
    const resolvedBranch =
      pub.role === 'admin'
        ? resolveBranchSelection(getSiteConfigFromDb(), pub.branchId, pub.branchName)
        : sanitizeOptionalBranch(pub.branchId, pub.branchName);
    const isCentral =
      pub.role === 'admin' && isCentralBranchId(resolvedBranch.branchId);

    return {
      uid: pub.id,
      username: pub.username,
      displayName: pub.displayName,
      role: pub.role,
      financeAccess:
        pub.role === 'team_it' || isCentral
          ? 'manage'
          : pub.role === 'admin' || pub.role === 'murid' || pub.role === 'orang_tua'
          ? 'none'
          : pub.financeAccess,
      linkedStudentIds: pub.linkedStudentIds,
      ...(resolvedBranch.branchId ? { branchId: resolvedBranch.branchId } : {}),
      ...(resolvedBranch.branchName ? { branchName: resolvedBranch.branchName } : {}),
      canEditBiodata:
        pub.role === 'team_it' || isCentral
          ? true
          : pub.role === 'admin'
          ? Boolean(pub.canEditBiodata)
          : false,
      canEditGrades:
        pub.role === 'team_it' || isCentral
          ? true
          : pub.role === 'admin'
          ? Boolean(pub.canEditGrades)
          : false,
      hasPin: Boolean(row.pin_hash),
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

function computeExpiryIso(_durationHours?: unknown): string | null {
  return null;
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
  ensureServerDatabaseReady();
  const app = express();
  app.use((req: Request & { _body?: boolean }, _res: Response, next: NextFunction) => {
    if (req.body !== undefined && req._body !== true) {
      if (Buffer.isBuffer(req.body)) {
        const text = req.body.toString('utf8').trim();
        if (text.startsWith('{') || text.startsWith('[')) {
          try {
            req.body = JSON.parse(text);
          } catch {
            // Let express.json handle malformed payloads
          }
        }
      } else if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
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

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, dbMode: sqlite.mode });
  });

  // =========================================================================
  // 1. Temporary Auth Endpoints (Server-Side Scrypt Verification & Bootstrap)
  // =========================================================================
  app.get('/api/temp-auth/status', (_req: Request, res: Response) => {
    const envConfigured = Boolean(getEnvTeamItCreds());
    const hasTeamItAccount = hasAnyTeamItAccount();
    const bootstrapRequired = !envConfigured && !hasTeamItAccount;
    res.json({ bootstrapRequired, envConfigured, hasTeamItAccount });
  });

  app.post('/api/temp-auth/bootstrap', (req: Request, res: Response) => {
    const envCreds = getEnvTeamItCreds();
    if (envCreds || hasAnyTeamItAccount()) {
      res.status(409).json({
        error:
          'Akun Team IT pertama sudah dibuat (maksimal 1x). Gunakan form masuk atau fitur lupa/reset pada akun yang ada.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const username = sanitizeUsername(body.username);
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    const pin = sanitizeSixDigitPin(body.pin);
    const displayName =
      (typeof body.displayName === 'string' ? body.displayName.trim() : '').slice(
        0,
        120
      ) || 'Team IT Utama';
    const durationHours =
      body.durationHours === undefined ? null : body.durationHours;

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
    if (!pin) {
      res.status(400).json({
        error: 'PIN keamanan wajib terdiri dari tepat 6 angka (contoh: 123456).',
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
    const encryptedPassword = encryptTempPassword(password);
    const pinHash = hashPassword(pin);
    const encryptedPin = encryptTempPassword(pin);

    sqlite
      .prepare(
        `INSERT INTO temp_accounts (
          id, username, password_hash, encrypted_password, display_name, role, finance_access,
          linked_student_ids, branch_id, branch_name, can_edit_biodata, can_edit_grades,
          pin_hash, encrypted_pin, status, expires_at, created_by, created_at, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        username,
        passwordHash,
        encryptedPassword,
        displayName,
        'team_it',
        'manage',
        '[]',
        'pusat',
        'Sekretariat Pusat',
        pinHash,
        encryptedPin,
        'active',
        expiresAt,
        'self-bootstrap',
        nowIso,
        nowIso
      );

    const created = sqlite
      .prepare('SELECT * FROM temp_accounts WHERE id = ?')
      .get(id) as unknown as TempAccountRow;
    res.status(201).json(issueTempAccountSession(created));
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
      const limitStatus = checkPinRateLimit(`${getClientIp(req)}:${envCreds.username}`);
      if (!limitStatus.allowed) {
        res.status(429).json({
          error: `Terlalu banyak percobaan PIN salah. Silakan coba lagi dalam ${Math.ceil(
            limitStatus.retryAfterSec / 60
          )} menit.`,
        });
        return;
      }
      const uid = `env-teamit-${envCreds.username}`;
      const existingPinHash = getEnvTeamItPinHash();
      const requiresPinSetup = !existingPinHash;
      const challengeToken = signPinChallengeToken({
        kind: 'env_teamit',
        uid,
        username: envCreds.username,
        requiresPinSetup,
        exp: Date.now() + PIN_CHALLENGE_TTL_MS,
      });
      res.json({
        requiresPin: true,
        requiresPinSetup,
        challengeToken,
        userPreview: {
          uid,
          username: envCreds.username,
          displayName: 'Team IT Utama',
          role: 'team_it',
        },
      });
      return;
    }

    const row = sqlite
      .prepare('SELECT * FROM temp_accounts WHERE username = ?')
      .get(username) as TempAccountRow | undefined;

    if (!row) {
      if (!envCreds && !hasAnyTeamItAccount()) {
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

    const limitStatus = checkPinRateLimit(`${getClientIp(req)}:${row.username}`);
    if (!limitStatus.allowed) {
      res.status(429).json({
        error: `Terlalu banyak percobaan PIN salah. Silakan coba lagi dalam ${Math.ceil(
          limitStatus.retryAfterSec / 60
        )} menit.`,
      });
      return;
    }

    const requiresPinSetup = !row.pin_hash;
    const challengeToken = signPinChallengeToken({
      kind: 'temp',
      uid: row.id,
      username: row.username,
      requiresPinSetup,
      exp: Date.now() + PIN_CHALLENGE_TTL_MS,
    });

    res.json({
      requiresPin: true,
      requiresPinSetup,
      challengeToken,
      userPreview: {
        uid: row.id,
        username: row.username,
        displayName: row.display_name,
        role: row.role,
      },
    });
  });

  app.post('/api/temp-auth/verify-pin', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const challengeToken =
      typeof body.challengeToken === 'string' ? body.challengeToken.trim() : '';
    const pin = sanitizeSixDigitPin(body.pin);

    if (!challengeToken) {
      res.status(400).json({ error: 'Sesi verifikasi PIN tidak ditemukan.' });
      return;
    }
    const challenge = verifyPinChallengeToken(challengeToken);
    if (!challenge) {
      res.status(401).json({
        error: 'Sesi verifikasi PIN sudah kedaluwarsa. Silakan masukkan ulang username & password.',
      });
      return;
    }
    if (!pin) {
      res.status(400).json({
        error: 'PIN keamanan wajib terdiri dari tepat 6 angka.',
      });
      return;
    }

    const limitKey = `${getClientIp(req)}:${challenge.username}`;
    const limitStatus = checkPinRateLimit(limitKey);
    if (!limitStatus.allowed) {
      res.status(429).json({
        error: `Terlalu banyak percobaan PIN salah. Silakan coba lagi dalam ${Math.ceil(
          limitStatus.retryAfterSec / 60
        )} menit.`,
      });
      return;
    }

    if (challenge.kind === 'env_teamit') {
      const envCreds = getEnvTeamItCreds();
      if (!envCreds || envCreds.username !== challenge.username) {
        res.status(401).json({ error: 'Konfigurasi akun Team IT tidak cocok.' });
        return;
      }
      const existingPinHash = getEnvTeamItPinHash();
      if (challenge.requiresPinSetup) {
        if (!existingPinHash) {
          setEnvTeamItPinHash(hashPassword(pin));
        } else if (!verifyPasswordHash(pin, existingPinHash)) {
          res.status(401).json({ error: 'PIN sudah pernah diatur dan tidak cocok.' });
          return;
        }
      } else {
        if (!existingPinHash || !verifyPasswordHash(pin, existingPinHash)) {
          const remaining = recordPinFailure(limitKey);
          res.status(remaining === 0 ? 429 : 401).json({
            error:
              remaining === 0
                ? 'PIN salah terlalu sering. Verifikasi dikunci sementara selama 5 menit.'
                : `PIN 6 angka salah. Sisa percobaan: ${remaining} kali.`,
          });
          return;
        }
      }
      clearPinFailures(limitKey);
      res.json(issueEnvTeamItSession(envCreds));
      return;
    }

    const row = sqlite
      .prepare('SELECT * FROM temp_accounts WHERE id = ?')
      .get(challenge.uid) as TempAccountRow | undefined;
    if (!row || row.status !== 'active' || isRowExpired(row.expires_at)) {
      res.status(403).json({ error: 'Akun sudah tidak aktif atau tidak ditemukan.' });
      return;
    }

    if (challenge.requiresPinSetup) {
      if (!row.pin_hash) {
        const pinHash = hashPassword(pin);
        const encPin = encryptTempPassword(pin);
        sqlite
          .prepare('UPDATE temp_accounts SET pin_hash = ?, encrypted_pin = ? WHERE id = ?')
          .run(pinHash, encPin, row.id);
      } else if (!verifyPasswordHash(pin, row.pin_hash)) {
        res.status(401).json({ error: 'PIN sudah diatur sebelumnya dan tidak cocok.' });
        return;
      }
    } else {
      if (!row.pin_hash || !verifyPasswordHash(pin, row.pin_hash)) {
        const remaining = recordPinFailure(limitKey);
        res.status(remaining === 0 ? 429 : 401).json({
          error:
            remaining === 0
              ? 'PIN salah terlalu sering. Verifikasi dikunci sementara selama 5 menit.'
              : `PIN 6 angka salah. Sisa percobaan: ${remaining} kali.`,
        });
        return;
      }
    }

    clearPinFailures(limitKey);
    const nowIso = new Date().toISOString();
    sqlite
      .prepare('UPDATE temp_accounts SET last_login_at = ? WHERE id = ?')
      .run(nowIso, row.id);
    const updatedRow = sqlite
      .prepare('SELECT * FROM temp_accounts WHERE id = ?')
      .get(row.id) as unknown as TempAccountRow;
    res.json(issueTempAccountSession(updatedRow));
  });

  app.post('/api/temp-auth/pin', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.actor!;
    if (actor.authType === 'firebase') {
      res.status(400).json({
        error: 'Akun Google Workspace tidak menggunakan PIN 6 angka lokal.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const newPin = sanitizeSixDigitPin(body.newPin);
    const currentPin = typeof body.currentPin === 'string' ? body.currentPin.trim() : '';
    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword.trim() : '';

    if (!newPin) {
      res.status(400).json({ error: 'PIN baru wajib terdiri dari tepat 6 angka.' });
      return;
    }

    if (actor.authType === 'env_teamit') {
      const envCreds = getEnvTeamItCreds();
      const existingPinHash = getEnvTeamItPinHash();
      if (existingPinHash) {
        const pinOk = currentPin ? verifyPasswordHash(currentPin, existingPinHash) : false;
        const passOk =
          envCreds && currentPassword
            ? safeEqualStrings(currentPassword, envCreds.passcode)
            : false;
        if (!pinOk && !passOk) {
          res.status(401).json({
            error: 'Masukkan PIN lama atau password akun dengan benar untuk mengubah PIN.',
          });
          return;
        }
      }
      setEnvTeamItPinHash(hashPassword(newPin));
      res.json({ ok: true });
      return;
    }

    const row = sqlite
      .prepare('SELECT * FROM temp_accounts WHERE id = ?')
      .get(actor.uid) as TempAccountRow | undefined;
    if (!row) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }

    if (row.pin_hash) {
      const pinOk = currentPin ? verifyPasswordHash(currentPin, row.pin_hash) : false;
      const passOk = currentPassword
        ? verifyPasswordHash(currentPassword, row.password_hash)
        : false;
      if (!pinOk && !passOk) {
        res.status(401).json({
          error: 'Masukkan PIN lama atau password saat ini dengan benar.',
        });
        return;
      }
    }

    const pinHash = hashPassword(newPin);
    const encPin = encryptTempPassword(newPin);
    sqlite
      .prepare('UPDATE temp_accounts SET pin_hash = ?, encrypted_pin = ? WHERE id = ?')
      .run(pinHash, encPin, row.id);
    res.json({ ok: true });
  });

  app.get('/api/temp-auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: req.actor });
  });

  // =========================================================================
  // 2. Temporary Accounts Management (Team IT only)
  // =========================================================================
  app.get(
    '/api/temp-accounts',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({
          error: 'Hanya Team IT yang dapat mengakses daftar akun sistem.',
        });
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
      if (role === 'team_it' && hasAnyTeamItAccount()) {
        res.status(409).json({
          error:
            'Akun username & password Team IT hanya dapat dibuat 1x saja. Gunakan Reset Password / PIN pada akun Team IT yang sudah ada.',
        });
        return;
      }

      const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
      let pinHash: string | null = null;
      let encryptedPin: string | null = null;
      if (role === 'team_it' && !sanitizeSixDigitPin(rawPin)) {
        res.status(400).json({
          error:
            'Akun Team IT wajib dilengkapi PIN pengaman kedua tepat 6 angka (0-9).',
        });
        return;
      }
      if (rawPin) {
        const cleanPin = sanitizeSixDigitPin(rawPin);
        if (!cleanPin) {
          res.status(400).json({
            error: 'PIN keamanan harus tepat 6 angka (0-9).',
          });
          return;
        }
        pinHash = hashPassword(cleanPin);
        encryptedPin = encryptTempPassword(cleanPin);
      }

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
      const encryptedPassword = encryptTempPassword(password);
      let { branchId, branchName } = sanitizeOptionalBranch(
        body.branchId,
        body.branchName
      );
      const siteCfg = getSiteConfigFromDb();
      if (role === 'admin') {
        const resolved = resolveBranchSelection(siteCfg, branchId, branchName);
        branchId = resolved.branchId;
        branchName = resolved.branchName;
      } else if (branchId || branchName) {
        const resolved = resolveBranchSelection(siteCfg, branchId, branchName);
        branchId = resolved.branchId;
        branchName = resolved.branchName;
      }
      if (!branchId && linkedStudentIds.length > 0) {
        const stuRow = sqlite
          .prepare('SELECT data_json FROM students WHERE id = ?')
          .get(linkedStudentIds[0]) as { data_json: string } | undefined;
        if (stuRow?.data_json) {
          try {
            const stu = JSON.parse(stuRow.data_json) as Student;
            const stuBranch = resolveStudentBranch(stu, siteCfg);
            branchId = stuBranch.branchId;
            branchName = stuBranch.branchName;
          } catch {
            // Ignore malformed student json
          }
        }
      }

      const isCentral = role === 'admin' && isCentralBranchId(branchId);
      const financeAccess: FinanceAccessLevel =
        role === 'team_it' || isCentral
          ? 'manage'
          : role === 'admin' || role === 'murid' || role === 'orang_tua'
          ? 'none'
          : rawFinance && VALID_FINANCE.has(rawFinance)
          ? rawFinance
          : defaultFinanceForRole(role);

      const canEditBiodataFlag =
        role === 'team_it' || isCentral
          ? 1
          : role === 'admin' && body.canEditBiodata === true
          ? 1
          : 0;
      const canEditGradesFlag =
        role === 'team_it' || isCentral
          ? 1
          : role === 'admin' && body.canEditGrades === true
          ? 1
          : 0;

      sqlite
        .prepare(
          `INSERT INTO temp_accounts (
            id, username, password_hash, encrypted_password, display_name, role, finance_access,
            linked_student_ids, branch_id, branch_name, can_edit_biodata, can_edit_grades,
            pin_hash, encrypted_pin, status, expires_at, created_by, created_at, last_login_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
        )
        .run(
          id,
          username,
          passwordHash,
          encryptedPassword,
          displayName,
          role,
          financeAccess,
          JSON.stringify(linkedStudentIds),
          branchId || null,
          branchName || null,
          canEditBiodataFlag,
          canEditGradesFlag,
          pinHash,
          encryptedPin,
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

  app.get(
    '/api/temp-accounts/export',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({
          error:
            'Hanya Team IT yang memiliki izin mengunduh daftar username & password.',
        });
        return;
      }

      const branchFilterRaw =
        typeof req.query.branchId === 'string' ? req.query.branchId.trim() : '';

      const rows = sqlite
        .prepare('SELECT * FROM temp_accounts ORDER BY created_at DESC')
        .all() as unknown as TempAccountRow[];

      const siteCfg = getSiteConfigFromDb();
      const studentsList = getAllFromJsonTable<Student>('students');
      const studentMap = new Map<string, Student>(
        studentsList.map((s) => [s.id, s])
      );

      const accounts: TemporaryAccountCredentialExport[] = rows.map((row) => {
        const pub = toPublicTempAccount(row);
        const linkedStudents = pub.linkedStudentIds
          .map((sid) => studentMap.get(sid))
          .filter((s): s is Student => Boolean(s))
          .map((s) => {
            const stuBranch = resolveStudentBranch(s, siteCfg);
            return {
              id: s.id,
              name: s.name,
              nid: s.nid,
              nis: s.nis,
              program: s.program,
              branchId: stuBranch.branchId,
              branchName: stuBranch.branchName,
            };
          });

        const primaryStu = linkedStudents[0];
        const resolvedBranch = primaryStu
          ? resolveBranchSelection(siteCfg, primaryStu.branchId, primaryStu.branchName)
          : resolveBranchSelection(siteCfg, pub.branchId, pub.branchName);

        const decrypted = decryptTempPassword(row.encrypted_password);
        return {
          ...pub,
          branchId: resolvedBranch.branchId,
          branchName: resolvedBranch.branchName,
          password: decrypted,
          hasStoredPassword: Boolean(decrypted),
          linkedStudents,
        };
      });

      const normalizedFilterId =
        branchFilterRaw && branchFilterRaw !== 'ALL'
          ? resolveBranchSelection(siteCfg, branchFilterRaw, branchFilterRaw).branchId
          : 'ALL';

      const filtered =
        normalizedFilterId !== 'ALL'
          ? accounts.filter(
              (acc) =>
                resolveBranchSelection(siteCfg, acc.branchId, acc.branchName).branchId ===
                normalizedFilterId
            )
          : accounts;

      res.json({ accounts: filtered });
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
      const financeAccess: FinanceAccessLevel = 'none';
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
      let { branchId: pairBranchId, branchName: pairBranchName } =
        sanitizeOptionalBranch(body.branchId, body.branchName);
      if (!pairBranchId) {
        const stuRow = sqlite
          .prepare('SELECT data_json FROM students WHERE id = ?')
          .get(studentId) as { data_json: string } | undefined;
        if (stuRow?.data_json) {
          try {
            const stu = JSON.parse(stuRow.data_json) as Student;
            pairBranchId = stu.branchId || pairBranchId;
            pairBranchName = stu.branchName || pairBranchName;
          } catch {
            // Ignore malformed student json
          }
        }
      }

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
        const enc = encryptTempPassword(rawPass);
        if (match) {
          sqlite
            .prepare(
              `UPDATE temp_accounts
               SET username = ?, password_hash = ?, encrypted_password = ?, display_name = ?,
                   finance_access = ?, branch_id = COALESCE(?, branch_id),
                   branch_name = COALESCE(?, branch_name), status = 'active', expires_at = ?
               WHERE id = ?`
            )
            .run(
              uname,
              hash,
              enc,
              dName,
              financeAccess,
              pairBranchId || null,
              pairBranchName || null,
              expiresAt,
              match.id
            );
          const updated = sqlite
            .prepare('SELECT * FROM temp_accounts WHERE id = ?')
            .get(match.id) as unknown as TempAccountRow;
          return toPublicTempAccount(updated);
        } else {
          const newId = `tmp-${role}-${randomBytes(5).toString('hex')}`;
          sqlite
            .prepare(
              `INSERT INTO temp_accounts (
                id, username, password_hash, encrypted_password, display_name, role, finance_access,
                linked_student_ids, branch_id, branch_name, status, expires_at, created_by, created_at, last_login_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, NULL)`
            )
            .run(
              newId,
              uname,
              hash,
              enc,
              dName,
              role,
              financeAccess,
              linkedJson,
              pairBranchId || null,
              pairBranchName || null,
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
      if (
        nextRole === 'team_it' &&
        row.role !== 'team_it' &&
        hasAnyTeamItAccount()
      ) {
        res.status(409).json({
          error:
            'Akun Team IT hanya diperbolehkan 1x saja. Tidak dapat mengubah akun lain menjadi Team IT.',
        });
        return;
      }
      const nextStatus: 'active' | 'disabled' =
        body.status === 'active' || body.status === 'disabled'
          ? body.status
          : row.status;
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
      let nextEncryptedPassword = row.encrypted_password;
      if (typeof body.password === 'string' && body.password.trim()) {
        const rawPass = body.password.trim();
        if (rawPass.length < 6 || rawPass.length > 128) {
          res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
          return;
        }
        nextPasswordHash = hashPassword(rawPass);
        nextEncryptedPassword = encryptTempPassword(rawPass);
      }

      let nextPinHash = row.pin_hash ?? null;
      let nextEncryptedPin = row.encrypted_pin ?? null;
      if (body.clearPin === true) {
        nextPinHash = null;
        nextEncryptedPin = null;
      } else if (typeof body.pin === 'string' && body.pin.trim()) {
        const cleanPin = sanitizeSixDigitPin(body.pin);
        if (!cleanPin) {
          res.status(400).json({ error: 'PIN keamanan harus tepat 6 angka (0-9).' });
          return;
        }
        nextPinHash = hashPassword(cleanPin);
        nextEncryptedPin = encryptTempPassword(cleanPin);
      }

      const siteCfg = getSiteConfigFromDb();
      const branchPatch = sanitizeOptionalBranch(body.branchId, body.branchName);
      let nextBranchId =
        body.branchId !== undefined
          ? branchPatch.branchId || null
          : row.branch_id;
      let nextBranchName =
        body.branchName !== undefined
          ? branchPatch.branchName || null
          : row.branch_name;

      if (nextRole === 'admin' || body.branchId !== undefined || body.branchName !== undefined) {
        if (nextRole === 'admin' || nextBranchId || nextBranchName) {
          const resolved = resolveBranchSelection(
            siteCfg,
            nextBranchId,
            nextBranchName
          );
          nextBranchId = resolved.branchId;
          nextBranchName = resolved.branchName;
        }
      }

      const isNextCentral = nextRole === 'admin' && isCentralBranchId(nextBranchId);
      const nextFinance: FinanceAccessLevel =
        nextRole === 'team_it' || isNextCentral
          ? 'manage'
          : nextRole === 'admin' || nextRole === 'murid' || nextRole === 'orang_tua'
          ? 'none'
          : typeof body.financeAccess === 'string' &&
            VALID_FINANCE.has(body.financeAccess as FinanceAccessLevel)
          ? (body.financeAccess as FinanceAccessLevel)
          : row.finance_access;

      const nextCanEditBiodata =
        nextRole === 'team_it' || isNextCentral
          ? 1
          : nextRole === 'admin'
          ? typeof body.canEditBiodata === 'boolean'
            ? body.canEditBiodata
              ? 1
              : 0
            : row.can_edit_biodata
            ? 1
            : 0
          : 0;

      const nextCanEditGrades =
        nextRole === 'team_it' || isNextCentral
          ? 1
          : nextRole === 'admin'
          ? typeof body.canEditGrades === 'boolean'
            ? body.canEditGrades
              ? 1
              : 0
            : row.can_edit_grades
            ? 1
            : 0
          : 0;

      sqlite
        .prepare(
          `UPDATE temp_accounts
           SET display_name = ?, role = ?, finance_access = ?, linked_student_ids = ?,
               branch_id = ?, branch_name = ?, can_edit_biodata = ?, can_edit_grades = ?,
               pin_hash = ?, encrypted_pin = ?, status = ?, expires_at = ?,
               password_hash = ?, encrypted_password = ?
           WHERE id = ?`
        )
        .run(
          nextDisplayName,
          nextRole,
          nextFinance,
          nextLinked,
          nextBranchId,
          nextBranchName,
          nextCanEditBiodata,
          nextCanEditGrades,
          nextPinHash,
          nextEncryptedPin,
          nextStatus,
          nextExpiresAt,
          nextPasswordHash,
          nextEncryptedPassword,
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
    let highest = existingStudents.length;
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
      birthPlace: String(payload.birthPlace || '').trim().slice(0, 80),
      birthDate: String(payload.birthDate || '').trim().slice(0, 20),
      birthPlaceDate: (
        formatBirthPlaceDate(
          String(payload.birthPlace || '').trim().slice(0, 80),
          String(payload.birthDate || '').trim().slice(0, 20)
        ) || String(payload.birthPlaceDate || '').trim()
      ).slice(0, 120),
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
      const kvRow = sqlite
        .prepare("SELECT value_json FROM app_kv WHERE key = 'site_config'")
        .get() as { value_json: string } | undefined;
      const siteConfig = kvRow ? (JSON.parse(kvRow.value_json) as SiteConfigData) : null;
      const isCentral = isCentralAdminActor(actor, siteConfig);

      const isOperational =
        actor.role === 'team_it' ||
        actor.role === 'admin' ||
        actor.role === 'pengajar';
      const canReadPayments =
        actor.role === 'team_it' ||
        actor.role === 'bendahara' ||
        isCentral ||
        (actor.role !== 'admin' &&
          actor.role !== 'murid' &&
          actor.role !== 'orang_tua' &&
          (actor.financeAccess === 'view' || actor.financeAccess === 'manage'));

      const adminBranch = resolveActorAdminBranch(actor, siteConfig);
      const stuRows = sqlite
        .prepare('SELECT id, data_json, pii_json FROM students')
        .all() as { id: string; data_json: string; pii_json: string }[];

      const allowedStudentSet = new Set(actor.linkedStudentIds);
      const isScopedToLinked =
        actor.role === 'murid' || actor.role === 'orang_tua';

      const allRegistrations = getAllFromJsonTable<StudentRegistration>('registrations');
      const scopedRegistrations = adminBranch
        ? allRegistrations.filter(
            (r) =>
              resolveRegistrationBranch(r, siteConfig).branchId ===
              adminBranch.branchId
          )
        : allRegistrations;
      const branchRegisteredStudentIds = new Set(
        scopedRegistrations
          .map((r) => r.linkedStudentId)
          .filter((sid): sid is string => Boolean(sid))
      );

      const students: Student[] = [];
      const piiMap: Record<string, StudentSensitivePii> = {};
      for (const r of stuRows) {
        const s = JSON.parse(r.data_json) as Student;
        if (adminBranch) {
          const stuBranch = resolveStudentBranch(s, siteConfig);
          const inBranch =
            stuBranch.branchId === adminBranch.branchId ||
            branchRegisteredStudentIds.has(s.id);
          if (inBranch) {
            students.push(s);
            piiMap[s.id] = JSON.parse(r.pii_json) as StudentSensitivePii;
          }
        } else if (!isScopedToLinked || allowedStudentSet.has(s.id)) {
          students.push(s);
          piiMap[s.id] = JSON.parse(r.pii_json) as StudentSensitivePii;
        }
      }

      const branchStudentIdSet = new Set(students.map((s) => s.id));

      const allAssessments = getAllFromJsonTable<Assessment>('assessments');
      const assessments =
        actor.role === 'bendahara'
          ? []
          : isScopedToLinked
          ? allAssessments.filter(
              (a) => a.published && allowedStudentSet.has(a.studentId)
            )
          : adminBranch
          ? allAssessments.filter((a) => branchStudentIdSet.has(a.studentId))
          : allAssessments;

      const allPayments = getAllFromJsonTable<StudentPayment>('payments');
      const payments = !canReadPayments
        ? []
        : isScopedToLinked
        ? allPayments.filter((p) => allowedStudentSet.has(p.studentId))
        : adminBranch
        ? allPayments
            .filter((p) => branchStudentIdSet.has(p.studentId))
            .sort((a, b) => b.invoiceNo.localeCompare(a.invoiceNo))
        : allPayments.sort((a, b) => b.invoiceNo.localeCompare(a.invoiceNo));

      const registrations = isOperational
        ? scopedRegistrations.sort((a, b) => b.id.localeCompare(a.id))
        : isScopedToLinked
        ? allRegistrations
            .filter(
              (r) => r.linkedStudentId && allowedStudentSet.has(r.linkedStudentId)
            )
            .sort((a, b) => b.id.localeCompare(a.id))
        : [];

      const sessRow = sqlite
        .prepare('SELECT data_json FROM attendance_session WHERE id = ?')
        .get('main') as { data_json: string } | undefined;
      const attendanceSession = sessRow
        ? (JSON.parse(sessRow.data_json) as AttendanceSession)
        : null;

      const allAtt = getAllFromJsonTable<AttendanceRecord>('attendance_records');
      const attendanceRecords = isOperational
        ? (adminBranch
            ? allAtt.filter((r) => branchStudentIdSet.has(r.studentId))
            : allAtt
          ).sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso))
        : actor.role === 'murid'
        ? allAtt
            .filter(
              (r) =>
                r.studentUid === actor.uid || allowedStudentSet.has(r.studentId)
            )
            .sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso))
        : [];

      const canReadSyncConfig =
        actor.role === 'team_it' || actor.role === 'pengajar';
      const syncKvRow = canReadSyncConfig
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
      const siteCfg = getSiteConfigFromDb();
      const isCentral = isCentralAdminActor(actor, siteCfg);
      const canBranchEditGrades =
        actor.role === 'admin' && !isCentral && Boolean(actor.canEditGrades);
      if (actor.role !== 'team_it' && !isCentral && !canBranchEditGrades) {
        res.status(403).json({
          error:
            actor.role === 'admin'
              ? 'Izin edit nilai belum diaktifkan oleh Team IT untuk Admin Cabang ini.'
              : 'Hanya Team IT, Admin Pusat, atau Admin Cabang berizin yang dapat menyimpan/mengedit nilai rapot.',
        });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const body = req.body as Assessment;
      let resolvedBranchId = String(body.branchId || '').trim().slice(0, 80);
      let resolvedBranchName = String(body.branchName || '').trim().slice(0, 120);
      if (body.studentId) {
        const stuRow = sqlite
          .prepare('SELECT data_json FROM students WHERE id = ?')
          .get(body.studentId) as { data_json: string } | undefined;
        if (stuRow) {
          const stu = JSON.parse(stuRow.data_json) as Student;
          const stuBranch = resolveStudentBranch(stu, siteCfg);
          resolvedBranchId = stuBranch.branchId;
          resolvedBranchName = stuBranch.branchName;
        }
      }
      const adminBranch = resolveActorAdminBranch(actor, siteCfg);
      if (adminBranch) {
        const checkBranch = resolveBranchSelection(
          siteCfg,
          resolvedBranchId,
          resolvedBranchName
        );
        if (checkBranch.branchId !== adminBranch.branchId) {
          res.status(403).json({
            error: `Akses ditolak: Anda hanya dapat mengubah nilai peserta cabang ${adminBranch.branchName}.`,
          });
          return;
        }
        resolvedBranchId = adminBranch.branchId;
        resolvedBranchName = adminBranch.branchName;
      }
      const item: Assessment = {
        ...body,
        id,
        branchId: resolvedBranchId || PRIMARY_BRANCH_ID,
        branchName: resolvedBranchName || PRIMARY_BRANCH_LABEL,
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
      const siteCfg = getSiteConfigFromDb();
      const isCentral = isCentralAdminActor(actor, siteCfg);
      const canBranchEditGrades =
        actor.role === 'admin' && !isCentral && Boolean(actor.canEditGrades);
      if (actor.role !== 'team_it' && !isCentral && !canBranchEditGrades) {
        res.status(403).json({
          error:
            actor.role === 'admin'
              ? 'Izin edit nilai belum diaktifkan oleh Team IT untuk Admin Cabang ini.'
              : 'Hanya Team IT, Admin Pusat, atau Admin Cabang berizin yang dapat memperbarui nilai rapot secara massal.',
        });
        return;
      }
      const adminBranch = resolveActorAdminBranch(actor, siteCfg);
      const items = (req.body as { items?: Assessment[] }).items || [];
      const stuMap = new Map<string, Student>();
      const stuRows = sqlite
        .prepare('SELECT id, data_json FROM students')
        .all() as { id: string; data_json: string }[];
      for (const r of stuRows) {
        stuMap.set(r.id, JSON.parse(r.data_json) as Student);
      }
      if (adminBranch) {
        for (const item of items) {
          const stu = stuMap.get(item.studentId);
          const itemBranch = stu
            ? resolveStudentBranch(stu, siteCfg)
            : resolveBranchSelection(siteCfg, item.branchId, item.branchName);
          if (itemBranch.branchId !== adminBranch.branchId) {
            res.status(403).json({
              error: `Akses ditolak: salah satu peserta berada di cabang lain (bukan ${adminBranch.branchName}).`,
            });
            return;
          }
        }
      }
      const stmt = sqlite.prepare(
        'INSERT OR REPLACE INTO assessments (id, data_json) VALUES (?, ?)'
      );
      for (const item of items) {
        const stu = stuMap.get(item.studentId);
        const clean: Assessment = {
          ...item,
          branchId: String(
            adminBranch?.branchId || item.branchId || stu?.branchId || PRIMARY_BRANCH_ID
          ).slice(0, 80),
          branchName: String(
            adminBranch?.branchName ||
              item.branchName ||
              stu?.branchName ||
              PRIMARY_BRANCH_LABEL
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
      const siteCfg = getSiteConfigFromDb();
      const isCentral = isCentralAdminActor(actor, siteCfg);
      const canBranchEditGrades =
        actor.role === 'admin' && !isCentral && Boolean(actor.canEditGrades);
      if (
        actor.role !== 'team_it' &&
        actor.role !== 'pengajar' &&
        !isCentral &&
        !canBranchEditGrades
      ) {
        res.status(403).json({
          error: 'Hanya Team IT, Admin berizin, atau Pengajar yang dapat mengubah catatan.',
        });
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
      const adminBranch = resolveActorAdminBranch(actor, siteCfg);
      if (adminBranch) {
        const currentBranch = resolveBranchSelection(
          siteCfg,
          current.branchId,
          current.branchName
        );
        if (currentBranch.branchId !== adminBranch.branchId) {
          res.status(403).json({
            error: `Akses ditolak: hanya dapat mengubah catatan peserta cabang ${adminBranch.branchName}.`,
          });
          return;
        }
      }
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

  app.delete(
    '/api/workspace/assessments/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const isCentral = isCentralAdminActor(actor, getSiteConfigFromDb());
      if (actor.role !== 'team_it' && !isCentral) {
        res.status(403).json({
          error: 'Hanya Team IT atau Admin Pusat yang dapat menghapus data rapot peserta.',
        });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const existing = sqlite
        .prepare('SELECT id FROM assessments WHERE id = ?')
        .get(id) as { id: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Data rapot tidak ditemukan.' });
        return;
      }
      sqlite.prepare('DELETE FROM assessments WHERE id = ?').run(id);
      res.json({ ok: true });
    }
  );

  app.patch(
    '/api/workspace/students/:id/self-edit',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({
          error:
            'Hanya Team IT yang dapat mengatur izin ubah biodata peserta.',
        });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      const row = sqlite
        .prepare('SELECT data_json FROM students WHERE id = ?')
        .get(id) as { data_json: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Siswa tidak ditemukan.' });
        return;
      }
      const existingStu = JSON.parse(row.data_json) as Student;
      const enabled = Boolean(
        (req.body as { canSelfEditBiodata?: boolean }).canSelfEditBiodata
      );
      const nextStu: Student = {
        ...existingStu,
        canSelfEditBiodata: enabled,
      };
      sqlite
        .prepare('UPDATE students SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(nextStu), id);
      res.json({ student: nextStu });
    }
  );

  app.put(
    '/api/workspace/students/:id/nid',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const siteCfg = getSiteConfigFromDb();
      const isCentral = isCentralAdminActor(actor, siteCfg);
      if (actor.role !== 'team_it' && actor.role !== 'admin') {
        res.status(403).json({
          error: 'Hanya Team IT atau Admin yang dapat mengubah NID siswa.',
        });
        return;
      }
      if (actor.role === 'admin' && !isCentral && !actor.canEditBiodata) {
        res.status(403).json({
          error:
            'Izin edit biodata & NID belum diaktifkan oleh Team IT untuk Admin Cabang ini.',
        });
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
      const adminBranch = resolveActorAdminBranch(actor, siteCfg);
      if (
        adminBranch &&
        resolveStudentBranch(stu, siteCfg).branchId !== adminBranch.branchId
      ) {
        res.status(403).json({
          error: `Akses ditolak: siswa ini terdaftar di cabang lain (bukan ${adminBranch.branchName}).`,
        });
        return;
      }
      const next: Student = { ...stu, nid: cleanNid };
      sqlite
        .prepare('UPDATE students SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(next), id);
      res.json({ student: next });
    }
  );

  app.put(
    '/api/workspace/students/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const siteCfg = getSiteConfigFromDb();
      const isCentral = isCentralAdminActor(actor, siteCfg);
      const isLearnerActor =
        actor.role === 'murid' || actor.role === 'orang_tua';
      if (
        actor.role !== 'team_it' &&
        actor.role !== 'admin' &&
        !isLearnerActor
      ) {
        res.status(403).json({
          error: 'Anda tidak memiliki izin untuk mengubah biodata siswa.',
        });
        return;
      }
      if (actor.role === 'admin' && !isCentral && !actor.canEditBiodata) {
        res.status(403).json({
          error:
            'Izin edit biodata belum diaktifkan oleh Team IT untuk akun Admin Cabang ini.',
        });
        return;
      }
      const id = String(req.params.id || '').slice(0, 128);
      if (isLearnerActor && !actor.linkedStudentIds.includes(id)) {
        res.status(403).json({
          error: 'Akses ditolak: akun ini tidak tertaut ke peserta tersebut.',
        });
        return;
      }
      const row = sqlite
        .prepare('SELECT data_json, pii_json FROM students WHERE id = ?')
        .get(id) as { data_json: string; pii_json: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Siswa tidak ditemukan.' });
        return;
      }
      const existingStu = JSON.parse(row.data_json) as Student;
      if (isLearnerActor && !existingStu.canSelfEditBiodata) {
        res.status(403).json({
          error:
            'Izin ubah biodata belum diaktifkan oleh Team IT untuk peserta ini.',
        });
        return;
      }
      const adminBranch = resolveActorAdminBranch(actor, siteCfg);
      if (
        adminBranch &&
        resolveStudentBranch(existingStu, siteCfg).branchId !== adminBranch.branchId
      ) {
        res.status(403).json({
          error: `Akses ditolak: Anda hanya dapat mengelola peserta cabang ${adminBranch.branchName}.`,
        });
        return;
      }
      const existingPii = JSON.parse(row.pii_json) as StudentSensitivePii;
      const body = req.body as Partial<{
        name: string;
        nis: string;
        nid: string;
        gender: GenderType;
        program: ProgramType;
        batch: string;
        branchId: string;
        branchName: string;
        pii: Partial<StudentSensitivePii>;
        registration: Partial<import('../src/types.ts').StudentBiodataRegistrationPayload>;
      }>;

      const nextName = String(body.name ?? existingStu.name).trim().slice(0, 120);
      if (!nextName) {
        res.status(400).json({ error: 'Nama siswa tidak boleh kosong.' });
        return;
      }
      const rawNid = String(body.nid ?? existingStu.nid ?? existingStu.nis ?? '')
        .trim()
        .replace(/[^a-zA-Z0-9-]/g, '')
        .slice(0, 40);
      if (!rawNid) {
        res.status(400).json({ error: 'NID tidak valid.' });
        return;
      }

      const allStuRows = sqlite
        .prepare('SELECT id, data_json FROM students')
        .all() as Array<{ id: string; data_json: string }>;
      for (const r of allStuRows) {
        if (r.id === id) continue;
        const other = JSON.parse(r.data_json) as Student;
        const otherNid = (other.nid || other.nis || '').toLowerCase();
        if (otherNid && otherNid === rawNid.toLowerCase()) {
          res.status(409).json({
            error: `NID ${rawNid} sudah digunakan oleh ${other.name}.`,
          });
          return;
        }
      }

      const nextNis =
        String(body.nis ?? existingStu.nis ?? rawNid)
          .trim()
          .slice(0, 40) || rawNid;
      const nextGender: GenderType =
        body.gender === 'PUTRI' || body.gender === 'PUTRA'
          ? body.gender
          : existingStu.gender;
      const validPrograms = new Set<ProgramType>([
        'TNI',
        'POLRI',
        'KEDINASAN',
        'CPNS',
        'PPPK',
        'BUMN',
        'TNI/POLRI',
      ]);
      const nextProgram: ProgramType =
        body.program && validPrograms.has(body.program)
          ? body.program
          : existingStu.program;
      const nextBatch =
        String(body.batch ?? existingStu.batch).trim().slice(0, 40) ||
        'Gelombang I 2026';
      const resolvedRequestedBranch = adminBranch
        ? { branchId: adminBranch.branchId, branchName: adminBranch.branchName }
        : resolveBranchSelection(
            siteCfg,
            typeof body.branchId === 'string' ? body.branchId : existingStu.branchId,
            typeof body.branchName === 'string' ? body.branchName : existingStu.branchName
          );
      const nextBranchId = resolvedRequestedBranch.branchId || PRIMARY_BRANCH_ID;
      const nextBranchName = resolvedRequestedBranch.branchName || PRIMARY_BRANCH_LABEL;

      const nextStudent: Student = {
        ...existingStu,
        name: nextName,
        nis: nextNis,
        nid: rawNid,
        gender: nextGender,
        program: nextProgram,
        batch: nextBatch,
        branchId: nextBranchId,
        branchName: nextBranchName,
      };
      const nextPii: StudentSensitivePii = {
        parentName: String(
          body.pii?.parentName ?? existingPii.parentName ?? 'Belum diisi'
        )
          .trim()
          .slice(0, 120),
        parentPhone: String(body.pii?.parentPhone ?? existingPii.parentPhone ?? '-')
          .trim()
          .slice(0, 40),
        address: String(
          body.pii?.address ?? existingPii.address ?? 'Belum diisi'
        )
          .trim()
          .slice(0, 300),
        targetAcademy: String(
          body.pii?.targetAcademy ?? existingPii.targetAcademy ?? nextProgram
        )
          .trim()
          .slice(0, 120),
      };

      sqlite
        .prepare('UPDATE students SET data_json = ?, pii_json = ? WHERE id = ?')
        .run(JSON.stringify(nextStudent), JSON.stringify(nextPii), id);

      // Keep matching assessments and payments aligned with edited student biodata
      const updatedAssessments: Assessment[] = [];
      const assRows = sqlite
        .prepare('SELECT id, data_json FROM assessments')
        .all() as Array<{ id: string; data_json: string }>;
      const updAssStmt = sqlite.prepare('UPDATE assessments SET data_json = ? WHERE id = ?');
      for (const aRow of assRows) {
        const ass = JSON.parse(aRow.data_json) as Assessment;
        if (ass.studentId === id) {
          const updatedAss: Assessment = {
            ...ass,
            studentName: nextName,
            gender: nextGender,
            branchId: nextBranchId,
            branchName: nextBranchName,
            updatedBy: actor.uid,
          };
          updAssStmt.run(JSON.stringify(updatedAss), aRow.id);
          updatedAssessments.push(updatedAss);
        }
      }

      const updatedPayments: StudentPayment[] = [];
      const payRows = sqlite
        .prepare('SELECT id, data_json FROM payments')
        .all() as Array<{ id: string; data_json: string }>;
      const updPayStmt = sqlite.prepare('UPDATE payments SET data_json = ? WHERE id = ?');
      for (const pRow of payRows) {
        const pay = JSON.parse(pRow.data_json) as StudentPayment;
        if (pay.studentId === id) {
          const updatedPay: StudentPayment = {
            ...pay,
            studentName: nextName,
            nid: rawNid,
            program: nextProgram,
            updatedBy: actor.uid,
          };
          updPayStmt.run(JSON.stringify(updatedPay), pRow.id);
          updatedPayments.push(updatedPay);
        }
      }

      // Keep linked registration record aligned with edited student biodata
      let updatedRegistration: StudentRegistration | null = null;
      const regRows = sqlite
        .prepare('SELECT id, data_json FROM registrations')
        .all() as Array<{ id: string; data_json: string }>;
      const updRegStmt = sqlite.prepare('INSERT OR REPLACE INTO registrations (id, data_json) VALUES (?, ?)');
      const fallbackRegId = buildKesamaptaan2026RegistrationId(id);
      const regBody = body.registration;

      const buildMergedRegistration = (base?: StudentRegistration): StudentRegistration => {
        const regProgram: Exclude<ProgramType, 'TNI/POLRI'> =
          nextProgram !== 'TNI/POLRI'
            ? (nextProgram as Exclude<ProgramType, 'TNI/POLRI'>)
            : base?.program || 'TNI';
        const nextBirthPlace =
          regBody && typeof regBody.birthPlace === 'string'
            ? regBody.birthPlace.trim().slice(0, 80)
            : base?.birthPlace || '';
        const nextBirthDate =
          regBody && typeof regBody.birthDate === 'string'
            ? regBody.birthDate.trim().slice(0, 20)
            : base?.birthDate || '';
        const formattedBirth = formatBirthPlaceDate(nextBirthPlace, nextBirthDate);
        const nextBirthPlaceDate =
          formattedBirth || base?.birthPlaceDate || '-';
        const nextSchoolStatus =
          regBody &&
          (regBody.schoolStatus === 'LULUS' ||
            regBody.schoolStatus === 'MASIH_SEKOLAH' ||
            regBody.schoolStatus === '')
            ? regBody.schoolStatus
            : base?.schoolStatus || '';

        const prevEdu = base?.educationHistory || {
          sd: '',
          sdYear: '',
          smp: '',
          smpYear: '',
          sma: '',
          smaYear: '',
          pt: '',
          ptYear: '',
        };
        const incomingEdu = regBody?.educationHistory;

        return {
          id: base?.id || fallbackRegId,
          nid: rawNid,
          registrationOrder: base?.registrationOrder ?? existingStu.registrationOrder,
          registeredAtIso: base?.registeredAtIso ?? existingStu.registeredAtIso,
          branchId: nextBranchId,
          branchName: nextBranchName,
          program: regProgram,
          gender: nextGender,
          fullName: nextName,
          birthPlace: nextBirthPlace,
          birthDate: nextBirthDate,
          birthPlaceDate: nextBirthPlaceDate,
          ethnicity:
            regBody && typeof regBody.ethnicity === 'string'
              ? regBody.ethnicity.trim().slice(0, 60)
              : base?.ethnicity || '',
          religion:
            regBody && typeof regBody.religion === 'string'
              ? regBody.religion.trim().slice(0, 40)
              : base?.religion || '',
          address: nextPii.address || base?.address || '',
          phone:
            regBody && typeof regBody.phone === 'string'
              ? regBody.phone.trim().slice(0, 32)
              : base?.phone || '',
          parentPhone: nextPii.parentPhone || base?.parentPhone || '',
          email:
            regBody && typeof regBody.email === 'string'
              ? regBody.email.trim().slice(0, 160)
              : base?.email || '',
          fatherName:
            regBody && typeof regBody.fatherName === 'string'
              ? regBody.fatherName.trim().slice(0, 120)
              : nextPii.parentName || base?.fatherName || '',
          fatherJob:
            regBody && typeof regBody.fatherJob === 'string'
              ? regBody.fatherJob.trim().slice(0, 100)
              : base?.fatherJob || '',
          motherName:
            regBody && typeof regBody.motherName === 'string'
              ? regBody.motherName.trim().slice(0, 120)
              : base?.motherName || '',
          motherJob:
            regBody && typeof regBody.motherJob === 'string'
              ? regBody.motherJob.trim().slice(0, 100)
              : base?.motherJob || '',
          siblingNames:
            regBody && typeof regBody.siblingNames === 'string'
              ? regBody.siblingNames.trim().slice(0, 400)
              : base?.siblingNames || '',
          schoolStatus: nextSchoolStatus,
          schoolDetail:
            regBody && typeof regBody.schoolDetail === 'string'
              ? regBody.schoolDetail.trim().slice(0, 160)
              : base?.schoolDetail || '',
          educationHistory: {
            sd: String(incomingEdu?.sd ?? prevEdu.sd).trim().slice(0, 160),
            sdYear: String(incomingEdu?.sdYear ?? prevEdu.sdYear).trim().slice(0, 20),
            smp: String(incomingEdu?.smp ?? prevEdu.smp).trim().slice(0, 160),
            smpYear: String(incomingEdu?.smpYear ?? prevEdu.smpYear).trim().slice(0, 20),
            sma: String(incomingEdu?.sma ?? prevEdu.sma).trim().slice(0, 160),
            smaYear: String(incomingEdu?.smaYear ?? prevEdu.smaYear).trim().slice(0, 20),
            pt: String(incomingEdu?.pt ?? prevEdu.pt).trim().slice(0, 160),
            ptYear: String(incomingEdu?.ptYear ?? prevEdu.ptYear).trim().slice(0, 20),
          },
          courses: Array.isArray(regBody?.courses)
            ? regBody.courses.map((c) => String(c || '').trim().slice(0, 160)).filter(Boolean).slice(0, 10)
            : base?.courses || [],
          achievements: Array.isArray(regBody?.achievements)
            ? regBody.achievements.map((a) => String(a || '').trim().slice(0, 160)).filter(Boolean).slice(0, 10)
            : base?.achievements || [],
          photoDataUrl:
            regBody && typeof regBody.photoDataUrl === 'string'
              ? regBody.photoDataUrl.slice(0, 350000)
              : base?.photoDataUrl || '',
          customFields:
            regBody && regBody.customFields && typeof regBody.customFields === 'object'
              ? Object.fromEntries(
                  Object.entries(regBody.customFields)
                    .slice(0, 30)
                    .map(([k, v]) => [String(k).slice(0, 80), String(v || '').trim().slice(0, 300)])
                )
              : base?.customFields || {},
          status: base?.status || 'DITERIMA',
          adminNotes: base?.adminNotes,
          linkedStudentId: id,
          authorizedUids: base?.authorizedUids || [],
          createdAt: base?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      };

      for (const rRow of regRows) {
        const reg = JSON.parse(rRow.data_json) as StudentRegistration;
        if (reg.linkedStudentId === id || rRow.id === fallbackRegId) {
          const syncedReg = buildMergedRegistration(reg);
          updRegStmt.run(syncedReg.id, JSON.stringify(syncedReg));
          updatedRegistration = syncedReg;
          break;
        }
      }

      if (!updatedRegistration && regBody) {
        const createdReg = buildMergedRegistration(undefined);
        updRegStmt.run(createdReg.id, JSON.stringify(createdReg));
        updatedRegistration = createdReg;
      }

      res.json({
        student: nextStudent,
        pii: nextPii,
        updatedAssessments,
        updatedPayments,
        updatedRegistration,
      });
    }
  );

  app.post(
    '/api/workspace/import-november-2026',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const isCentral = isCentralAdminActor(actor, getSiteConfigFromDb());
      if (actor.role !== 'team_it' && actor.role !== 'pengajar' && !isCentral) {
        res.status(403).json({
          error:
            'Hanya Team IT, Admin Pusat, atau Pengajar yang dapat mengimpor data peserta & nilai Kesamaptaan 2026.',
        });
        return;
      }

      const result = syncKesamaptaan2026IntoSqlite(actor.uid);
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('november_2026_revisi_imported_v1', ?)"
        )
        .run(JSON.stringify(true));
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('november_2026_biodata_populated_v1', ?)"
        )
        .run(JSON.stringify(true));
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('kesamaptaan_okt_nov_des_2026_v1', ?)"
        )
        .run(JSON.stringify(true));
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('kesamaptaan_sep_des_2026_v1', ?)"
        )
        .run(JSON.stringify(true));

      res.json({ ok: true, ...result });
    }
  );

  app.put(
    '/api/workspace/payments/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const isCentral = isCentralAdminActor(actor, getSiteConfigFromDb());
      const canManageFinance =
        actor.role === 'team_it' ||
        actor.role === 'bendahara' ||
        isCentral ||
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
      const isCentral = isCentralAdminActor(actor, getSiteConfigFromDb());
      const canManageFinance =
        actor.role === 'team_it' ||
        actor.role === 'bendahara' ||
        isCentral ||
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
      const isCentral = isCentralAdminActor(actor, getSiteConfigFromDb());
      const canManageFinance =
        actor.role === 'team_it' ||
        actor.role === 'bendahara' ||
        isCentral ||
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
      const currentCfg = getSiteConfigFromDb();
      const isCentral = isCentralAdminActor(actor, currentCfg);
      if (actor.role !== 'team_it' && !isCentral) {
        res.status(403).json({ error: 'Hanya Team IT yang dapat mengubah pengaturan bimbel.' });
        return;
      }
      const incomingCfg = req.body as SiteConfigData;
      const nextCfg: SiteConfigData =
        actor.role === 'team_it'
          ? incomingCfg
          : {
              ...(currentCfg || incomingCfg),
              formFields: Array.isArray(incomingCfg?.formFields)
                ? incomingCfg.formFields
                : currentCfg?.formFields || [],
              updatedBy: actor.uid,
            };
      sqlite
        .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('site_config', ?)")
        .run(JSON.stringify(nextCfg));
      res.json({ siteConfig: nextCfg });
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
      if (
        actor.role !== 'team_it' &&
        actor.role !== 'admin' &&
        actor.role !== 'pengajar'
      ) {
        res.status(403).json({
          error: 'Hanya Team IT, Admin, atau Pengajar yang dapat memproses pendaftaran.',
        });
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
      const siteCfgReg = getSiteConfigFromDb();
      const adminBranchReg = resolveActorAdminBranch(actor, siteCfgReg);
      if (
        adminBranchReg &&
        resolveRegistrationBranch(current, siteCfgReg).branchId !==
          adminBranchReg.branchId
      ) {
        res.status(403).json({
          error: `Akses ditolak: pendaftar ini berada di cabang lain (bukan ${adminBranchReg.branchName}).`,
        });
        return;
      }
      const updates = req.body as Partial<StudentRegistration>;
      const isCentralReg = isCentralAdminActor(actor, siteCfgReg);
      const isStatusOnlyPatch = Object.keys(updates).every(
        (key) =>
          key === 'status' || key === 'adminNotes' || key === 'linkedStudentId'
      );
      if (actor.role === 'admin' && !isCentralReg && !actor.canEditBiodata) {
        res.status(403).json({
          error:
            'Izin edit biodata & pendaftaran belum diaktifkan oleh Team IT untuk Admin Cabang ini.',
        });
        return;
      }
      if (
        !isStatusOnlyPatch &&
        actor.role !== 'team_it' &&
        actor.role !== 'admin'
      ) {
        res.status(403).json({
          error:
            'Hanya Team IT atau Admin berizin yang dapat mengubah profil, biodata, atau NID siswa.',
        });
        return;
      }

      if (typeof updates.nid === 'string') {
        const cleanNid = updates.nid
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]+/g, '')
          .slice(0, 40);
        if (!cleanNid) {
          res.status(400).json({ error: 'NID tidak boleh kosong.' });
          return;
        }
        const stuRows = sqlite
          .prepare('SELECT id, data_json FROM students')
          .all() as Array<{ id: string; data_json: string }>;
        for (const sRow of stuRows) {
          const stu = JSON.parse(sRow.data_json) as Student;
          if (
            sRow.id !== current.linkedStudentId &&
            (stu.nid || stu.nis || '').toLowerCase() === cleanNid.toLowerCase()
          ) {
            res.status(409).json({
              error: `NID ${cleanNid} sudah digunakan oleh ${stu.name}.`,
            });
            return;
          }
        }
        const regRows = sqlite
          .prepare('SELECT id, data_json FROM registrations')
          .all() as Array<{ id: string; data_json: string }>;
        for (const rRow of regRows) {
          const other = JSON.parse(rRow.data_json) as StudentRegistration;
          if (
            rRow.id !== id &&
            (other.nid || '').toLowerCase() === cleanNid.toLowerCase()
          ) {
            res.status(409).json({
              error: `NID ${cleanNid} sudah digunakan oleh ${other.fullName}.`,
            });
            return;
          }
        }
        updates.nid = cleanNid;
      }

      const validRegPrograms = new Set([
        'TNI',
        'POLRI',
        'KEDINASAN',
        'CPNS',
        'PPPK',
        'BUMN',
      ]);
      const validGenders = new Set(['PUTRA', 'PUTRI']);
      const validStatuses = new Set(['BARU', 'DITERIMA', 'CADANGAN', 'DITOLAK']);
      const validSchoolStatuses = new Set(['LULUS', 'MASIH_SEKOLAH', '']);

      const nextBirthPlace =
        typeof updates.birthPlace === 'string'
          ? updates.birthPlace.trim().slice(0, 80)
          : current.birthPlace;
      const nextBirthDate =
        typeof updates.birthDate === 'string'
          ? updates.birthDate.trim().slice(0, 20)
          : current.birthDate;
      const computedBirthPlaceDate =
        typeof updates.birthPlaceDate === 'string'
          ? updates.birthPlaceDate.trim().slice(0, 120)
          : formatBirthPlaceDate(nextBirthPlace, nextBirthDate) || current.birthPlaceDate;

      const next: StudentRegistration = {
        ...current,
        ...(typeof updates.fullName === 'string' && updates.fullName.trim()
          ? { fullName: updates.fullName.trim().slice(0, 120) }
          : {}),
        ...(typeof updates.program === 'string' && validRegPrograms.has(updates.program)
          ? { program: updates.program as StudentRegistration['program'] }
          : {}),
        ...(typeof updates.gender === 'string' && validGenders.has(updates.gender)
          ? { gender: updates.gender as GenderType }
          : {}),
        ...(nextBirthPlace !== undefined ? { birthPlace: nextBirthPlace } : {}),
        ...(nextBirthDate !== undefined ? { birthDate: nextBirthDate } : {}),
        birthPlaceDate: computedBirthPlaceDate,
        ...(typeof updates.ethnicity === 'string'
          ? { ethnicity: updates.ethnicity.trim().slice(0, 60) }
          : {}),
        ...(typeof updates.religion === 'string'
          ? { religion: updates.religion.trim().slice(0, 40) }
          : {}),
        ...(typeof updates.address === 'string'
          ? { address: updates.address.trim().slice(0, 400) }
          : {}),
        ...(typeof updates.phone === 'string'
          ? { phone: updates.phone.trim().slice(0, 32) }
          : {}),
        ...(typeof updates.parentPhone === 'string'
          ? { parentPhone: updates.parentPhone.trim().slice(0, 32) }
          : {}),
        ...(typeof updates.email === 'string'
          ? { email: updates.email.trim().slice(0, 160) }
          : {}),
        ...(typeof updates.fatherName === 'string'
          ? { fatherName: updates.fatherName.trim().slice(0, 120) }
          : {}),
        ...(typeof updates.fatherJob === 'string'
          ? { fatherJob: updates.fatherJob.trim().slice(0, 100) }
          : {}),
        ...(typeof updates.motherName === 'string'
          ? { motherName: updates.motherName.trim().slice(0, 120) }
          : {}),
        ...(typeof updates.motherJob === 'string'
          ? { motherJob: updates.motherJob.trim().slice(0, 100) }
          : {}),
        ...(typeof updates.siblingNames === 'string'
          ? { siblingNames: updates.siblingNames.trim().slice(0, 400) }
          : {}),
        ...(typeof updates.schoolStatus === 'string' &&
        validSchoolStatuses.has(updates.schoolStatus)
          ? { schoolStatus: updates.schoolStatus }
          : {}),
        ...(typeof updates.schoolDetail === 'string'
          ? { schoolDetail: updates.schoolDetail.trim().slice(0, 160) }
          : {}),
        ...(updates.educationHistory && typeof updates.educationHistory === 'object'
          ? {
              educationHistory: {
                sd: String(updates.educationHistory.sd || '').trim().slice(0, 160),
                sdYear: String(updates.educationHistory.sdYear || '').trim().slice(0, 20),
                smp: String(updates.educationHistory.smp || '').trim().slice(0, 160),
                smpYear: String(updates.educationHistory.smpYear || '').trim().slice(0, 20),
                sma: String(updates.educationHistory.sma || '').trim().slice(0, 160),
                smaYear: String(updates.educationHistory.smaYear || '').trim().slice(0, 20),
                pt: String(updates.educationHistory.pt || '').trim().slice(0, 160),
                ptYear: String(updates.educationHistory.ptYear || '').trim().slice(0, 20),
              },
            }
          : {}),
        ...(Array.isArray(updates.courses)
          ? {
              courses: updates.courses
                .map((c) => String(c || '').trim().slice(0, 160))
                .filter(Boolean)
                .slice(0, 10),
            }
          : {}),
        ...(Array.isArray(updates.achievements)
          ? {
              achievements: updates.achievements
                .map((a) => String(a || '').trim().slice(0, 160))
                .filter(Boolean)
                .slice(0, 10),
            }
          : {}),
        ...(typeof updates.status === 'string' && validStatuses.has(updates.status)
          ? { status: updates.status }
          : {}),
        ...(updates.adminNotes !== undefined
          ? { adminNotes: String(updates.adminNotes || '').trim().slice(0, 1000) }
          : {}),
        ...(updates.linkedStudentId
          ? { linkedStudentId: String(updates.linkedStudentId).slice(0, 128) }
          : {}),
        ...(updates.nid ? { nid: updates.nid } : {}),
        ...(adminBranchReg
          ? {
              branchId: adminBranchReg.branchId,
              branchName: adminBranchReg.branchName,
            }
          : {
              ...(updates.branchId
                ? { branchId: String(updates.branchId).trim().slice(0, 80) }
                : {}),
              ...(updates.branchName
                ? { branchName: String(updates.branchName).trim().slice(0, 120) }
                : {}),
            }),
      };

      sqlite
        .prepare('UPDATE registrations SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(next), id);

      // Keep linked Student, PII, Assessments, and Payments synchronized
      let updatedStudent: Student | null = null;
      let updatedPii: StudentSensitivePii | null = null;
      const updatedAssessments: Assessment[] = [];
      const updatedPayments: StudentPayment[] = [];

      if (next.linkedStudentId) {
        const stuRow = sqlite
          .prepare('SELECT data_json, pii_json FROM students WHERE id = ?')
          .get(next.linkedStudentId) as
          | { data_json: string; pii_json: string }
          | undefined;
        if (stuRow) {
          const curStu = JSON.parse(stuRow.data_json) as Student;
          const curPii = JSON.parse(stuRow.pii_json) as StudentSensitivePii;
          const nextBranchId = next.branchId || curStu.branchId || 'pusat';
          const nextBranchName =
            next.branchName || curStu.branchName || 'Sekretariat Pusat';
          const nextStuNid = next.nid || curStu.nid || curStu.nis;
          const nextProgram: ProgramType =
            curStu.program === 'TNI/POLRI' && next.program === 'TNI'
              ? curStu.program
              : next.program || curStu.program;

          updatedStudent = {
            ...curStu,
            name: next.fullName || curStu.name,
            nid: nextStuNid,
            nis: nextStuNid,
            gender: next.gender || curStu.gender,
            program: nextProgram,
            branchId: nextBranchId,
            branchName: nextBranchName,
          };
          updatedPii = {
            parentName: next.fatherName || next.motherName || curPii.parentName,
            parentPhone: next.parentPhone || next.phone || curPii.parentPhone,
            address: next.address || curPii.address,
            targetAcademy:
              curPii.targetAcademy === 'TNI / POLRI' && next.program === 'TNI'
                ? curPii.targetAcademy
                : next.program || curPii.targetAcademy,
          };

          sqlite
            .prepare('UPDATE students SET data_json = ?, pii_json = ? WHERE id = ?')
            .run(
              JSON.stringify(updatedStudent),
              JSON.stringify(updatedPii),
              next.linkedStudentId
            );

          const assRows = sqlite
            .prepare('SELECT id, data_json FROM assessments')
            .all() as Array<{ id: string; data_json: string }>;
          const updAssStmt = sqlite.prepare(
            'UPDATE assessments SET data_json = ? WHERE id = ?'
          );
          for (const aRow of assRows) {
            const ass = JSON.parse(aRow.data_json) as Assessment;
            if (ass.studentId === next.linkedStudentId) {
              const nextAss: Assessment = {
                ...ass,
                studentName: updatedStudent.name,
                gender: updatedStudent.gender,
                branchId: nextBranchId,
                branchName: nextBranchName,
                updatedBy: actor.uid,
              };
              updAssStmt.run(JSON.stringify(nextAss), aRow.id);
              updatedAssessments.push(nextAss);
            }
          }

          const payRows = sqlite
            .prepare('SELECT id, data_json FROM payments')
            .all() as Array<{ id: string; data_json: string }>;
          const updPayStmt = sqlite.prepare(
            'UPDATE payments SET data_json = ? WHERE id = ?'
          );
          for (const pRow of payRows) {
            const pay = JSON.parse(pRow.data_json) as StudentPayment;
            if (pay.studentId === next.linkedStudentId) {
              const nextPay: StudentPayment = {
                ...pay,
                studentName: updatedStudent.name,
                nid: nextStuNid,
                program: updatedStudent.program,
                updatedBy: actor.uid,
              };
              updPayStmt.run(JSON.stringify(nextPay), pRow.id);
              updatedPayments.push(nextPay);
            }
          }
        }
      }

      res.json({
        registration: next,
        updatedStudent,
        updatedPii,
        updatedAssessments,
        updatedPayments,
      });
    }
  );

  app.delete(
    '/api/workspace/registrations/:id',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const isCentral = isCentralAdminActor(actor, getSiteConfigFromDb());
      if (actor.role !== 'team_it' && actor.role !== 'pengajar' && !isCentral) {
        res.status(403).json({
          error: 'Hanya Team IT, Admin Pusat, atau Pengajar yang dapat menghapus pendaftar.',
        });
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
      const isCentral = isCentralAdminActor(actor, getSiteConfigFromDb());
      if (actor.role !== 'team_it' && actor.role !== 'pengajar' && !isCentral) {
        res.status(403).json({
          error: 'Hanya Team IT, Admin Pusat, atau Pengajar yang dapat mempromosikan siswa.',
        });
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
      const raw = req.body as AttendanceSession;
      const rotNum = Number(raw.rotationMinutes);
      const rotationMinutes = Number.isFinite(rotNum)
        ? Math.max(1, Math.min(60, Math.round(rotNum)))
        : 5;
      const isValidTime = (v: unknown) =>
        typeof v === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(v.trim());
      const payload: AttendanceSession = {
        ...raw,
        rotationMinutes,
        scheduleEnabled: Boolean(raw.scheduleEnabled),
        openTime: isValidTime(raw.openTime) ? raw.openTime!.trim() : '06:30',
        closeTime: isValidTime(raw.closeTime) ? raw.closeTime!.trim() : '09:00',
        lateAfterTime: isValidTime(raw.lateAfterTime) ? raw.lateAfterTime!.trim() : '',
      };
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

      const parseMin = (v?: string): number | null => {
        if (typeof v !== 'string' || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(v.trim())) {
          return null;
        }
        const [hh, mm] = v.trim().split(':').map(Number);
        return hh * 60 + mm;
      };
      let computedIsLate: boolean | undefined;
      let computedLateMinutes: number | undefined;
      if (session.scheduleEnabled) {
        const openTimeStr = session.openTime || '06:30';
        const closeTimeStr = session.closeTime || '09:00';
        const openMin = parseMin(openTimeStr);
        const closeMin = parseMin(closeTimeStr);
        if (openMin !== null && closeMin !== null && closeMin > openMin) {
          const now = new Date();
          const nowMinutes = now.getHours() * 60 + now.getMinutes();
          const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
          if (nowSec < openMin * 60) {
            res.status(403).json({
              error: `Waktu absensi belum dibuka. Jadwal absen dibuka pukul ${openTimeStr} – ${closeTimeStr}.`,
            });
            return;
          }
          if (nowSec >= closeMin * 60) {
            res.status(403).json({
              error: `Waktu absensi hari ini sudah ditutup pada pukul ${closeTimeStr}.`,
            });
            return;
          }
          const lateMin = parseMin(session.lateAfterTime);
          if (lateMin !== null && lateMin >= openMin && lateMin < closeMin) {
            if (nowMinutes > lateMin) {
              computedIsLate = true;
              computedLateMinutes = Math.max(1, nowMinutes - lateMin);
            } else {
              computedIsLate = false;
              computedLateMinutes = 0;
            }
          }
        }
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

      const siteCfgRow = sqlite
        .prepare("SELECT value_json FROM app_kv WHERE key = 'site_config'")
        .get() as { value_json: string } | undefined;
      const siteCfg = siteCfgRow
        ? (JSON.parse(siteCfgRow.value_json) as SiteConfigData)
        : undefined;
      const stuRow = sqlite
        .prepare('SELECT data_json FROM students WHERE id = ?')
        .get(record.studentId) as { data_json: string } | undefined;
      const student = stuRow
        ? (JSON.parse(stuRow.data_json) as Student)
        : undefined;

      const rawRadius = Number(session.maxRadiusMeters);
      const maxRadiusMeters =
        Number.isFinite(rawRadius) && rawRadius >= 20
          ? Math.min(5000, Math.round(rawRadius))
          : 150;

      let targetLat =
        typeof siteCfg?.profile?.latitude === 'number' &&
        Number.isFinite(siteCfg.profile.latitude)
          ? siteCfg.profile.latitude
          : 0.507068;
      let targetLng =
        typeof siteCfg?.profile?.longitude === 'number' &&
        Number.isFinite(siteCfg.profile.longitude)
          ? siteCfg.profile.longitude
          : 101.447779;
      let targetLabel = 'Sekretariat Pusat';

      if (
        session.locationMode === 'FIXED_POINT' &&
        typeof session.targetLatitude === 'number' &&
        Number.isFinite(session.targetLatitude) &&
        typeof session.targetLongitude === 'number' &&
        Number.isFinite(session.targetLongitude)
      ) {
        targetLat = session.targetLatitude;
        targetLng = session.targetLongitude;
        targetLabel = (session.locationLabel || 'Titik Lokasi Absensi').trim();
      } else if (student?.branchId && siteCfg?.branches) {
        const matchedBranch = siteCfg.branches.find(
          (b) => b.id === student.branchId
        );
        if (
          matchedBranch &&
          typeof matchedBranch.latitude === 'number' &&
          Number.isFinite(matchedBranch.latitude) &&
          typeof matchedBranch.longitude === 'number' &&
          Number.isFinite(matchedBranch.longitude)
        ) {
          targetLat = matchedBranch.latitude;
          targetLng = matchedBranch.longitude;
          targetLabel = matchedBranch.name || student.branchName || targetLabel;
        }
      }

      const hasCoords =
        typeof record.latitude === 'number' &&
        Number.isFinite(record.latitude) &&
        record.latitude >= -90 &&
        record.latitude <= 90 &&
        typeof record.longitude === 'number' &&
        Number.isFinite(record.longitude) &&
        record.longitude >= -180 &&
        record.longitude <= 180;

      if (session.requireLocation && !hasCoords) {
        res.status(400).json({
          error:
            'Titik koordinat GPS siswa wajib aktif untuk mencatat absensi (anti-curang).',
        });
        return;
      }

      let distanceMeters: number | undefined;
      let locationVerified: boolean | undefined;
      if (hasCoords && record.latitude !== undefined && record.longitude !== undefined) {
        const toRad = (deg: number) => (deg * Math.PI) / 180;
        const R = 6371000;
        const dLat = toRad(targetLat - record.latitude);
        const dLng = toRad(targetLng - record.longitude);
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(toRad(record.latitude)) *
            Math.cos(toRad(targetLat)) *
            Math.sin(dLng / 2) *
            Math.sin(dLng / 2);
        distanceMeters = Math.round(
          R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
        );
        locationVerified = distanceMeters <= maxRadiusMeters;
        if (session.requireLocation && !locationVerified) {
          res.status(403).json({
            error: `Jarak Anda ${distanceMeters} m dari ${targetLabel} (maksimal ${maxRadiusMeters} m). Absensi ditolak karena di luar area.`,
          });
          return;
        }
      }

      const cleanDeviceInfo =
        typeof record.deviceInfo === 'string' && record.deviceInfo.trim()
          ? record.deviceInfo.trim().slice(0, 160)
          : undefined;
      const cleanRecord: AttendanceRecord = {
        ...record,
        studentUid: actor.uid,
        status: 'HADIR',
        method: 'QR_SCAN',
        ...(cleanDeviceInfo ? { deviceInfo: cleanDeviceInfo } : {}),
        ...(computedIsLate !== undefined
          ? {
              isLate: computedIsLate,
              lateMinutes: computedLateMinutes ?? 0,
            }
          : {}),
        ...(hasCoords &&
        record.latitude !== undefined &&
        record.longitude !== undefined
          ? {
              latitude: Number(record.latitude.toFixed(6)),
              longitude: Number(record.longitude.toFixed(6)),
              distanceMeters,
              locationVerified,
              locationLabel: targetLabel.slice(0, 120),
            }
          : {}),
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
      const siteCfgAtt = getSiteConfigFromDb();
      const adminBranchAtt = resolveActorAdminBranch(actor, siteCfgAtt);
      if (adminBranchAtt && record.studentId) {
        const stuRowAtt = sqlite
          .prepare('SELECT data_json FROM students WHERE id = ?')
          .get(record.studentId) as { data_json: string } | undefined;
        if (!stuRowAtt) {
          res.status(404).json({ error: 'Siswa tidak ditemukan.' });
          return;
        }
        const stuAtt = JSON.parse(stuRowAtt.data_json) as Student;
        if (
          resolveStudentBranch(stuAtt, siteCfgAtt).branchId !==
          adminBranchAtt.branchId
        ) {
          res.status(403).json({
            error: `Akses ditolak: hanya dapat mencatat absensi peserta cabang ${adminBranchAtt.branchName}.`,
          });
          return;
        }
      }
      const cleanManualDevice =
        typeof record.deviceInfo === 'string' && record.deviceInfo.trim()
          ? record.deviceInfo.trim().slice(0, 160)
          : undefined;
      const sanitizedManualRecord: AttendanceRecord = {
        ...record,
        ...(cleanManualDevice ? { deviceInfo: cleanManualDevice } : {}),
      };
      sqlite
        .prepare('INSERT OR REPLACE INTO attendance_records (id, data_json) VALUES (?, ?)')
        .run(sanitizedManualRecord.id, JSON.stringify(sanitizedManualRecord));
      res.json({ record: sanitizedManualRecord });
    }
  );

  app.post(
    '/api/workspace/reset-launch-data',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      if (actor.role !== 'team_it') {
        res.status(403).json({
          error: 'Hanya Team IT yang dapat mengosongkan data operasional.',
        });
        return;
      }

      sqlite.exec(`
        DELETE FROM students;
        DELETE FROM assessments;
        DELETE FROM payments;
        DELETE FROM registrations;
        DELETE FROM attendance_records;
        UPDATE temp_accounts SET linked_student_ids = '[]';
      `);

      const sessRow = sqlite
        .prepare('SELECT data_json FROM attendance_session WHERE id = ?')
        .get('main') as { data_json: string } | undefined;
      let nextSession: AttendanceSession = {
        id: 'main',
        isActive: false,
        sessionTitle: 'Absensi Pembinaan Harian Bintang Cendikia',
        activatedByUid: actor.uid,
        activatedByName: actor.displayName,
        activatedByRole: 'team_it',
        activatedAtIso: '',
        secretSalt: randomBytes(12).toString('hex'),
        rotationMinutes: 5,
        updatedBy: actor.uid,
      };
      if (sessRow?.data_json) {
        try {
          const parsed = JSON.parse(sessRow.data_json) as AttendanceSession;
          nextSession = {
            ...parsed,
            isActive: false,
            activatedAtIso: '',
            updatedBy: actor.uid,
          };
        } catch {
          // Keep default inactive session
        }
      }
      sqlite
        .prepare('INSERT OR REPLACE INTO attendance_session (id, data_json) VALUES (?, ?)')
        .run('main', JSON.stringify(nextSession));
      sqlite
        .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('launch_zeroed_2026_v1', ?)")
        .run(JSON.stringify(true));
      sqlite
        .prepare("INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('clean_empty_data_2026_v2', ?)")
        .run(JSON.stringify(true));
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('november_2026_revisi_imported_v1', ?)"
        )
        .run(JSON.stringify(true));
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('november_2026_biodata_populated_v1', ?)"
        )
        .run(JSON.stringify(true));
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('man3_nganjuk_nov_2026_v1', ?)"
        )
        .run(JSON.stringify(true));
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('man3_nganjuk_dec_2026_v1', ?)"
        )
        .run(JSON.stringify(true));
      sqlite
        .prepare(
          "INSERT OR REPLACE INTO app_kv (key, value_json) VALUES ('man3_nganjuk_accounts_v1', ?)"
        )
        .run(JSON.stringify(true));

      res.json({ ok: true, session: nextSession });
    }
  );

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      console.error('Unhandled API server error:', err);
      if (res.headersSent) return;
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Terjadi kesalahan internal pada API server.';
      res.status(500).json({ error: message });
    }
  );

  return app;
}
