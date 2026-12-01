import React, { useMemo, useState } from 'react';
import { BentoCard, StatusIndicator } from './ui/OptiGridUI';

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
    <BentoCard className="p-5 border-[#635BFF]/25 dark:border-[#8275FF]/30">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="planning-estimate-heading"
              className="font-display text-base font-bold text-slate-900 dark:text-[#F3F5FF]"
            >
              Capaciteit &amp; duur-estimator
            </h2>
            <StatusIndicator label="Voorlopige fallback · geen vaste bedrijfsregel" tone="violet" compact />
          </div>
          <p className="max-w-2xl text-xs text-slate-600 dark:text-[#A7B0C5]">
            Alleen gebruiken wanneer er geen betrouwbare historische gegevens of gevalideerde toestelanalyse beschikbaar zijn. Richtwaarde: 60 min vaste werkzaamheden + 180 min per binnenunit (per dossier te valideren).
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-[#A7B0C5]">
              Binnenunits
              <input
                aria-label="Aantal binnenunits"
                type="number"
                min={1}
                max={2}
                step={1}
                value={indoorUnits}
                onChange={(event) => updateNumber(event.target.value, 1, 2, setIndoorUnits)}
                className="rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#F3F5FF]"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-[#A7B0C5]">
              Vaste werken (min)
              <input
                aria-label="Vaste werktijd in minuten"
                type="number"
                min={0}
                max={1440}
                step={15}
                value={fixedMinutes}
                onChange={(event) => updateNumber(event.target.value, 0, 1440, setFixedMinutes)}
                className="rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#F3F5FF]"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-[#A7B0C5]">
              Per binnenunit (min)
              <input
                aria-label="Werktijd per binnenunit in minuten"
                type="number"
                min={0}
                max={1440}
                step={15}
                value={minutesPerUnit}
                onChange={(event) => updateNumber(event.target.value, 0, 1440, setMinutesPerUnit)}
                className="rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#F3F5FF]"
              />
            </label>
          </div>

          <div className="rounded-xl border border-[#635BFF]/20 dark:border-[#8275FF]/25 bg-[#635BFF]/6 dark:bg-[#8275FF]/10 p-3 text-xs leading-5 text-slate-700 dark:text-[#A7B0C5]">
            Werfcomplexiteit, route, materiaal, gereedschap, voertuig, hoogtewerk en klantafspraken komen uit het dossier en worden hier niet verzonnen.
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#151927]/80 p-4 flex flex-col justify-between">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-[#A7B0C5]">Totale ploegduur</span>
            <strong className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-[#F3F5FF]">
              {formatHoursAndMinutes(estimate.totalMinutes)}
            </strong>
          </div>
          <div className="mt-3 rounded-xl bg-white dark:bg-[#0E111C] border border-slate-200/80 dark:border-white/8 p-3 text-xs">
            <div className="text-slate-500 dark:text-[#758096]">Onderliggende fallback</div>
            <div className="mt-1 font-mono font-bold text-slate-900 dark:text-[#F3F5FF]">
              {fixedMinutes} min vast + {estimate.variableMinutes} min voor {indoorUnits} binnenunit{indoorUnits === 1 ? '' : 's'}
            </div>
          </div>
          <p className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-white/8 text-[11px] text-slate-500 dark:text-[#758096]">
            Reserveert geen capaciteit; klant kiest alleen uit door de server berekende momenten.
          </p>
        </div>
      </div>
    </BentoCard>
  );
};
