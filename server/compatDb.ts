import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

export interface CompatRunResult {
  changes: number;
  lastInsertRowid?: number | bigint;
}

export interface CompatStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): CompatRunResult;
}

export interface CompatDatabase {
  mode: 'sqlite' | 'sqlite-memory' | 'json-fallback';
  exec(sql: string): void;
  prepare(sql: string): CompatStatement;
}

type JsonRow = Record<string, unknown>;
type JsonTables = Record<string, JsonRow[]>;

const TABLE_PRIMARY_KEYS: Record<string, string> = {
  temp_accounts: 'id',
  students: 'id',
  assessments: 'id',
  payments: 'id',
  registrations: 'id',
  attendance_session: 'id',
  attendance_records: 'id',
  app_kv: 'key',
};

const TEMP_ACCOUNT_COLUMNS = [
  'id',
  'username',
  'password_hash',
  'encrypted_password',
  'display_name',
  'role',
  'finance_access',
  'linked_student_ids',
  'branch_id',
  'branch_name',
  'can_edit_biodata',
  'can_edit_grades',
  'pin_hash',
  'encrypted_pin',
  'status',
  'expires_at',
  'created_by',
  'created_at',
  'last_login_at',
];

function isServerlessEnv(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME
  );
}

function getCandidateDataDirs(): string[] {
  const preferredDir = isServerlessEnv()
    ? path.join('/tmp', 'bintang_cendekia_data')
    : path.resolve(process.cwd(), '.data');
  const tmpDir = path.join('/tmp', 'bintang_cendekia_data');
  return preferredDir === tmpDir ? [preferredDir] : [preferredDir, tmpDir];
}

function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && !inDoubleQuote) {
      if (inSingleQuote && sql[i + 1] === "'") {
        current += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      current += ch;
      continue;
    }
    if (ch === ';' && !inSingleQuote && !inDoubleQuote) {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

function splitTopLevelComma(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingleQuote = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "'") {
      if (inSingleQuote && input[i + 1] === "'") {
        current += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }
    if (!inSingleQuote) {
      if (ch === '(') depth += 1;
      else if (ch === ')' && depth > 0) depth -= 1;
      else if (ch === ',' && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function splitAndConditions(whereClause: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inSingleQuote = false;

  for (let i = 0; i < whereClause.length; i += 1) {
    const ch = whereClause[i];
    if (ch === "'") {
      if (inSingleQuote && whereClause[i + 1] === "'") {
        current += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }
    if (!inSingleQuote) {
      const slice = whereClause.slice(i);
      const andMatch = /^\s+AND\s+/i.exec(slice);
      if (andMatch && current.trim()) {
        parts.push(current.trim());
        current = '';
        i += andMatch[0].length - 1;
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

interface ParamCursor {
  index: number;
  params: unknown[];
}

function consumeParam(cursor: ParamCursor): unknown {
  const val = cursor.index < cursor.params.length ? cursor.params[cursor.index] : null;
  cursor.index += 1;
  return val === undefined ? null : val;
}

function evalScalarExpr(
  exprRaw: string,
  row: JsonRow | null,
  cursor: ParamCursor
): unknown {
  const expr = exprRaw.trim();
  if (expr === '?') {
    return consumeParam(cursor);
  }
  if (/^NULL$/i.test(expr)) {
    return null;
  }
  if (/^-?\d+(\.\d+)?$/.test(expr)) {
    return Number(expr);
  }
  if (expr.startsWith("'") && expr.endsWith("'") && expr.length >= 2) {
    return expr.slice(1, -1).replace(/''/g, "'");
  }
  const coalesceMatch = /^COALESCE\s*\(\s*([\s\S]+)\s*\)$/i.exec(expr);
  if (coalesceMatch) {
    const args = splitTopLevelComma(coalesceMatch[1]);
    let chosen: unknown = null;
    let found = false;
    for (const arg of args) {
      const val = evalScalarExpr(arg, row, cursor);
      if (!found && val !== null && val !== undefined) {
        chosen = val;
        found = true;
      }
    }
    return chosen;
  }
  if (row && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(expr)) {
    return row[expr] ?? null;
  }
  return expr;
}

function buildRowPredicate(
  whereClause: string | undefined,
  cursor: ParamCursor
): (row: JsonRow) => boolean {
  if (!whereClause || !whereClause.trim()) {
    return () => true;
  }
  const conds = splitAndConditions(whereClause);
  const checks = conds.map((cond) => {
    const notNullMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\s+IS\s+NOT\s+NULL$/i.exec(cond);
    if (notNullMatch) {
      const col = notNullMatch[1];
      return (row: JsonRow) => row[col] !== null && row[col] !== undefined;
    }
    const nullMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\s+IS\s+NULL$/i.exec(cond);
    if (nullMatch) {
      const col = nullMatch[1];
      return (row: JsonRow) => row[col] === null || row[col] === undefined;
    }
    const eqMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\s\S]+)$/.exec(cond);
    if (eqMatch) {
      const col = eqMatch[1];
      const expected = evalScalarExpr(eqMatch[2], null, cursor);
      return (row: JsonRow) => (row[col] ?? null) === expected;
    }
    return () => true;
  });

  return (row: JsonRow) => checks.every((fn) => fn(row));
}

function normalizeRowDefaults(table: string, row: JsonRow): JsonRow {
  if (table !== 'temp_accounts') return { ...row };
  const normalized: JsonRow = { ...row };
  for (const col of TEMP_ACCOUNT_COLUMNS) {
    if (!(col in normalized)) {
      normalized[col] =
        col === 'can_edit_biodata' || col === 'can_edit_grades' ? 0 : null;
    }
  }
  return normalized;
}

function createJsonCompatDatabase(): CompatDatabase {
  const tables: JsonTables = {
    temp_accounts: [],
    students: [],
    assessments: [],
    payments: [],
    registrations: [],
    attendance_session: [],
    attendance_records: [],
    app_kv: [],
  };

  let storeFilePath: string | null = null;
  for (const dir of getCandidateDataDirs()) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const candidatePath = path.join(dir, 'bintang_cendekia_fallback.json');
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<JsonTables>;
        for (const [k, rows] of Object.entries(parsed)) {
          if (Array.isArray(rows)) {
            tables[k] = rows.map((r) => ({ ...(r as JsonRow) }));
          }
        }
      }
      storeFilePath = candidatePath;
      break;
    } catch {
      // Try next writable dir
    }
  }

  function persist(): void {
    if (!storeFilePath) return;
    try {
      fs.writeFileSync(storeFilePath, JSON.stringify(tables), 'utf8');
    } catch {
      // Ignore read-only filesystem errors and continue in memory
    }
  }

  function ensureTable(name: string): JsonRow[] {
    if (!tables[name]) tables[name] = [];
    return tables[name];
  }

  function executeSingle(
    rawSql: string,
    params: unknown[],
    mode: 'get' | 'all' | 'run'
  ): unknown {
    const sql = rawSql.replace(/\s+/g, ' ').trim();
    if (!sql) {
      return mode === 'all' ? [] : mode === 'get' ? undefined : { changes: 0 };
    }

    // PRAGMA statements
    const pragmaTableInfo = /^PRAGMA\s+table_info\s*\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\)$/i.exec(
      sql
    );
    if (pragmaTableInfo) {
      const tbl = pragmaTableInfo[1];
      const cols = tbl === 'temp_accounts' ? TEMP_ACCOUNT_COLUMNS : [];
      const rows = cols.map((name) => ({ name }));
      return mode === 'all' ? rows : mode === 'get' ? rows[0] : { changes: 0 };
    }
    if (/^PRAGMA\s+/i.test(sql)) {
      return mode === 'all' ? [] : mode === 'get' ? undefined : { changes: 0 };
    }

    // DDL statements
    const createMatch = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)/i.exec(
      sql
    );
    if (createMatch) {
      ensureTable(createMatch[1]);
      return mode === 'all' ? [] : mode === 'get' ? undefined : { changes: 0 };
    }
    if (/^ALTER\s+TABLE\s+/i.test(sql)) {
      return mode === 'all' ? [] : mode === 'get' ? undefined : { changes: 0 };
    }

    // DELETE
    const deleteMatch = /^DELETE\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+([\s\S]+))?$/i.exec(
      sql
    );
    if (deleteMatch) {
      const tbl = deleteMatch[1];
      const rows = ensureTable(tbl);
      const pred = buildRowPredicate(deleteMatch[2], { index: 0, params });
      const kept: JsonRow[] = [];
      let deleted = 0;
      for (const row of rows) {
        if (pred(row)) deleted += 1;
        else kept.push(row);
      }
      tables[tbl] = kept;
      if (deleted > 0) persist();
      return { changes: deleted };
    }

    // INSERT
    const insertMatch = /^INSERT(?:\s+OR\s+(IGNORE|REPLACE))?\s+INTO\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]+)\)$/i.exec(
      sql
    );
    if (insertMatch) {
      const conflictMode = (insertMatch[1] || '').toUpperCase();
      const tbl = insertMatch[2];
      const cols = splitTopLevelComma(insertMatch[3]).map((c) => c.trim());
      const valExprs = splitTopLevelComma(insertMatch[4]);
      const cursor: ParamCursor = { index: 0, params };
      const newRow: JsonRow = {};
      cols.forEach((col, idx) => {
        newRow[col] = evalScalarExpr(valExprs[idx] ?? 'NULL', null, cursor);
      });
      const normalized = normalizeRowDefaults(tbl, newRow);
      const rows = ensureTable(tbl);
      const pkCol = TABLE_PRIMARY_KEYS[tbl] || 'id';
      const pkVal = normalized[pkCol];

      const existingIdx = rows.findIndex((r) => r[pkCol] === pkVal);
      if (existingIdx >= 0) {
        if (conflictMode === 'IGNORE') {
          return { changes: 0 };
        }
        if (conflictMode === 'REPLACE') {
          rows[existingIdx] = normalized;
          persist();
          return { changes: 1 };
        }
        throw new Error(`UNIQUE constraint failed: ${tbl}.${pkCol}`);
      }

      if (tbl === 'temp_accounts' && normalized.username != null) {
        const dupUserIdx = rows.findIndex((r) => r.username === normalized.username);
        if (dupUserIdx >= 0) {
          if (conflictMode === 'IGNORE') {
            return { changes: 0 };
          }
          if (conflictMode === 'REPLACE') {
            rows[dupUserIdx] = normalized;
            persist();
            return { changes: 1 };
          }
          throw new Error('UNIQUE constraint failed: temp_accounts.username');
        }
      }

      rows.push(normalized);
      persist();
      return { changes: 1 };
    }

    // UPDATE
    const updateMatch = /^UPDATE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i.exec(
      sql
    );
    if (updateMatch) {
      const tbl = updateMatch[1];
      const setExprs = splitTopLevelComma(updateMatch[2]);
      const rows = ensureTable(tbl);
      // Pre-evaluate parameters in SET order, then WHERE order, per SQL standard
      const parsedAssignments = setExprs.map((assign) => {
        const eqIdx = assign.indexOf('=');
        return {
          col: assign.slice(0, eqIdx).trim(),
          expr: assign.slice(eqIdx + 1).trim(),
        };
      });

      const cursorTemplate: ParamCursor = { index: 0, params };
      // Advance cursor through SET on a dummy probe just to locate WHERE params start
      const setParamCount = parsedAssignments.reduce(
        (acc, item) => acc + (item.expr.match(/\?/g) || []).length,
        0
      );
      const whereCursor: ParamCursor = { index: setParamCount, params };
      const pred = buildRowPredicate(updateMatch[3], whereCursor);
      void cursorTemplate;

      let changes = 0;
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        if (!pred(row)) continue;
        const setCursor: ParamCursor = { index: 0, params };
        const updated: JsonRow = { ...row };
        for (const item of parsedAssignments) {
          updated[item.col] = evalScalarExpr(item.expr, row, setCursor);
        }
        rows[i] = updated;
        changes += 1;
      }
      if (changes > 0) persist();
      return { changes };
    }

    // SELECT
    const selectMatch = /^SELECT\s+([\s\S]+?)\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(ASC|DESC))?)?(?:\s+LIMIT\s+(\d+))?$/i.exec(
      sql
    );
    if (selectMatch) {
      const colsPart = selectMatch[1].trim();
      const tbl = selectMatch[2];
      const whereClause = selectMatch[3];
      const orderCol = selectMatch[4];
      const orderDir = (selectMatch[5] || 'ASC').toUpperCase();
      const limitVal = selectMatch[6] ? Number(selectMatch[6]) : undefined;

      const pred = buildRowPredicate(whereClause, { index: 0, params });
      let matched = ensureTable(tbl)
        .filter(pred)
        .map((r) => ({ ...r }));

      if (orderCol) {
        matched.sort((a, b) => {
          const av = String(a[orderCol] ?? '');
          const bv = String(b[orderCol] ?? '');
          const cmp = av.localeCompare(bv);
          return orderDir === 'DESC' ? -cmp : cmp;
        });
      }

      if (limitVal !== undefined) {
        matched = matched.slice(0, limitVal);
      }

      if (colsPart !== '*') {
        const selectedCols = splitTopLevelComma(colsPart).map((c) => c.trim());
        matched = matched.map((row) => {
          const projected: JsonRow = {};
          for (const col of selectedCols) {
            projected[col] = row[col] ?? null;
          }
          return projected;
        });
      }

      if (mode === 'all') return matched;
      if (mode === 'get') return matched[0];
      return { changes: 0 };
    }

    throw new Error(`Unsupported SQL statement in fallback database: ${sql}`);
  }

  return {
    mode: 'json-fallback',
    exec(sql: string) {
      for (const stmt of splitSqlStatements(sql)) {
        executeSingle(stmt, [], 'run');
      }
    },
    prepare(sql: string): CompatStatement {
      return {
        get(...params: unknown[]) {
          return executeSingle(sql, params, 'get');
        },
        all(...params: unknown[]) {
          return executeSingle(sql, params, 'all') as unknown[];
        },
        run(...params: unknown[]) {
          return executeSingle(sql, params, 'run') as CompatRunResult;
        },
      };
    },
  };
}

export function openCompatDatabase(options?: {
  forceJsonFallback?: boolean;
}): CompatDatabase {
  const forceFallback =
    Boolean(options?.forceJsonFallback) ||
    process.env.BC_FORCE_JSON_DB === '1';

  if (!forceFallback) {
    try {
      const require = createRequire(import.meta.url);
      const sqliteMod = require('node:sqlite') as {
        DatabaseSync: new (location: string) => {
          exec(sql: string): void;
          prepare(sql: string): CompatStatement;
        };
      };

      if (sqliteMod?.DatabaseSync) {
        for (const dir of getCandidateDataDirs()) {
          try {
            if (!fs.existsSync(dir)) {
              fs.mkdirSync(dir, { recursive: true });
            }
            const db = new sqliteMod.DatabaseSync(
              path.join(dir, 'bintang_cendekia.db')
            );
            try {
              db.exec('PRAGMA journal_mode = WAL;');
            } catch {
              // Some serverless mounts disallow WAL sidecar files; continue without WAL
            }
            db.exec(
              'CREATE TABLE IF NOT EXISTS app_kv (key TEXT PRIMARY KEY, value_json TEXT NOT NULL);'
            );
            return {
              mode: 'sqlite',
              exec(sql: string) {
                db.exec(sql);
              },
              prepare(sql: string) {
                return db.prepare(sql);
              },
            };
          } catch {
            // Try next writable directory
          }
        }

        try {
          const memDb = new sqliteMod.DatabaseSync(':memory:');
          return {
            mode: 'sqlite-memory',
            exec(sql: string) {
              memDb.exec(sql);
            },
            prepare(sql: string) {
              return memDb.prepare(sql);
            },
          };
        } catch {
          // Fall through to pure-JS fallback
        }
      }
    } catch {
      // node:sqlite unavailable on this runtime; fall back cleanly
    }
  }

  return createJsonCompatDatabase();
}
