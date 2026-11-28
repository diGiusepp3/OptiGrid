import React, { useMemo, useState } from 'react';

const OPTIONAL_WORK = [
  { id: 'unpack', label: 'Uitpakken en materiaal klaarzetten', minutes: 15 },
  { id: 'briefing', label: 'Werfuitleg met de klant', minutes: 15 },
  { id: 'drilling', label: 'Extra muurboring', minutes: 30 },
  { id: 'difficult-mount', label: 'Moeilijke montage', minutes: 45 },
  { id: 'commissioning', label: 'Testen en inbedrijfstelling', minutes: 30 },
  { id: 'cleanup', label: 'Opruimen en afvoer', minutes: 15 },
] as const;

const formatHoursAndMinutes = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (remainder === 0) return `${hours} u`;
  if (hours === 0) return `${remainder} min`;
  return `${hours} u ${remainder} min`;
};

export const PlanningEstimateCard: React.FC = () => {
  const [indoorUnits, setIndoorUnits] = useState(1);
  const [crewSize, setCrewSize] = useState(2);
  const [fixedMinutes, setFixedMinutes] = useState(60);
  const [minutesPerUnit, setMinutesPerUnit] = useState(180);
  const [selectedWork, setSelectedWork] = useState<string[]>([]);

  const estimate = useMemo(() => {
    const optionalMinutes = OPTIONAL_WORK
      .filter((work) => selectedWork.includes(work.id))
      .reduce((total, work) => total + work.minutes, 0);
    const variableMinutes = indoorUnits * minutesPerUnit;
    const totalMinutes = fixedMinutes + variableMinutes + optionalMinutes;
    const crewHours = totalMinutes / 60;
    const unitsPerCrewHour = crewHours > 0 ? indoorUnits / crewHours : 0;

    return {
      optionalMinutes,
      variableMinutes,
      totalMinutes,
      crewHours,
      personHours: crewHours * crewSize,
      unitsPerCrewHour,
      unitsPerEightHourDay: unitsPerCrewHour * 8,
    };
  }, [crewSize, fixedMinutes, indoorUnits, minutesPerUnit, selectedWork]);

  const updateSelectedWork = (id: string, checked: boolean) => {
    setSelectedWork((current) => checked
      ? [...current, id]
      : current.filter((workId) => workId !== id));
  };

  const updateNumber = (value: string, min: number, max: number, update: (next: number) => void) => {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) update(Math.max(min, Math.min(max, parsed)));
  };

  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50/60 p-5 dark:border-violet-900 dark:bg-violet-950/20" aria-labelledby="planning-estimate-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="planning-estimate-heading" className="font-display text-base font-bold text-[#0B1220] dark:text-[#F0F5F9]">
            Capaciteit &amp; duur
          </h2>
          <p className="mt-1 text-xs font-semibold text-violet-800 dark:text-violet-200">
            Richtinschatting — nog niet geleerd uit praktijkdata
          </p>
        </div>
        <p className="max-w-lg text-xs text-slate-600 dark:text-slate-300">
          Pas de richtwaarden aan om de berekening meteen te bekijken. Gevalideerde praktijkgegevens moeten deze richtwaarden later vervangen.
        </p>
      </div>

      <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Binnenunits
              <input
                aria-label="Aantal binnenunits"
                type="number"
                min={1}
                max={5}
                step={1}
                value={indoorUnits}
                onChange={(event) => updateNumber(event.target.value, 1, 5, setIndoorUnits)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B1220] dark:text-slate-100"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Personen in de ploeg
              <input
                aria-label="Ploeggrootte"
                type="number"
                min={1}
                max={10}
                step={1}
                value={crewSize}
                onChange={(event) => updateNumber(event.target.value, 1, 10, setCrewSize)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B1220] dark:text-slate-100"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Vaste werken (min)
              <input
                aria-label="Vaste werktijd in minuten"
                type="number"
                min={0}
                max={1440}
                step={15}
                value={fixedMinutes}
                onChange={(event) => updateNumber(event.target.value, 0, 1440, setFixedMinutes)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B1220] dark:text-slate-100"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Per binnenunit (min)
              <input
                aria-label="Werktijd per binnenunit in minuten"
                type="number"
                min={0}
                max={1440}
                step={15}
                value={minutesPerUnit}
                onChange={(event) => updateNumber(event.target.value, 0, 1440, setMinutesPerUnit)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B1220] dark:text-slate-100"
              />
            </label>
          </div>

          <fieldset>
            <legend className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Extra werkzaamheden</legend>
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
              {OPTIONAL_WORK.map((work) => (
                <label key={work.id} className="inline-flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={selectedWork.includes(work.id)}
                    onChange={(event) => updateSelectedWork(work.id, event.target.checked)}
                    className="mt-0.5 accent-violet-600"
                  />
                  <span>{work.label} <span className="text-slate-500">(+{work.minutes} min)</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="rounded-lg border border-violet-200 bg-white/80 p-4 dark:border-violet-900 dark:bg-[#0B1220]/70">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Totale ploegduur</span>
            <strong className="font-display text-2xl text-[#0B1220] dark:text-[#F0F5F9]">{formatHoursAndMinutes(estimate.totalMinutes)}</strong>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-md bg-slate-50 p-2.5 dark:bg-slate-900/60">
              <div className="text-slate-500 dark:text-slate-400">Ploeguren</div>
              <div className="mt-1 font-bold">{estimate.crewHours.toFixed(2)} u</div>
            </div>
            <div className="rounded-md bg-slate-50 p-2.5 dark:bg-slate-900/60">
              <div className="text-slate-500 dark:text-slate-400">Persoonsuren</div>
              <div className="mt-1 font-bold">{estimate.personHours.toFixed(2)} u</div>
            </div>
            <div className="rounded-md bg-slate-50 p-2.5 dark:bg-slate-900/60">
              <div className="text-slate-500 dark:text-slate-400">BU per ploeguur</div>
              <div className="mt-1 font-bold">{estimate.unitsPerCrewHour.toFixed(2)}</div>
            </div>
            <div className="rounded-md bg-slate-50 p-2.5 dark:bg-slate-900/60">
              <div className="text-slate-500 dark:text-slate-400">BU per 8u-werkdag</div>
              <div className="mt-1 font-bold">{estimate.unitsPerEightHourDay.toFixed(2)}</div>
            </div>
          </div>
          <p className="mt-3 border-t border-slate-200 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Opbouw: {fixedMinutes} min vast + {estimate.variableMinutes} min variabel + {estimate.optionalMinutes} min extra.
          </p>
        </div>
      </div>
    </section>
  );
};
