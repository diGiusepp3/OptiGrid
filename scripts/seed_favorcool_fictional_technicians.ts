import { db } from '../server/db.ts';
import { technicianCalendarColorAt } from '../server/technician-color.ts';

const companyId = 'comp_favorcool';
const createdAt = new Date().toISOString();
const roster = [
  'Karel Koelkop', 'Brrruno Blazer', 'Mila Multisplit', 'Sven Split', 'Tine Thermostaat',
  'Frits Frost', 'Koen Koudfront', 'IJsbeer Inge', 'Airco Andy', 'Ventiel Vinnie',
  'Dewi Dauwpunt', 'Chill Bill', 'Frisse Frida', 'Fluisterende Filip', 'Kelvin Kevin',
  'Koude Kaat', 'Brrrenda Blaast', 'Pompelmoes Paul', 'Condens-Cindy', 'Turbo Tuur',
  'Leiding-Lotte', 'Vacuüm-Victor', 'Flens-Fleur', 'Druktest Dirk', 'Montage-Mo',
  'Split-Sofie', 'Koelmiddel-Kris', 'Airflow Arno', 'Knisper-Kaat', 'IJsprins Ivo',
  'Thermo Theo', 'Tochtvrije Tessa', 'Filter-Fons', 'Fanatic Fien', 'Koelkast-Karel',
  'Koudkunst Koen', 'Bubbels Bert', 'Blaasbalg Bas', 'Warme Willem', 'Frigo-Femke',
  'Pijpen-Pieter', 'Schroef-Sjors', 'Moer-Maaike', 'Buis-Bart', 'Breezy Bram',
  'Frostina Fleur', 'Kille Kris', 'Klimaat-Kelly', 'Kapitein Kelvin', 'IJsblokje Ilse',
];

const depots = [
  { id: 'fc_fake_depot_a', name: 'FICTIEF · Testdepot A (locatie onbekend)' },
  { id: 'fc_fake_depot_b', name: 'FICTIEF · Testdepot B (locatie onbekend)' },
  { id: 'fc_fake_depot_c', name: 'FICTIEF · Testdepot C (locatie onbekend)' },
];

const tracks = [
  {
    name: 'Airco-basis',
    skills: ['Airco-installatie', 'Single-split montage', 'Montage binnenunit', 'Leidingtraject'],
    modules: 'HVAC-basis; binnenunitmontage; leidingtraject; gereedschapsherkenning',
  },
  {
    name: 'Split-specialisatie',
    skills: ['Airco-installatie', 'Multi-split montage', 'Condensafvoer', 'Vacuümbasis'],
    modules: 'Single- en multisplit; condensafvoer; vacuümbasis; lektestprocedure',
  },
  {
    name: 'Inbedrijfstelling',
    skills: ['Airco-installatie', 'Single-split montage', 'Elektrische basis (theorie)', 'Inbedrijfstelling (theorie)'],
    modules: 'Airco-basis; elektrische basis (theorie); inbedrijfstellingschecklist; klantinstructie (theorie)',
  },
  {
    name: 'Montagepraktijk',
    skills: ['Airco-installatie', 'Montage binnenunit', 'Leidingtraject', 'Condensafvoer'],
    modules: 'Montage binnenunit; leidingtraject; condensafvoer; werkplekorganisatie',
  },
  {
    name: 'Veilig werken',
    skills: ['Airco-installatie', 'Single-split montage', 'Gereedschapsbasis', 'Veiligheidsbasis (theorie)'],
    modules: 'HVAC-basis; gereedschapsbasis; veiligheidsbasis (theorie); werkvoorbereiding',
  },
];

const workday = { enabled: true, start: '07:30', end: '16:30' };
const workingHours = {
  ma: workday, di: workday, wo: workday, do: workday, vr: workday,
  za: { enabled: false, start: '08:00', end: '12:00' },
  zo: { enabled: false, start: '08:00', end: '12:00' },
};

async function seed() {
  try {
    const result = await db.transaction(async (tx) => {
      const company = await tx.prepare('SELECT id, name FROM companies WHERE id = ?').get(companyId) as { id: string; name: string } | undefined;
      if (!company || company.name !== 'FavorCool') throw new Error('De verwachte FavorCool-bedrijfsomgeving is niet gevonden; niets gewijzigd.');

      const existingFixtureTechs = await tx.prepare("SELECT COUNT(*) AS total FROM technicians WHERE company_id = ? AND id LIKE 'fc_fake_tech_%'").get(companyId) as { total: number };
      const existingFixtureDepots = await tx.prepare("SELECT COUNT(*) AS total FROM warehouses WHERE company_id = ? AND id LIKE 'fc_fake_depot_%'").get(companyId) as { total: number };
      if (Number(existingFixtureTechs.total) === roster.length && Number(existingFixtureDepots.total) === depots.length) {
        return { inserted: false, technicians: roster.length, depots: depots.length };
      }
      if (Number(existingFixtureTechs.total) !== 0 || Number(existingFixtureDepots.total) !== 0) {
        throw new Error('Er bestaat al een gedeeltelijke fictieve testset; niets gewijzigd.');
      }

      const existingTechs = await tx.prepare('SELECT COUNT(*) AS total FROM technicians WHERE company_id = ?').get(companyId) as { total: number };
      const existingDepots = await tx.prepare('SELECT COUNT(*) AS total FROM warehouses WHERE company_id = ?').get(companyId) as { total: number };
      if (Number(existingTechs.total) !== 0 || Number(existingDepots.total) !== 0) {
        throw new Error('FavorCool bevat inmiddels echte of andere profielen/magazijnen; niets gewijzigd om die te behouden.');
      }

      for (const depot of depots) {
        await tx.prepare(`
          INSERT INTO warehouses (
            id, company_id, name, address, postal_code, city, opening_hours,
            logistics_notes, available_materials_json, validation_status, source,
            archived, created_at, updated_at
          ) VALUES (?, ?, ?, '', '', '', '', ?, '[]', 'te_controleren', 'handmatige_invoer', 0, ?, ?)
        `).run(
          depot.id, companyId, depot.name,
          'FICTIEVE TESTDATA. Geen echte vestiging, routebasis of voorraad. Vervangen door bevestigde magazijngegevens.',
          createdAt, createdAt,
        );
      }

      for (let index = 0; index < roster.length; index++) {
        const number = index + 1;
        const track = tracks[index % tracks.length];
        const phase = ['Oriëntatie', 'Theorie', 'Begeleide oefening', 'Praktijkmodule', 'Evaluatie nog niet uitgevoerd'][Math.floor(index / 5) % 5];
        const depot = depots[index % depots.length];
        const note = [
          'FICTIEVE TESTDATA — geen bestaande medewerker.',
          `Opleidingssimulatie: ${track.name}; fase: ${phase}.`,
          `Voorbeeldmodules: ${track.modules}.`,
          'Competenties, ma-vr-uren en capaciteit zijn uitsluitend synthetische scenario-invoer; niet gevalideerd.',
          'Geen attesten of rijbewijs bevestigd. Alleen gebruiken voor testvoorstellen; niet als echte personeels- of beschikbaarheidsgegevens behandelen.',
        ].join(' ');

        await tx.prepare(`
          INSERT INTO technicians (
            id, company_id, name, calendar_color, employment_type, main_warehouse_id,
            alternative_warehouse_ids_json, start_location, working_hours_json,
            availability_notes, unavailable_dates_json, skills_json,
            supported_brands_json, supported_install_types_json,
            has_driving_license, can_work_independently, can_work_at_height,
            can_act_as_helper, can_lead_team, can_join_dynamic_teams,
            daily_capacity_hours, experience_years, operational_restrictions,
            notes, validation_status, source, archived, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'werknemer', ?, '[]', '', ?, ?, '[]', ?, '[]', '[]', NULL, 0, NULL, 1, 0, 1, 8, 0, ?, ?, 'te_controleren', 'handmatige_invoer', 0, ?, ?)
        `).run(
          `fc_fake_tech_${String(number).padStart(3, '0')}`,
          companyId,
          `FICTIEF · ${roster[index]}`,
          technicianCalendarColorAt(index),
          depot.id,
          JSON.stringify(workingHours),
          'FICTIEVE SIMULATIE · ma-vr 07:30-16:30; geen echte beschikbaarheid.',
          JSON.stringify(track.skills),
          'FICTIEVE TESTDATA: niet inzetten voor echte opdrachten; attesten en bevoegdheden onbekend.',
          note,
          createdAt,
          createdAt,
        );
      }

      return { inserted: true, technicians: roster.length, depots: depots.length };
    });

    console.log(JSON.stringify(result));
  } finally {
    await db.close();
  }
}

seed().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Testdata kon niet veilig worden aangemaakt.');
  process.exitCode = 1;
});
