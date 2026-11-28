import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import Papa from 'papaparse';

const companyId = 'comp_favorcool';
const expectedCompanyName = 'FavorCool';
const catalogFilename = 'OptiGrid_toestelcatalogus_extractie.csv';
const combinationsFilename = 'OptiGrid_waargenomen_toestelcombinaties.csv';
const dataDirectory = process.argv[2] || path.dirname(new URL(import.meta.url).pathname);

function parseCsv(filename) {
  const contents = fs.readFileSync(path.join(dataDirectory, filename), 'utf8');
  const parsed = Papa.parse(contents, { header: true, delimiter: ';', skipEmptyLines: true });
  if (parsed.errors.length) {
    throw new Error(`${filename} bevat ongeldige CSV-rijen: ${parsed.errors.slice(0, 3).map((e) => e.message).join('; ')}`);
  }
  return parsed.data;
}

function countField(value, label, rowNumber) {
  const count = Number(String(value || '').trim());
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error(`${label} is ongeldig op rij ${rowNumber}.`);
  }
  return count;
}

function normalizeModel(value, rowNumber) {
  const model = String(value || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{1,79}$/.test(model)) {
    throw new Error(`Modelcode is leeg of ongeldig op rij ${rowNumber}.`);
  }
  return model;
}

function uniqueId(prefix, key) {
  return `${prefix}_${crypto.createHash('sha256').update(key.toLowerCase()).digest('hex').slice(0, 24)}`;
}

function makeKnowledge(model, profile, observedCombinations) {
  const brandHint = String(profile.merk_indicatie || 'Onbekend').trim();
  const deviceTypeHint = String(profile.toesteltype_indicatie || 'Onbekend').trim();
  const workOrderCount = countField(profile.aantal_werkbonnen, 'aantal_werkbonnen', profile.__rowNum);
  const mentionCount = countField(profile.vermeld_aantal, 'vermeld_aantal', profile.__rowNum);
  const evidence = {
    model_code: model,
    brand_hint: brandHint,
    unit_type_hint: deviceTypeHint,
    observed_work_order_count: workOrderCount,
    observed_mentions: mentionCount,
    catalog_line_count: countField(profile.aantal_regels, 'aantal_regels', profile.__rowNum),
    source_patterns: String(profile.bronpatronen || ''),
    split_context: String(profile.split_context || ''),
    source_work_order_examples: String(profile.voorbeeld_werkbonnen || '').split(',').map((v) => v.trim()).filter(Boolean),
    evidence_status: 'historical_observation_unverified',
    observed_combinations: observedCombinations,
  };
  const pairText = observedCombinations.length
    ? ` Waargenomen buiten-/binnenunit-combinaties (geen bevestigde compatibiliteit): ${observedCombinations
        .slice()
        .sort((a, b) => b.observed_work_orders - a.observed_work_orders)
        .slice(0, 8)
        .map((pair) => `${pair.outdoor_model} + ${pair.indoor_model} (${pair.observed_work_orders} bonnen)`)
        .join('; ')}${observedCombinations.length > 8 ? `; plus ${observedCombinations.length - 8} andere combinaties` : ''}.`
    : '';
  const answer = `Historische bonnenextractie: modelcode ${model} werd aangetroffen in ${workOrderCount} werkbonnen (${mentionCount} vermeldingen). Merkindicatie: ${brandHint}. Type-indicatie: ${deviceTypeHint}.${pairText} Dit zijn historische waarnemingen, geen bevestigde technische specificaties of compatibiliteit. Leid hieruit geen capaciteit, installatieduur, vereiste competenties of veiligheidsvoorwaarden af.`;
  return { evidence, answer };
}

const catalogRows = parseCsv(catalogFilename).map((row, index) => ({ ...row, __rowNum: index + 2 }));
const combinationRows = parseCsv(combinationsFilename).map((row, index) => ({ ...row, __rowNum: index + 2 }));

if (catalogRows.length !== 421 || combinationRows.length !== 764) {
  throw new Error(`Onverwachte bronomvang: catalogus=${catalogRows.length}, combinaties=${combinationRows.length}; verwacht 421 en 764.`);
}
if (catalogRows.some((row) => row.validatiestatus !== 'te_controleren') || combinationRows.some((row) => !String(row.validatiestatus || '').includes('compatibiliteit te controleren'))) {
  throw new Error('Een of meer rijen hebben geen expliciete validatiestatus; niets geïmporteerd.');
}

const profiles = new Map();
for (const row of catalogRows) {
  const model = normalizeModel(row.modelcode, row.__rowNum);
  if (profiles.has(model.toLowerCase())) throw new Error(`Dubbele modelcode in catalogus: ${model}.`);
  profiles.set(model.toLowerCase(), { ...row, __model: model });
}

const pairKeys = new Set();
const pairsByModel = new Map([...profiles.keys()].map((model) => [model, []]));
for (const row of combinationRows) {
  const outdoor = normalizeModel(row.buitenunit, row.__rowNum);
  const indoor = normalizeModel(row.binnenunit, row.__rowNum);
  const key = `${outdoor.toLowerCase()}|${indoor.toLowerCase()}`;
  if (pairKeys.has(key)) throw new Error(`Dubbele combinatie in bronbestand: ${outdoor} + ${indoor}.`);
  pairKeys.add(key);
  if (!profiles.has(outdoor.toLowerCase()) || !profiles.has(indoor.toLowerCase())) {
    throw new Error(`Combinatie verwijst naar een model dat ontbreekt in de catalogus: ${outdoor} + ${indoor}.`);
  }
  const pair = {
    outdoor_model: outdoor,
    indoor_model: indoor,
    observed_work_orders: countField(row.aantal_werkbonnen, 'aantal_werkbonnen', row.__rowNum),
    mentioned_indoor_units: countField(row.vermeld_aantal_binnenunits, 'vermeld_aantal_binnenunits', row.__rowNum),
    evidence_status: 'historical_observation_unverified',
  };
  pairsByModel.get(outdoor.toLowerCase()).push(pair);
  pairsByModel.get(indoor.toLowerCase()).push(pair);
}

if (process.argv.includes('--validate-only')) {
  console.log(JSON.stringify({
    validated: true,
    catalog_models: catalogRows.length,
    observed_combinations: pairKeys.size,
    models_with_observed_combinations: [...pairsByModel.values()].filter((pairs) => pairs.length > 0).length,
    unverified_catalog_rows: catalogRows.length,
    unverified_combinations: combinationRows.length,
    missing_model_references: 0,
    database_changed: false,
  }, null, 2));
  process.exit(0);
}

const connection = await mysql.createConnection({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  charset: 'utf8mb4',
  timezone: 'Z',
});

const now = new Date().toISOString();
const catalogEvidence = [];
let devicesInserted = 0;
let devicesExisting = 0;
let knowledgeInserted = 0;
let knowledgeUpdated = 0;

try {
  await connection.beginTransaction();
  const [companies] = await connection.execute('SELECT id, name FROM companies WHERE id = ? FOR UPDATE', [companyId]);
  if (companies.length !== 1 || companies[0].name !== expectedCompanyName) {
    throw new Error('FavorCool-tenant niet exact bevestigd; niets geïmporteerd.');
  }

  const sourceCounts = await Promise.all([
    connection.execute('SELECT COUNT(*) AS c FROM devices WHERE company_id = ?', [companyId]),
    connection.execute('SELECT COUNT(*) AS c FROM knowledge_items WHERE company_id = ?', [companyId]),
  ]);
  const beforeDevices = Number(sourceCounts[0][0][0].c);
  const beforeKnowledge = Number(sourceCounts[1][0][0].c);

  for (const profile of profiles.values()) {
    const model = profile.__model;
    const [existing] = await connection.execute(
      'SELECT id FROM devices WHERE company_id = ? AND LOWER(model) = LOWER(?) LIMIT 1 FOR UPDATE',
      [companyId, model]
    );
    if (existing.length) {
      devicesExisting++;
    } else {
      const id = uniqueId('fc_bonnen_device', model);
      const unitType = /buitenunit/i.test(profile.toesteltype_indicatie)
        ? 'buitenunit'
        : /binnenunit/i.test(profile.toesteltype_indicatie)
          ? 'binnenunit'
          : 'onbekend';
      // Inferred brands and installation compatibility stay in knowledge as hints only.
      // Keep the device brand empty so an unverified inference cannot reject planner candidates.
      await connection.execute(`
        INSERT INTO devices (
          id, company_id, brand, model, product_category, unit_type, split_type,
          capacity_kw, dimensions, weight_kg, compatible_devices_json,
          installation_requirements_json, required_skills_json, technical_docs_json,
          installation_complexity, historical_duration_minutes, validation_status,
          source, archived, created_at, updated_at
        ) VALUES (?, ?, '', ?, 'Airco', ?, 'onbekend', NULL, '', NULL, '[]', '[]', '[]', '[]', 'onbekend', NULL, 'te_controleren', 'csv_import', 0, ?, ?)
      `, [id, companyId, model, unitType, now, now]);
      devicesInserted++;
    }

    const observations = profile;
    const { evidence, answer } = makeKnowledge(model, observations, pairsByModel.get(model.toLowerCase()) || []);
    catalogEvidence.push(evidence);
    const knowledgeId = uniqueId('fc_bonnen_knowledge', model);
    const [existingKnowledge] = await connection.execute('SELECT id, company_id, source_ref, source FROM knowledge_items WHERE id = ? FOR UPDATE', [knowledgeId]);
    if (existingKnowledge.length && (existingKnowledge[0].company_id !== companyId || existingKnowledge[0].source_ref !== model || existingKnowledge[0].source !== 'csv_import')) {
      throw new Error(`Kennisrecordconflict voor model ${model}; niets geïmporteerd.`);
    }
    if (existingKnowledge.length) {
      await connection.execute(`
        UPDATE knowledge_items
        SET scope='toestelmodel', category='historische toestelgegevens', title=?,
            structured_rule_json=?, answer_text=?, source='csv_import', status='actief', updated_at=?
        WHERE id=? AND company_id=?
      `, [`Historische toestelwaarneming ${model}`, JSON.stringify(evidence), answer, now, knowledgeId, companyId]);
      knowledgeUpdated++;
    } else {
      await connection.execute(`
        INSERT INTO knowledge_items (
          id, company_id, scope, category, title, structured_rule_json,
          answer_text, source, source_ref, status, usage_count, created_at, updated_at
        ) VALUES (?, ?, 'toestelmodel', 'historische toestelgegevens', ?, ?, ?, 'csv_import', ?, 'actief', 0, ?, ?)
      `, [knowledgeId, companyId, `Historische toestelwaarneming ${model}`, JSON.stringify(evidence), answer, model, now, now]);
      knowledgeInserted++;
    }
  }

  const catalogImportId = uniqueId('imp_favorcool_bonnen', `${catalogFilename}:${now}`);
  const knowledgeImportId = uniqueId('imp_favorcool_bonnen', `${combinationsFilename}:${now}`);
  const notes = JSON.stringify([
    '421 unieke modelcodes; alle bronrijen gemarkeerd te_controleren.',
    '764 waargenomen combinaties geaggregeerd in modelkennis; geen compatibiliteit bevestigd.',
    'Onbekende capaciteit, duur, competenties en technische vereisten blijven leeg.',
  ]);
  await connection.execute(`
    INSERT INTO import_history (id, company_id, entity_type, filename, total_rows, imported_rows, skipped_rows, duplicate_rows, status, warnings_json, created_at)
    VALUES (?, ?, 'devices', ?, ?, ?, 0, ?, 'voltooid', ?, ?)
  `, [catalogImportId, companyId, catalogFilename, catalogRows.length, devicesInserted, devicesExisting, notes, now]);
  await connection.execute(`
    INSERT INTO import_history (id, company_id, entity_type, filename, total_rows, imported_rows, skipped_rows, duplicate_rows, status, warnings_json, created_at)
    VALUES (?, ?, 'knowledge', ?, ?, ?, 0, ?, 'voltooid', ?, ?)
  `, [knowledgeImportId, companyId, combinationsFilename, combinationRows.length, knowledgeInserted + knowledgeUpdated, 0, notes, now]);

  await connection.execute(`
    INSERT INTO activity_logs (id, company_id, actor, action, entity_type, entity_id, details, source_type, created_at)
    VALUES (?, ?, 'Importcentrum', 'FavorCool-producthistoriek verwerkt', 'import', ?, ?, 'csv_import', ?)
  `, [uniqueId('act_favorcool_bonnen', `${catalogImportId}:${now}`), companyId, catalogImportId, `${devicesInserted} nieuwe toestelprofielen; ${devicesExisting} bestaande profielen behouden; ${knowledgeInserted} kennisregels toegevoegd, ${knowledgeUpdated} bijgewerkt; ${combinationRows.length} historische combinaties als onbevestigde waarnemingen vastgelegd.`, now]);

  const [after] = await connection.execute(`
    SELECT
      (SELECT COUNT(*) FROM devices WHERE company_id = ?) AS devices,
      (SELECT COUNT(*) FROM knowledge_items WHERE company_id = ?) AS knowledge_items
  `, [companyId, companyId]);
  await connection.commit();
  console.log(JSON.stringify({
    company_id: companyId,
    company_name: expectedCompanyName,
    source_rows: { catalog_models: catalogRows.length, observed_pairs: combinationRows.length },
    devices: { before: beforeDevices, inserted: devicesInserted, existing_preserved: devicesExisting, after: Number(after[0].devices) },
    knowledge: { before: beforeKnowledge, inserted: knowledgeInserted, updated: knowledgeUpdated, models_with_observations: catalogEvidence.length, observed_pairs_linked: pairKeys.size, after: Number(after[0].knowledge_items) },
    operational_jobs_or_appointments_changed: false,
    external_ai_called: false,
  }, null, 2));
} catch (error) {
  await connection.rollback();
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await connection.end();
}
