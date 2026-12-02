import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createQueryRunner } from './db.ts';

test('query adapter passes values separately and returns the first row', async () => {
  const calls: Array<{ sql: string; values?: readonly unknown[] }> = [];
  const runner = createQueryRunner(async (sql, values) => {
    calls.push({ sql, values });
    return [[{ id: 'row-1' }, { id: 'row-2' }], undefined];
  });
  const input = "x' OR 1=1 --";

  assert.deepEqual(await runner.prepare('SELECT * FROM jobs WHERE id = ?').get<{ id: string }>(input), { id: 'row-1' });
  assert.deepEqual(calls, [{ sql: 'SELECT * FROM jobs WHERE id = ?', values: [input] }]);
});

test('query adapter returns all rows and mutation metadata', async () => {
  const runner = createQueryRunner(async (sql) => {
    if (sql.startsWith('SELECT')) return [[{ id: 1 }, { id: 2 }], undefined];
    return [{ affectedRows: 3, insertId: 9 }, undefined];
  });

  assert.equal((await runner.prepare('SELECT id FROM jobs').all()).length, 2);
  assert.deepEqual(await runner.prepare('UPDATE jobs SET archived = 1').run(), { changes: 3, lastInsertRowid: 9 });
});

test('schema runner splits on statement terminators outside quoted defaults', async () => {
  const statements: string[] = [];
  const runner = createQueryRunner(async (sql) => {
    statements.push(sql);
    return [{ affectedRows: 0 }, undefined];
  });

  await runner.exec("CREATE TABLE sample (delimiter VARCHAR(8) DEFAULT (';')); -- this comment; continues\nCREATE TABLE second (id INT)");
  assert.equal(statements.length, 2);
  assert.ok(statements[0].includes("DEFAULT (';')"));
  assert.match(statements[1], /CREATE TABLE second/);
});

test('MySQL schema creates the application tables without importing operational records', async () => {
  const schema = await readFile(new URL('./schema.mysql.sql', import.meta.url), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS companies/);
  assert.match(schema, /calendar_color CHAR\(7\) NOT NULL DEFAULT '#22C55E'/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS technicians \([\s\S]*?calendar_color CHAR\(7\) NOT NULL DEFAULT '#22C55E'/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS jobs/);
  assert.match(schema, /advisor_name LONGTEXT NOT NULL DEFAULT/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS won_offer_intake_keys/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS planner_company_locks/);
  assert.match(schema, /file_data_url LONGTEXT NOT NULL DEFAULT/);
  assert.match(schema, /company_id VARCHAR\(191\) NOT NULL/);
  assert.match(schema, /FOREIGN KEY \(company_id\) REFERENCES companies \(id\) ON DELETE CASCADE/);
  assert.match(schema, /FOREIGN KEY \(company_id, job_id\) REFERENCES jobs \(company_id, id\) ON DELETE CASCADE/);
  assert.match(schema, /FOREIGN KEY \(company_id, main_warehouse_id\) REFERENCES warehouses \(company_id, id\) ON DELETE RESTRICT/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS auth_users/);
  assert.match(schema, /FOREIGN KEY \(company_id\) REFERENCES companies \(id\) ON DELETE CASCADE/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS auth_sessions/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS user_preferences/);
  assert.match(schema, /workspace_screens INT NOT NULL DEFAULT 1/);
  assert.match(schema, /FOREIGN KEY \(user_id\) REFERENCES auth_users \(id\) ON DELETE CASCADE/);
  assert.match(schema, /role = 'platform_admin' AND company_id IS NULL/);
  assert.doesNotMatch(schema, /INSERT\s+INTO\s+(warehouses|technicians|jobs)/i);
  assert.doesNotMatch(schema, /PRAGMA|AUTOINCREMENT|WITHOUT ROWID/i);
  const ddlStatements: string[] = [];
  await createQueryRunner(async (sql) => {
    ddlStatements.push(sql);
    return [{ affectedRows: 0 }, undefined];
  }).exec(schema);
  assert.equal(ddlStatements.length, (schema.match(/CREATE TABLE IF NOT EXISTS/g) || []).length);
});

test('new database seed contains a company profile and no unverified FavorCool operations data', async () => {
  const dbSource = await readFile(new URL('./db.ts', import.meta.url), 'utf8');
  assert.match(dbSource, /'FavorCool', 'HVAC en airco-installaties'/);
  assert.doesNotMatch(dbSource, /INSERT INTO (warehouses|technicians|jobs)/i);
  assert.doesNotMatch(dbSource, /wh_fc_|tech_fc_|job_fc_/i);
});
