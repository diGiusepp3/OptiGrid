import { createHash, randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from './db.ts';

const MIN_DELAY_MS = 4 * 60 * 1_000;
const MAX_DELAY_MS = 10 * 60 * 1_000;
const MAX_ACTIVE_OFFERS = 150;
const SOURCE = 'synthetische_leerdata';

const scenarios = [
  {
    label: 'Daikin single-split woonkamer', indoor: 1, outdoor: 1, minutes: 180, team: 2,
    skills: ['Airco-installatie', 'Montage binnenunit', 'Leidingtraject', 'Condensafvoer'],
    description: 'Synthetische offerte voor één Daikin single-split in een woonkamer. Korte leidingroute langs een buitenmuur; condensafvoer en voedingspunt op locatie controleren.',
    preference: 'Fictieve oefencase; voorkeur voor een rustige werkdag in de voormiddag.', image: 'room-split-route.jpg',
  },
  {
    label: 'Daikin multisplit twee kamers', indoor: 2, outdoor: 1, minutes: 300, team: 2,
    skills: ['Airco-installatie', 'Multi-split montage', 'Montage binnenunit', 'Leidingtraject', 'Condensafvoer'],
    description: 'Synthetische offerte voor een Daikin multisplit met twee binnenunits. Leidingroute loopt langs een bovenverdieping; controleer boorpunten, condensafvoer en bereikbaarheid buitenunit.',
    preference: 'Fictieve oefencase; leidingen zo veel mogelijk uit het zicht houden.', image: 'multiroom-line-route.jpg',
  },
  {
    label: 'Daikin multisplit drie kamers', indoor: 3, outdoor: 1, minutes: 420, team: 2,
    skills: ['Airco-installatie', 'Multi-split montage', 'Montage binnenunit', 'Leidingtraject', 'Condensafvoer', 'Complexe installatie'],
    description: 'Synthetische offerte voor drie Daikin binnenunits op één multisplit-buitenunit. Oefencase met langere leidingtrajecten, trapgat en controle van condensafvoer per ruimte.',
    preference: 'Fictieve oefencase; bezoek plannen met voldoende tijd voor een technische opmeting.', image: 'multiroom-line-route.jpg',
  },
  {
    label: 'Daikin buitenunit vervangen', indoor: 1, outdoor: 1, minutes: 240, team: 2,
    skills: ['Airco-installatie', 'Montage buitenunit', 'Leidingtraject', 'Inbedrijfstelling'],
    description: 'Synthetische offerte voor vervanging van een lucht-lucht warmtepomp. Buitenunit op verhoogde beugel; controleer trillingsdempers, vrije luchtstroming, condenswater en elektrische aansluiting.',
    preference: 'Fictieve oefencase; bereikbaarheid en veilige werkruimte buiten eerst beoordelen.', image: 'outdoor-heat-pump-route.jpg',
  },
  {
    label: 'Daikin single-split bovenverdieping', indoor: 1, outdoor: 1, minutes: 240, team: 2,
    skills: ['Airco-installatie', 'Montage binnenunit', 'Montage buitenunit', 'Leidingtraject', 'Condensafvoer'],
    description: 'Synthetische offerte voor een Daikin split op een bovenverdieping. Oefencase met dakhelling, beperkte doorgang en een leidingroute naar een zijgevel.',
    preference: 'Fictieve oefencase; klant wil vooraf duidelijkheid over de leidingroute.', image: 'multiroom-line-route.jpg',
  },
  {
    label: 'Daikin multisplit met lange route', indoor: 2, outdoor: 1, minutes: 360, team: 2,
    skills: ['Airco-installatie', 'Multi-split montage', 'Montage binnenunit', 'Leidingtraject', 'Condensafvoer', 'Complexe installatie'],
    description: 'Synthetische offerte voor een Daikin multisplit met twee binnenunits en een langere route door een rijwoning. Beoordeel leidinglengte, condensafschot en toegang tot de buitenunit.',
    preference: 'Fictieve oefencase; werkvolgorde afstemmen op twee kamers.', image: 'outdoor-heat-pump-route.jpg',
  },
];

const locations = [
  { postalCode: '2000', city: 'Antwerpen' },
  { postalCode: '2018', city: 'Antwerpen' },
  { postalCode: '2100', city: 'Deurne' },
  { postalCode: '2140', city: 'Borgerhout' },
  { postalCode: '2550', city: 'Kontich' },
  { postalCode: '2600', city: 'Berchem' },
  { postalCode: '2610', city: 'Wilrijk' },
];

type DeviceRow = { id: string; brand: string; model: string; unit_type: string };

function pick<T>(items: T[]): T {
  return items[randomInt(items.length)];
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function capActiveOffers(companyId: string): Promise<void> {
  return db.prepare(`
    SELECT id FROM jobs
    WHERE company_id = ? AND source = ? AND archived = 0
    ORDER BY created_at DESC LIMIT 300
  `).all(companyId, SOURCE).then(async (rows: any[]) => {
    for (const row of rows.slice(MAX_ACTIVE_OFFERS)) {
      await db.prepare(`UPDATE jobs SET archived = 1, updated_at = ? WHERE id = ? AND company_id = ? AND source = ?`)
        .run(new Date().toISOString(), row.id, companyId, SOURCE);
    }
  });
}

async function createSyntheticOffer(): Promise<string | null> {
  const company = await db.prepare(`SELECT id FROM companies WHERE name = 'FavorCool' LIMIT 1`).get<{ id: string }>();
  if (!company) throw new Error('FavorCool-bedrijf ontbreekt; synthetische offerte overgeslagen.');
  const assetNames = [...new Set(scenarios.map((scenario) => scenario.image))];
  const assets = await Promise.all(assetNames.map(async (name) => {
    const bytes = await readFile(path.resolve(process.cwd(), 'data', 'synthetic-assets', name));
    return { name, bytes, dataUrl: `data:image/jpeg;base64,${bytes.toString('base64')}` };
  }));
  const scenario = pick(scenarios);
  const location = pick(locations);
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const reference = `LEARN-${stamp}-${randomUUID().slice(0, 6).toUpperCase()}`;
  const jobId = newId('job');
  const photoId = newId('pho');
  const asset = assets.find((item) => item.name === scenario.image)!;
  const hash = createHash('sha256').update(asset.dataUrl).digest('hex');
  const devices = await db.prepare(`
    SELECT id, brand, model, unit_type
    FROM devices
    WHERE company_id = ? AND archived = 0 AND brand = 'Daikin' AND product_category = 'Airco'
  `).all(company.id) as DeviceRow[];
  const indoor = devices.filter((device) => device.unit_type === 'binnenunit');
  const outdoor = devices.filter((device) => device.unit_type === 'buitenunit');
  const indoorDevice = indoor.length ? pick(indoor) : null;
  const outdoorDevice = outdoor.length ? pick(outdoor) : null;
  const products = [
    ...(indoorDevice ? [{ device_id: indoorDevice.id, name: `${indoorDevice.brand} ${indoorDevice.model}`, quantity: scenario.indoor, unit_type: 'binnenunit' }] : [{ name: `Daikin binnenunit × ${scenario.indoor}`, quantity: scenario.indoor, unit_type: 'binnenunit' }]),
    ...(outdoorDevice ? [{ device_id: outdoorDevice.id, name: `${outdoorDevice.brand} ${outdoorDevice.model}`, quantity: 1, unit_type: 'buitenunit' }] : [{ name: 'Daikin buitenunit', quantity: 1, unit_type: 'buitenunit' }]),
  ];
  const photoUrl = asset.dataUrl;
  const description = `[SYNTHETISCHE LEERCASE · GEEN ECHTE KLANT] ${scenario.description} De bijgevoegde afbeelding is een AI-gegenereerde referentie, geen foto van een echte locatie.`;
  const customerName = `Synthetische testklant ${reference.slice(-6)}`;
  await db.transaction(async (tx) => {
    await tx.prepare(`
      INSERT INTO jobs (
        id, company_id, reference_code, customer_name, customer_email, customer_phone,
        installation_address, postal_code, city, description, products_json,
        indoor_unit_count, outdoor_unit_count, technical_requirements_json,
        required_skills_json, required_resources_json, estimated_duration_minutes,
        suggested_team_size, customer_preferences, planning_status, ai_analysis_json,
        ai_analysis_validated, priority, source, archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, '[]', ?, '[]', ?, ?, ?, 'ongepland', NULL, 0, ?, ?, 0, ?, ?)
    `).run(
      jobId, company.id, reference, customerName, `Synthetische testlocatie ${randomInt(1, 99)}`,
      location.postalCode, location.city, description, JSON.stringify(products), scenario.indoor,
      scenario.outdoor, JSON.stringify(scenario.skills), scenario.minutes, scenario.team,
      scenario.preference, randomInt(0, 5) === 0 ? 'hoog' : 'normaal', SOURCE, now.toISOString(), now.toISOString()
    );
    await tx.prepare(`
      INSERT INTO job_photos (
        id, company_id, job_id, filename, mime_type, file_hash, data_url,
        analysis_json, analysis_source, validated, created_at
      ) VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?, NULL, NULL, 0, ?)
    `).run(photoId, company.id, jobId, `synthetic-${scenario.image}`, hash, photoUrl, now.toISOString());
  });
  await capActiveOffers(company.id);
  return reference;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let stopped = false;

function scheduleNext(): void {
  if (stopped) return;
  const delay = randomInt(MIN_DELAY_MS, MAX_DELAY_MS + 1);
  timer = setTimeout(async () => {
    if (stopped || running) return;
    running = true;
    try {
      const reference = await createSyntheticOffer();
      if (reference) console.info(`[synthetic-learning] Nieuwe oefenofferte: ${reference}`);
    } catch (error) {
      console.error('[synthetic-learning] Offerte aanmaken mislukt:', error instanceof Error ? error.message : String(error));
    } finally {
      running = false;
      scheduleNext();
    }
  }, delay);
  timer.unref?.();
}

export function startSyntheticOfferGenerator(): () => void {
  if (timer || running) return () => undefined;
  stopped = false;
  running = true;
  void (async () => {
    try {
      const company = await db.prepare(`SELECT id FROM companies WHERE name = 'FavorCool' LIMIT 1`).get<{ id: string }>();
      const latest = company ? await db.prepare(`SELECT created_at FROM jobs WHERE company_id = ? AND source = ? ORDER BY created_at DESC LIMIT 1`).get<{ created_at: string }>(company.id, SOURCE) : null;
      const isDue = !latest || Date.now() - new Date(latest.created_at).getTime() >= MIN_DELAY_MS;
      if (isDue) {
        const reference = await createSyntheticOffer();
        if (reference) console.info(`[synthetic-learning] Nieuwe oefenofferte: ${reference}`);
      }
    } catch (error) {
      console.error('[synthetic-learning] Eerste offerte overgeslagen:', error instanceof Error ? error.message : String(error));
    } finally {
      running = false;
      scheduleNext();
    }
  })();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
  };
}
