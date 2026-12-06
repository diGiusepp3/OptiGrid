import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Cpu,
  GitBranch,
  HelpCircle,
  Layers,
  Map as MapIcon,
  Network,
  Play,
  Radar,
  ShieldCheck,
  Users,
  Warehouse as WarehouseIcon,
  Workflow,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { formatDateTimeBE, formatDuration, JOB_STATUS_LABELS } from '../lib/format';
import type {
  Appointment,
  DashboardSummary,
  Device,
  Job,
  KnowledgeItem,
  PlanningRun,
  Team,
  Technician,
  Warehouse,
  WorkflowJob,
} from '../types';
import { AIOrb, type AIOrbStatus } from './AIOrb';
import type { NavRoute } from './Sidebar';
import {
  BentoCard,
  CapacityMeter,
  ConceptNotice,
  HeroCard,
  MetricCard,
  StatusIndicator,
} from './ui/OptiGridUI';

// ---------------- 1. MISSION CONTROL (REAL DATA) ----------------
export const MissionControlView: React.FC<{
  companyName: string;
  summary: DashboardSummary | null;
  jobs: Job[];
  appointments: Appointment[];
  runs: PlanningRun[];
  workflowJobs: WorkflowJob[];
  technicians: Technician[];
  activeProvider: string;
  reducedMotion: boolean;
  onStartPlanning: () => void;
  onNavigate: (route: NavRoute) => void;
  onOpenJob: (jobId: string) => void;
}> = ({
  companyName,
  summary,
  jobs,
  appointments,
  runs,
  workflowJobs,
  technicians,
  activeProvider,
  reducedMotion,
  onStartPlanning,
  onNavigate,
  onOpenJob,
}) => {
  const orbStatus: AIOrbStatus =
    summary?.ai_status === 'bezig'
      ? 'bezig'
      : summary?.ai_status === 'uitzondering'
        ? 'uitzondering'
        : summary?.ai_status === 'wacht_op_info'
          ? 'wacht_op_info'
          : 'gereed';

  const pendingAdvice = workflowJobs.filter(
    (w) => w.workflow_status === 'ai_planner' && w.latest_advice_status === 'pending',
  );
  const confirmedCount = appointments.filter((a) => a.status === 'bevestigd' && !a.is_simulation).length;
  const totalCapHours = technicians.reduce((sum, t) => sum + (t.daily_capacity_hours ?? 8), 0);
  const plannedHoursToday = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return appointments
      .filter((a) => !a.is_simulation && a.start_iso.slice(0, 10) === today)
      .reduce((sum, a) => {
        const mins = Math.max(0, (Date.parse(a.end_iso) - Date.parse(a.start_iso)) / 60000);
        return sum + (mins / 60) * Math.max(1, a.technician_ids.length);
      }, 0);
  }, [appointments]);

  return (
    <div className="space-y-6">
      <HeroCard>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center">
          <div className="xl:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusIndicator label={`Mission Control · ${companyName}`} tone="mint" />
              <StatusIndicator label={`AI Provider: ${activeProvider}`} tone="violet" />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F3F5FF]">
              Operationele Command Console
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#A7B0C5] max-w-2xl">
              Real-time dispatch-overzicht over echte werkbonnen, open goedkeuringen, techniekercapaciteit en uitzonderingen.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onStartPlanning}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] text-[#080B14] text-xs font-bold"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start AI Planner</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('planning-workflow')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] text-xs font-semibold text-slate-900 dark:text-[#F3F5FF]"
              >
                <Workflow className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />
                <span>Planning Workflow ({pendingAdvice.length} advies)</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('optigrid-live')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] text-xs font-semibold text-slate-900 dark:text-[#F3F5FF]"
              >
                <Activity className="w-3.5 h-3.5 text-[#635BFF] dark:text-[#8275FF]" />
                <span>OptiGrid Live</span>
              </button>
            </div>
          </div>
          <div className="xl:col-span-4 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-[#080B14]/70 p-4 space-y-3">
            <AIOrb
              status={orbStatus}
              size="sm"
              reducedMotion={reducedMotion}
              label="OptiGrid Intelligentiekern"
              sublabel={`${runs.length} runs opgeslagen · ${confirmedCount} bevestigd`}
            />
            <CapacityMeter
              label="Dagcapaciteit vandaag"
              used={plannedHoursToday}
              total={totalCapHours || summary?.total_daily_capacity_hours || 0}
              subtitle={`${technicians.length} actieve techniekers`}
            />
          </div>
        </div>
      </HeroCard>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Open goedkeuringen"
          value={pendingAdvice.length}
          meta="Wacht op werkvoorbereiding"
          icon={Workflow}
          tone="violet"
          onClick={() => onNavigate('planning-workflow')}
        />
        <MetricCard
          label="Ongeplande opdrachten"
          value={summary?.unplanned_jobs ?? jobs.filter((j) => j.planning_status === 'ongepland').length}
          meta="Klaar voor planning"
          icon={Radar}
          tone="cyan"
          onClick={() => onNavigate('opdrachten')}
        />
        <MetricCard
          label="Open AI Vragen"
          value={summary?.open_ai_questions ?? 0}
          meta="Technisch antwoord vereist"
          icon={HelpCircle}
          tone="amber"
          onClick={() => onNavigate('ai-vragen')}
        />
        <MetricCard
          label="Uitzonderingen"
          value={summary?.open_exceptions ?? 0}
          meta="Blokkerende beperkingen"
          icon={AlertTriangle}
          tone="danger"
          onClick={() => onNavigate('uitzonderingen')}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <BentoCard className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
              Wachtrij voor actie
            </h2>
            <span className="text-[11px] font-mono text-slate-400">{jobs.length} dossiers</span>
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto og-scrollbar pr-1">
            {jobs.slice(0, 8).map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => onOpenJob(j.id)}
                className="w-full text-left rounded-xl border border-slate-200/80 dark:border-white/8 bg-slate-50/70 dark:bg-[#151927]/70 p-3 flex items-center justify-between gap-3 hover:border-[#0EA57A]/40 dark:hover:border-[#54E1B5]/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#0EA57A] dark:text-[#54E1B5]">
                      {j.reference_code}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-[#F3F5FF] truncate">
                      {j.customer_name}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5] truncate mt-0.5">
                    {j.postal_code} {j.city} · {formatDuration(j.estimated_duration_minutes)}
                  </div>
                </div>
                <StatusIndicator
                  compact
                  label={JOB_STATUS_LABELS[j.planning_status]}
                  tone={
                    j.planning_status === 'bevestigd'
                      ? 'mint'
                      : j.planning_status === 'uitzondering'
                        ? 'danger'
                        : j.planning_status === 'wacht_op_info'
                          ? 'amber'
                          : 'neutral'
                  }
                />
              </button>
            ))}
          </div>
        </BentoCard>

        <BentoCard className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
              Recente runs & events
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('decision-explorer')}
              className="text-xs font-semibold text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
            >
              Open Decision Explorer
            </button>
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto og-scrollbar pr-1">
            {runs.slice(0, 6).map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-200/80 dark:border-white/8 bg-slate-50/70 dark:bg-[#151927]/70 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-[#F3F5FF] truncate">
                    {r.summary_text}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {formatDateTimeBE(r.started_at)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5]">
                  Trigger: {r.trigger_source} · {r.candidates.filter((c) => c.eligible).length}/{r.candidates.length} geschikte techniekers
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      </div>
    </div>
  );
};

// ---------------- 2. AI RUNTIME CONCEPT ----------------
export const AIRuntimeView: React.FC<{
  activeProvider: string;
  summary: DashboardSummary | null;
}> = ({ activeProvider, summary }) => (
  <div className="space-y-6">
    <ConceptNotice
      title="AI Runtime (n8n / Orchestratie Conceptweergave)"
      description="Deze architectuurweergave toont het beoogde n8n-orkestratieschema. De werkelijke planning in deze app draait deterministisch op de server met uw actieve AI-providerinstelling."
    />
    <HeroCard>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#635BFF] dark:text-[#8275FF]">
            <Cpu className="w-4 h-4" />
            <span>n8n AI Runtime Blueprint</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F3F5FF] mt-1">
            Hybrid Intelligence & Tool-Call Pipeline
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#A7B0C5] mt-1">
            Ingestelde provider: <strong>{activeProvider}</strong> · Lokale kennisbankhits: {summary?.ai_costs.local_hits ?? 0}
          </p>
        </div>
        <StatusIndicator label="Read-only architectuur" tone="violet" />
      </div>
    </HeroCard>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {[
        {
          step: '01. Trigger & Dossiervalidatie',
          desc: 'Controleert postcode, ingestelde limiet tot 7 binnenunits, aanwezigheid werffoto en klanttoestemming.',
        },
        {
          step: '02. Kennisbank + AI-analyse',
          desc: `Raadpleegt gecachte fotoanalyses en bedrijfsregels; gebruikt ${activeProvider} alleen bij ontbrekende context.`,
        },
        {
          step: '03. Deterministische Planning & Boekingslink',
          desc: 'Berekent haalbare ploegen zonder bezettingsaannames en genereert /boeken/:token na goedkeuring.',
        },
      ].map((card) => (
        <BentoCard key={card.step} className="p-5 space-y-2">
          <div className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">{card.step}</div>
          <p className="text-xs text-slate-600 dark:text-[#A7B0C5] leading-relaxed">{card.desc}</p>
        </BentoCard>
      ))}
    </div>
  </div>
);

// ---------------- 3. MODEL FACTORY CONCEPT ----------------
export const ModelFactoryView: React.FC<{ activeProvider: string }> = ({ activeProvider }) => {
  const nodes: Node[] = useMemo(
    () => [
      { id: 'n1', position: { x: 40, y: 90 }, data: { label: 'Werkbon + Foto Trigger' }, style: { background: '#151927', color: '#F3F5FF', border: '1px solid #36C9F5', borderRadius: 12, padding: 10, fontSize: 12 } },
      { id: 'n2', position: { x: 280, y: 30 }, data: { label: 'Lokale Kennis & Regels' }, style: { background: '#151927', color: '#F3F5FF', border: '1px solid #54E1B5', borderRadius: 12, padding: 10, fontSize: 12 } },
      { id: 'n3', position: { x: 280, y: 150 }, data: { label: `AI Provider (${activeProvider})` }, style: { background: '#151927', color: '#F3F5FF', border: '1px solid #8275FF', borderRadius: 12, padding: 10, fontSize: 12 } },
      { id: 'n4', position: { x: 540, y: 90 }, data: { label: 'Menselijke Goedkeuring' }, style: { background: '#151927', color: '#F3F5FF', border: '1px solid #F5B942', borderRadius: 12, padding: 10, fontSize: 12 } },
    ],
    [activeProvider],
  );
  const edges: Edge[] = useMemo(
    () => [
      { id: 'e1-2', source: 'n1', target: 'n2', animated: false, style: { stroke: '#54E1B5' } },
      { id: 'e1-3', source: 'n1', target: 'n3', animated: false, style: { stroke: '#8275FF' } },
      { id: 'e2-4', source: 'n2', target: 'n4', animated: false, style: { stroke: '#54E1B5' } },
      { id: 'e3-4', source: 'n3', target: 'n4', animated: false, style: { stroke: '#8275FF' } },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <ConceptNotice
        title="Model Factory Canvas (Conceptweergave)"
        description="Read-only overzicht van hoe lokale kennisregels en AI-providers binnen OptiGrid samenwerken. Configuratiebeheer blijft verlopen via AI-instellingen en Integraties."
      />
      <BentoCard className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[#8275FF]" />
            <h1 className="font-display font-bold text-base text-slate-900 dark:text-[#F3F5FF]">
              n8n AI Model Factory Blueprint
            </h1>
          </div>
          <StatusIndicator label={`Actieve provider: ${activeProvider}`} tone="violet" />
        </div>
        <div className="h-[360px] rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 optigrid-neon-canvas">
          <ReactFlow nodes={nodes} edges={edges} fitView nodesDraggable={false} nodesConnectable={false} elementsSelectable={false}>
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#334155" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </BentoCard>
    </div>
  );
};

// ---------------- 4. KNOWLEDGE NETWORK (FROM REAL DATA) ----------------
export const KnowledgeNetworkView: React.FC<{
  technicians: Technician[];
  teams: Team[];
  devices: Device[];
  warehouses: Warehouse[];
  knowledge: KnowledgeItem[];
}> = ({ technicians, teams, devices, warehouses, knowledge }) => {
  const { nodes, edges } = useMemo(() => {
    const outNodes: Node[] = [];
    const outEdges: Edge[] = [];

    warehouses.slice(0, 4).forEach((w, idx) => {
      outNodes.push({
        id: `wh-${w.id}`,
        position: { x: 40, y: 40 + idx * 90 },
        data: { label: `Magazijn: ${w.name}` },
        style: { background: '#151927', color: '#54E1B5', border: '1px solid #54E1B5', borderRadius: 12, padding: 8, fontSize: 11 },
      });
    });

    teams.slice(0, 5).forEach((tm, idx) => {
      outNodes.push({
        id: `tm-${tm.id}`,
        position: { x: 300, y: 40 + idx * 90 },
        data: { label: `Ploeg: ${tm.name}` },
        style: { background: '#151927', color: '#36C9F5', border: '1px solid #36C9F5', borderRadius: 12, padding: 8, fontSize: 11 },
      });
      if (tm.base_warehouse_id) {
        outEdges.push({ id: `e-wh-${tm.id}`, source: `wh-${tm.base_warehouse_id}`, target: `tm-${tm.id}`, style: { stroke: '#54E1B5' } });
      }
    });

    technicians.slice(0, 6).forEach((t, idx) => {
      outNodes.push({
        id: `tech-${t.id}`,
        position: { x: 560, y: 30 + idx * 75 },
        data: { label: t.name },
        style: { background: '#151927', color: '#F3F5FF', border: `1px solid ${t.calendar_color || '#8275FF'}`, borderRadius: 12, padding: 8, fontSize: 11 },
      });
      teams.forEach((tm) => {
        if (tm.member_ids.includes(t.id)) {
          outEdges.push({ id: `e-tm-${tm.id}-${t.id}`, source: `tm-${tm.id}`, target: `tech-${t.id}`, style: { stroke: '#36C9F5' } });
        }
      });
    });

    return { nodes: outNodes, edges: outEdges };
  }, [teams, technicians, warehouses]);

  return (
    <div className="space-y-5">
      <ConceptNotice
        title="Knowledge Network (Read-only relatiegraaf)"
        description="Gegenereerd uit uw echte magazijnen, ploegen, techniekers en toestelkennisbank zonder gesimuleerde AI-koppelingen."
      />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <MetricCard label="Magazijnen" value={warehouses.length} icon={WarehouseIcon} tone="mint" />
        <MetricCard label="Ploegen" value={teams.length} icon={Users} tone="cyan" />
        <MetricCard label="Toestellen" value={devices.length} icon={Cpu} tone="violet" />
        <MetricCard label="Kennisregels" value={knowledge.length} icon={Network} tone="amber" />
      </div>
      <BentoCard className="p-5 space-y-3">
        <h1 className="font-display font-bold text-base text-slate-900 dark:text-[#F3F5FF]">
          Magazijn → Ploeg → Technieker relaties
        </h1>
        <div className="h-[420px] rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 optigrid-neon-canvas">
          <ReactFlow nodes={nodes} edges={edges} fitView nodesDraggable={false} nodesConnectable={false}>
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#334155" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </BentoCard>
    </div>
  );
};

// ---------------- 5. DISPATCH MAP (POSTCODE CLUSTERS, NO FAKE GPS) ----------------
export const DispatchMapView: React.FC<{
  jobs: Job[];
  warehouses: Warehouse[];
  onOpenJob: (jobId: string) => void;
}> = ({ jobs, warehouses, onOpenJob }) => {
  const clusters = useMemo(() => {
    const map = new Map<string, Job[]>();
    for (const job of jobs) {
      const key = `${job.postal_code || 'Onbekend'} ${job.city || ''}`.trim();
      map.set(key, [...(map.get(key) || []), job]);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [jobs]);

  return (
    <div className="space-y-5">
      <ConceptNotice
        title="Dispatch Regio-overzicht (Concept · Postcodegroepering)"
        description="Groepeert opdrachten op werkelijke postcode en gemeente uit uw dossiers. OSRM/route-afstanden worden pas berekend wanneer de routeringsadapter is gekoppeld."
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <BentoCard className="lg:col-span-4 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <MapIcon className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5]" />
            <h2 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
              Magazijnen ({warehouses.length})
            </h2>
          </div>
          <div className="space-y-2.5">
            {warehouses.map((w) => (
              <div
                key={w.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927]/70 p-3 text-xs"
              >
                <div className="font-bold text-slate-900 dark:text-[#F3F5FF]">{w.name}</div>
                <div className="text-slate-500 dark:text-[#A7B0C5] mt-0.5">
                  {w.address}, {w.postal_code} {w.city}
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-1">{w.opening_hours}</div>
              </div>
            ))}
          </div>
        </BentoCard>

        <BentoCard className="lg:col-span-8 p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
            Werkbonclusters per postcode & gemeente ({clusters.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {clusters.map(([region, items]) => (
              <div
                key={region}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927]/70 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-[#F3F5FF]">{region}</span>
                  <span className="font-mono text-xs font-bold text-[#0EA57A] dark:text-[#54E1B5] tabular-nums">
                    {items.length} opdracht(en)
                  </span>
                </div>
                <div className="space-y-1">
                  {items.slice(0, 4).map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => onOpenJob(j.id)}
                      className="w-full text-left text-[11px] text-slate-600 dark:text-[#A7B0C5] hover:text-[#0EA57A] dark:hover:text-[#54E1B5] truncate block"
                    >
                      {j.reference_code} · {j.customer_name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      </div>
    </div>
  );
};

// ---------------- 6. DIGITAL TWIN (WHAT-IF CAPACITY SANDBOX) ----------------
export const DigitalTwinView: React.FC<{
  technicians: Technician[];
  jobs: Job[];
}> = ({ technicians, jobs }) => {
  const [extraHoursPerTech, setExtraHoursPerTech] = useState(0);
  const [extraJobsCount, setExtraJobsCount] = useState(0);

  const baseDailyHours = technicians.reduce((sum, t) => sum + (t.daily_capacity_hours ?? 8), 0);
  const simulatedWeeklyHours = (baseDailyHours + technicians.length * extraHoursPerTech) * 5;
  const openJobs = jobs.filter((j) => !j.archived && j.planning_status !== 'voltooid' && j.planning_status !== 'gearchiveerd');
  const knownJobMinutes = openJobs.reduce((sum, j) => sum + (j.estimated_duration_minutes ?? 240), 0);
  const projectedDemandHours = knownJobMinutes / 60 + extraJobsCount * 4;

  return (
    <div className="space-y-5">
      <ConceptNotice
        title="Digital Twin Capaciteitssimulator (Lokale what-if berekening)"
        description="Doorloopt lokale rekenoefeningen op basis van uw huidige techniekercapaciteit en openstaande opdrachten. Er worden geen wijzigingen opgeslagen."
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <BentoCard className="lg:col-span-5 p-5 space-y-5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5]" />
            <h1 className="font-display font-bold text-base text-slate-900 dark:text-[#F3F5FF]">
              Capaciteitsparameters
            </h1>
          </div>
          <div className="space-y-4 text-xs">
            <label className="block space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-700 dark:text-[#A7B0C5]">Extra uren per technieker / dag</span>
                <span className="font-mono font-bold text-[#0EA57A] dark:text-[#54E1B5]">+{extraHoursPerTech} u</span>
              </div>
              <input
                type="range"
                min={-2}
                max={3}
                step={0.5}
                value={extraHoursPerTech}
                onChange={(e) => setExtraHoursPerTech(Number(e.target.value))}
                className="w-full accent-[#54E1B5]"
              />
            </label>
            <label className="block space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-700 dark:text-[#A7B0C5]">Extra instroom nieuwe offertes (à 4u)</span>
                <span className="font-mono font-bold text-[#635BFF] dark:text-[#8275FF]">+{extraJobsCount} bonnen</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={extraJobsCount}
                onChange={(e) => setExtraJobsCount(Number(e.target.value))}
                className="w-full accent-[#8275FF]"
              />
            </label>
          </div>
        </BentoCard>

        <BentoCard className="lg:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-[#F3F5FF]">
              Projectie weekbelasting (5 werkdagen)
            </h2>
            <ShieldCheck className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5]" />
          </div>
          <CapacityMeter
            label="Geprojecteerde werklast vs. weekcapaciteit"
            used={projectedDemandHours}
            total={Math.max(1, simulatedWeeklyHours)}
            subtitle={`${openJobs.length + extraJobsCount} open werkbonnen tegenover ${technicians.length} techniekers`}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs">
              <div className="text-slate-500 dark:text-[#A7B0C5]">Basiscapaciteit / dag</div>
              <div className="font-mono text-lg font-bold tabular-nums mt-0.5 text-slate-900 dark:text-[#F3F5FF]">
                {baseDailyHours.toFixed(1)} u
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs">
              <div className="text-slate-500 dark:text-[#A7B0C5]">Weekcapaciteit (what-if)</div>
              <div className="font-mono text-lg font-bold tabular-nums mt-0.5 text-[#0EA57A] dark:text-[#54E1B5]">
                {simulatedWeeklyHours.toFixed(1)} u
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs">
              <div className="text-slate-500 dark:text-[#A7B0C5]">Vraag open werkbons</div>
              <div className="font-mono text-lg font-bold tabular-nums mt-0.5 text-slate-900 dark:text-[#F3F5FF]">
                {projectedDemandHours.toFixed(1)} u
              </div>
            </div>
          </div>
        </BentoCard>
      </div>
    </div>
  );
};
