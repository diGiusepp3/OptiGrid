import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import fs from 'node:fs/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packDirectory = path.join(root, 'data', 'catalog', 'knowledge-packs');

function readArg(name) {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found?.slice(prefix.length) || null;
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

async function main() {
  const dbPath = readArg('db');
  const favorCoolId = readArg('favorcool-id');
  const fourthGridId = readArg('fourthgrid-id');
  const apply = process.argv.includes('--apply');

  if (process.argv.includes('--help') || !dbPath || !favorCoolId || !fourthGridId) {
    console.log('Dry-run by default. Example: node scripts/import-product-knowledge-packs.mjs --db="C:/app/data/optigrid.db" --favorcool-id=comp_favorcool --fourthgrid-id=YOUR_VERIFIED_FOURTHGRID_ID [--apply]');
    console.log('Supply --apply only after verifying both displayed company names and IDs.');
    if (!process.argv.includes('--help')) process.exitCode = 2;
    return;
  }

  const favorCoolPack = JSON.parse(await fs.readFile(path.join(packDirectory, 'favorcool.json'), 'utf8'));
  const fourthGridPack = JSON.parse(await fs.readFile(path.join(packDirectory, 'fourthgrid-optigrid.json'), 'utf8'));
  const db = new Database(path.resolve(dbPath), { readonly: !apply, fileMustExist: true });

  try {
    const companies = [
      { id: favorCoolId, expected: /favor\s*cool/i, pack: favorCoolPack },
      { id: fourthGridId, expected: /fourth\s*grid/i, pack: fourthGridPack },
    ].map((target) => {
      const company = db.prepare('SELECT id, name FROM companies WHERE id = ?').get(target.id);
      if (!company) throw new Error(`No company found for supplied ID ${target.id}.`);
      if (!target.expected.test(company.name)) {
        throw new Error(`Company ID ${target.id} is named "${company.name}"; expected a ${target.expected} tenant. No import performed.`);
      }
      return { ...target, company };
    });

    const tableColumns = new Set(db.pragma('table_info(knowledge_items)').map((column) => column.name));
    for (const required of ['id', 'company_id', 'scope', 'category', 'title', 'structured_rule_json', 'answer_text', 'source', 'source_ref', 'status', 'usage_count', 'created_at', 'updated_at']) {
      if (!tableColumns.has(required)) throw new Error(`knowledge_items is missing required column ${required}.`);
    }

    const getExisting = db.prepare('SELECT company_id FROM knowledge_items WHERE id = ?');
    let inserted = 0;
    let updated = 0;
    for (const target of companies) {
      for (const item of target.pack.items) {
        const existing = getExisting.get(item.id);
        if (existing && existing.company_id !== target.company.id) {
          throw new Error(`Knowledge ID ${item.id} already belongs to another tenant; no import performed.`);
        }
        if (existing) updated += 1;
        else inserted += 1;
      }
    }

    console.log(`${apply ? 'APPLY' : 'DRY RUN'}: FavorCool ${companies[0].company.id} (${companies[0].company.name}), ${companies[0].pack.items.length} items.`);
    console.log(`${apply ? 'APPLY' : 'DRY RUN'}: FourthGrid ${companies[1].company.id} (${companies[1].company.name}), ${companies[1].pack.items.length} items.`);
    console.log(`Would insert ${inserted} and refresh ${updated} catalog-owned knowledge items.`);

    if (!apply) return;

    const ts = new Date().toISOString();
    const upsert = db.prepare(`
      INSERT INTO knowledge_items
        (id, company_id, scope, category, title, structured_rule_json, answer_text, source, source_ref, status, usage_count, created_at, updated_at)
      VALUES
        (@id, @company_id, @scope, @category, @title, @structured_rule_json, @answer_text, @source, @source_ref, @status, 0, @created_at, @updated_at)
      ON CONFLICT(id) DO UPDATE SET
        scope = excluded.scope,
        category = excluded.category,
        title = excluded.title,
        structured_rule_json = excluded.structured_rule_json,
        answer_text = excluded.answer_text,
        source = excluded.source,
        source_ref = excluded.source_ref,
        status = excluded.status,
        updated_at = excluded.updated_at
      WHERE knowledge_items.company_id = excluded.company_id
    `);

    const importTransaction = db.transaction(() => {
      for (const target of companies) {
        for (const item of target.pack.items) {
          upsert.run({
            id: item.id,
            company_id: target.company.id,
            scope: item.scope,
            category: item.category,
            title: item.title,
            structured_rule_json: JSON.stringify(item.structured_rule),
            answer_text: item.answer_text,
            source: item.source,
            source_ref: item.source_ref,
            status: item.status,
            created_at: ts,
            updated_at: ts,
          });
        }
      }
    });

    importTransaction();
    console.log('Import committed. Operational devices, jobs, and other tenant data were not changed.');
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
