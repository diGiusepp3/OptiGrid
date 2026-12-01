import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FastForward,
  MessageCircle,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, type WhatsAppMessage } from '../lib/api';
import { formatDateBE, formatDuration, formatTimeBE, SOURCE_LABELS } from '../lib/format';
import type {
  Appointment,
  CandidateEvaluation,
  Job,
  PlanningRun,
  Technician,
  Warehouse,
  WorkflowNodeStatus,
  WorkflowStepState,
} from '../types';

interface OptiGridLiveViewProps {
  companyId: string;
  initialJobId?: string | null;
  workflowMode?: boolean;
  jobs: Job[];
  technicians: Technician[];
  warehouses: Warehouse[];
  appointments: Appointment[];
  runs: PlanningRun[];
  activeRunId: string | null;
  onSelectRun: (runId: string) => void;
  onRunPlanning: (jobId: string, simulationMode: boolean) => Promise<void>;
  onWorkflowAdviceComplete: (jobId: string, runId?: string) => Promise<void>;
  onConfirmAppointment: (appointmentId: string) => Promise<void>;
  onOpenJobDossier: (jobId: string) => void;
  onOpenWhatsApp: (jobId: string) => void;
  onOpenQuestions: () => void;
  running: boolean;
}

const NODE_POSITIONS: { id: string; x: number; y: number }[] = [
  { id: 'opdracht_ontvangen', x: 24, y: 20 },
  { id: 'kennisbank_raadplegen', x: 280, y: 20 },
  { id: 'toestellen_herkennen', x: 280, y: 122 },
  { id: 'fotos_analyseren', x: 24, y: 122 },
  { id: 'technische_vereisten_bepalen', x: 24, y: 224 },
  { id: 'ontbrekende_informatie_opvragen', x: 280, y: 224 },
  { id: 'techniekers_zoeken', x: 280, y: 326 },
  { id: 'beschikbaarheid_controleren', x: 24, y: 326 },
  { id: 'teams_samenstellen', x: 24, y: 428 },
  { id: 'reistijden_bepalen', x: 280, y: 428 },
  { id: 'planning_optimaliseren', x: 280, y: 530 },
  { id: 'resultaat_valideren', x: 24, y: 530 },
  { id: 'planning_opslaan', x: 152, y: 632 },
];

const EDGES: [string, string][] = [
  ['opdracht_ontvangen', 'kennisbank_raadplegen'],
  ['kennisbank_raadplegen', 'toestellen_herkennen'],
  ['toestellen_herkennen', 'fotos_analyseren'],
  ['fotos_analyseren', 'technische_vereisten_bepalen'],
  ['technische_vereisten_bepalen', 'ontbrekende_informatie_opvragen'],
  ['ontbrekende_informatie_opvragen', 'techniekers_zoeken'],
  ['techniekers_zoeken', 'beschikbaarheid_controleren'],
  ['beschikbaarheid_controleren', 'teams_samenstellen'],
  ['teams_samenstellen', 'reistijden_bepalen'],
  ['reistijden_bepalen', 'planning_optimaliseren'],
  ['planning_optimaliseren', 'resultaat_valideren'],
  ['resultaat_valideren', 'planning_opslaan'],
];

type WorkflowNodeData = {
  step: WorkflowStepState;
  index: number;
  selected: boolean;
};

const renderStatusIcon = (status: WorkflowNodeStatus) => {
  if (status === 'voltooid') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 dark:text-[#36D9AE] shrink-0" />;
  if (status === 'actief') return <Sparkles className="w-3.5 h-3.5 text-[#36D9AE] shrink-0 animate-pulse" />;
  if (status === 'geblokkeerd') return <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
  if (status === 'mislukt') return <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
  return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
};

const getNodeCardStyle = (status: WorkflowNodeStatus) => {
  switch (status) {
    case 'actief':
      return 'border-[#36D9AE] bg-[#17283E] text-[#F0F5F9] shadow-[0_0_24px_rgba(54,217,174,0.34)]';
    case 'voltooid':
      return 'border-emerald-500/70 bg-white dark:bg-[#132238] text-[#0B1220] dark:text-[#F0F5F9]';
    case 'geblokkeerd':
      return 'border-amber-500 bg-amber-50/95 dark:bg-amber-950/50 text-amber-950 dark:text-amber-100';
    case 'mislukt':
      return 'border-rose-500 bg-rose-50/95 dark:bg-rose-950/50 text-rose-950 dark:text-rose-100';
    default:
      return 'border-slate-200 dark:border-slate-700/80 bg-white/95 dark:bg-[#0F192B] text-slate-500 dark:text-slate-400';
  }
};

const WorkflowStepNode: React.FC<NodeProps<Node<WorkflowNodeData>>> = ({ data }) => {
  const { step, index, selected } = data;
  return (
    <div
      className={`w-[216px] rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${getNodeCardStyle(
        step.status
      )} ${selected ? 'ring-2 ring-[#36D9AE] ring-offset-1 dark:ring-offset-[#0B1220]' : ''}`}
    >
      <Handle type="target" position={Position.Top} className="!w-2 !h-2 !bg-[#36D9AE] !border-0 opacity-70" />
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[10px] font-mono opacity-70 tabular-nums">
          Stap {String(index + 1).padStart(2, '0')}
        </span>
        {renderStatusIcon(step.status)}
      </div>
      <div className="mt-1 text-xs font-semibold truncate">{step.label}</div>
      {step.detail && (
        <div className="mt-0.5 text-[10px] opacity-70 truncate">{step.detail}</div>
      )}
      <Handle type="source" position={Position.Bottom} className="!w-2 !h-2 !bg-[#36D9AE] !border-0 opacity-70" />
    </div>
  );
};

const NODE_TYPES = {
  workflowStep: WorkflowStepNode,
};

export const OptiGridLiveView: React.FC<OptiGridLiveViewProps> = ({
  companyId,
  initialJobId,
  workflowMode = false,
  jobs,
  technicians,
  warehouses,
  appointments,
  runs,
  activeRunId,
  onSelectRun,
  onRunPlanning,
  onWorkflowAdviceComplete,
  onConfirmAppointment,
  onOpenJobDossier,
  onOpenQuestions,
  onOpenWhatsApp,
  running,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [simulationMode, setSimulationMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [leftPct, setLeftPct] = useState(39);
  const [rightPct, setRightPct] = useState(32);
  const draggingRef = useRef<'left' | 'right' | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [expandedCandidateId, setExpandedCandidateId] = useState<string | null>(null);

  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<number>(1);
  const [whatsAppMessages, setWhatsAppMessages] = useState<WhatsAppMessage[]>([]);
  const [workflowEvents, setWorkflowEvents] = useState<{ id: string; timestamp: string; step_id: string; status: string; message: string; source_type?: string }[]>([]);
  const [workflowEventsError, setWorkflowEventsError] = useState('');
  const [expandedWorkflowEvent, setExpandedWorkflowEvent] = useState<string | null>(null);
  const [workflowAdviceRunning, setWorkflowAdviceRunning] = useState(false);
  const [workflowAdviceError, setWorkflowAdviceError] = useState('');
  const [aiProviderStatus, setAIProviderStatus] = useState<any>(null);

  useEffect(() => {
    if (initialJobId) setSelectedJobId(initialJobId);
  }, [initialJobId]);

  useEffect(() => {
    let active = true;
    const refresh = () => api.getAdaptersStatus(companyId).then((status) => { if (active) setAIProviderStatus(status.ai_provider || null); }).catch(() => { if (active) setAIProviderStatus(null); });
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [companyId]);

  useEffect(() => {
    if (!companyId || !selectedJobId) { setWhatsAppMessages([]); return; }
    let active = true;
    const loadMessages = () => api.getWhatsAppMessages(companyId, selectedJobId)
      .then((items) => { if (active) setWhatsAppMessages(items); })
      .catch(() => { if (active) setWhatsAppMessages([]); });
    void loadMessages();
    const timer = window.setInterval(loadMessages, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [companyId, selectedJobId]);

  const activeRun = useMemo(() => {
    if (activeRunId) return runs.find((r) => r.id === activeRunId) || runs[0] || null;
    return runs[0] || null;
  }, [runs, activeRunId]);

  useEffect(() => {
    if (!companyId || !selectedJobId) { setWorkflowEvents([]); return; }
    let active = true;
    const runId = activeRun?.job_id === selectedJobId ? activeRun.id : '';
    const suffix = runId ? `?run_id=${encodeURIComponent(runId)}` : '';
    fetch(`/api/workflow/jobs/${encodeURIComponent(selectedJobId)}/events${suffix}`, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || `Gebeurtenissen laden mislukt (${response.status})`);
        if (active) { setWorkflowEvents(Array.isArray(payload.events) ? payload.events : []); setWorkflowEventsError(''); }
      })
      .catch((error) => { if (active) { setWorkflowEvents([]); setWorkflowEventsError(error instanceof Error ? error.message : 'Gebeurtenissen niet beschikbaar.'); } });
    return () => { active = false; };
  }, [companyId, selectedJobId, activeRun?.id, activeRun?.job_id]);

  useEffect(() => {
    if (!selectedJobId && jobs.length > 0) {
      const target =
        jobs.find((j) => ['ongepland', 'wacht_op_info', 'uitzondering'].includes(j.planning_status)) || jobs[0];
      setSelectedJobId(target.id);
    }
  }, [jobs, selectedJobId]);

  const startWorkflowAdvice = async () => {
    if (!selectedJobId || workflowAdviceRunning) return;
    setWorkflowAdviceRunning(true);
    setWorkflowAdviceError('');
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(selectedJobId)}/planning-advice`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_id: companyId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `AI-advies uitvoeren mislukt (${response.status})`);
      setWorkflowEvents(Array.isArray(payload.events) ? payload.events : []);
      setWorkflowEventsError('');
      await onWorkflowAdviceComplete(selectedJobId, payload.run_id);
    } catch (error) {
      setWorkflowAdviceError(error instanceof Error ? error.message : 'AI-advies kon niet worden uitgevoerd.');
    } finally {
      setWorkflowAdviceRunning(false);
    }
  };

  useEffect(() => {
    setReplayIndex(null);
    setReplayPlaying(false);
    setSelectedNodeId(null);
    setExpandedCandidateId(null);
  }, [activeRun?.id]);

  useEffect(() => {
    if (!replayPlaying || !activeRun) return;
    const totalEvents = activeRun.events.length;
    if (totalEvents === 0) {
      setReplayPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setReplayIndex((prev) => {
        const next = prev === null ? 1 : prev + 1;
        if (next >= totalEvents) {
          setReplayPlaying(false);
          return totalEvents;
        }
        return next;
      });
    }, Math.max(180, Math.round(750 / replaySpeed)));

    return () => window.clearInterval(timer);
  }, [replayPlaying, replaySpeed, activeRun]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * 100;
      if (draggingRef.current === 'left') {
        const clamped = Math.max(25, Math.min(55, relX));
        if (100 - clamped - rightPct >= 20) setLeftPct(clamped);
      } else {
        const fromRight = 100 - relX;
        const clamped = Math.max(24, Math.min(50, fromRight));
        if (100 - leftPct - clamped >= 20) setRightPct(clamped);
      }
    };
    const onUp = () => {
      draggingRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [leftPct, rightPct]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && containerRef.current) {
      containerRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    } else {
      setIsFullscreen((v) => !v);
    }
  };

  const orderedEvents = useMemo(() => {
    if (!activeRun) return [];
    return activeRun.events
      .map((event, index) => ({ event, index }))
      .sort((a, b) => a.event.timestamp.localeCompare(b.event.timestamp) || a.index - b.index)
      .map(({ event }) => event);
  }, [activeRun]);

  const visibleEvents = useMemo(() => {
    if (!activeRun) return [];
    if (replayIndex === null) return orderedEvents;
    return orderedEvents.slice(0, replayIndex);
  }, [activeRun, orderedEvents, replayIndex]);

  const displayedSteps: WorkflowStepState[] = useMemo(() => {
    if (!activeRun) return [];
    if (replayIndex === null) return activeRun.workflow_steps;

    const latestByStep = new Map<string, { status: WorkflowNodeStatus; detail: string; timestamp: string; source_type: any }>();
    for (const ev of visibleEvents) {
      latestByStep.set(ev.step_id, {
        status: ev.status,
        detail: ev.message,
        timestamp: ev.timestamp,
        source_type: ev.source_type,
      });
    }
    return activeRun.workflow_steps.map((s) => {
      const hit = latestByStep.get(s.id);
      if (!hit) {
        return { ...s, status: 'wachtend', detail: '' };
      }
      return {
        ...s,
        status: hit.status,
        detail: hit.detail,
        source_type: hit.source_type,
      };
    });
  }, [activeRun, replayIndex, visibleEvents]);

  const flowNodes: Node<WorkflowNodeData>[] = useMemo(
    () =>
      displayedSteps.map((step, idx) => {
        const pos = NODE_POSITIONS.find((candidate) => candidate.id === step.id) || { x: 24 + (idx % 2) * 256, y: 20 + Math.floor(idx / 2) * 102 };
        return {
          id: step.id,
          type: 'workflowStep',
          position: { x: pos.x, y: pos.y },
          draggable: false,
          data: {
            step,
            index: idx,
            selected: selectedNodeId === step.id,
          },
        };
      }),
    [displayedSteps, selectedNodeId]
  );

  const flowEdges: Edge[] = useMemo(() => {
    const edges: Edge[] = [];
    for (const [fromId, toId] of EDGES) {
        if (!displayedSteps.some((step) => step.id === fromId) || !displayedSteps.some((step) => step.id === toId)) continue;
        const s1 = displayedSteps.find((s) => s.id === fromId)?.status || 'wachtend';
        const s2 = displayedSteps.find((s) => s.id === toId)?.status || 'wachtend';
        const isActiveEdge = s1 === 'voltooid' && (s2 === 'actief' || s2 === 'voltooid');
        const isBlocked = s2 === 'geblokkeerd';
        const isFailed = s2 === 'mislukt';

        const stroke = isFailed
          ? '#F43F5E'
          : isBlocked
            ? '#F59E0B'
            : isActiveEdge
              ? '#36D9AE'
              : '#64748B';

        edges.push({
          id: `${fromId}->${toId}`,
          source: fromId,
          target: toId,
          type: 'smoothstep',
          animated: s2 === 'actief' || (replayPlaying && isActiveEdge) || (running && s1 === 'actief'),
          style: {
            stroke,
            strokeWidth: isActiveEdge || isBlocked || isFailed ? 2.2 : 1.5,
            opacity: isActiveEdge || isBlocked || isFailed ? 0.9 : 0.32,
          },
        });
    }
    return edges;
  }, [displayedSteps, replayPlaying, running]);

  const selectionKnown = useMemo(() => {
    if (!activeRun) return false;
    if (replayIndex === null) return activeRun.status === 'voltooid';
    return visibleEvents.some((e) => e.step_id === 'planning_optimaliseren' && e.status === 'voltooid');
  }, [activeRun, replayIndex, visibleEvents]);

  const teamCombinationsVisible = useMemo(() => {
    if (!activeRun) return false;
    if (replayIndex === null) return true;
    return visibleEvents.some((e) => e.step_id === 'teams_samenstellen');
  }, [activeRun, replayIndex, visibleEvents]);

  const candidatesVisible = useMemo(() => {
    if (!activeRun) return false;
    if (replayIndex === null) return activeRun.candidates.length > 0;
    return visibleEvents.some((e) => e.step_id === 'techniekers_zoeken');
  }, [activeRun, replayIndex, visibleEvents]);

  const proposalsVisible = useMemo(() => {
    if (!activeRun) return [];
    if (replayIndex === null) return activeRun.proposals;
    const saved = visibleEvents.some((e) => e.step_id === 'planning_opslaan' && e.status === 'voltooid');
    return saved ? activeRun.proposals : [];
  }, [activeRun, replayIndex, visibleEvents]);

  const candidateSummary = useMemo(() => {
    if (!activeRun || !candidatesVisible) return { total: 0, eligible: 0, excluded: 0 };
    const eligible = activeRun.candidates.filter((candidate) => candidate.eligible).length;
    return {
      total: activeRun.candidates.length,
      eligible,
      excluded: activeRun.candidates.length - eligible,
    };
  }, [activeRun, candidatesVisible]);

  const selectedProposal = proposalsVisible.find((proposal) =>
    proposal.technician_ids.length > 0 || proposal.status === 'gereserveerd' || proposal.status === 'bevestigd'
  ) || proposalsVisible[0] || null;
  const activeRunJob = activeRun ? jobs.find((job) => job.id === activeRun.job_id) : undefined;
  const activeRunIsWhatsAppTest = Boolean(activeRunJob && (activeRunJob.reference_code.startsWith('SIM-') || activeRunJob.id.startsWith('fc_scenario_quote_')));
  const selectedTeam = activeRun?.team_combinations.find((team) => team.selected) || null;
  const selectedCandidate = activeRun?.candidates.find((candidate) => candidate.selected && candidate.eligible) || null;
  const selectedChecks = selectedCandidate?.checks.filter((check) => check.passed === true).slice(0, 3) || [];

  const selectedNode = displayedSteps.find((s) => s.id === selectedNodeId) || null;
  const centerPct = 100 - leftPct - rightPct;

  const liveCalendarItems = useMemo(() => {
    const map = new Map<string, Appointment>();
    for (const a of appointments) map.set(a.id, a);
    for (const p of proposalsVisible) map.set(p.id, p);
    return Array.from(map.values()).sort((a, b) => a.start_iso.localeCompare(b.start_iso));
  }, [appointments, proposalsVisible]);

  return (
    <div
      ref={containerRef}
      className={`flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1220] overflow-hidden ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none' : 'h-[calc(100vh-7.5rem)] min-h-[660px]'
      }`}
    >
      {/* Top Mission Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111C30]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="font-display font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9] mr-1">
            OptiGrid Live
          </div>
          <div title="Providerstatus is serverconfiguratie; runs en workflow-events zijn persistent en worden gepolld, niet live gestreamd." className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] text-slate-500 dark:text-slate-300">
            AI: {aiProviderStatus?.provider || 'status onbekend'} · {aiProviderStatus?.health || '—'}
          </div>

          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            disabled={workflowMode}
            aria-label="Selecteer opdracht voor planning"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-xs font-medium text-[#0B1220] dark:text-[#F0F5F9] max-w-[230px]"
          >
            {jobs.length === 0 && <option value="">Geen opdrachten beschikbaar</option>}
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.reference_code} · {j.customer_name} ({j.planning_status})
              </option>
            ))}
          </select>

          {workflowMode ? (
            <button type="button" disabled={!selectedJobId || running || workflowAdviceRunning} onClick={() => void startWorkflowAdvice()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#36D9AE] px-3.5 py-1.5 text-xs font-bold text-[#0B1220] transition-colors hover:bg-[#2cc49b] disabled:opacity-50">
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{workflowAdviceRunning ? 'Analyse wordt uitgevoerd…' : 'AI-advies uitvoeren'}</span>
            </button>
          ) : <>
            <label className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 dark:border-slate-700 dark:bg-[#0B1220] dark:text-slate-300">
              <input type="checkbox" checked={simulationMode} onChange={(e) => setSimulationMode(e.target.checked)} className="accent-[#36D9AE]" />
              <span>Simulatiemodus</span>
            </label>
            <button type="button" disabled={!selectedJobId || running} onClick={() => selectedJobId && onRunPlanning(selectedJobId, simulationMode)} className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#36D9AE] px-3.5 py-1.5 text-xs font-bold text-[#0B1220] transition-colors hover:bg-[#2cc49b] disabled:opacity-50">
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{running ? 'Berekenen...' : 'Legacy-planning uitvoeren'}</span>
            </button>
          </>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {runs.length > 0 && (
            <select
              value={activeRun?.id || ''}
              onChange={(e) => onSelectRun(e.target.value)}
              aria-label="Kies eerdere uitvoering"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 max-w-[210px]"
            >
              {runs.map((r) => {
                const j = jobs.find((x) => x.id === r.job_id);
                return (
                  <option key={r.id} value={r.id}>
                    {formatTimeBE(r.started_at)} · {j?.reference_code || r.job_id} ({r.status})
                  </option>
                );
              })}
            </select>
          )}

          {activeRun && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] p-1">
              <button
                type="button"
                onClick={() => {
                  if (replayPlaying) {
                    setReplayPlaying(false);
                  } else {
                    if (replayIndex === null || replayIndex >= activeRun.events.length) {
                      setReplayIndex(1);
                    }
                    setReplayPlaying(true);
                  }
                }}
                title={replayPlaying ? 'Pauzeer replay' : 'Start replay van echte uitvoering'}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-[#0B1220] dark:text-[#F0F5F9] hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {replayPlaying ? (
                  <Pause className="w-3.5 h-3.5 text-[#36D9AE]" />
                ) : (
                  <FastForward className="w-3.5 h-3.5 text-[#36D9AE]" />
                )}
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex(null);
                }}
                title="Toon volledige eindstatus"
                className="p-1 rounded text-slate-500 hover:text-[#0B1220] dark:hover:text-[#F0F5F9]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <select
                value={replaySpeed}
                onChange={(e) => setReplaySpeed(Number(e.target.value))}
                aria-label="Replay snelheid"
                className="bg-transparent text-[11px] font-mono text-slate-600 dark:text-slate-300 px-1 focus:outline-none"
              >
                <option value={0.5}>0.5x</option>
                <option value={1}>1x</option>
                <option value={2}>2x</option>
                <option value={4}>4x</option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Volledig scherm sluiten' : 'Volledig scherm'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] text-slate-600 dark:text-slate-300 hover:text-[#0B1220] dark:hover:text-[#F0F5F9]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {running && (
        <div className="border-b border-amber-300/70 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          Nieuwe planningsrun bezig. De huidige backend levert tussen-events en kandidaatcontroles pas na afloop; zichtbare gegevens horen bij de geselecteerde opgeslagen run.
        </div>
      )}

      {workflowAdviceError && <div role="alert" className="mx-4 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{workflowAdviceError}</div>}

      <section className="mb-3 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111C30]" aria-label="Werkbonworkflow-eventsnapshot">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
          <div><h2 className="text-xs font-bold">Opgeslagen workflow-events</h2><p className="mt-0.5 text-[10px] text-slate-500">Snapshot uit de backend. Tussenstappen verschijnen nadat de synchrone analyse klaar is; dit is geen live stream.</p></div>
          <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] tabular-nums text-slate-600 dark:bg-[#17283E] dark:text-slate-300">{workflowEvents.length} events</span>
        </div>
        {workflowEventsError ? <p role="status" className="px-4 py-3 text-xs text-slate-500">{workflowEventsError}</p> : workflowEvents.length === 0 ? <p className="px-4 py-3 text-xs text-slate-500">Geen opgeslagen workflow-events voor deze werkbon.</p> : <ol className="max-h-48 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
          {workflowEvents.map((event) => <li key={event.id}>
            <button type="button" onClick={() => setExpandedWorkflowEvent((current) => current === event.id ? null : event.id)} aria-expanded={expandedWorkflowEvent === event.id} className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-900/40">
              <span className="min-w-24 text-[10px] font-mono text-slate-400">{formatTimeBE(event.timestamp)}</span>
              <span className="min-w-0 flex-1 truncate text-xs font-semibold">{event.step_id.replaceAll('_', ' ')}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600 dark:bg-[#17283E] dark:text-slate-200">{event.status.replaceAll('_', ' ')}</span>
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${expandedWorkflowEvent === event.id ? 'rotate-180' : ''}`} />
            </button>
            {expandedWorkflowEvent === event.id && <p className="px-4 pb-3 pl-32 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{event.message || 'Geen aanvullende gebeurtenisdetails opgeslagen.'}{event.source_type && <span className="mt-1 block text-[10px] text-slate-400">Bron: {SOURCE_LABELS[event.source_type as keyof typeof SOURCE_LABELS] || event.source_type}</span>}</p>}
          </li>)}
        </ol>}
      </section>

      {(activeRun || running) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-[#0B1220]" aria-label="Samenvatting planningsrun">
          <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">
            Run: <span className={running ? 'text-amber-700 dark:text-amber-300' : activeRun?.status === 'voltooid' ? 'text-emerald-600 dark:text-[#36D9AE]' : activeRun?.status === 'wacht_op_info' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500'}>{running ? 'Planning wordt berekend' : activeRun?.status.replaceAll('_', ' ')}</span>
          </div>
          {!running && activeRun && <>
            <div className="text-slate-600 dark:text-slate-300">Techniekers: <strong>{candidateSummary.total}</strong></div>
            <div className="text-emerald-700 dark:text-emerald-300">Geschikt: <strong>{candidateSummary.eligible}</strong></div>
            <div className="text-rose-700 dark:text-rose-300">Uitgesloten: <strong>{candidateSummary.excluded}</strong></div>
            <div className="text-slate-600 dark:text-slate-300">Voorstellen: <strong>{proposalsVisible.length}</strong></div>
          </>}
          {!running && activeRun?.status === 'wacht_op_info' && (
            <button type="button" onClick={onOpenQuestions} className="ml-auto rounded-md bg-amber-100 px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-200 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-900">
              Bekijk ontbrekende informatie en beantwoord AI-vragen
            </button>
          )}
          {!running && activeRun && activeRunIsWhatsAppTest && <button type="button" onClick={() => activeRunJob && onOpenWhatsApp(activeRunJob.id)} className="ml-auto rounded-md bg-[#0B1220] px-3 py-1.5 font-bold text-white hover:bg-[#17283E] dark:bg-[#36D9AE] dark:text-[#0B1220]">Open WhatsApp-klantvraag</button>}
          {running && <span className="ml-auto inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200"><Sparkles className="h-3.5 w-3.5 animate-pulse" />Actuele kandidaatresultaten verschijnen na afloop.</span>}
        </div>
      )}

      {/* 3 Resizable Panels */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT PANEL: REACT FLOW LIVE WORKFLOW */}
        <div style={{ width: `${leftPct}%` }} className="flex flex-col min-w-[280px] border-r border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 text-xs">
            <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Planner-workflow</span>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">{activeRun ? `${activeRun.workflow_steps.length} stappen` : 'Geen run'}</span>
          </div>

          <div className="flex-1 min-h-0 relative bg-slate-50/50 dark:bg-[#0B1220]">
            {!activeRun && (
              <div className="absolute inset-0 z-10 grid place-items-center p-6 text-center text-xs text-slate-500">
                {running
                  ? 'De planner verwerkt de aanvraag. De backend levert run-events en controles pas na afloop aan.'
                  : 'Start een planning of selecteer een eerdere uitvoering om de echte workflow-events te bekijken.'}
              </div>
            )}
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={NODE_TYPES}
              onNodeClick={(_evt, node) => setSelectedNodeId(node.id)}
              fitView
              fitViewOptions={{ padding: 0.14 }}
              minZoom={0.45}
              maxZoom={1.5}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#36D9AE" className="opacity-25" />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>

          {selectedNode && (
            <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111C30] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{selectedNode.label}</span>
                <span className="font-mono text-[11px] text-slate-500 uppercase">{selectedNode.status}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedNode.detail || 'Nog niet uitgevoerd in deze run.'}
              </p>
              {selectedNode.source_type && (
                <div className="text-[11px] text-slate-400">
                  Bron: {SOURCE_LABELS[selectedNode.source_type]}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Left Splitter */}
        <div
          onMouseDown={() => {
            draggingRef.current = 'left';
          }}
          className="w-1.5 cursor-col-resize bg-transparent hover:bg-[#36D9AE]/40 transition-colors shrink-0"
          title="Sleep om paneelbreedte aan te passen"
        />

        {/* CENTER PANEL: LIVE PLANNING */}
        <div style={{ width: `${centerPct}%` }} className="flex flex-col min-w-[260px] border-r border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-[#0D1627]">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 text-xs">
            <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Live Planning</span>
            <span className="text-[11px] text-slate-500 tabular-nums">{liveCalendarItems.length} afspra(a)k(en)</span>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {activeRun && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  activeRun.status === 'voltooid'
                    ? 'border-emerald-200 dark:border-[#36D9AE]/30 bg-emerald-50/70 dark:bg-[#36D9AE]/10'
                    : activeRun.status === 'wacht_op_info'
                      ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/30'
                      : 'border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30'
                }`}
              >
                <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{activeRun.summary_text}</div>
                {activeRun.status === 'wacht_op_info' && (
                  <button
                    type="button"
                    onClick={onOpenQuestions}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-amber-300 underline"
                  >
                    Beantwoord openstaande AI-vragen
                  </button>
                )}
              </div>
            )}

            {activeRun && selectionKnown && selectedProposal && (
              <section className="rounded-xl border border-[#36D9AE]/50 bg-emerald-50/60 p-3.5 text-xs dark:bg-[#36D9AE]/10" aria-label="Waarom deze planning">
                <h3 className="font-bold text-[#0B1220] dark:text-[#F0F5F9]">Waarom deze planning?</h3>
                <p className="mt-1 font-semibold text-slate-800 dark:text-slate-100">{selectedTeam?.label || selectedCandidate?.technician_name || selectedProposal.technician_ids.map((id) => technicians.find((technician) => technician.id === id)?.name || 'Technieker').join(' + ') || 'Team niet beschikbaar in run'}</p>
                <p className="mt-0.5 text-slate-600 dark:text-slate-300">{formatDateBE(selectedProposal.start_iso)} · {formatTimeBE(selectedProposal.start_iso)}–{formatTimeBE(selectedProposal.end_iso)} · Magazijn {selectedTeam?.warehouse_name || warehouses.find((warehouse) => warehouse.id === selectedProposal.warehouse_id)?.name || 'niet opgegeven'}</p>
                {selectedChecks.length > 0 && <ul className="mt-2 space-y-1 text-slate-700 dark:text-slate-200">{selectedChecks.map((check, index) => <li key={`${check.rule}-${index}`} className="flex gap-1.5"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-300" /><span><strong>{check.rule}:</strong> {check.detail}</span></li>)}</ul>}
                {selectedProposal.assumptions.length > 0 && <p className="mt-2 rounded-md bg-amber-100/80 px-2.5 py-1.5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"><strong>Aannames:</strong> {selectedProposal.assumptions.join(' · ')}</p>}
                <p className="mt-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">{selectedProposal.created_by === 'OptiGrid WhatsApp' ? (selectedProposal.status === 'bevestigd' ? 'WhatsApp-testafspraak; geen echte klantafspraak' : 'Onbevestigd WhatsApp-testvoorstel; houdt geen capaciteit vast') : selectedProposal.is_simulation ? 'Simulatievoorstel' : 'Planningsvoorstel'} · {selectedProposal.status}</p>
                {(() => {
                  const job = jobs.find((item) => item.id === activeRun.job_id);
                  const testOnly = Boolean(job && (job.reference_code.startsWith('SIM-') || job.id.startsWith('fc_scenario_quote_')));
                  return testOnly && job ? <button type="button" onClick={() => onOpenWhatsApp(job.id)} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#0B1220] px-3 py-2 font-semibold text-white hover:bg-[#17283E] dark:bg-[#36D9AE] dark:text-[#0B1220]"><MessageCircle className="h-3.5 w-3.5" />Bekijk klantkeuze in WhatsApp</button> : null;
                })()}
              </section>
            )}

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Techniekerbezetting
              </div>
              {technicians.length === 0 ? (
                <div className="text-xs text-slate-500">Nog geen techniekers toegevoegd in deze werkruimte.</div>
              ) : (
                <div className="space-y-2">
                  {technicians.map((t) => {
                    const assignedCount = liveCalendarItems.filter((a) => a.technician_ids.includes(t.id)).length;
                    const wh = warehouses.find((w) => w.id === t.main_warehouse_id);
                    return (
                      <div key={t.id} className="flex items-center justify-between text-xs">
                        <div className="min-w-0">
                          <span className="font-medium text-[#0B1220] dark:text-[#F0F5F9] truncate block">{t.name}</span>
                          <span className="text-[11px] text-slate-400">{wh?.name || 'Magazijn onbekend'} · {t.daily_capacity_hours ?? 8}u/dag</span>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {assignedCount} gepland
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Planningsvoorstellen & afspraken
              </div>
              {liveCalendarItems.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
                  Klik op “Planning berekenen” om een haalbaar planningsvoorstel op de live kalender te zien verschijnen.
                </div>
              ) : (
                liveCalendarItems.map((appt) => {
                  const techNames = appt.technician_ids
                    .map((id) => technicians.find((t) => t.id === id)?.name || 'Technieker')
                    .join(' + ');
                  const whName = warehouses.find((w) => w.id === appt.warehouse_id)?.name;
                  const isFromActiveRun = proposalsVisible.some((p) => p.id === appt.id);

                  return (
                    <div
                      key={appt.id}
                      className={`rounded-xl border p-3.5 transition-all ${
                        isFromActiveRun
                          ? 'border-[#36D9AE] bg-white dark:bg-[#132238]'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenJobDossier(appt.job_id)}
                          className="text-left font-semibold text-xs text-[#0B1220] dark:text-[#F0F5F9] hover:underline"
                        >
                          {appt.title}
                        </button>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            appt.status === 'bevestigd'
                              ? 'text-emerald-600 dark:text-[#36D9AE]'
                              : appt.status === 'gereserveerd'
                                ? 'text-sky-600 dark:text-sky-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {appt.created_by === 'OptiGrid WhatsApp' ? (appt.status === 'bevestigd' ? 'TESTAFSPRAAK · geen klantafspraak' : 'TESTVOORSTEL · geen capaciteitsblokkering') : appt.is_simulation ? 'Simulatie (voorstel)' : appt.status.charAt(0).toUpperCase() + appt.status.slice(1)}
                        </span>
                      </div>

                      <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        {formatDateBE(appt.start_iso)} · {formatTimeBE(appt.start_iso)}–{formatTimeBE(appt.end_iso)}
                      </div>

                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {techNames || 'Geen technieker'}{whName ? ` · Magazijn ${whName}` : ''}
                      </div>

                      {appt.assumptions.length > 0 && (
                        <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 rounded px-2 py-1">
                          {appt.assumptions.join(' · ')}
                        </div>
                      )}

                      {appt.status === 'voorstel' && !appt.is_simulation && (
                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() => onConfirmAppointment(appt.id)}
                            className="px-2.5 py-1 rounded-md bg-[#17283E] text-[#36D9AE] text-[11px] font-semibold hover:bg-[#1f3552] transition-colors"
                          >
                            Voorstel bevestigen
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Splitter */}
        <div
          onMouseDown={() => {
            draggingRef.current = 'right';
          }}
          className="w-1.5 cursor-col-resize bg-transparent hover:bg-[#36D9AE]/40 transition-colors shrink-0"
          title="Sleep om paneelbreedte aan te passen"
        />

        {/* RIGHT PANEL: CANDIDATE EXPLORER + EVENT STREAM */}
        <div style={{ width: `${rightPct}%` }} className="flex flex-col min-w-[260px] bg-white dark:bg-[#0B1220]">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 text-xs">
            <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Kandidatenverkenner</span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {candidatesVisible && activeRun ? `${activeRun.candidates.length} geëvalueerd` : 'Wachtend'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {!candidatesVisible || !activeRun ? (
              <div className="text-xs text-slate-500 py-6 text-center">
                Kandidaatcontroles en uitsluitingsredenen komen uit een opgeslagen run. De backend levert ze pas na afloop aan.
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {activeRun.candidates.map((cand: CandidateEvaluation) => {
                    const isHighlighted = selectionKnown && cand.selected;
                    const isExpanded = expandedCandidateId === cand.technician_id;
                    return (
                      <div
                        key={cand.technician_id}
                        className={`rounded-xl border p-3 text-xs transition-all ${
                          isHighlighted
                            ? 'border-[#36D9AE] bg-emerald-50/40 dark:bg-[#36D9AE]/10'
                            : cand.eligible
                              ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30]'
                              : 'border-slate-200/70 dark:border-slate-800/70 bg-slate-50/60 dark:bg-[#0E1728] opacity-85'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedCandidateId(isExpanded ? null : cand.technician_id)}
                          className="w-full text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#0B1220] dark:text-[#F0F5F9] truncate">
                              {cand.technician_name}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`text-[11px] font-semibold ${
                                  isHighlighted
                                    ? 'text-emerald-700 dark:text-[#36D9AE]'
                                    : cand.eligible
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {isHighlighted ? 'Geselecteerd' : cand.eligible ? 'Geschikt' : 'Uitgesloten'}
                              </span>
                              {isExpanded ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                            </div>
                          </div>

                          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {cand.warehouse_name} · {cand.experience_years !== null ? `${cand.experience_years}j ervaring` : 'Ervaring onbekend'} ·{' '}
                            {cand.estimated_travel_minutes !== null ? `Reistijd ~${cand.estimated_travel_minutes} min` : 'Reistijd onbekend'}
                          </div>

                          {!cand.eligible && cand.rejection_reasons.length > 0 && (
                            <div className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">
                              Reden: {cand.rejection_reasons[0]}
                            </div>
                          )}
                        </button>

                        {isExpanded && (
                          <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2">
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              <div><strong>Competenties:</strong> {cand.competencies.join(', ') || 'Geen geregistreerd'}</div>
                              <div><strong>Beschikbaarheid:</strong> {cand.availability_label}</div>
                              <div><strong>Installatieduur:</strong> {formatDuration(cand.estimated_duration_minutes)}</div>
                              <div><strong>Reisinfo:</strong> {cand.travel_note}</div>
                              <div><strong>Beperkingen:</strong> {cand.restrictions}</div>
                            </div>
                            <div className="space-y-1 pt-1">
                              <div className="text-[11px] font-semibold text-slate-500 uppercase">Beslissingsinspectie</div>
                              {cand.checks.map((chk, idx) => (
                                <div key={idx} className="flex items-start gap-1.5 text-[11px]">
                                  {chk.passed === true ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                                  ) : chk.passed === false ? (
                                    <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                                  ) : (
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                                  )}
                                  <span className="text-slate-700 dark:text-slate-300">
                                    <strong>{chk.rule}:</strong> {chk.detail}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {teamCombinationsVisible && activeRun.team_combinations.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <Users className="w-3.5 h-3.5" />
                      <span>Teamcombinaties ({activeRun.team_combinations.length})</span>
                    </div>
                    {activeRun.team_combinations.map((tc) => {
                      const isWin = selectionKnown && tc.selected;
                      return (
                        <div
                          key={tc.id}
                          className={`rounded-lg border p-2.5 text-xs ${
                            isWin
                              ? 'border-[#36D9AE] bg-emerald-50/40 dark:bg-[#36D9AE]/10'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#111C30]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9] truncate">{tc.label}</span>
                            <span className="text-[11px] font-mono text-slate-500 shrink-0">
                              {isWin ? 'Gekozen' : tc.feasible ? 'Haalbaar' : 'Onbeschikbaar'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {tc.warehouse_name} · {tc.slot_start_iso ? `${formatDateBE(tc.slot_start_iso)} ${formatTimeBE(tc.slot_start_iso)}` : tc.reasons[0]}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Chronologische gebeurtenissen
              </div>
              {visibleEvents.length === 0 ? (
                <div className="text-xs text-slate-400">Geen gebeurtenissen.</div>
              ) : (
                <div className="space-y-1.5 font-mono text-[11px]">
                  {visibleEvents.map((ev) => (
                    <div key={ev.id} className="rounded bg-slate-50 dark:bg-[#111C30] px-2.5 py-1.5 border border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between text-slate-400">
                        <span>{ev.step_id}</span>
                        <span className="tabular-nums">{ev.timestamp.slice(11, 19)}</span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-200 font-sans mt-0.5">{ev.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">WhatsApp-conversatie · live</div>
              {!whatsAppMessages.length ? <div className="text-xs text-slate-400">Geen opgeslagen WhatsApp-berichten voor deze opdracht.</div> : <div className="space-y-1.5">
                {whatsAppMessages.map((message) => <div key={message.id} className="rounded bg-slate-50 px-2.5 py-1.5 dark:bg-[#111C30]">
                  <div className="flex items-center justify-between text-[10px] text-slate-400"><span>{message.direction === 'uitgaand' ? 'OptiGrid → klant' : `${message.sender} → OptiGrid`}</span><span>{formatTimeBE(message.created_at)}</span></div>
                  <div className="mt-0.5 whitespace-pre-wrap break-words font-sans text-[11px] text-slate-700 dark:text-slate-200">{message.message}</div>
                </div>)}
              </div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
