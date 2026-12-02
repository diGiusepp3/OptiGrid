import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Cpu,
  FileSpreadsheet,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { BusinessRule, Company, Device, Team, Technician, Warehouse } from '../types';

interface OnboardingWizardProps {
  company: Company | undefined;
  warehouses: Warehouse[];
  technicians: Technician[];
  teams: Team[];
  devices: Device[];
  onRefresh: () => Promise<void>;
  onCompanyUpdated: () => Promise<void>;
  onOpenImportCenter: () => void;
  onFinish: (startPlanningAfter?: boolean) => Promise<void>;
}

const STEPS = [
  { id: 1, label: 'Bedrijf & sector', icon: Building2 },
  { id: 2, label: 'Magazijnen', icon: WarehouseIcon },
  { id: 3, label: 'Techniekers & ploegen', icon: Users },
  { id: 4, label: 'Toestellen', icon: Cpu },
  { id: 5, label: 'Regels & eerste opdracht', icon: ShieldCheck },
] as const;

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  company,
  warehouses,
  technicians,
  teams,
  devices,
  onRefresh,
  onCompanyUpdated,
  onOpenImportCenter,
  onFinish,
}) => {
  const [step, setStep] = useState<number>(() => Math.min(Math.max(company?.onboarding_step || 1, 1), 5));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = useState(false);

  // Step 1: Company profile
  const [compName, setCompName] = useState(company?.name || '');
  const [compSector, setCompSector] = useState(company?.sector || 'HVAC en airco-installaties');
  const [compMaxBU, setCompMaxBU] = useState(String(company?.max_indoor_units ?? 2));

  // Step 2: Warehouse quick add
  const [wName, setWName] = useState('');
  const [wAddress, setWAddress] = useState('');
  const [wPostal, setWPostal] = useState('');
  const [wCity, setWCity] = useState('');
  const [wHours, setWHours] = useState('07:00 - 17:30');

  // Step 3: Technician & Team quick add
  const [tName, setTName] = useState('');
  const [tType, setTType] = useState<'werknemer' | 'onderaannemer'>('werknemer');
  const [tWh, setTWh] = useState(warehouses[0]?.id || '');
  const [tStartLoc, setTStartLoc] = useState('');
  const [tSkills, setTSkills] = useState('Single-split, Multi-split, Koeltechnisch certificaat cat. I');
  const [tHours, setTHours] = useState('8');
  const [tIndep, setTIndep] = useState(true);
  const [tHeight, setTHeight] = useState(true);

  const [teamName, setTeamName] = useState('');
  const [teamType, setTeamType] = useState<'vast' | 'dynamisch'>('vast');
  const [teamMembers, setTeamMembers] = useState<string[]>([]);

  // Step 4: Device quick add
  const [dBrand, setDBrand] = useState('');
  const [dModel, setDModel] = useState('');
  const [dUnitType, setDUnitType] = useState<'binnenunit' | 'buitenunit' | 'set'>('set');
  const [dSplitType, setDSplitType] = useState<'single-split' | 'multi-split' | 'onbekend'>('single-split');
  const [dKw, setDKw] = useState('3.5');
  const [dDur, setDDur] = useState('240');
  const [dSkills, setDSkills] = useState('Single-split, Koeltechnisch certificaat cat. I');

  // Step 5: Key business rules + optional first job
  const [rules, setRules] = useState<BusinessRule[]>([]);
  const [jCustomer, setJCustomer] = useState('');
  const [jAddress, setJAddress] = useState('');
  const [jPostal, setJPostal] = useState('');
  const [jCity, setJCity] = useState('');
  const [jIndoor, setJIndoor] = useState('1');
  const [jDesc, setJDesc] = useState('');
  const [jobCreated, setJobCreated] = useState(false);

  useEffect(() => {
    if (company) {
      setCompName(company.name);
      setCompSector(company.sector);
      setCompMaxBU(String(company.max_indoor_units));
      setStep(Math.min(Math.max(company.onboarding_step || 1, 1), 5));
    }
  }, [company?.id, company?.name, company?.sector, company?.max_indoor_units, company?.onboarding_step]);

  useEffect(() => {
    if (!tWh && warehouses[0]?.id) setTWh(warehouses[0].id);
  }, [warehouses, tWh]);

  useEffect(() => {
    if (!company?.id) return;
    api
      .getBusinessRules(company.id)
      .then((list) => setRules(list.slice(0, 8)))
      .catch(() => {});
  }, [company?.id]);

  if (!company) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-8 text-center text-sm text-slate-500">
        Selecteer eerst een bedrijf om de onboarding te starten.
      </div>
    );
  }

  const persistStep = async (nextStep: number) => {
    setStep(nextStep);
    await api.updateCompany(company.id, { onboarding_step: nextStep });
    await onCompanyUpdated();
  };

  const handleSaveStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      await api.updateCompany(company.id, {
        name: compName.trim() || company.name,
        sector: compSector.trim() || company.sector,
        max_indoor_units: Math.max(1, Number(compMaxBU) || 2),
        onboarding_step: 2,
      });
      await onCompanyUpdated();
      setStep(2);
      setFeedback('Bedrijfsprofiel opgeslagen.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Opslaan van het bedrijfsprofiel is mislukt. Probeer opnieuw.');
      setFeedbackIsError(true);
    } finally {
      setSaving(false);
    }
  };

  const handleAddWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wName.trim()) return;
    setSaving(true);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      await api.createWarehouse({
        company_id: company.id,
        name: wName.trim(),
        address: wAddress.trim(),
        postal_code: wPostal.trim(),
        city: wCity.trim(),
        opening_hours: wHours.trim() || '07:00 - 17:30',
      });
      setWName('');
      setWAddress('');
      setWPostal('');
      setWCity('');
      setFeedback('Magazijn toegevoegd aan uw werkruimte.');
      await onRefresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Opslaan van het magazijn is mislukt. Probeer opnieuw.');
      setFeedbackIsError(true);
    } finally {
      setSaving(false);
    }
  };

  const handleAddTechnician = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim()) return;
    setSaving(true);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      await api.createTechnician({
        company_id: company.id,
        name: tName.trim(),
        employment_type: tType,
        main_warehouse_id: tWh || null,
        start_location: tStartLoc.trim(),
        skills: tSkills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        daily_capacity_hours: tHours ? Number(tHours) : 8,
        can_work_independently: tIndep,
        can_work_at_height: tHeight,
        has_driving_license: true,
        can_join_dynamic_teams: true,
        validation_status: 'gevalideerd',
      });
      setTName('');
      setTStartLoc('');
      setFeedback('Technieker toegevoegd.');
      await onRefresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Toevoegen van de technieker is mislukt. Probeer opnieuw.');
      setFeedbackIsError(true);
    } finally {
      setSaving(false);
    }
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim() || teamMembers.length === 0) return;
    setSaving(true);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      await api.createTeam({
        company_id: company.id,
        name: teamName.trim(),
        team_type: teamType,
        member_ids: teamMembers,
        base_warehouse_id: tWh || warehouses[0]?.id || null,
      });
      setTeamName('');
      setTeamMembers([]);
      setFeedback('Ploeg samengesteld.');
      await onRefresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Opslaan van de ploeg is mislukt. Probeer opnieuw.');
      setFeedbackIsError(true);
    } finally {
      setSaving(false);
    }
  };

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dBrand.trim() || !dModel.trim()) return;
    setSaving(true);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      await api.createDevice({
        company_id: company.id,
        brand: dBrand.trim(),
        model: dModel.trim(),
        product_category: 'Airco',
        unit_type: dUnitType,
        split_type: dSplitType,
        capacity_kw: dKw ? Number(dKw) : null,
        historical_duration_minutes: dDur ? Number(dDur) : null,
        required_skills: dSkills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        installation_complexity: 'gemiddeld',
      });
      setDBrand('');
      setDModel('');
      setFeedback('Toestel opgeslagen in uw kennisbank.');
      await onRefresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Opslaan van het toestel is mislukt. Probeer opnieuw.');
      setFeedbackIsError(true);
    } finally {
      setSaving(false);
    }
  };

  const handleAddFirstJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jCustomer.trim()) return;
    setSaving(true);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      await api.createJob({
        company_id: company.id,
        customer_name: jCustomer.trim(),
        installation_address: jAddress.trim(),
        postal_code: jPostal.trim(),
        city: jCity.trim(),
        indoor_unit_count: jIndoor ? Number(jIndoor) : 1,
        outdoor_unit_count: 1,
        description: jDesc.trim(),
        priority: 'normaal',
      });
      setJobCreated(true);
      setJCustomer('');
      setJAddress('');
      setJPostal('');
      setJCity('');
      setJDesc('');
      setFeedback('Eerste opdracht aangemaakt! U kunt de onboarding nu afronden of direct laten plannen.');
      await onRefresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Aanmaken van de opdracht is mislukt. Probeer opnieuw.');
      setFeedbackIsError(true);
    } finally {
      setSaving(false);
    }
  };

  const completeOnboarding = async (startPlanningAfter: boolean) => {
    setSaving(true);
    setFeedback(null);
    setFeedbackIsError(false);
    try {
      await api.updateCompany(company.id, {
        onboarding_completed: true,
        onboarding_step: 5,
      });
      await onCompanyUpdated();
      await onFinish(startPlanningAfter);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Afronden van onboarding is mislukt. Probeer opnieuw.');
      setFeedbackIsError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#17283E] dark:text-[#36D9AE]">
              <Sparkles className="w-4 h-4" />
              <span>Bedrijfs-onboarding voor zaakvoerders · {company.name}</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9] mt-1">
              Richt uw volledige planning in 5 stappen in
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Vul uw vestigingen, techniekers, toestellen en bedrijfsregels rechtstreeks in. Alle gegevens worden meteen opgeslagen in uw werkruimte.
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">Voortgang</div>
            <div className="font-display text-xl font-bold text-[#0B1220] dark:text-[#36D9AE] tabular-nums">
              Stap {step} / 5
            </div>
          </div>
        </div>

        {/* Stepper Bar */}
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-5 gap-2">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = step === s.id;
            const done = step > s.id || company.onboarding_completed;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => persistStep(s.id)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#36D9AE] bg-[#17283E] text-[#F0F5F9] dark:text-[#36D9AE]'
                    : done
                      ? 'border-emerald-200 dark:border-[#36D9AE]/30 bg-emerald-50/50 dark:bg-[#36D9AE]/5 text-emerald-900 dark:text-[#F0F5F9]'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-300'
                }`}
              >
                {done && !active ? (
                  <CheckCircle2 className="w-4 h-4 text-[#36D9AE] shrink-0" />
                ) : (
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#36D9AE]' : ''}`} />
                )}
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div role={feedbackIsError ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 ${feedbackIsError ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100' : 'border-emerald-200 dark:border-[#36D9AE]/40 bg-emerald-50/70 dark:bg-[#36D9AE]/10 text-emerald-900 dark:text-[#F0F5F9]'}`}>
          <CheckCircle2 className={`w-4 h-4 shrink-0 ${feedbackIsError ? 'text-rose-600 dark:text-rose-300' : 'text-[#36D9AE]'}`} />
          <span>{feedback}</span>
        </div>
      )}

      {/* STEP 1: COMPANY */}
      {step === 1 && (
        <form onSubmit={handleSaveStep1} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1220] dark:text-[#F0F5F9]">Stap 1 · Bedrijfsprofiel & sectorscope</h2>
            <p className="text-xs text-slate-500 mt-0.5">Bepaal de naam, hoofdsector en standaard installatielimiet (aantal binnenunits / BU).</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold mb-1.5">Bedrijfsnaam *</label>
              <input
                required
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1.5">Sector *</label>
              <input
                required
                value={compSector}
                onChange={(e) => setCompSector(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1.5">Max binnenunits (BU) per opdracht</label>
              <input
                type="number"
                min={1}
                max={20}
                value={compMaxBU}
                onChange={(e) => setCompMaxBU(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#36D9AE] hover:bg-[#2cc49b] text-[#0B1220] text-xs font-bold"
            >
              <span>Opslaan & verder naar magazijnen</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 2: WAREHOUSES */}
      {step === 2 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1220] dark:text-[#F0F5F9]">Stap 2 · Magazijnen & uitvalsbases</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Techniekers vertrekken of halen materiaal op in een hoofdmagazijn. Bevestig bestaande magazijnen of voeg extra vestigingen toe.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {warehouses.map((w) => (
              <div key={w.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1220] p-3.5 text-xs space-y-1">
                <div className="font-display font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{w.name}</div>
                <div className="text-slate-500">{w.address || 'Adres niet ingesteld'}, {w.postal_code} {w.city}</div>
                <div className="text-slate-400 font-mono">Open: {w.opening_hours}</div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddWarehouse} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
            <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">+ Extra magazijn toevoegen</div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <input required value={wName} onChange={(e) => setWName(e.target.value)} placeholder="Naam (bv. Hasselt)" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input value={wAddress} onChange={(e) => setWAddress(e.target.value)} placeholder="Straat + nr" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input value={wPostal} onChange={(e) => setWPostal(e.target.value)} placeholder="Postcode" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input value={wCity} onChange={(e) => setWCity(e.target.value)} placeholder="Gemeente" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#17283E] text-[#36D9AE] font-bold">
                Toevoegen
              </button>
            </div>
          </form>

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => persistStep(1)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Vorige</span>
            </button>
            <button type="button" onClick={() => persistStep(3)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
              <span>Verder naar techniekers ({warehouses.length} magazijn(en))</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: TECHNICIANS & TEAMS */}
      {step === 3 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1220] dark:text-[#F0F5F9]">Stap 3 · Techniekers & ploegen</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Voeg uw techniekers in minder dan 1 minuut toe, stel vaste ploegen samen of importeer via CSV.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenImportCenter}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#36D9AE]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#36D9AE]" />
              <span>Meerdere importeren (CSV/Excel)</span>
            </button>
          </div>

          <form onSubmit={handleAddTechnician} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
            <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">+ Snelle invoer technieker</div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input required value={tName} onChange={(e) => setTName(e.target.value)} placeholder="Naam technieker *" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <select value={tType} onChange={(e) => setTType(e.target.value as any)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                <option value="werknemer">Werknemer</option>
                <option value="onderaannemer">Onderaannemer</option>
              </select>
              <select value={tWh} onChange={(e) => setTWh(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                <option value="">Hoofdmagazijn kiezen...</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
              <input value={tStartLoc} onChange={(e) => setTStartLoc(e.target.value)} placeholder="Startlocatie (bv. 3960 Bree)" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
              <input value={tSkills} onChange={(e) => setTSkills(e.target.value)} placeholder="Competenties (komma)" className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input type="number" step="0.5" value={tHours} onChange={(e) => setTHours(e.target.value)} placeholder="Uren/dag" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={tIndep} onChange={(e) => setTIndep(e.target.checked)} className="accent-[#36D9AE]" />
                  <span>Zelfstandig</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={tHeight} onChange={(e) => setTHeight(e.target.checked)} className="accent-[#36D9AE]" />
                  <span>Hoogte</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#17283E] text-[#36D9AE] font-bold">
                + Technieker opslaan
              </button>
            </div>
          </form>

          {technicians.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-500">Huidige techniekers ({technicians.length})</div>
              <div className="flex flex-wrap gap-2">
                {technicians.map((t) => (
                  <div key={t.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs">
                    <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{t.name}</span>
                    <span className="text-slate-400 ml-2">{t.daily_capacity_hours ?? '?'} u/dag</span>
                  </div>
                ))}
              </div>

              {/* Quick Team Builder */}
              <form onSubmit={handleAddTeam} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
                <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Optioneel · Vaste ploeg samenstellen ({teams.length} actief)</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Ploegnaam (bv. Ploeg Bree 1)" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  <select value={teamType} onChange={(e) => setTeamType(e.target.value as any)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                    <option value="vast">Vast team</option>
                    <option value="dynamisch">Dynamisch team</option>
                  </select>
                  <button type="submit" disabled={saving || !teamName.trim() || teamMembers.length === 0} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold hover:border-[#36D9AE] disabled:opacity-40">
                    + Ploeg aanmaken ({teamMembers.length} gekozen)
                  </button>
                </div>
                <div className="flex flex-wrap gap-3">
                  {technicians.map((t) => (
                    <label key={t.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={teamMembers.includes(t.id)}
                        onChange={(e) =>
                          setTeamMembers((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)))
                        }
                        className="accent-[#36D9AE]"
                      />
                      <span>{t.name}</span>
                    </label>
                  ))}
                </div>
              </form>
            </div>
          )}

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => persistStep(2)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Vorige</span>
            </button>
            <button type="button" onClick={() => persistStep(4)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
              <span>Verder naar toestellen</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: DEVICES */}
      {step === 4 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1220] dark:text-[#F0F5F9]">Stap 4 · Toestellen & standaardinstallaties</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Voeg uw meest geïnstalleerde aircotoestellen toe zodat OptiGrid direct standaardduur en competenties herkent.
            </p>
          </div>

          <form onSubmit={handleAddDevice} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input required value={dBrand} onChange={(e) => setDBrand(e.target.value)} placeholder="Merk * (bv. Daikin)" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input required value={dModel} onChange={(e) => setDModel(e.target.value)} placeholder="Model * (bv. Perfera FTXM35A)" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <select value={dUnitType} onChange={(e) => setDUnitType(e.target.value as any)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                <option value="set">Complete set</option>
                <option value="binnenunit">Binnenunit (BU)</option>
                <option value="buitenunit">Buitenunit</option>
              </select>
              <select value={dSplitType} onChange={(e) => setDSplitType(e.target.value as any)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2">
                <option value="single-split">Single-split</option>
                <option value="multi-split">Multi-split</option>
                <option value="onbekend">Onbekend</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input type="number" step="0.1" value={dKw} onChange={(e) => setDKw(e.target.value)} placeholder="Vermogen (kW)" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input type="number" value={dDur} onChange={(e) => setDDur(e.target.value)} placeholder="Standaardduur (min)" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input value={dSkills} onChange={(e) => setDSkills(e.target.value)} placeholder="Vereiste competenties" className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#17283E] text-[#36D9AE] font-bold">
                + Toestel opslaan
              </button>
            </div>
          </form>

          {devices.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {devices.map((d) => (
                <div key={d.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs">
                  <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{d.brand} {d.model}</span>
                  <span className="text-slate-400 ml-2">{d.split_type} · {d.historical_duration_minutes ?? '?'} min</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => persistStep(3)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Vorige</span>
            </button>
            <button type="button" onClick={() => persistStep(5)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
              <span>Verder naar regels & eerste opdracht</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: BUSINESS RULES & FIRST JOB */}
      {step === 5 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-6">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1220] dark:text-[#F0F5F9]">Stap 5 · Bedrijfsregels & eerste opdracht</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Controleer uw belangrijkste planningsregels en maak optioneel meteen een eerste opdracht aan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rules.map((r) => (
              <div key={r.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{r.label}</div>
                  <div className="text-slate-500 text-[11px]">{r.category}</div>
                </div>
                {typeof r.value === 'boolean' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const updated = await api.updateBusinessRule(r.id, { value: !r.value });
                      setRules((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                    }}
                    className={`px-3 py-1 rounded-md border font-bold ${
                      r.value ? 'border-[#36D9AE] text-[#36D9AE]' : 'border-slate-300 text-slate-400'
                    }`}
                  >
                    {r.value ? 'Aan' : 'Uit'}
                  </button>
                ) : (
                  <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">{String(r.value)}</span>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleAddFirstJob} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
            <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Optioneel · Eerste installatie-opdracht toevoegen</div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input value={jCustomer} onChange={(e) => setJCustomer(e.target.value)} placeholder="Klantnaam (bv. Bakkerij Peeters)" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input value={jAddress} onChange={(e) => setJAddress(e.target.value)} placeholder="Adres" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input value={jPostal} onChange={(e) => setJPostal(e.target.value)} placeholder="Postcode" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input value={jCity} onChange={(e) => setJCity(e.target.value)} placeholder="Gemeente" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input type="number" min={1} max={10} value={jIndoor} onChange={(e) => setJIndoor(e.target.value)} placeholder="Aantal BU" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <input value={jDesc} onChange={(e) => setJDesc(e.target.value)} placeholder="Omschrijving (bv. Single-split woonkamer)" className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
              <button type="submit" disabled={saving || !jCustomer.trim()} className="px-4 py-2 rounded-lg bg-[#17283E] text-[#36D9AE] font-bold disabled:opacity-40">
                + Opdracht aanmaken
              </button>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => persistStep(4)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Vorige</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => completeOnboarding(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#36D9AE]"
              >
                Onboarding voltooien & naar dashboard
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => completeOnboarding(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#36D9AE] hover:bg-[#2cc49b] text-[#0B1220] text-xs font-bold"
              >
                <Rocket className="w-4 h-4" />
                <span>{jobCreated ? 'Voltooien & start intelligente planning' : 'Onboarding voltooien'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
