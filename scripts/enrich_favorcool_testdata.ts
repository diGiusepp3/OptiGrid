import { db, nowIso, uid } from '../server/db.ts';

const companyId = 'comp_favorcool';
const apply = process.argv.includes('--apply');
const ts = nowIso();
const iduSkill = ['Airco-installatie', 'Montage binnenunit', 'Leidingtraject', 'Condensafvoer', 'Gereedschapsbasis'];
const weekdays = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'] as const;

const warehouseDefs = [
  { id: 'fc_fake_depot_a', city: 'Bree', postal: '3960', stock: ['NP-MBALK-400', 'NP-MBALK-600', 'Gootverlenging condensafvoer'] },
  { id: 'fc_fake_depot_b', city: 'Aartselaar', postal: '2630', stock: ['NP-MBALK-400', 'Gootverlenging condensafvoer'] },
  { id: 'fc_fake_depot_c', city: 'Kluisbergen', postal: '9690', stock: ['NP-MBALK-600', 'Gootverlenging condensafvoer'] },
];

const productRows = [
  ...[25, 35, 50, 71].map((kw) => ({ model: `CINF${kw}O.ODU`, unit: 'buitenunit' as const, split: 'single-split' as const, capacity: kw / 10, skill: 'Single-split montage', url: 'https://www.nova-air.be/product/nuova-infinity-ai-smart-series-5kw-buitenunit/' })),
  ...[25, 35, 50, 71].map((kw) => ({ model: `CINF${kw}WI.IDU`, unit: 'binnenunit' as const, split: 'onbekend' as const, capacity: kw / 10, skill: 'Montage binnenunit', url: 'https://www.nova-air.be/product-categorie/multi-split-aircos/nuova-multi-split-aircos/' })),
  { model: 'CINF50WFI.IDU', unit: 'binnenunit' as const, split: 'onbekend' as const, capacity: 5, skill: 'Montage binnenunit', url: 'https://www.nova-air.be/product-categorie/multi-split-aircos/nuova-multi-split-aircos/' },
  ...[25, 35, 50, 71].map((kw) => ({ model: `CINF${kw}BI.IDU`, unit: 'binnenunit' as const, split: 'onbekend' as const, capacity: kw / 10, skill: 'Montage binnenunit', url: 'https://www.nova-air.be/product-categorie/single-split-aircos/nuova-single-split-aircos/' })),
  ...[25, 35, 50, 71].map((kw) => ({ model: `CINF${kw}SI.IDU`, unit: 'binnenunit' as const, split: 'onbekend' as const, capacity: kw / 10, skill: 'Montage binnenunit', url: 'https://www.nova-air.be/product-categorie/single-split-aircos/nuova-single-split-aircos/' })),
  { model: '2P-CINF-MS050', unit: 'buitenunit' as const, split: 'multi-split' as const, capacity: 5, skill: 'Multi-split montage', url: 'https://www.nova-air.be/product/nuova-infinity-5kw-multisplit-buitenunit-2-poorten/' },
  { model: '3P-CINF-MS068', unit: 'buitenunit' as const, split: 'multi-split' as const, capacity: 6.8, skill: 'Multi-split montage', url: 'https://www.nova-air.be/winkel/page/6/' },
  { model: '3P-CINF-MS080', unit: 'buitenunit' as const, split: 'multi-split' as const, capacity: 8, skill: 'Multi-split montage', url: 'https://www.nova-air.be/winkel/page/6/' },
  { model: '4P-CINF-MS100', unit: 'buitenunit' as const, split: 'multi-split' as const, capacity: 10, skill: 'Multi-split montage', url: 'https://www.nova-air.be/winkel/page/6/' },
  { model: '5P-CINF-MS125', unit: 'buitenunit' as const, split: 'multi-split' as const, capacity: 12.5, skill: 'Multi-split montage', url: 'https://www.nova-air.be/winkel/page/6/' },
];

function readJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

function weekdayOf(date: Date): typeof weekdays[number] {
  return weekdays[date.getDay() === 0 ? 6 : date.getDay() - 1];
}

function workHours(teamNo: number) {
  const shifts = [
    { days: [1, 2, 3, 4, 5], start: '07:30', end: '16:30' },
    { days: [2, 3, 4, 5, 6], start: '07:30', end: '16:30' },
    { days: [1, 2, 3, 4], start: '07:00', end: '16:30' },
    { days: [1, 2, 3, 4, 5], start: '08:00', end: '17:00' },
    { days: [1, 2, 3, 4, 5], start: '07:00', end: '15:30' },
  ];
  const shift = shifts[Math.floor((teamNo - 1) / 5)];
  return Object.fromEntries(weekdays.map((key, index) => {
    const dayNo = index === 6 ? 0 : index + 1;
    return [key, { enabled: shift.days.includes(dayNo), start: shift.start, end: shift.end }];
  }));
}

async function main() {
  try {
    const company = await db.prepare(`SELECT id, name FROM companies WHERE id = ?`).get(companyId) as any;
    if (!company || company.name !== 'FavorCool') throw new Error('FavorCool niet gevonden; niets gewijzigd.');
    const technicians = await db.prepare(`SELECT * FROM technicians WHERE company_id = ? AND archived = 0 ORDER BY id`).all(companyId) as any[];
    const teams = await db.prepare(`SELECT * FROM teams WHERE company_id = ? AND archived = 0 ORDER BY name`).all(companyId) as any[];
    const warehouses = await db.prepare(`SELECT * FROM warehouses WHERE company_id = ? AND archived = 0 ORDER BY id`).all(companyId) as any[];
    const jobs = await db.prepare(`SELECT * FROM jobs WHERE company_id = ? AND archived = 0 ORDER BY reference_code`).all(companyId) as any[];
    const appointments = await db.prepare(`SELECT a.*, j.reference_code, j.id AS linked_job_id FROM appointments a LEFT JOIN jobs j ON j.id = a.job_id WHERE a.company_id = ?`).all(companyId) as any[];

    if (technicians.length !== 50 || technicians.some((t) => !String(t.id).startsWith('fc_fake_tech_'))) {
      throw new Error('Verwachte 50 fictieve fc_fake_tech-profielen niet bevestigd; niets gewijzigd.');
    }
    if (teams.length !== 25 || teams.some((t) => readJson<string[]>(t.member_ids_json, []).length !== 2)) {
      throw new Error('Verwachte 25 ploegen van twee niet bevestigd; niets gewijzigd.');
    }
    if (warehouses.length !== 3 || warehouses.some((w) => !String(w.id).startsWith('fc_fake_depot_'))) {
      throw new Error('Verwachte drie fictieve testmagazijnen niet bevestigd; niets gewijzigd.');
    }
    if (jobs.length !== 349 || jobs.some((j) => !String(j.id).startsWith('fc_scenario_quote_') || !String(j.reference_code).startsWith('SIM-'))) {
      throw new Error('FavorCool bevat opdrachten buiten de gecontroleerde fictieve SIM-testset; niets gewijzigd.');
    }
    if (appointments.some((a) => !String(a.reference_code || '').startsWith('SIM-') || a.status === 'bevestigd')) {
      throw new Error('Er is een niet-testvoorstel of bevestigde afspraak; niets gewijzigd.');
    }

    const techIds = new Set(technicians.map((t) => t.id));
    const teamNumber = new Map<string, number>();
    const seenMembers = new Set<string>();
    for (const team of teams) {
      const no = Number(String(team.name).match(/(\d+)\s*$/)?.[1]);
      if (!Number.isInteger(no) || no < 1 || no > 25) throw new Error('Een testploeg heeft geen herkenbaar volgnummer; niets gewijzigd.');
      const members = readJson<string[]>(team.member_ids_json, []);
      if (members.length !== 2 || members.some((id) => !techIds.has(id)) || !members.includes(team.lead_technician_id)) {
        throw new Error(`Ploeg ${String(no).padStart(2, '0')} heeft onvolledige leden/ploegleider; niets gewijzigd.`);
      }
      if (members.some((id) => seenMembers.has(id))) throw new Error('Een technieker zit in meer dan één vaste ploeg; niets gewijzigd.');
      members.forEach((id) => { seenMembers.add(id); teamNumber.set(id, no); });
    }
    if (seenMembers.size !== 50) throw new Error('Niet alle 50 fictieve profielen zitten in exact één ploeg; niets gewijzigd.');

    const modelRows = await db.prepare(`SELECT id, model FROM devices WHERE company_id = ? AND brand = 'Nuova'`).all(companyId) as any[];
    const modelToId = new Map<string, string>(modelRows.map((d) => [d.model, d.id]));
    const counts = {
      technicians: technicians.length,
      teams: teams.length,
      warehouses: warehouses.length,
      jobs: jobs.length,
      existingNuovaModels: productRows.filter((d) => modelToId.has(d.model)).length,
      newNuovaModels: productRows.filter((d) => !modelToId.has(d.model)).length,
      existingTestAppointments: appointments.length,
      planningReadyOrders: jobs.filter((j) => !appointments.some((a) => a.job_id === j.id)).length,
      externalAiCallsExpected: 0,
    };
    if (!apply) {
      console.log(JSON.stringify({ mode: 'dry-run', counts }, null, 2));
      return;
    }

    const jobRows = jobs.map((job, index) => {
      const jobNo = index + 1;
      const isMulti = jobNo % 4 === 0;
      const kw = [25, 35, 50, 71][Math.floor((jobNo - 1) / 3) % 4];
      const outdoorModel = isMulti ? '2P-CINF-MS050' : `CINF${kw}O.ODU`;
      const indoorModel = isMulti ? 'CINF25WI.IDU' : `CINF${kw}WI.IDU`;
      const missingDurationForQuestionTest = isMulti && [4, 8].includes(jobNo);
      const material = jobNo % 3 === 0 ? 'NP-MBALK-600' : 'NP-MBALK-400';
      const indoorCount = isMulti ? 2 : 1;
      const duration = missingDurationForQuestionTest ? null : isMulti ? 360 : 240;
      const products = [
        { device_id: modelToId.get(outdoorModel) || `pending:${outdoorModel}`, name: `Nuova ${outdoorModel}`, quantity: 1, unit_type: 'buitenunit' },
        { device_id: modelToId.get(indoorModel) || `pending:${indoorModel}`, name: `Nuova ${indoorModel}`, quantity: indoorCount, unit_type: 'binnenunit' },
      ];
      return {
        job,
        jobNo,
        isMulti,
        outdoorModel,
        indoorModel,
        products,
        indoorCount,
        duration,
        missingDurationForQuestionTest,
        material,
        requiredSkills: ['Airco-installatie', isMulti ? 'Multi-split montage' : 'Single-split montage'],
        description: [
          'TESTDATA — orderprofiel opgebouwd uit geanonimiseerde Bonnen(2).csv modelcodepatronen; geen bronklant, contactpersoon of adres overgenomen.',
          `Installatie: ${isMulti ? 'Multi-split - 2 binnenunits' : 'Single-split - 1 binnenunit'}.`,
          `Toestellen: ${outdoorModel} + ${indoorCount}× ${indoorModel}.`,
          `Materiaaltestcode: ${material}.`,
          `Installatieduur ${duration ? '240/360 minuten' : 'open AI-vraag'} is een fictieve testaanname, geen historische meting uit de CSV.`,
        ].join('\n'),
      };
    });

    await db.transaction(async (tx) => {
      for (const definition of productRows) {
        const current = await tx.prepare(`SELECT id FROM devices WHERE company_id = ? AND brand = 'Nuova' AND model = ?`).get(companyId, definition.model) as any;
        const modelSkills = [...new Set(['Airco-installatie', definition.skill])];
        const requirements = definition.unit === 'buitenunit' ? ['Buitenunit monteren'] : ['Binnenunit monteren', 'Condensafvoer'];
        const docs = [{
          filename: 'Nova Air productcatalogus',
          summary: `Modelcode ${definition.model} is waargenomen in de bondata. Capaciteit ${definition.capacity} kW volgt uit de code/catalogustitel en moet per fiche worden bevestigd. Bron: ${definition.url}. Geen historische installatieduur bekend.`,
          extracted_at: ts,
        }];
        const compatibility = definition.split === 'multi-split'
          ? ['CINF25WI.IDU', 'CINF35WI.IDU', 'CINF50WI.IDU', 'CINF71WI.IDU']
          : [];
        if (current) {
          await tx.prepare(`
            UPDATE devices SET product_category='Airco', unit_type=?, split_type=?, capacity_kw=?, compatible_devices_json=?,
              installation_requirements_json=?, required_skills_json=?, technical_docs_json=?, installation_complexity='onbekend',
              historical_duration_minutes=NULL, validation_status='te_controleren', source='csv_import', updated_at=?
            WHERE id=? AND company_id=?
          `).run(
            definition.unit, definition.split, definition.capacity, JSON.stringify(compatibility), JSON.stringify(requirements),
            JSON.stringify(modelSkills), JSON.stringify(docs), ts, current.id, companyId,
          );
          modelToId.set(definition.model, current.id);
        } else {
          const id = uid('dev');
          await tx.prepare(`
            INSERT INTO devices (id, company_id, brand, model, product_category, unit_type, split_type, capacity_kw,
              dimensions, weight_kg, compatible_devices_json, installation_requirements_json, required_skills_json,
              technical_docs_json, installation_complexity, historical_duration_minutes, validation_status, source,
              archived, created_at, updated_at)
            VALUES (?, ?, 'Nuova', ?, 'Airco', ?, ?, ?, '', NULL, ?, ?, ?, ?, 'onbekend', NULL, 'te_controleren', 'csv_import', 0, ?, ?)
          `).run(
            id, companyId, definition.model, definition.unit, definition.split, definition.capacity, JSON.stringify(compatibility),
            JSON.stringify(requirements), JSON.stringify(modelSkills), JSON.stringify(docs), ts, ts,
          );
          modelToId.set(definition.model, id);
        }
      }

      for (let index = 0; index < warehouseDefs.length; index++) {
        const definition = warehouseDefs[index];
        const existing = warehouses.find((w) => w.id === definition.id);
        if (!existing) throw new Error('Een verwacht testmagazijn ontbreekt; transactie afgebroken.');
        const note = 'TESTDATA: voorraadcodes zijn fictieve beschikbaarheidsvlaggen, geen fysieke aantallen of echte voorraad.';
        await tx.prepare(`
          UPDATE warehouses SET name=?, postal_code=?, city=?, opening_hours='07:00 - 17:30', logistics_notes=?,
            available_materials_json=?, validation_status='te_controleren', source='csv_import', updated_at=?
          WHERE id=? AND company_id=?
        `).run(
          `Testmagazijn ${definition.city}`, definition.postal, definition.city, note,
          JSON.stringify(definition.stock), ts, definition.id, companyId,
        );
      }

      for (const team of teams) {
        const no = teamNumber.get(team.lead_technician_id) || Number(String(team.name).match(/(\d+)\s*$/)?.[1]);
        const depot = warehouseDefs[(no - 1) % warehouseDefs.length];
        await tx.prepare(`
          UPDATE teams SET name=?, team_type='vast', base_warehouse_id=?, notes=?, validation_status='te_controleren'
          WHERE id=? AND company_id=?
        `).run(
          `Testploeg ${String(no).padStart(2, '0')}`, depot.id,
          'TESTDATA: fictieve vaste ploeg, samengesteld uit twee synthetische profielen; geen echte personeelsplanning.',
          team.id, companyId,
        );
      }

      for (const technician of technicians) {
        const no = teamNumber.get(technician.id)!;
        const team = teams.find((entry) => readJson<string[]>(entry.member_ids_json, []).includes(technician.id))!;
        const teamNo = Number(String(team.name).match(/(\d+)\s*$/)?.[1]);
        const isLead = team.lead_technician_id === technician.id;
        const depot = warehouseDefs[(teamNo - 1) % warehouseDefs.length];
        const skills = [...iduSkill];
        if ([1, 2, 3, 4, 5, 6, 7, 8, ...Array.from({ length: 9 }, (_, i) => i + 17)].includes(teamNo)) skills.push('Single-split montage');
        if (teamNo >= 9) skills.push('Multi-split montage');
        if (teamNo >= 17) skills.push('Complexe installatie');
        if (isLead) skills.push('Inbedrijfstelling (theorie)', 'Vacuümbasis');
        const restrictions = !isLead && no % 4 === 0 ? 'TESTDATA: uitsluitend helper binnen deze oefenploeg.' : '';
        const name = String(technician.name).replace(/^FICTIEF\s*[·:-]\s*/i, '').trim();
        const unavailableDate = teamNo <= 10
          ? new Date(Date.UTC(2026, 10, 30 + ((teamNo - 1) % 10))).toISOString().slice(0, 10)
          : null;
        const unavailable = unavailableDate ? [unavailableDate] : [];
        const hours = workHours(teamNo);
        const supportTypes = [
          ...([1, 2, 3, 4, 5, 6, 7, 8, ...Array.from({ length: 9 }, (_, i) => i + 17)].includes(teamNo) ? ['single-split'] : []),
          ...(teamNo >= 9 ? ['multi-split'] : []),
        ];
        await tx.prepare(`
          UPDATE technicians SET name=?, main_warehouse_id=?, alternative_warehouse_ids_json='[]', start_location=?,
            working_hours_json=?, availability_notes=?, unavailable_dates_json=?, skills_json=?, supported_brands_json=?,
            supported_install_types_json=?, has_driving_license=?, can_work_independently=?, can_work_at_height=?,
            can_act_as_helper=?, can_lead_team=?, can_join_dynamic_teams=1, daily_capacity_hours=?, experience_years=?,
            operational_restrictions=?, notes=?, validation_status='te_controleren', source='csv_import', updated_at=?
          WHERE id=? AND company_id=?
        `).run(
          name, depot.id, depot.postal, JSON.stringify(hours),
          `TESTDATA: fictief rooster per ploeg; ${Object.entries(hours).filter(([, value]: any) => value.enabled).map(([day]) => day).join(', ')}; geen echte beschikbaarheid.`,
          JSON.stringify(unavailable), JSON.stringify([...new Set(skills)]), JSON.stringify(['Nuova']), JSON.stringify(supportTypes),
          no % 5 === 0 ? 0 : 1, isLead ? 1 : 0, no % 3 === 0 ? 0 : 1, isLead ? 0 : 1, isLead ? 1 : 0,
          isLead ? 8 : 7.5, isLead ? 3 + (teamNo % 10) : teamNo % 5, restrictions,
          `TESTDATA: fictief profiel met gespreide basis-/splitcompetenties; geen bestaande werknemer of bevestigd attest.`,
          ts, technician.id, companyId,
        );
      }

      const activeAppointmentJobIds = new Set(appointments.map((a) => a.job_id));
      const multiQuestionJobs = jobRows.filter((row) => row.missingDurationForQuestionTest).slice(0, 2);
      if (multiQuestionJobs.length !== 2) throw new Error('De twee bedoelde kennisvraag-testopdrachten ontbreken; transactie afgebroken.');
      for (const item of jobRows) {
        const job = item.job;
        const currentAppointment = activeAppointmentJobIds.has(job.id);
        await tx.prepare(`
          UPDATE jobs SET customer_name=?, description=?, products_json=?, indoor_unit_count=?, outdoor_unit_count=1,
            technical_requirements_json=?, required_skills_json=?, required_resources_json=?, estimated_duration_minutes=?,
            suggested_team_size=2, customer_preferences=?, ai_analysis_json=NULL, ai_analysis_validated=0,
            planning_status=?, updated_at=?
          WHERE id=? AND company_id=?
        `).run(
          String(job.customer_name).replace(/^FICTIEF\s*[·:-]\s*/i, '').trim(),
          item.description,
          JSON.stringify(item.products.map((product) => ({ ...product, device_id: modelToId.get(product.name.replace(/^Nuova\s+/, ''))! }))),
          item.indoorCount,
          JSON.stringify([]),
          JSON.stringify(item.requiredSkills),
          JSON.stringify([item.material]),
          item.duration,
          'TESTDATA: geen echte klantafspraak; materiaalcode en duur zijn testscenario-invoer.',
          currentAppointment ? 'voorstel' : 'ongepland',
          ts,
          job.id,
          companyId,
        );
      }

      await tx.prepare(`
        UPDATE ai_questions SET status='gearchiveerd', answer='Gearchiveerd bij vervanging van de fictieve testinvoer.', answered_at=?
        WHERE company_id=? AND status='open' AND job_id IN (SELECT id FROM jobs WHERE company_id=? AND id LIKE 'fc_scenario_quote_%')
      `).run(ts, companyId, companyId);
      await tx.prepare(`
        UPDATE exceptions SET status='opgelost', resolution_notes='Fictieve testinvoer is opnieuw opgebouwd voor herplanning.', resolved_at=?
        WHERE company_id=? AND status='open' AND job_id IN (SELECT id FROM jobs WHERE company_id=? AND id LIKE 'fc_scenario_quote_%')
      `).run(ts, companyId, companyId);

      for (const appointment of appointments) {
        const matchingTeam = teams.find((team) => {
          const members = readJson<string[]>(team.member_ids_json, []);
          const chosen = readJson<string[]>(appointment.technician_ids_json, []);
          return chosen.length === members.length && members.every((id) => chosen.includes(id));
        });
        await tx.prepare(`
          UPDATE appointments SET title=?, team_id=?, notes=?, is_simulation=0, updated_at=?
          WHERE id=? AND company_id=? AND status='voorstel'
        `).run(
          `TESTVOORSTEL · ${appointment.reference_code} · ${String(jobs.find((j) => j.id === appointment.job_id)?.customer_name || '').replace(/^FICTIEF\s*[·:-]\s*/i, '').trim()}`,
          matchingTeam?.id || appointment.team_id,
          'TESTVOORSTEL — uitsluitend fictieve FavorCool-testdata; niet bevestigd en geen klantafspraak.',
          ts, appointment.id, companyId,
        );
      }

      await tx.prepare(`
        INSERT INTO activity_logs (id, company_id, actor, action, entity_type, entity_id, details, source_type, created_at)
        VALUES (?, ?, 'OptiGrid Testinrichting', 'FavorCool testdata bijgewerkt', 'company', ?, ?, 'csv_import', ?)
      `).run(
        uid('act'), companyId, companyId,
        `${technicians.length} profielen, ${teams.length} ploegen, ${productRows.length} modelcodes en ${jobs.length} testopdrachten bijgewerkt. Alle kalenderrecords blijven testvoorstellen.`,
        ts,
      );
    });

    console.log(JSON.stringify({ mode: 'applied', counts }, null, 2));
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'FavorCool testdata niet bijgewerkt.');
  process.exitCode = 1;
});
