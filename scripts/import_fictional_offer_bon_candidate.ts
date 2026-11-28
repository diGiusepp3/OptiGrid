import { db } from '../server/db.ts';

const companyId = 'comp_favorcool';
const jobId = 'fc_fake_offer_bon_candidate_001';
const createdAt = new Date().toISOString();

const job = {
  reference_code: 'FICTIEF-WB-001',
  customer_name: 'FICTIEF · Coole Favor',
  customer_email: 'klant001@example.invalid',
  customer_phone: '',
  installation_address: 'Fictiefstraat 1',
  postal_code: '0000',
  city: 'Testgemeente',
  description: [
    'FICTIEF TESTDOSSIER — geanonimiseerde kopie van een voltooide airconditioningbon.',
    'De bon vermeldt airconditioning en noemt zowel single-split- als multisplit-termen; de gekozen configuratie is niet bevestigd.',
    'Technische notities raken leiding/condensafvoer en elektrische aandachtspunten.',
    'Codeachtige bronverwijzingen: MBALK-600 en MS253; productbetekenis nog te valideren.',
    'Aantal binnenunits, buitenunits, installatieduur en ploegbezetting zijn niet expliciet uit de bon af te leiden.',
  ].join(' '),
  products: [{ name: 'Airconditioning — exacte configuratie onbekend', quantity: 1, unit_type: 'installatie' }],
  indoor_unit_count: null,
  outdoor_unit_count: null,
  technical_requirements: ['Leiding-/condensafvoer controleren', 'Elektrische aandachtspunten controleren'],
  required_skills: [],
  required_resources: [],
  estimated_duration_minutes: null,
  suggested_team_size: null,
  customer_preferences: 'FICTIEVE TESTDATA. Mogelijke koppeling op contact en datum met een gewonnen offerte; geen offertennummer of directe bronverwijzing in de bon. Menselijke verificatie vereist.',
  planning_status: 'voltooid',
  priority: 'normaal',
  source: 'csv_import',
};

async function importCandidate() {
  try {
    const result = await db.transaction(async (tx) => {
      const company = await tx.prepare('SELECT id, name FROM companies WHERE id = ?').get(companyId) as { id: string; name: string } | undefined;
      if (!company || company.name !== 'FavorCool') throw new Error('FavorCool-bedrijfsomgeving niet bevestigd; niets gewijzigd.');

      const existing = await tx.prepare('SELECT id FROM jobs WHERE company_id = ? AND id = ?').get(companyId, jobId);
      if (existing) return { inserted: false, reference_code: job.reference_code };

      await tx.prepare(`
        INSERT INTO jobs (
          id, company_id, reference_code, customer_name, customer_email, customer_phone,
          installation_address, postal_code, city, description, products_json,
          indoor_unit_count, outdoor_unit_count, technical_requirements_json,
          required_skills_json, required_resources_json, estimated_duration_minutes,
          suggested_team_size, customer_preferences, planning_status, ai_analysis_json,
          ai_analysis_validated, priority, source, archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, NULL, ?, ?, NULL, 0, ?, ?, 0, ?, ?)
      `).run(
        jobId,
        companyId,
        job.reference_code,
        job.customer_name,
        job.customer_email,
        job.customer_phone,
        job.installation_address,
        job.postal_code,
        job.city,
        job.description,
        JSON.stringify(job.products),
        JSON.stringify(job.technical_requirements),
        JSON.stringify(job.required_skills),
        JSON.stringify(job.required_resources),
        job.customer_preferences,
        job.planning_status,
        job.priority,
        job.source,
        createdAt,
        createdAt,
      );
      return { inserted: true, reference_code: job.reference_code };
    });

    console.log(JSON.stringify(result));
  } finally {
    await db.close();
  }
}

importCandidate().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Fictieve bonkopie kon niet worden aangemaakt.');
  process.exitCode = 1;
});
