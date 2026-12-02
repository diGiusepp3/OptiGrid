import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import mysql, { type ResultSetHeader } from 'mysql2/promise';
import type { WorkingHoursMap } from '../src/types.ts';
import { hashPassword, validatePassword } from './auth-crypto.ts';
import {
  DEFAULT_TECHNICIAN_CALENDAR_COLOR,
  isTechnicianCalendarColor,
  technicianCalendarColorAt,
} from './technician-color.ts';

let pool: mysql.Pool | null = null;
let sqliteDb: DatabaseSync | null = null;
let usingSqliteFallback = false;
let sqliteTxChain: Promise<unknown> = Promise.resolve();

function getMysqlPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER || undefined,
      password: process.env.MYSQL_PASSWORD || undefined,
      database: process.env.MYSQL_DATABASE || undefined,
      waitForConnections: true,
      connectionLimit: Math.max(1, Number(process.env.MYSQL_CONNECTION_LIMIT || 10)),
      queueLimit: 0,
      charset: 'utf8mb4',
      timezone: 'Z',
      decimalNumbers: true,
      enableKeepAlive: true,
      connectTimeout: 5000,
    });
  }
  return pool;
}

export function isInMemoryDatabase(): boolean {
  return usingSqliteFallback;
}

type QueryParams = readonly (string | number | boolean | null | Buffer | Date)[];
export type QueryRunner = {
  prepare(sql: string): {
    all<T = Record<string, unknown>>(...params: QueryParams): Promise<T[]>;
    get<T = Record<string, unknown>>(...params: QueryParams): Promise<T | undefined>;
    run(...params: QueryParams): Promise<{ changes: number; lastInsertRowid: number | null }>;
  };
  exec(sql: string): Promise<void>;
};

function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let start = 0;
  let quote: "'" | '"' | '`' | null = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    if (lineComment) {
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === '*' && sql[i + 1] === '/') {
        blockComment = false;
        i++;
      }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) {
        if (sql[i + 1] === quote) i++;
        else quote = null;
      }
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      continue;
    }
    if (char === '-' && sql[i + 1] === '-' && /\s/.test(sql[i + 2] || '')) {
      lineComment = true;
      i++;
      continue;
    }
    if (char === '#') {
      lineComment = true;
      continue;
    }
    if (char === '/' && sql[i + 1] === '*') {
      blockComment = true;
      i++;
      continue;
    }
    if (char === ';') {
      const statement = sql.slice(start, i).trim();
      if (statement) statements.push(statement);
      start = i + 1;
    }
  }
  const tail = sql.slice(start).trim();
  if (tail) statements.push(tail);
  return statements;
}

function translateMysqlSchemaToSqlite(rawSchema: string): string {
  return rawSchema
    .replace(/ENGINE=InnoDB\s+DEFAULT\s+CHARSET=utf8mb4/gi, '')
    .replace(/DATETIME\(3\)/gi, 'TEXT')
    .replace(/CURRENT_TIMESTAMP\(3\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/DEFAULT\s+\(('(?:[^']|'')*')\)/gi, 'DEFAULT $1')
    .replace(/UNIQUE\s+KEY\s+\w+\s*\(/gi, 'UNIQUE (')
    .replace(/,\s*KEY\s+\w+\s*\([^)]+\)/gi, '');
}

function translateMysqlQueryToSqlite(sql: string): string {
  return sql
    .replace(/\bINSERT\s+IGNORE\s+INTO\b/gi, 'INSERT OR IGNORE INTO')
    .replace(/\bFOR\s+UPDATE\b/gi, '')
    .replace(/JSON_UNQUOTE\s*\(/gi, '(')
    .replace(/JSON_EXTRACT\s*\(/gi, 'json_extract(')
    .replace(/DATE_FORMAT\s*\(\s*DATE_SUB\s*\(\s*UTC_TIMESTAMP\s*\(\s*3\s*\)\s*,\s*INTERVAL\s+(\d+)\s+MINUTE\s*\)\s*,\s*'%Y-%m-%dT%H:%i:%s\.%fZ'\s*\)/gi, "strftime('%Y-%m-%dT%H:%M:%f000Z', 'now', '-$1 minutes')")
    .replace(/DATE_FORMAT\s*\(\s*DATE_ADD\s*\(\s*UTC_TIMESTAMP\s*\(\s*3\s*\)\s*,\s*INTERVAL\s+\?\s+SECOND\s*\)\s*,\s*'%Y-%m-%dT%H:%i:%s\.%fZ'\s*\)/gi, "strftime('%Y-%m-%dT%H:%M:%f000Z', 'now', '+' || ? || ' seconds')")
    .replace(/DATE_FORMAT\s*\(\s*UTC_TIMESTAMP\s*\(\s*3\s*\)\s*,\s*'%Y-%m-%dT%H:%i:%s\.%fZ'\s*\)/gi, "strftime('%Y-%m-%dT%H:%M:%f000Z', 'now')")
    .replace(/UTC_TIMESTAMP\s*\(\s*3\s*\)/gi, "strftime('%Y-%m-%d %H:%M:%f', 'now')")
    .replace(/ON\s+DUPLICATE\s+KEY\s+UPDATE([\s\S]*)$/i, (_match, assignments: string) => {
      const sqliteAssignments = assignments.replace(/\bVALUES\s*\(\s*([a-zA-Z0-9_]+)\s*\)/gi, 'excluded.$1');
      return `ON CONFLICT(id) DO UPDATE SET${sqliteAssignments}`;
    });
}

function normalizeSqliteParams(params: QueryParams): Array<string | number | null | Uint8Array> {
  return params.map((value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value instanceof Date) return value.toISOString();
    if (Buffer.isBuffer(value)) return new Uint8Array(value);
    return value;
  });
}

function createSqliteRunner(instance: DatabaseSync): QueryRunner {
  return {
    prepare(sql) {
      const translated = translateMysqlQueryToSqlite(sql);
      return {
        async all<T>(...params: QueryParams): Promise<T[]> {
          const rows = instance.prepare(translated).all(...normalizeSqliteParams(params)) as Record<string, unknown>[];
          return rows.map((row) => ({ ...row }) as T);
        },
        async get<T>(...params: QueryParams): Promise<T | undefined> {
          const row = instance.prepare(translated).get(...normalizeSqliteParams(params)) as Record<string, unknown> | undefined;
          return row ? ({ ...row } as T) : undefined;
        },
        async run(...params: QueryParams) {
          const info = instance.prepare(translated).run(...normalizeSqliteParams(params));
          const insertId = typeof info.lastInsertRowid === 'bigint' ? Number(info.lastInsertRowid) : (info.lastInsertRowid ?? null);
          return { changes: Number(info.changes || 0), lastInsertRowid: insertId || null };
        },
      };
    },
    async exec(sql) {
      instance.exec(translateMysqlQueryToSqlite(sql));
    },
  };
}

type DriverQuery = (sql: string, values?: QueryParams) => Promise<[unknown, unknown]>;

export function createQueryRunner(execute: DriverQuery, query: DriverQuery = execute): QueryRunner {
  return {
    prepare(sql) {
      return {
        async all<T>(...params: QueryParams): Promise<T[]> {
          const [rows] = await execute(sql, [...params]);
          return rows as T[];
        },
        async get<T>(...params: QueryParams): Promise<T | undefined> {
          const [rows] = await execute(sql, [...params]);
          return (rows as T[])[0];
        },
        async run(...params: QueryParams) {
          const [result] = await execute(sql, [...params]);
          const header = result as ResultSetHeader;
          return { changes: header.affectedRows, lastInsertRowid: header.insertId || null };
        },
      };
    },
    async exec(sql) {
      for (const statement of splitSqlStatements(sql)) {
        await query(statement);
      }
    },
  };
}

function activeRunner(): QueryRunner {
  if (usingSqliteFallback && sqliteDb) return createSqliteRunner(sqliteDb);
  const currentPool = getMysqlPool();
  return createQueryRunner(
    currentPool.execute.bind(currentPool) as DriverQuery,
    currentPool.query.bind(currentPool) as DriverQuery
  );
}

export const db: QueryRunner & {
  transaction<T>(work: (tx: QueryRunner) => Promise<T>): Promise<T>;
  close(): Promise<void>;
} = {
  prepare(sql) {
    return activeRunner().prepare(sql);
  },
  exec(sql) {
    return activeRunner().exec(sql);
  },
  async transaction<T>(work: (tx: QueryRunner) => Promise<T>): Promise<T> {
    if (usingSqliteFallback && sqliteDb) {
      const instance = sqliteDb;
      const run = async (): Promise<T> => {
        instance.exec('BEGIN IMMEDIATE');
        try {
          const result = await work(createSqliteRunner(instance));
          instance.exec('COMMIT');
          return result;
        } catch (error) {
          try { instance.exec('ROLLBACK'); } catch { /* ignore rollback errors if already closed */ }
          throw error;
        }
      };
      const next = sqliteTxChain.then(run, run);
      sqliteTxChain = next.catch(() => undefined);
      return next;
    }
    const connection = await getMysqlPool().getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(createQueryRunner(connection.execute.bind(connection) as (sql: string, values?: QueryParams) => Promise<[unknown, unknown]>));
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },
  async close() {
    if (sqliteDb) {
      sqliteDb.close();
      sqliteDb = null;
    }
    if (pool) {
      await pool.end();
      pool = null;
    }
  },
};

export const DEFAULT_WORKING_HOURS: WorkingHoursMap = {
  ma: { enabled: true, start: '07:30', end: '16:30' },
  di: { enabled: true, start: '07:30', end: '16:30' },
  wo: { enabled: true, start: '07:30', end: '16:30' },
  do: { enabled: true, start: '07:30', end: '16:30' },
  vr: { enabled: true, start: '07:30', end: '15:30' },
  za: { enabled: false, start: '08:00', end: '12:00' },
  zo: { enabled: false, start: '08:00', end: '12:00' },
};

export function nowIso(): string {
  return new Date().toISOString();
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export async function initDatabase(): Promise<void> {
  const schemaPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.mysql.sql');
  const rawSchema = await fs.readFile(schemaPath, 'utf8');

  const mysqlConfigured = Boolean(process.env.MYSQL_USER && process.env.MYSQL_DATABASE);
  if (mysqlConfigured) {
    try {
      await getMysqlPool().query('SELECT 1');
      usingSqliteFallback = false;
      await db.exec(rawSchema);
      await ensureWorkflowSchema();
      await ensureTechnicianCalendarColor();
      await ensureCompanyColumn('contact_email', "VARCHAR(320) NOT NULL DEFAULT ''");
      await ensureCompanyColumn('tenant_slug', "VARCHAR(191) NOT NULL DEFAULT ''");
      await ensureCompanyColumn('access_token_hash', "VARCHAR(128) NOT NULL DEFAULT ''");
      await ensureCompanyColumn('status', "VARCHAR(64) NOT NULL DEFAULT 'actief'");
      await ensureJobColumn('whatsapp_consent', 'TINYINT NOT NULL DEFAULT 0');
      await ensureJobColumn('whatsapp_consent_updated_at', 'LONGTEXT NULL');
      await ensureJobColumn('whatsapp_consent_updated_by', 'LONGTEXT NULL');
      // MySQL permits defaults on TEXT/BLOB only as parenthesized expressions.
      // Keep these migration definitions aligned with schema.mysql.sql or a
      // production migration will fall back to the in-memory SQLite adapter.
      await ensureJobColumn('advisor_name', "LONGTEXT NOT NULL DEFAULT ('')");
      await ensureJobDocumentColumn('mime_type', "LONGTEXT NOT NULL DEFAULT ('text/plain')");
      await ensureJobDocumentColumn('file_data_url', "LONGTEXT NOT NULL DEFAULT ('')");
      await ensurePlannerLockColumn('paused', 'TINYINT NOT NULL DEFAULT 0');
      await ensureAICostColumnNullable();
    } catch (err: any) {
      console.warn(`[OptiGrid] MySQL niet bereikbaar (${err?.message || err}) — in-memory SQLite fallback actief.`);
      usingSqliteFallback = true;
    }
  } else {
    console.warn('[OptiGrid] MySQL-configuratie ontbreekt — in-memory SQLite fallback actief.');
    usingSqliteFallback = true;
  }

  if (usingSqliteFallback) {
    sqliteDb = new DatabaseSync(':memory:');
    sqliteDb.exec('PRAGMA foreign_keys = ON');
    sqliteDb.exec(translateMysqlSchemaToSqlite(rawSchema));
  }

  let favorCool = await db.prepare('SELECT id FROM companies WHERE id = ?').get<{ id: string }>('comp_favorcool');
  if (!favorCool) {
    const companyId = 'comp_favorcool';
    await db.prepare(`
      INSERT INTO companies (id, name, sector, max_indoor_units, is_demo, timezone, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?)
    `).run(companyId, 'FavorCool', 'HVAC en airco-installaties', 2, 'Europe/Brussels', nowIso());
    favorCool = { id: companyId };
  }
  if (favorCool) {
    const configured = await db.prepare('SELECT COUNT(*) AS count FROM business_rules WHERE company_id = ?').get<{ count: number }>(favorCool.id);
    if (Number(configured?.count || 0) === 0) await seedDefaultCompanyConfig(favorCool.id, 2);
  }
  await ensureBootstrapUsers();
  await seedMissingPreliminaryDurationRules();
}

async function seedMissingPreliminaryDurationRules(): Promise<void> {
  const companies = await db.prepare(`SELECT id FROM companies`).all<{ id: string }>();
  const defaults = [
    ['preliminary_duration_fixed_minutes', 'Voorlopige vaste installatietijd (minuten)', 60],
    ['preliminary_duration_per_indoor_unit_minutes', 'Voorlopige tijd per binnenunit (minuten)', 180],
    ['preliminary_duration_team_size', 'Ploeggrootte voor voorlopige duurinschatting', 2],
  ] as const;
  for (const company of companies) for (const [key, label, value] of defaults) {
    const present = await db.prepare(`SELECT id FROM business_rules WHERE company_id = ? AND rule_key = ? LIMIT 1`).get(company.id, key);
    if (present) continue;
    await db.prepare(`
      INSERT INTO business_rules (id, company_id, category, rule_key, label, description, rule_type, value_json, enabled, updated_at)
      VALUES (?, ?, 'Planning', ?, ?, 'Configureerbare voorlopige fallback wanneer geen betrouwbare duurhistoriek beschikbaar is; geen vaste bedrijfsregel.', 'numeriek', ?, 1, ?)
    `).run(uid('rule'), company.id, key, label, JSON.stringify(value), nowIso());
  }
}

async function ensureWorkflowSchema(): Promise<void> {
  const existingWorkflowStatus = await db.prepare(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs' AND COLUMN_NAME = 'workflow_status'`
  ).get<{ COLUMN_NAME: string }>();
  for (const [name, definition] of [
    ['workflow_status', "VARCHAR(32) NOT NULL DEFAULT 'nieuw_binnengekomen'"],
    ['workflow_version', 'INT NOT NULL DEFAULT 1'],
  ] as const) {
    const column = await db.prepare(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs' AND COLUMN_NAME = ?`
    ).get<{ COLUMN_NAME: string }>(name);
    if (!column) await db.exec(`ALTER TABLE jobs ADD COLUMN ${name} ${definition}`);
  }
  if (!existingWorkflowStatus) {
    await db.exec(`UPDATE jobs j SET workflow_status = CASE
      WHEN j.planning_status IN ('bevestigd', 'voltooid') OR EXISTS (SELECT 1 FROM appointments a WHERE a.company_id = j.company_id AND a.job_id = j.id AND a.status = 'bevestigd') THEN 'ingepland'
      WHEN j.planning_status IN ('voorstel', 'gereserveerd') OR EXISTS (SELECT 1 FROM appointments a WHERE a.company_id = j.company_id AND a.job_id = j.id AND a.status IN ('voorstel', 'gereserveerd')) THEN 'ai_planner'
      WHEN j.planning_status IN ('wacht_op_info', 'uitzondering') THEN 'in_voorbereiding'
      ELSE 'nieuw_binnengekomen' END`);
  }
  const idempotency = await db.prepare(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'appointments' AND COLUMN_NAME = 'idempotency_key'`
  ).get<{ COLUMN_NAME: string }>();
  if (!idempotency) await db.exec('ALTER TABLE appointments ADD COLUMN idempotency_key VARCHAR(191) NULL');
  const uniqueKey = await db.prepare(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'appointments' AND INDEX_NAME = 'uq_appointments_idempotency'`
  ).get<{ INDEX_NAME: string }>();
  if (!uniqueKey) await db.exec('ALTER TABLE appointments ADD UNIQUE KEY uq_appointments_idempotency (company_id, idempotency_key)');
}

async function ensureBootstrapUsers(): Promise<void> {
  const identities = [
    { username: 'fourthgrid', displayName: 'Fourth Grid', role: 'platform_admin', companyId: null, envKey: 'FOURTHGRID_BOOTSTRAP_PASSWORD' },
    { username: 'favorcool', displayName: 'FavorCool', role: 'tenant_user', companyId: 'comp_favorcool', envKey: 'FAVORCOOL_BOOTSTRAP_PASSWORD' },
  ] as const;

  for (const identity of identities) {
    const existing = await db.prepare('SELECT id FROM auth_users WHERE username = ?').get<{ id: string }>(identity.username);
    if (existing) continue;
    const configuredPassword = process.env[identity.envKey];
    const password = configuredPassword || (usingSqliteFallback ? crypto.randomBytes(18).toString('hex') : undefined);
    const passwordError = validatePassword(password);
    if (passwordError) {
      throw new Error(`${identity.envKey} ontbreekt of voldoet niet aan het wachtwoordbeleid (minstens 14 tekens).`);
    }
    const passwordHash = await hashPassword(password!);
    const mustChange = usingSqliteFallback && !configuredPassword ? 0 : 1;
    await db.prepare(`
      INSERT INTO auth_users (id, username, display_name, role, company_id, password_hash, must_change_password, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `).run(uid('user'), identity.username, identity.displayName, identity.role, identity.companyId, passwordHash, mustChange);
  }
}

async function ensureCompanyColumn(name: string, definition: string): Promise<void> {
  const column = await db.prepare(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companies' AND COLUMN_NAME = ?`
  ).get<{ COLUMN_NAME: string }>(name);
  if (!column) await db.exec(`ALTER TABLE companies ADD COLUMN ${name} ${definition}`);
}

async function ensureJobColumn(name: string, definition: string): Promise<void> {
  const column = await db.prepare(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs' AND COLUMN_NAME = ?`
  ).get<{ COLUMN_NAME: string }>(name);
  if (!column) await db.exec(`ALTER TABLE jobs ADD COLUMN ${name} ${definition}`);
}

async function ensureJobDocumentColumn(name: string, definition: string): Promise<void> {
  const column = await db.prepare(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'job_documents' AND COLUMN_NAME = ?`
  ).get<{ COLUMN_NAME: string }>(name);
  if (!column) await db.exec(`ALTER TABLE job_documents ADD COLUMN ${name} ${definition}`);
}

async function ensurePlannerLockColumn(name: string, definition: string): Promise<void> {
  const column = await db.prepare(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'planner_company_locks' AND COLUMN_NAME = ?`
  ).get<{ COLUMN_NAME: string }>(name);
  if (!column) await db.exec(`ALTER TABLE planner_company_locks ADD COLUMN ${name} ${definition}`);
}

async function ensureAICostColumnNullable(): Promise<void> {
  const column = await db.prepare(`SELECT IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ai_usage_logs' AND COLUMN_NAME = 'estimated_cost_eur'`).get<{ IS_NULLABLE: 'YES' | 'NO' }>();
  if (column?.IS_NULLABLE === 'NO') await db.exec('ALTER TABLE ai_usage_logs MODIFY COLUMN estimated_cost_eur DOUBLE NULL DEFAULT NULL');
}

async function ensureTechnicianCalendarColor(): Promise<void> {
  let column = await db.prepare(
    `SELECT IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'technicians' AND COLUMN_NAME = 'calendar_color'`
  ).get<{ IS_NULLABLE: 'YES' | 'NO'; COLUMN_DEFAULT: string | null }>();

  const addedForMigration = !column;
  if (!column) {
    await db.exec('ALTER TABLE technicians ADD COLUMN calendar_color CHAR(7) NULL');
    column = { IS_NULLABLE: 'YES', COLUMN_DEFAULT: null };
  }

  if (addedForMigration || column.IS_NULLABLE === 'YES') {
    const technicians = await db.prepare(
      'SELECT id, company_id, calendar_color FROM technicians ORDER BY company_id ASC, created_at ASC, id ASC'
    ).all<{ id: string; company_id: string; calendar_color: string | null }>();
    const colorIndexes = new Map<string, number>();

    for (const technician of technicians) {
      const colorIndex = colorIndexes.get(technician.company_id) || 0;
      colorIndexes.set(technician.company_id, colorIndex + 1);
      if (addedForMigration || !isTechnicianCalendarColor(technician.calendar_color)) {
        await db.prepare('UPDATE technicians SET calendar_color = ? WHERE id = ?')
          .run(technicianCalendarColorAt(colorIndex), technician.id);
      }
    }
  }

  if (column.IS_NULLABLE === 'YES' || column.COLUMN_DEFAULT !== DEFAULT_TECHNICIAN_CALENDAR_COLOR) {
    await db.exec("ALTER TABLE technicians MODIFY COLUMN calendar_color CHAR(7) NOT NULL DEFAULT '#22C55E'");
  }
}

export async function seedDefaultCompanyConfig(companyId: string, maxIndoorUnits = 2): Promise<void> {
  const ts = nowIso();
  const defaultRules = [
    ['Planning', 'preliminary_duration_fixed_minutes', 'Voorlopige vaste installatietijd (minuten)', 'Configureerbare voorlopige duurfallback; geen vaste bedrijfsregel.', 'numeriek', 60, true],
    ['Planning', 'preliminary_duration_per_indoor_unit_minutes', 'Voorlopige tijd per binnenunit (minuten)', 'Configureerbare voorlopige duurfallback; geen vaste bedrijfsregel.', 'numeriek', 180, true],
    ['Planning', 'preliminary_duration_team_size', 'Ploeggrootte voor voorlopige duurinschatting', 'Configureerbare voorlopige duurfallback; geen vaste bedrijfsregel.', 'numeriek', 2, true],
    ['Planning', 'max_indoor_units', 'Testscope: maximaal aantal binnenunits per opdracht', `Expliciete testscope van maximaal ${maxIndoorUnits} binnenunits; valideer deze waarde vóór operationeel gebruik.`, 'harde_beperking', maxIndoorUnits, true],
    ['Planning', 'allow_preliminary_simulation', 'Voorlopige simulaties toestaan bij ontbrekende info', 'Configureerbare suggestie; nog niet gevalideerd voor dit bedrijf.', 'voorwaardelijk', false, false],
    ['Personeel', 'require_driving_license', 'Rijbewijs B vereist voor zelfstandige verplaatsing', 'Configureerbare suggestie; bedrijfsbeleid nog niet bevestigd.', 'harde_beperking', true, false],
    ['Personeel', 'prevent_double_booking', 'Dubbele boekingen strikt verbieden', 'Voorkomt overlappende afspraken voor dezelfde technieker.', 'harde_beperking', true, true],
    ['Teams', 'allow_dynamic_teams', 'Dynamische teamsamenstelling toestaan', 'Configureerbare suggestie; teambeleid nog niet bevestigd.', 'voorwaardelijk', true, false],
    ['Teams', 'max_team_size', 'Maximale teamgrootte', 'Configureerbare suggestie; bedrijfswaarde nog niet bevestigd.', 'numeriek', 4, false],
    ['Capaciteit', 'default_daily_capacity_hours', 'Standaard dagcapaciteit (uren)', 'Configureerbare suggestie; bedrijfswaarde nog niet bevestigd.', 'numeriek', 8, false],
    ['Technische vereisten', 'height_work_requires_certification', 'Hoogtewerk vereist hoogtewerkcertificaat', 'Configureerbare suggestie; certificeringsbeleid nog niet bevestigd.', 'harde_beperking', true, false],
    ['Logistiek', 'prefer_same_warehouse', 'Voorkeur voor techniekers uit dichtstbijzijnde magazijn', 'Configureerbare suggestie; voorkeursmagazijnen zijn nog niet bevestigd.', 'zachte_voorkeur', 25, false],
    ['Klantcommunicatie', 'require_confirmation_before_notify', 'Klantbericht enkel na goedkeuring verzenden', 'Externe klantberichten vereisen expliciete bevestiging.', 'goedkeuring', true, true],
    ['AI-autonomie', 'ask_before_guessing_missing_data', 'Vraag ontbrekende info actief uit via AI Vragen', 'OptiGrid stelt gerichte vragen in plaats van metingen of werktijden te verzinnen.', 'harde_beperking', true, true],
    ['Goedkeuringen', 'human_approval_required_for_confirm', 'Menselijke bevestiging vereist voor definitieve planning', 'AI-voorstellen blijven op status Voorstel tot een planner ze bevestigt.', 'goedkeuring', true, true],
    ['Kwaliteit', 'safety_never_confirmed_by_photo_only', 'Veiligheidseisen nooit uitsluitend via foto bevestigen', 'Fotoanalyse markeert potentiële risico’s ter validatie door een expert.', 'harde_beperking', true, true],
    ['Zelflerend systeem', 'reuse_cached_and_validated_knowledge', 'Bestaande kennis en cache eerst raadplegen', 'Configureerbare suggestie; nog niet gevalideerd voor dit bedrijf.', 'voorwaardelijk', true, false],
    ['Integraties', 'external_integrations_simulation_only', 'Externe koppelingen in simulatiemodus houden', 'Externe koppelingen mogen geen echte wijzigingen uitvoeren.', 'harde_beperking', true, true],
    ['Budgetten', 'monthly_ai_budget_eur', 'Maandelijks AI API-budget (EUR)', 'Configureerbare suggestie; budget nog niet bevestigd.', 'numeriek', 25, false],
    ['Beveiliging', 'company_data_isolation', 'Strikte isolatie van bedrijfsgegevens', 'Kennis, opdrachten en regels worden strikt per bedrijf gescheiden bewaard.', 'harde_beperking', true, true],
  ] as const;
  await db.transaction(async (tx) => {
    for (const [category, ruleKey, label, description, ruleType, value, enabled] of defaultRules) {
      await tx.prepare(`
        INSERT INTO business_rules (id, company_id, category, rule_key, label, description, rule_type, value_json, enabled, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(uid('rule'), companyId, category, ruleKey, label, description, ruleType, JSON.stringify(value), enabled ? 1 : 0, ts);
    }
    for (const provider of ['BLOX', 'Exact Online', 'Bullswap', 'WhatsApp', 'Clearvox']) {
      await tx.prepare(`
        INSERT INTO integrations (id, company_id, provider, mode, config_json, last_sync_at, simulation_logs_json)
        VALUES (?, ?, ?, 'simulatie', ?, NULL, '[]')
      `).run(uid('int'), companyId, provider, JSON.stringify({ environment: 'simulatie', auto_sync: false }));
    }
    const aiManager = await tx.prepare(`SELECT id FROM integrations WHERE company_id = ? AND provider = 'AI Provider Manager' LIMIT 1`).get(companyId);
    if (!aiManager) {
      await tx.prepare(`
        INSERT INTO integrations (id, company_id, provider, mode, config_json, last_sync_at, simulation_logs_json)
        VALUES (?, ?, 'AI Provider Manager', 'actief', ?, NULL, '[]')
      `).run(uid('int'), companyId, JSON.stringify({ active_provider: process.env.AI_PROVIDER || 'openai' }));
    }
  });
}
