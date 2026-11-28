import fs from 'node:fs/promises';
import { db } from '../server/db.ts';

type ScenarioJob = {
  id: string;
  reference_code: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  installation_address: string;
  postal_code: string;
  city: string;
  description: string;
  products: unknown[];
  indoor_unit_count: number | null;
  outdoor_unit_count: number | null;
  technical_requirements: string[];
  required_skills: string[];
  required_resources: string[];
  estimated_duration_minutes: number | null;
  suggested_team_size: number | null;
  customer_preferences: string;
  planning_status: 'ongepland' | 'wacht_op_info';
  priority: 'normaal';
  source: 'csv_import';
  fictional_test_data: true;
  source_status: string;
  possible_completed_bon: boolean;
};

const companyId = 'comp_favorcool';
const batchPrefix = 'fc_scenario_quote_';
const retiredCandidateId = 'fc_fake_offer_bon_candidate_001';
const inputPath = '/tmp/favorcool-fictional-orders.json';
const depotLocationUpdates = [
  { id: 'fc_fake_depot_a', postal_code: '2000', city: 'Antwerpen' },
  { id: 'fc_fake_depot_b', postal_code: '9000', city: 'Gent' },
  { id: 'fc_fake_depot_c', postal_code: '3500', city: 'Hasselt' },
];
const validTestPostcodes = new Set(['1000', '2000', '3000', '3500', '4000', '5000', '6000', '8000', '9000']);

async function importBatch() {
  try {
    const rows = JSON.parse(await fs.readFile(inputPath, 'utf8')) as ScenarioJob[];
    if (rows.length !== 349 || rows.some((row) =>
      row.fictional_test_data !== true ||
      !row.id.startsWith(batchPrefix) ||
      !row.reference_code.startsWith('SIM-') ||
      !row.customer_name.startsWith('FICTIEF · ') ||
      !row.customer_email.endsWith('@example.invalid') ||
      !row.installation_address.startsWith('OptiGrid Teststraat ') ||
      !validTestPostcodes.has(row.postal_code) ||
      row.customer_phone !== '' ||
      row.indoor_unit_count !== null ||
      row.outdoor_unit_count !== null ||
      row.estimated_duration_minutes !== null ||
      row.suggested_team_size !== null ||
      row.source !== 'csv_import' ||
      !row.description.includes('FICTIEVE TESTORDER')
    )) {
      throw new Error('De payload faalde de fictieve-data/geen-inventarisatiecontrole; niets geïmporteerd.');
    }

    const result = await db.transaction(async (tx) => {
      const company = await tx.prepare('SELECT id, name FROM companies WHERE id = ?').get(companyId) as { id: string; name: string } | undefined;
      if (!company || company.name !== 'FavorCool') throw new Error('FavorCool-bedrijfsomgeving niet bevestigd; niets gewijzigd.');

      const existing = await tx.prepare('SELECT id FROM jobs WHERE company_id = ? AND id LIKE ?').all(companyId, `${batchPrefix}%`) as { id: string }[];
      if (existing.length === rows.length) {
        let locationsUpdated = 0;
        for (const row of rows) {
          const current = await tx.prepare('SELECT customer_name, installation_address, postal_code, city FROM jobs WHERE company_id = ? AND id = ?').get(companyId, row.id) as any;
          if (!current || !String(current.customer_name).startsWith('FICTIEF · ') || !String(current.installation_address).startsWith('OptiGrid Teststraat ')) {
            throw new Error('Een bestaand scenario-dossier wijkt af van de fictieve dataset; locaties niet overschreven.');
          }
          if (current.postal_code === '0000' && current.city === 'Testgemeente') {
            await tx.prepare('UPDATE jobs SET installation_address = ?, postal_code = ?, city = ?, updated_at = ? WHERE company_id = ? AND id = ?').run(
              row.installation_address, row.postal_code, row.city, new Date().toISOString(), companyId, row.id
            );
            locationsUpdated++;
          }
        }
        let depotsUpdated = 0;
        for (const depot of depotLocationUpdates) {
          const current = await tx.prepare('SELECT name, postal_code, city, logistics_notes FROM warehouses WHERE company_id = ? AND id = ?').get(companyId, depot.id) as any;
          if (!current || !String(current.name).startsWith('FICTIEF · Testdepot ') || !String(current.logistics_notes).startsWith('FICTIEVE TESTDATA')) continue;
          if (!current.postal_code && !current.city) {
            await tx.prepare('UPDATE warehouses SET postal_code = ?, city = ?, updated_at = ? WHERE company_id = ? AND id = ?').run(
              depot.postal_code, depot.city, new Date().toISOString(), companyId, depot.id
            );
            depotsUpdated++;
          }
        }
        return { inserted: 0, total: rows.length, assumed_won: rows.length, locations_updated: locationsUpdated, depots_updated: depotsUpdated, status: 'batch_bestond_al' };
      }
      if (existing.length !== 0) throw new Error('Er staat al een gedeeltelijke offertebatch; transactie afgebroken.');

      const previousCandidate = await tx.prepare('SELECT id, reference_code, customer_name, description, archived FROM jobs WHERE company_id = ? AND id = ?').get(companyId, retiredCandidateId) as any;
      if (previousCandidate) {
        if (previousCandidate.reference_code !== 'FICTIEF-WB-001' || previousCandidate.customer_name !== 'FICTIEF · Coole Favor' || !String(previousCandidate.description).startsWith('FICTIEF TESTDOSSIER')) {
          throw new Error('Onverwacht dossier met hetzelfde ID; transactie afgebroken.');
        }
        await tx.prepare('UPDATE jobs SET archived = 1, updated_at = ? WHERE company_id = ? AND id = ?').run(new Date().toISOString(), companyId, retiredCandidateId);
      }

      const ts = new Date().toISOString();
      for (const row of rows) {
        await tx.prepare(`
          INSERT INTO jobs (
            id, company_id, reference_code, customer_name, customer_email, customer_phone,
            installation_address, postal_code, city, description, products_json,
            indoor_unit_count, outdoor_unit_count, technical_requirements_json,
            required_skills_json, required_resources_json, estimated_duration_minutes,
            suggested_team_size, customer_preferences, planning_status, ai_analysis_json,
            ai_analysis_validated, priority, source, archived, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?, 0, ?, ?)
        `).run(
          row.id,
          companyId,
          row.reference_code,
          row.customer_name,
          row.customer_email,
          row.customer_phone,
          row.installation_address,
          row.postal_code,
          row.city,
          row.description,
          JSON.stringify(row.products),
          row.indoor_unit_count,
          row.outdoor_unit_count,
          JSON.stringify(row.technical_requirements),
          JSON.stringify(row.required_skills),
          JSON.stringify(row.required_resources),
          row.estimated_duration_minutes,
          row.suggested_team_size,
          row.customer_preferences,
          row.planning_status,
          row.priority,
          row.source,
          ts,
          ts,
        );
      }
      return {
        inserted: rows.length,
        total: rows.length,
        assumed_won: rows.filter((row) => row.description.includes('Scenario-aanname van gebruiker')).length,
        waiting_for_review: rows.filter((row) => row.planning_status === 'wacht_op_info').length,
        possible_completed_bon_leads: rows.filter((row) => row.possible_completed_bon).length,
        previous_candidate_archived: Boolean(previousCandidate),
        status: 'geïmporteerd',
      };
    });

    const verification = await db.prepare(`
      SELECT
        COUNT(*) AS total,
        COUNT(DISTINCT id) AS unique_ids,
        COUNT(DISTINCT reference_code) AS unique_refs,
        SUM(customer_name LIKE ?) AS fake_names,
        SUM(customer_email LIKE ?) AS fake_emails,
        SUM(installation_address LIKE ? AND postal_code IN ('1000','2000','3000','3500','4000','5000','6000','8000','9000') AND city <> '') AS fake_addresses,
        SUM(indoor_unit_count IS NOT NULL OR outdoor_unit_count IS NOT NULL OR estimated_duration_minutes IS NOT NULL OR suggested_team_size IS NOT NULL) AS populated_planning_fields,
        SUM(description LIKE ?) AS possible_bon_leads,
        SUM(description LIKE ?) AS source_sent,
        SUM(description LIKE ?) AS source_won
      FROM jobs
      WHERE company_id = ? AND reference_code LIKE ?
    `).get(
      'FICTIEF ·%', '%@example.invalid', 'OptiGrid Teststraat %',
      '%Voltooide aircobon als mogelijke match%', '%bronstatus in export: Verzonden%', '%bronstatus in export: Gewonnen%',
      companyId, 'SIM-OFF%'
    ) as Record<string, number>;
    const statusCounts = await db.prepare(`
      SELECT planning_status, COUNT(*) AS total
      FROM jobs WHERE company_id = ? AND reference_code LIKE ?
      GROUP BY planning_status ORDER BY planning_status
    `).all(companyId, 'SIM-OFF%');
    const appointmentCount = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM appointments a
      JOIN jobs j ON j.company_id = a.company_id AND j.id = a.job_id
      WHERE j.company_id = ? AND j.reference_code LIKE ?
    `).get(companyId, 'SIM-OFF%') as { total: number };

    console.log(JSON.stringify({
      import: result,
      verification,
      status_counts: statusCounts,
      appointments_created: appointmentCount.total,
    }));
  } finally {
    await db.close();
  }
}

importBatch().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Offertebatch is niet geïmporteerd.');
  process.exitCode = 1;
});
