import React, { useMemo, useState } from 'react';

const formatHoursAndMinutes = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (remainder === 0) return `${hours} u`;
  if (hours === 0) return `${remainder} min`;
  return `${hours} u ${remainder} min`;
};

export const PlanningEstimateCard: React.FC = () => {
  const [indoorUnits, setIndoorUnits] = useState(1);
  const [fixedMinutes, setFixedMinutes] = useState(60);
  const [minutesPerUnit, setMinutesPerUnit] = useState(180);

  const estimate = useMemo(() => {
    const variableMinutes = indoorUnits * minutesPerUnit;
    const totalMinutes = fixedMinutes + variableMinutes;

    return {
      variableMinutes,
      totalMinutes,
    };
  }, [fixedMinutes, indoorUnits, minutesPerUnit]);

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
            Voorlopige fallback · geen vaste bedrijfsregel
          </p>
        </div>
        <p className="max-w-lg text-xs text-slate-600 dark:text-slate-300">
          Alleen gebruiken wanneer er geen betrouwbare historische gegevens of gevalideerde toestelanalyse beschikbaar zijn. Richtwaarde voor een ervaren ploeg van twee: 60 min vaste werkzaamheden + 180 min per binnenunit. Deze waarden zijn configureerbaar en moeten per dossier worden gevalideerd.
        </p>
      </div>

      <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Binnenunits
              <input
                aria-label="Aantal binnenunits"
                type="number"
                min={1}
                max={2}
                step={1}
                value={indoorUnits}
                onChange={(event) => updateNumber(event.target.value, 1, 2, setIndoorUnits)}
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

          <div className="rounded-lg border border-violet-100 bg-violet-50/70 p-3 text-xs leading-5 text-violet-950 dark:border-violet-900 dark:bg-violet-950/30 dark:text-violet-100">
            De inschatting omvat als fallback één samenhangende ploegduur. Werfcomplexiteit, route, materiaal, gereedschap, voertuig, hoogtewerk en klantafspraken moeten uit dossier- en bedrijfsgegevens komen; ze worden hier niet verzonnen.
          </div>
        </div>

        <div className="rounded-lg border border-violet-200 bg-white/80 p-4 dark:border-violet-900 dark:bg-[#0B1220]/70">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Totale ploegduur</span>
            <strong className="font-display text-2xl text-[#0B1220] dark:text-[#F0F5F9]">{formatHoursAndMinutes(estimate.totalMinutes)}</strong>
          </div>
          <div className="mt-3 rounded-md bg-slate-50 p-2.5 text-xs dark:bg-slate-900/60">
            <div className="text-slate-500 dark:text-slate-400">Onderliggende fallback</div>
            <div className="mt-1 font-bold">{fixedMinutes} min vast + {estimate.variableMinutes} min voor {indoorUnits} binnenunit{indoorUnits === 1 ? '' : 's'}</div>
          </div>
          <p className="mt-3 border-t border-slate-200 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Dit hulpmiddel genereert geen afspraak en reserveert geen capaciteit. Klant kiest alleen uit door de server berekende momenten.
          </p>
        </div>
      </div>
    </section>
  );
};
