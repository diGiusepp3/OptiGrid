import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  KeyRound,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatDateBE, formatDateTimeBE, SOURCE_LABELS } from '../lib/format';
import type { ActivityLog, Company, IntegrationConfig, TenantOverview } from '../types';

export const CompaniesAdminView: React.FC<{
  companies: Company[];
  activeCompanyId: string;
  onSelectCompany: (id: string) => void;
  onRefreshCompanies: () => Promise<void>;
}> = ({ companies, activeCompanyId, onSelectCompany, onRefreshCompanies }) => {
  const [name, setName] = useState('');
  const [sector, setSector] = useState('HVAC en airco-installaties');
  const [maxBU, setMaxBU] = useState('2');
  const [contactEmail, setContactEmail] = useState('');
  const [warehouseName, setWarehouseName] = useState('');
  const [creating, setCreating] = useState(false);

  const [tenants, setTenants] = useState<TenantOverview[]>([]);
  const [security, setSecurity] = useState<{
    session_authentication_active: boolean;
    https_active: boolean;
    tenant_isolation_enforced: boolean;
    simulations_locked: boolean;
    codex_configured: boolean;
    codex_auth_method: string;
  } | null>(null);
  const [issuedTokenInfo, setIssuedTokenInfo] = useState<{ companyName: string; username: string; password: string } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadTenants = async () => {
    try {
      const res = await api.getTenantsOverview();
      setTenants(res.tenants);
      setSecurity(res.security);
    } catch {
      // Fallback to companies list if overview fails
    }
  };

  useEffect(() => {
    loadTenants();
  }, [companies]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setFeedback(null);
    setIssuedTokenInfo(null);
    try {
      const created = await api.createCompany(
        {
          name: name.trim(),
          sector: sector.trim(),
          max_indoor_units: Number(maxBU) || 2,
          contact_email: contactEmail.trim(),
          initial_warehouse_name: warehouseName.trim() || undefined,
        }
      );
      setName('');
      setContactEmail('');
      setWarehouseName('');
      if (created.tenant_login) {
        setIssuedTokenInfo({ companyName: created.name, username: created.tenant_login.username, password: created.tenant_login.initial_password });
      }
      setFeedback({
        type: 'ok',
        text: `Blanke OptiGrid-werkruimte voor "${created.name}" aangemaakt (0 testdata, onboarding klaar).`,
      });
      await onRefreshCompanies();
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Kon klantwerkruimte niet aanmaken.' });
    } finally {
      setCreating(false);
    }
  };

  const handleRotateToken = async (tenant: TenantOverview) => {
    setFeedback(null);
    try {
      const res = await api.resetTenantLogin(tenant.id);
      setIssuedTokenInfo({ companyName: tenant.name, username: res.username, password: res.initial_password });
      setFeedback({ type: 'ok', text: `Nieuw tijdelijk wachtwoord aangemaakt voor ${tenant.name}.` });
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Login opnieuw instellen mislukt.' });
    }
  };

  const handleResetBlank = async (tenant: TenantOverview) => {
    setFeedback(null);
    try {
      await api.resetTenantBlank(tenant.id);
      setConfirmResetId(null);
      setFeedback({
        type: 'ok',
        text: `${tenant.name} is volledig teruggezet naar een blanke OptiGrid-installatie (0 opdrachten, 0 techniekers).`,
      });
      await onRefreshCompanies();
      await loadTenants();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Resetten naar blanco mislukt.' });
    }
  };

  const displayList: TenantOverview[] =
    tenants.length > 0
      ? tenants
      : companies.map((c) => ({ ...c, counts: { jobs: 0, technicians: 0, warehouses: 0, devices: 0 } }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">
            Fourth Grid Klantenportaal & Bedrijven
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Voeg nieuwe klanten toe met een strikt geïsoleerde, blanke versie van OptiGrid (0 testdata, direct klaar voor bedrijfs-onboarding).
          </p>
        </div>
      </div>

      {/* Server Security Posture Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-[#36D9AE]">
            <ShieldCheck className="w-4 h-4" />
            Strikte tenant-isolatie actief
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Lock className="w-3.5 h-3.5 text-[#36D9AE]" />
            Wachtwoorden als scrypt-hash opgeslagen
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-[#36D9AE]">
            <KeyRound className="w-3.5 h-3.5" />
            Aangemeld als Fourth Grid-beheerder
          </span>
        </div>
      </div>

      {/* Provision Blank OptiGrid Tenant Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B1220] dark:text-[#F0F5F9]">
              Nieuwe klant aanmaken (blanke OptiGrid-omgeving)
            </h2>
            <p className="text-slate-500">
              Elke nieuwe klant start zonder demogegevens met enkel veilige standaardregels en simulatie-integraties.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block font-semibold mb-1">Klant / Bedrijfsnaam *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="bv. ClimaTech Gent BV"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Sector</label>
            <input
              list="fg-sectors"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
            />
            <datalist id="fg-sectors">
              <option value="HVAC en airco-installaties" />
              <option value="Warmtepompen en sanitair" />
              <option value="Elektriciteit en laadpalen" />
              <option value="Zonnepanelen en thuisbatterijen" />
              <option value="Algemene technische buitendienst" />
            </datalist>
          </div>
          <div>
            <label className="block font-semibold mb-1">Contact e-mail</label>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="zaakvoerder@klant.be"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Startmagazijn (opt.)</label>
            <input
              value={warehouseName}
              onChange={(e) => setWarehouseName(e.target.value)}
              placeholder="bv. Gent"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
            />
          </div>
          <div className="flex items-end gap-2">
            <div className="w-20">
              <label className="block font-semibold mb-1">Max BU</label>
              <input
                type="number"
                min={1}
                max={20}
                value={maxBU}
                onChange={(e) => setMaxBU(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-2"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#36D9AE] hover:bg-[#2cc49b] text-[#0B1220] font-bold whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{creating ? 'Bezig...' : 'Blanke klant'}</span>
            </button>
          </div>
        </div>
      </form>

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-xs flex items-center gap-2 font-semibold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 dark:border-[#36D9AE]/40 bg-emerald-50/70 dark:bg-[#36D9AE]/10 text-emerald-900 dark:text-[#F0F5F9]'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? <ShieldCheck className="w-4 h-4 text-[#36D9AE]" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {issuedTokenInfo && (
        <div className="rounded-xl border border-[#36D9AE] bg-[#0B1220] text-[#F0F5F9] p-4 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-[#36D9AE]">
              <KeyRound className="w-4 h-4" />
              <span>Eenmalige inloggegevens voor {issuedTokenInfo.companyName}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`Gebruikersnaam: ${issuedTokenInfo.username}\nTijdelijk wachtwoord: ${issuedTokenInfo.password}`);
                setCopiedToken(true);
                setTimeout(() => setCopiedToken(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#17283E] text-[#36D9AE] font-semibold"
            >
              {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedToken ? 'Gekopieerd' : 'Kopieer inloggegevens'}</span>
            </button>
          </div>
          <div className="font-mono text-xs bg-[#17283E] px-3 py-2 rounded-lg select-all break-all">
            <span>Gebruikersnaam: {issuedTokenInfo.username}</span><br />
            <span>Tijdelijk wachtwoord: {issuedTokenInfo.password}</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Deel deze tijdelijke inloggegevens veilig met de klant. OptiGrid bewaart alleen de wachtwoordhash; het wachtwoord wordt na deze weergave niet opnieuw getoond.
          </p>
        </div>
      )}

      {/* Provisioned Customer Workspaces */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {displayList.map((c) => (
          <div
            key={c.id}
            className={`rounded-xl border p-5 space-y-4 ${
              c.id === activeCompanyId
                ? 'border-[#36D9AE] bg-white dark:bg-[#132238]'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#36D9AE]" />
                  <h3 className="font-display font-bold text-base text-[#0B1220] dark:text-[#F0F5F9]">{c.name}</h3>
                  {c.is_demo ? (
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                      Demo
                    </span>
                  ) : c.onboarding_completed ? (
                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-[#36D9AE]">Operationeel</span>
                  ) : (
                    <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-300">Blanco / Onboarding</span>
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {c.sector} · Max {c.max_indoor_units} BU · {c.timezone} · {formatDateBE(c.created_at)}
                </div>
                {(c.tenant_slug || c.contact_email) && (
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    {c.tenant_slug ? `slug: ${c.tenant_slug}` : ''}
                    {c.tenant_slug && c.contact_email ? ' · ' : ''}
                    {c.contact_email || ''}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onSelectCompany(c.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                  c.id === activeCompanyId
                    ? 'bg-[#17283E] text-[#36D9AE]'
                    : 'border border-slate-200 dark:border-slate-700 hover:border-[#36D9AE]'
                }`}
              >
                {c.id === activeCompanyId ? 'Actief' : 'Openen'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center rounded-lg bg-slate-50/70 dark:bg-[#0B1220] border border-slate-100 dark:border-slate-800 py-2 px-2 text-[11px]">
              <div>
                <div className="font-mono font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{c.counts.jobs}</div>
                <div className="text-slate-400">Opdrachten</div>
              </div>
              <div>
                <div className="font-mono font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{c.counts.technicians}</div>
                <div className="text-slate-400">Techniekers</div>
              </div>
              <div>
                <div className="font-mono font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{c.counts.warehouses}</div>
                <div className="text-slate-400">Magazijnen</div>
              </div>
              <div>
                <div className="font-mono font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{c.counts.devices}</div>
                <div className="text-slate-400">Toestellen</div>
              </div>
            </div>

            {!c.is_demo && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleRotateToken(c)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#36D9AE]"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Login opnieuw instellen</span>
                </button>

                {confirmResetId === c.id ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-rose-600 dark:text-rose-400 font-semibold">Alle klantdata wissen?</span>
                    <button
                      type="button"
                      onClick={() => handleResetBlank(c)}
                      className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-bold"
                    >
                      Bevestig blanco reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetId(null)}
                      className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700"
                    >
                      Annuleer
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetId(c.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-400"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset naar blanco</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const IntegrationsView: React.FC<{ companyId: string }> = ({ companyId }) => {
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>([]);

  const load = async () => {
    setIntegrations(await api.getIntegrations(companyId));
  };

  useEffect(() => {
    load();
  }, [companyId]);

  const descriptions: Record<string, string> = {
    BLOX: 'Werkbonnen, klantgegevens en planning terugkoppeling (simulatiemodus).',
    'Exact Online': 'Artikelen, projectcodes en urenregistratie synchroniseren (simulatiemodus).',
    Bullswap: 'Verhuur van hoogtewerkers en hijsmaterieel reserveren (simulatiemodus).',
    WhatsApp: 'Klantafspraakbevestigingen en foto-opvraging (simulatiemodus — geen echte berichten).',
    Clearvox: 'Inkomende oproepherkenning en dossierkoppeling (simulatiemodus).',
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">Integraties</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Alle externe bedrijfskoppelingen draaien momenteel veilig in <strong>simulatiemodus</strong>: er worden geen echte berichten verzonden, bestellingen geplaatst of externe gegevens gewijzigd.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {integrations.map((integ) => (
          <div key={integ.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base text-[#0B1220] dark:text-[#F0F5F9]">{integ.provider}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{descriptions[integ.provider]}</p>
              </div>
              <select
                value={integ.mode}
                onChange={async (e) => {
                  const updated = await api.updateIntegration(integ.id, { mode: e.target.value });
                  setIntegrations((p) => p.map((x) => (x.id === updated.id ? updated : x)));
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-1 text-xs font-semibold"
              >
                <option value="simulatie">Simulatiemodus</option>
                <option value="uitgeschakeld">Uitgeschakeld</option>
              </select>
            </div>

            <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-400">
                Laatste simulatie: {integ.last_sync_at ? formatDateTimeBE(integ.last_sync_at) : 'Nog niet uitgevoerd'}
              </span>
              <button
                type="button"
                disabled={integ.mode === 'uitgeschakeld'}
                onClick={async () => {
                  const updated = await api.simulateIntegration(integ.id, {
                    action: `Testpayload naar ${integ.provider}`,
                    payload_summary: `Simulatie succesvol geregistreerd voor ${integ.provider} zonder externe wijzigingen.`,
                  });
                  setIntegrations((p) => p.map((x) => (x.id === updated.id ? updated : x)));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#17283E] text-[#36D9AE] font-semibold disabled:opacity-40"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Simulatie testen</span>
              </button>
            </div>

            {integ.simulation_logs.length > 0 && (
              <div className="space-y-1 max-h-28 overflow-y-auto text-[11px] bg-slate-50 dark:bg-[#0B1220] p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                {integ.simulation_logs.slice(0, 3).map((l) => (
                  <div key={l.id} className="text-slate-600 dark:text-slate-300">
                    <span className="font-mono text-slate-400">{formatDateTimeBE(l.timestamp)}</span> · {l.payload_summary}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const AISettingsView: React.FC<{ companyId: string }> = ({ companyId }) => {
  const [rules, setRules] = useState<any[]>([]);
  const [adapters, setAdapters] = useState<Record<string, any> | null>(null);
  const [aiIntegration, setAiIntegration] = useState<any | null>(null);
  const [providerSaving, setProviderSaving] = useState(false);
  const [providerError, setProviderError] = useState('');

  useEffect(() => {
    api.getBusinessRules(companyId).then((all) => {
      setRules(all.filter((r) => ['AI-autonomie', 'Zelflerend systeem', 'Budgetten', 'Kwaliteit'].includes(r.category)));
    });
    api.getAdaptersStatus(companyId).then(setAdapters).catch(() => {});
    api.getIntegrations(companyId).then((rows) => setAiIntegration(rows.find((row: any) => row.provider === 'AI Provider Manager') || null)).catch(() => {});
  }, [companyId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">AI-instellingen</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Selecteer de AI-engine voor deze bedrijfsomgeving. Secrets en endpoints blijven server-side; de deterministische scheduler blijft eigenaar van planning en harde regels.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Sliders className="w-4 h-4 text-[#36D9AE]" />
          <h2 className="font-display text-base font-bold">Actieve AI-engines & localhost-adapters</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-[#0B1220] space-y-1">
            <div className="text-slate-500">Multimodale analyse (primair)</div>
            <div className="font-mono font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">
              {adapters?.ai_provider ? `${adapters.ai_provider.provider} (${adapters.ai_provider.model})` : 'Providerstatus laden…'}
            </div>
            <div className="text-slate-400">
              {adapters?.ai_provider ? `Status: ${adapters.ai_provider.health} · Vision: ${adapters.ai_provider.capabilities?.vision ? 'aan' : 'uit'} · Externe fallback: ${adapters.ai_provider.external_fallback_allowed ? 'toegestaan' : 'uit'}` : adapters?.codex_cli?.detail || 'Providerstatus wordt geladen.'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-[#0B1220] space-y-1">
            <div className="text-slate-500">Optimalisatie & routering</div>
            <div className="font-mono font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">
              OR-Tools + OSRM Adapters
            </div>
            <div className="text-slate-400">
              {adapters?.or_tools?.configured ? 'OR-Tools extern actief' : 'Ingebouwde deterministische fallback (OR_TOOLS_URL gereed)'} ·{' '}
              {adapters?.osrm?.configured ? 'OSRM actief' : 'Postcode-reistijdschatting (OSRM_URL gereed)'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-[#0B1220] space-y-1">
            <div className="text-slate-500">Kennisvector & documenten</div>
            <div className="font-mono font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">
              sqlite-vec + Docling Adapters
            </div>
            <div className="text-slate-400">
              {adapters?.docling?.configured ? 'Docling service verbonden' : 'Lokale tekst- & PDF-extractie (DOCLING_URL gereed)'} ·{' '}
              Secrets blijven server-side.
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-6 space-y-3">
        <div>
          <h2 className="font-display text-base font-bold">Actieve AI-provider</h2>
          <p className="mt-1 text-xs text-slate-500">De selectie wordt per bedrijf opgeslagen. API-sleutels en inference-endpoints blijven uitsluitend in de serveromgeving. De planner blijft deterministisch verantwoordelijk voor capaciteit en harde regels.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Actieve AI-provider" value={aiIntegration?.config?.active_provider || 'openai'} disabled={!aiIntegration || providerSaving}
            onChange={async (event) => {
              if (!aiIntegration) return;
              setProviderSaving(true); setProviderError('');
              try {
                const updated = await api.updateIntegration(aiIntegration.id, { config: { ...aiIntegration.config, active_provider: event.target.value } });
                setAiIntegration(updated);
              } catch (error) { setProviderError(error instanceof Error ? error.message : 'Providerinstelling opslaan is mislukt.'); }
              finally { setProviderSaving(false); }
            }}
            className="min-w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2 text-sm">
            <option value="dolphin">Dolphin (lokaal)</option><option value="openai">OpenAI</option><option value="hybrid">Hybrid</option><option value="codex_cli">Codex CLI</option><option value="n8n" disabled>n8n-runtime (contract voorbereid)</option>
          </select>
          <span className="text-xs text-slate-500">{providerSaving ? 'Opslaan…' : `Geselecteerd: ${aiIntegration?.config?.active_provider || 'openai'}`}</span>
        </div>
        {providerError && <p role="alert" className="text-xs text-rose-500">{providerError}</p>}
        <p className="text-xs text-slate-500">OpenAI-fallback is standaard uit. Hybrid gebruikt die alleen wanneer `AI_ALLOW_EXTERNAL_FALLBACK=true` op de server is ingesteld. Dolphin-only stuurt geen verzoeken naar externe AI.</p>
      </div>

      <div className="space-y-3">
        {rules.map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-4 flex items-center justify-between text-xs">
            <div>
              <div className="font-bold text-[#0B1220] dark:text-[#F0F5F9]">{r.label}</div>
              <div className="text-slate-500">{r.description}</div>
            </div>
            {typeof r.value === 'boolean' ? (
              <button
                type="button"
                onClick={async () => {
                  const u = await api.updateBusinessRule(r.id, { value: !r.value });
                  setRules((p) => p.map((x) => (x.id === u.id ? u : x)));
                }}
                className={`px-3 py-1.5 rounded-lg font-bold border ${r.value ? 'border-[#36D9AE] text-[#36D9AE]' : 'border-slate-300 text-slate-500'}`}
              >
                {r.value ? 'Actief' : 'Uit'}
              </button>
            ) : (
              <input
                type="number"
                value={Number(r.value)}
                onChange={async (e) => {
                  const u = await api.updateBusinessRule(r.id, { value: Number(e.target.value) });
                  setRules((p) => p.map((x) => (x.id === u.id ? u : x)));
                }}
                className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 font-mono text-right"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const ActivityLogView: React.FC<{ companyId: string }> = ({ companyId }) => {
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  useEffect(() => {
    api.getActivityLogs(companyId).then(setLogs).catch(() => {});
  }, [companyId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">Activiteitenlog</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Volledige traceerbaarheid van gebruikersacties, importen, AI-analyses en planningsberekeningen.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">Nog geen activiteiten gelogd.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1728] text-slate-500">
              <tr>
                <th className="py-3 px-4 font-semibold">Tijdstip</th>
                <th className="py-3 px-4 font-semibold">Actor</th>
                <th className="py-3 px-4 font-semibold">Actie</th>
                <th className="py-3 px-4 font-semibold">Details</th>
                <th className="py-3 px-4 font-semibold">Bron</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">{formatDateTimeBE(l.created_at)}</td>
                  <td className="py-2.5 px-4 font-semibold">{l.actor}</td>
                  <td className="py-2.5 px-4">{l.action}</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{l.details}</td>
                  <td className="py-2.5 px-4 text-slate-500">{SOURCE_LABELS[l.source_type] || l.source_type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
