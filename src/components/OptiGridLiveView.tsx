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
  GitCommitHorizontal,
  Maximize2,
  MessageCircle,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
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
  WorkflowEventRecord,
  WorkflowNodeStatus,
  WorkflowStepState,
} from '../types';
import { CustomerJourneyTimeline } from './CustomerJourneyTimeline';
import { StatusIndicator } from './ui/OptiGridUI';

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
  previewMode?: boolean;
  testMode?: boolean;
  readOnlyMode?: boolean;
}

type NodeCategory = 'Trigger' | 'Kennis' | 'AI' | 'Logica' | 'Optimalisatie' | 'Goedkeuring' | 'Communicatie';

const STEP_CATEGORY: Record<string, NodeCategory> = {
  opdracht_ontvangen: 'Trigger',
  kennisbank_raadplegen: 'Kennis',
  toestellen_herkennen: 'AI',
  fotos_analyseren: 'AI',
  technische_vereisten_bepalen: 'Logica',
  ontbrekende_informatie_opvragen: 'Goedkeuring',
  techniekers_zoeken: 'Logica',
  beschikbaarheid_controleren: 'Logica',
  teams_samenstellen: 'Logica',
  reistijden_bepalen: 'Logica',
  planning_optimaliseren: 'Optimalisatie',
  resultaat_valideren: 'Goedkeuring',
  planning_opslaan: 'Communicatie',
};

const CATEGORY_ACCENTS: Record<NodeCategory, { badge: string; accent: string }> = {
  Trigger: { badge: 'text-[#54E1B5] bg-[#54E1B5]/12', accent: '#54E1B5' },
  Kennis: { badge: 'text-[#36C9F5] bg-[#36C9F5]/12', accent: '#36C9F5' },
  AI: { badge: 'text-[#8275FF] bg-[#8275FF]/15', accent: '#8275FF' },
  Logica: { badge: 'text-[#568EFF] bg-[#568EFF]/15', accent: '#568EFF' },
  Optimalisatie: { badge: 'text-[#54E1B5] bg-[#54E1B5]/12', accent: '#54E1B5' },
  Goedkeuring: { badge: 'text-[#F5B942] bg-[#F5B942]/15', accent: '#F5B942' },
  Communicatie: { badge: 'text-[#EF72BD] bg-[#EF72BD]/15', accent: '#EF72BD' },
};

const NODE_POSITIONS: { id: string; x: number; y: number }[] = [
  { id: 'opdracht_ontvangen', x: 24, y: 20 },
  { id: 'kennisbank_raadplegen', x: 290, y: 20 },
  { id: 'toestellen_herkennen', x: 290, y: 128 },
  { id: 'fotos_analyseren', x: 24, y: 128 },
  { id: 'technische_vereisten_bepalen', x: 24, y: 236 },
  { id: 'ontbrekende_informatie_opvragen', x: 290, y: 236 },
  { id: 'techniekers_zoeken', x: 290, y: 344 },
  { id: 'beschikbaarheid_controleren', x: 24, y: 344 },
  { id: 'teams_samenstellen', x: 24, y: 452 },
  { id: 'reistijden_bepalen', x: 290, y: 452 },
  { id: 'planning_optimaliseren', x: 290, y: 560 },
  { id: 'resultaat_valideren', x: 24, y: 560 },
  { id: 'planning_opslaan', x: 156, y: 668 },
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
  if (status === 'voltooid') return <CheckCircle2 className="w-3.5 h-3.5 text-[#54E1B5] shrink-0" />;
  if (status === 'actief') return <Sparkles className="w-3.5 h-3.5 text-[#8275FF] shrink-0 animate-pulse" />;
  if (status === 'geblokkeerd') return <AlertTriangle className="w-3.5 h-3.5 text-[#F5B942] shrink-0" />;
  if (status === 'mislukt') return <XCircle className="w-3.5 h-3.5 text-[#F46B6B] shrink-0" />;
  return <Clock className="w-3.5 h-3.5 text-[#758096] shrink-0" />;
};

const getNodeCardStyle = (status: WorkflowNodeStatus) => {
  switch (status) {
    case 'actief':
      return 'border-[#8275FF] bg-[#151927] text-[#F3F5FF] shadow-[0_0_26px_rgba(130,117,255,0.42)]';
    case 'voltooid':
      return 'border-[#54E1B5]/60 bg-[#0E111C]/95 text-[#F3F5FF] shadow-[0_0_16px_rgba(84,225,181,0.16)]';
    case 'geblokkeerd':
      return 'border-[#F5B942]/70 bg-[#1C1810] text-[#FEF3C7]';
    case 'mislukt':
      return 'border-[#F46B6B]/70 bg-[#1E1014] text-[#FECDD3]';
    default:
      return 'border-white/10 bg-[#0E111C]/85 text-[#758096]';
  }
};

const WorkflowStepNode: React.FC<NodeProps<Node<WorkflowNodeData>>> = ({ data }) => {
  const { step, index, selected } = data;
  const cat = STEP_CATEGORY[step.id] || 'Logica';
  const catStyle = CATEGORY_ACCENTS[cat];
  return (
    <div
      className={`w-[232px] rounded-2xl border px-3.5 py-2.5 text-left transition-all cursor-pointer backdrop-blur-md ${getNodeCardStyle(
        step.status,
      )} ${selected ? 'ring-2 ring-[#54E1B5] ring-offset-2 ring-offset-[#080B14]' : ''}`}
      style={{ borderTop: `2px solid ${catStyle.accent}` }}
    >
      <Handle type="target" position={Position.Top} className="!w-2 !h-2 !bg-[#54E1B5] !border-0 opacity-75" />
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono text-[#758096] tabular-nums">
            #{String(index + 1).padStart(2, '0')}
          </span>
          <span className={`text-[9px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded ${catStyle.badge}`}>
            {cat}
          </span>
        </div>
        {renderStatusIcon(step.status)}
      </div>
      <div className="mt-1.5 text-xs font-semibold truncate">{step.label}</div>
      {step.detail && <div className="mt-0.5 text-[10px] opacity-75 truncate">{step.detail}</div>}
      <Handle type="source" position={Position.Bottom} className="!w-2 !h-2 !bg-[#54E1B5] !border-0 opacity-75" />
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
  previewMode = false,
  testMode = false,
  readOnlyMode = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [simulationMode, setSimulationMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [leftPct, setLeftPct] = useState(41);
  const [rightPct, setRightPct] = useState(31);
  const draggingRef = useRef<'left' | 'right' | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [expandedCandidateId, setExpandedCandidateId] = useState<string | null>(null);

  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<number>(1);
  const [whatsAppMessages, setWhatsAppMessages] = useState<WhatsAppMessage[]>([]);
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowEventRecord[]>([]);
  const [workflowEventsError, setWorkflowEventsError] = useState('');
  const [expandedWorkflowEvent, setExpandedWorkflowEvent] = useState<string | null>(null);
  const [workflowAdviceRunning, setWorkflowAdviceRunning] = useState(false);
  const [workflowAdviceError, setWorkflowAdviceError] = useState('');
  const [aiProviderStatus, setAIProviderStatus] = useState<any>(null);
  const [rightTab, setRightTab] = useState<'kandidaten' | 'events' | 'whatsapp' | 'klantreis'>('kandidaten');

  useEffect(() => {
    if (initialJobId) setSelectedJobId(initialJobId);
  }, [initialJobId]);

  useEffect(() => {
    if (previewMode) return;
    let active = true;
    const refresh = () =>
      api
        .getAdaptersStatus(companyId)
        .then((status) => {
          if (active) setAIProviderStatus(status.ai_provider || null);
        })
        .catch(() => {
          if (active) setAIProviderStatus(null);
        });
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [companyId, previewMode]);

  useEffect(() => {
    if (previewMode || !companyId || !selectedJobId) {
      setWhatsAppMessages([]);
      return;
    }
    let active = true;
    const loadMessages = () =>
      api
        .getWhatsAppMessages(companyId, selectedJobId)
        .then((items) => {
          if (active) setWhatsAppMessages(items);
        })
        .catch(() => {
          if (active) setWhatsAppMessages([]);
        });
    void loadMessages();
    const timer = window.setInterval(loadMessages, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [companyId, previewMode, selectedJobId]);

  const jobRuns = useMemo(() => runs.filter((run) => run.job_id === selectedJobId), [runs, selectedJobId]);
  const activeRun = useMemo(() => {
    if (activeRunId) return jobRuns.find((run) => run.id === activeRunId) || jobRuns[0] || null;
    return jobRuns[0] || null;
  }, [jobRuns, activeRunId]);

  useEffect(() => {
    if (previewMode || !companyId || !selectedJobId) {
      setWorkflowEvents([]);
      return;
    }
    let active = true;
    const runId = activeRun?.job_id === selectedJobId ? activeRun.id : undefined;
    api
      .getWorkflowJobEvents(selectedJobId, companyId, runId)
      .then((payload) => {
        if (active) {
          setWorkflowEvents(Array.isArray(payload.events) ? payload.events : []);
          setWorkflowEventsError('');
        }
      })
      .catch((error) => {
        if (active) {
          setWorkflowEvents([]);
          setWorkflowEventsError(error instanceof Error ? error.message : 'Gebeurtenissen niet beschikbaar.');
        }
      });
    return () => {
      active = false;
    };
  }, [companyId, previewMode, selectedJobId, activeRun?.id, activeRun?.job_id]);

  useEffect(() => {
    if (!selectedJobId && jobs.length > 0) {
      const target =
        jobs.find((j) => ['ongepland', 'wacht_op_info', 'uitzondering'].includes(j.planning_status)) || jobs[0];
      setSelectedJobId(target.id);
    }
  }, [jobs, selectedJobId]);

  const startWorkflowAdvice = async () => {
    if (previewMode || readOnlyMode || !selectedJobId || workflowAdviceRunning) return;
    setWorkflowAdviceRunning(true);
    setWorkflowAdviceError('');
    try {
      const payload = await api.startJobPlanningAdvice(selectedJobId, companyId);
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
    }, Math.max(140, Math.round(750 / replaySpeed)));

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
        const pos = NODE_POSITIONS.find((candidate) => candidate.id === step.id) || {
          x: 24 + (idx % 2) * 266,
          y: 20 + Math.floor(idx / 2) * 108,
        };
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
    [displayedSteps, selectedNodeId],
  );

  const flowEdges: Edge[] = useMemo(() => {
    const edges: Edge[] = [];
    for (const [fromId, toId] of EDGES) {
      if (!displayedSteps.some((step) => step.id === fromId) || !displayedSteps.some((step) => step.id === toId)) {
        continue;
      }
      const s1 = displayedSteps.find((s) => s.id === fromId)?.status || 'wachtend';
      const s2 = displayedSteps.find((s) => s.id === toId)?.status || 'wachtend';
      const isActiveEdge = s1 === 'voltooid' && (s2 === 'actief' || s2 === 'voltooid');
      const isBlocked = s2 === 'geblokkeerd';
      const isFailed = s2 === 'mislukt';

      const stroke = isFailed
        ? '#F46B6B'
        : isBlocked
          ? '#F5B942'
          : isActiveEdge
            ? '#54E1B5'
            : '#475569';

      edges.push({
        id: `${fromId}->${toId}`,
        source: fromId,
        target: toId,
        type: 'smoothstep',
        animated: s2 === 'actief' || (replayPlaying && isActiveEdge) || (running && s1 === 'actief'),
        style: {
          stroke,
          strokeWidth: isActiveEdge || isBlocked || isFailed ? 2.4 : 1.5,
          opacity: isActiveEdge || isBlocked || isFailed ? 0.95 : 0.35,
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

  const selectedProposal =
    proposalsVisible.find(
      (proposal) => proposal.technician_ids.length > 0 || proposal.status === 'gereserveerd' || proposal.status === 'bevestigd',
    ) ||
    proposalsVisible[0] ||
    null;
  const activeRunJob = activeRun ? jobs.find((job) => job.id === activeRun.job_id) : undefined;
  const activeRunIsWhatsAppTest = Boolean(
    activeRunJob && (activeRunJob.reference_code.startsWith('SIM-') || activeRunJob.id.startsWith('fc_scenario_quote_')),
  );
  const selectedTeam = activeRun?.team_combinations.find((team) => team.selected) || null;
  const selectedCandidate = activeRun?.candidates.find((candidate) => candidate.selected && candidate.eligible) || null;
  const selectedChecks = selectedCandidate?.checks.filter((check) => check.passed === true).slice(0, 3) || [];

  const selectedNode = displayedSteps.find((s) => s.id === selectedNodeId) || null;
  const centerPct = 100 - leftPct - rightPct;

  const liveCalendarItems = useMemo(() => {
    if (testMode) return proposalsVisible;
    const map = new Map<string, Appointment>();
    for (const a of appointments) map.set(a.id, a);
    for (const p of proposalsVisible) map.set(p.id, p);
    return Array.from(map.values()).sort((a, b) => a.start_iso.localeCompare(b.start_iso));
  }, [appointments, proposalsVisible, testMode]);

  return (
    <div
      ref={containerRef}
      className={`flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080B14] overflow-hidden ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none' : 'h-[calc(100vh-7rem)] min-h-[680px]'
      }`}
    >
      {/* Top Neon Mission Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-[#0E111C]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF] mr-1 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#54E1B5]" />
            {testMode ? 'OptiGrid Test Lab · alleen-lezen' : 'OptiGrid Live'}
          </div>
          <div
            title="Providerstatus is serverconfiguratie; runs en workflow-events zijn persistent en worden gepolld."
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] px-2.5 py-1 text-[10px] font-mono text-slate-500 dark:text-[#A7B0C5]"
          >
            AI: {aiProviderStatus?.provider || 'openai'} · {aiProviderStatus?.health || 'gereed'}
          </div>

          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            disabled={workflowMode && !testMode}
            aria-label="Selecteer opdracht voor planning"
            className="rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-[#F3F5FF] max-w-[230px]"
          >
            {jobs.length === 0 && <option value="">Geen opdrachten beschikbaar</option>}
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.reference_code} · {j.customer_name} ({j.planning_status})
              </option>
            ))}
          </select>

          {workflowMode ? (
            <button
              type="button"
              disabled={!selectedJobId || running || workflowAdviceRunning || previewMode || readOnlyMode}
              onClick={() => void startWorkflowAdvice()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] px-3.5 py-1.5 text-xs font-bold text-[#080B14] hover:opacity-95 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{workflowAdviceRunning ? 'Analyse loopt...' : 'AI-advies uitvoeren'}</span>
            </button>
          ) : (
            <>
              <label className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] px-2.5 py-1.5 text-xs text-slate-600 dark:text-[#A7B0C5]">
                <input
                  type="checkbox"
                  checked={simulationMode}
                  onChange={(e) => setSimulationMode(e.target.checked)}
                  className="accent-[#54E1B5]"
                />
                <span>Simulatie</span>
              </label>
              <button
                type="button"
                disabled={!selectedJobId || running || previewMode || readOnlyMode}
                onClick={() => selectedJobId && onRunPlanning(selectedJobId, simulationMode)}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] px-3.5 py-1.5 text-xs font-bold text-[#080B14] hover:opacity-95 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{running ? 'Berekenen...' : 'Start AI Planner'}</span>
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {jobRuns.length > 0 && (
            <select
              value={activeRun?.id || ''}
              onChange={(e) => onSelectRun(e.target.value)}
              aria-label="Kies eerdere uitvoering"
              className="rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#F3F5FF] max-w-[210px]"
            >
              {jobRuns.map((r) => {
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
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] p-1">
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
                title={replayPlaying ? 'Pauzeer replay' : 'Start replay'}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-900 dark:text-[#F3F5FF] hover:bg-slate-100 dark:hover:bg-white/6"
              >
                {replayPlaying ? (
                  <Pause className="w-3.5 h-3.5 text-[#54E1B5]" />
                ) : (
                  <FastForward className="w-3.5 h-3.5 text-[#54E1B5]" />
                )}
                <span>{replayPlaying ? 'Pauze' : 'Replay'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex((prev) => {
                    const total = activeRun.events.length;
                    if (prev === null) return 1;
                    return Math.min(total, prev + 1);
                  });
                }}
                title="Volgende stap"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex(null);
                }}
                title="Direct / toon volledige eindstatus"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <select
                value={replaySpeed}
                onChange={(e) => setReplaySpeed(Number(e.target.value))}
                aria-label="Replay snelheid"
                className="bg-transparent text-[11px] font-mono text-slate-600 dark:text-[#A7B0C5] px-1 focus:outline-none"
              >
                <option value={0.5}>0.5×</option>
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={4}>4×</option>
                <option value={5}>5×</option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Volledig scherm sluiten' : 'Volledig scherm'}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] text-slate-600 dark:text-[#A7B0C5]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {running && (
        <div className="border-b border-amber-300/70 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-[#F5B942]/30 dark:bg-[#F5B942]/10 dark:text-[#FEF3C7]">
          Nieuwe planningsrun bezig. De backend levert tussen-events en kandidaatcontroles na afloop van de berekening.
        </div>
      )}

      {workflowAdviceError && (
        <div
          role="alert"
          className="mx-4 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-[#F46B6B]/30 dark:bg-[#F46B6B]/10 dark:text-[#F3F5FF]"
        >
          {workflowAdviceError}
        </div>
      )}

      {/* Run Summary Strip */}
      {(activeRun || running) && (
        <div
          className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E111C] px-4 py-2.5 text-xs"
          aria-label="Samenvatting planningsrun"
        >
          <StatusIndicator
            label={running ? 'Berekening actief' : `Run: ${activeRun?.status.replaceAll('_', ' ')}`}
            tone={
              running
                ? 'violet'
                : activeRun?.status === 'voltooid'
                  ? 'mint'
                  : activeRun?.status === 'wacht_op_info'
                    ? 'amber'
                    : 'danger'
            }
            pulse={running}
            compact
          />
          {!running && activeRun && (
            <>
              <div className="text-slate-600 dark:text-[#A7B0C5]">
                Techniekers: <strong className="font-mono text-slate-900 dark:text-[#F3F5FF]">{candidateSummary.total}</strong>
              </div>
              <div className="text-[#0EA57A] dark:text-[#54E1B5]">
                Geschikt: <strong className="font-mono">{candidateSummary.eligible}</strong>
              </div>
              <div className="text-rose-600 dark:text-[#F46B6B]">
                Uitgesloten: <strong className="font-mono">{candidateSummary.excluded}</strong>
              </div>
              <div className="text-slate-600 dark:text-[#A7B0C5]">
                Voorstellen: <strong className="font-mono text-slate-900 dark:text-[#F3F5FF]">{proposalsVisible.length}</strong>
              </div>
            </>
          )}
          {!readOnlyMode && !running && activeRun?.status === 'wacht_op_info' && (
            <button
              type="button"
              onClick={onOpenQuestions}
              className="ml-auto rounded-lg bg-amber-100 dark:bg-[#F5B942]/18 px-3 py-1.5 font-bold text-amber-900 dark:text-[#F5B942]"
            >
              Beantwoord openstaande AI-vragen
            </button>
          )}
          {!readOnlyMode && !running && activeRun && activeRunIsWhatsAppTest && (
            <button
              type="button"
              onClick={() => activeRunJob && onOpenWhatsApp(activeRunJob.id)}
              className="ml-auto rounded-lg bg-[#0EA57A] dark:bg-[#54E1B5] px-3 py-1.5 font-bold text-[#080B14]"
            >
              Open WhatsApp-klantvraag
            </button>
          )}
        </div>
      )}

      {/* 3 Resizable Neon Panels */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT PANEL: NEON REACT FLOW CANVAS */}
        <div
          style={{ width: `${leftPct}%` }}
          className="flex flex-col min-w-[290px] border-r border-slate-200 dark:border-white/10 bg-[#080B14] text-[#F3F5FF]"
        >
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 text-xs bg-[#0E111C]">
            <span className="font-semibold">Neon Workflow Canvas</span>
            <span className="text-[11px] font-mono text-[#758096] tabular-nums">
              {activeRun ? `${activeRun.workflow_steps.length} stappen` : 'Geen run'}
            </span>
          </div>

          <div className="flex-1 min-h-0 relative optigrid-neon-canvas">
            {!activeRun && (
              <div className="absolute inset-0 z-10 grid place-items-center p-6 text-center text-xs text-[#A7B0C5]">
                {running
                  ? 'De planner verwerkt de aanvraag...'
                  : 'Start een planning of selecteer een eerdere uitvoering om de workflowstappen te inspecteren.'}
              </div>
            )}
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={NODE_TYPES}
              onNodeClick={(_evt, node) => setSelectedNodeId(node.id)}
              fitView
              fitViewOptions={{ padding: 0.14 }}
              minZoom={0.42}
              maxZoom={1.5}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#54E1B5" className="opacity-20" />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>

          {selectedNode && (
            <div className="border-t border-white/10 bg-[#0E111C] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F3F5FF]">{selectedNode.label}</span>
                <span className="font-mono text-[10px] text-[#54E1B5] uppercase">{selectedNode.status}</span>
              </div>
              <p className="text-[#A7B0C5] leading-relaxed">
                {selectedNode.detail || 'Nog niet uitgevoerd in deze run.'}
              </p>
              {selectedNode.source_type && (
                <div className="text-[10px] font-mono text-[#758096]">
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
          className="w-1.5 cursor-col-resize bg-transparent hover:bg-[#54E1B5]/40 transition-colors shrink-0"
          title="Sleep om paneelbreedte aan te passen"
        />

        {/* CENTER PANEL: LIVE PLANNING & EXPLANATION */}
        <div
          style={{ width: `${centerPct}%` }}
          className="flex flex-col min-w-[260px] border-r border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-[#0E111C]/70"
        >
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-white/10 text-xs">
            <span className="font-semibold text-slate-900 dark:text-[#F3F5FF]">Live Planning</span>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {liveCalendarItems.length} afspra(a)k(en)
            </span>
          </div>

          <div className="flex-1 overflow-y-auto og-scrollbar p-3.5 space-y-3">
            {activeRun && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  activeRun.status === 'voltooid'
                    ? 'border-[#0EA57A]/35 dark:border-[#54E1B5]/35 bg-emerald-50/70 dark:bg-[#54E1B5]/10'
                    : activeRun.status === 'wacht_op_info'
                      ? 'border-amber-300 dark:border-[#F5B942]/35 bg-amber-50/70 dark:bg-[#F5B942]/10'
                      : 'border-rose-300 dark:border-[#F46B6B]/35 bg-rose-50/70 dark:bg-[#F46B6B]/10'
                }`}
              >
                <div className="font-semibold text-slate-900 dark:text-[#F3F5FF]">{activeRun.summary_text}</div>
                {!readOnlyMode && activeRun.status === 'wacht_op_info' && (
                  <button
                    type="button"
                    onClick={onOpenQuestions}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-[#F5B942] underline"
                  >
                    Beantwoord openstaande AI-vragen
                  </button>
                )}
              </div>
            )}

            {activeRun && selectionKnown && selectedProposal && (
              <section
                className="rounded-2xl border border-[#0EA57A]/40 dark:border-[#54E1B5]/40 bg-emerald-50/60 dark:bg-[#151927] p-3.5 text-xs space-y-2"
                aria-label="Waarom deze planning"
              >
                <h3 className="font-display font-bold text-slate-900 dark:text-[#F3F5FF]">Waarom deze planning?</h3>
                <p className="font-semibold text-slate-800 dark:text-[#54E1B5]">
                  {selectedTeam?.label ||
                    selectedCandidate?.technician_name ||
                    selectedProposal.technician_ids
                      .map((id) => technicians.find((technician) => technician.id === id)?.name || 'Technieker')
                      .join(' + ') ||
                    'Team niet beschikbaar in run'}
                </p>
                <p className="font-mono text-[11px] text-slate-600 dark:text-[#A7B0C5]">
                  {formatDateBE(selectedProposal.start_iso)} · {formatTimeBE(selectedProposal.start_iso)}–
                  {formatTimeBE(selectedProposal.end_iso)} ·{' '}
                  {selectedTeam?.warehouse_name ||
                    warehouses.find((warehouse) => warehouse.id === selectedProposal.warehouse_id)?.name ||
                    'Magazijn niet opgegeven'}
                </p>
                {selectedChecks.length > 0 && (
                  <ul className="space-y-1 text-slate-700 dark:text-[#A7B0C5]">
                    {selectedChecks.map((check, index) => (
                      <li key={`${check.rule}-${index}`} className="flex gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0EA57A] dark:text-[#54E1B5]" />
                        <span>
                          <strong className="text-slate-900 dark:text-[#F3F5FF]">{check.rule}:</strong> {check.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {selectedProposal.assumptions.length > 0 && (
                  <p className="rounded-lg bg-amber-100/80 dark:bg-[#F5B942]/12 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-[#F5B942]">
                    <strong>Aannames:</strong> {selectedProposal.assumptions.join(' · ')}
                  </p>
                )}
                {!readOnlyMode && (() => {
                  const job = jobs.find((item) => item.id === activeRun.job_id);
                  const testOnly = Boolean(
                    job && (job.reference_code.startsWith('SIM-') || job.id.startsWith('fc_scenario_quote_')),
                  );
                  return testOnly && job ? (
                    <button
                      type="button"
                      onClick={() => onOpenWhatsApp(job.id)}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0EA57A] dark:bg-[#54E1B5] px-3 py-1.5 font-bold text-[#080B14]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Bekijk klantkeuze in WhatsApp
                    </button>
                  ) : null;
                })()}
              </section>
            )}

            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#758096]">
                Planningsvoorstellen &amp; afspraken
              </div>
              {liveCalendarItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/12 p-6 text-center text-xs text-slate-500 dark:text-[#A7B0C5]">
                  Start de AI Planner om een haalbaar voorstel te berekenen.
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
                          ? 'border-[#54E1B5] bg-white dark:bg-[#151927]'
                          : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927]/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenJobDossier(appt.job_id)}
                          className="text-left font-semibold text-xs text-slate-900 dark:text-[#F3F5FF] hover:underline"
                        >
                          {appt.title}
                        </button>
                        <span
                          className={`text-[10px] font-mono font-semibold shrink-0 ${
                            appt.status === 'bevestigd'
                              ? 'text-[#0EA57A] dark:text-[#54E1B5]'
                              : appt.status === 'gereserveerd'
                                ? 'text-[#0284C7] dark:text-[#36C9F5]'
                                : 'text-[#D97706] dark:text-[#F5B942]'
                          }`}
                        >
                          {appt.is_simulation ? 'Simulatie' : appt.status}
                        </span>
                      </div>

                      <div className="mt-1.5 text-xs text-slate-600 dark:text-[#A7B0C5] font-mono tabular-nums">
                        {formatDateBE(appt.start_iso)} · {formatTimeBE(appt.start_iso)}–{formatTimeBE(appt.end_iso)}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-[#758096]">
                        {techNames || 'Geen technieker'}
                        {whName ? ` · ${whName}` : ''}
                      </div>

                      {appt.status === 'voorstel' && !appt.is_simulation && !previewMode && !readOnlyMode && (
                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() => onConfirmAppointment(appt.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#0EA57A] dark:bg-[#54E1B5] text-[#080B14] text-[11px] font-bold"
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
          className="w-1.5 cursor-col-resize bg-transparent hover:bg-[#54E1B5]/40 transition-colors shrink-0"
          title="Sleep om paneelbreedte aan te passen"
        />

        {/* RIGHT PANEL: TABBED INSPECTOR */}
        <div style={{ width: `${rightPct}%` }} className="flex flex-col min-w-[270px] bg-white dark:bg-[#0E111C]">
          <div className="flex items-center gap-1 px-2.5 py-2 border-b border-slate-200 dark:border-white/10 overflow-x-auto">
            {([
              ['kandidaten', 'Kandidaten'],
              ['events', `Events (${workflowEvents.length})`],
              ['whatsapp', `WhatsApp (${whatsAppMessages.length})`],
              ['klantreis', 'Klantreis'],
            ] as [typeof rightTab, string][]).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRightTab(id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                  rightTab === id
                    ? 'bg-[#0EA57A]/15 dark:bg-[#54E1B5]/15 text-[#0B7A5A] dark:text-[#54E1B5]'
                    : 'text-slate-500 dark:text-[#A7B0C5] hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto og-scrollbar p-3.5 space-y-4">
            {rightTab === 'kandidaten' && (
              <>
                {!candidatesVisible || !activeRun ? (
                  <div className="text-xs text-slate-500 dark:text-[#A7B0C5] py-8 text-center">
                    Kandidaatcontroles verschijnen zodra een opgeslagen planningsrun geselecteerd is.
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
                                ? 'border-[#54E1B5] bg-[#54E1B5]/8'
                                : cand.eligible
                                  ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927]'
                                  : 'border-slate-200/70 dark:border-white/6 bg-slate-50/70 dark:bg-[#080B14] opacity-80'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setExpandedCandidateId(isExpanded ? null : cand.technician_id)}
                              className="w-full text-left"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-slate-900 dark:text-[#F3F5FF] truncate">
                                  {cand.technician_name}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      isHighlighted
                                        ? 'text-[#0EA57A] dark:text-[#54E1B5]'
                                        : cand.eligible
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : 'text-rose-600 dark:text-[#F46B6B]'
                                    }`}
                                  >
                                    {isHighlighted ? 'Geselecteerd' : cand.eligible ? 'Geschikt' : 'Uitgesloten'}
                                  </span>
                                  {isExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                </div>
                              </div>
                              <div className="mt-1 text-[11px] text-slate-500 dark:text-[#A7B0C5]">
                                {cand.warehouse_name} ·{' '}
                                {cand.experience_years !== null ? `${cand.experience_years}j ervaring` : 'Ervaring ?'} ·{' '}
                                {cand.estimated_travel_minutes !== null ? `~${cand.estimated_travel_minutes} min` : 'Reistijd ?'}
                              </div>
                              {!cand.eligible && cand.rejection_reasons.length > 0 && (
                                <div className="mt-1.5 text-[11px] text-rose-600 dark:text-[#F46B6B]">
                                  Reden: {cand.rejection_reasons[0]}
                                </div>
                              )}
                            </button>

                            {isExpanded && (
                              <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-white/10 space-y-2">
                                <div className="text-[11px] text-slate-600 dark:text-[#A7B0C5] space-y-0.5">
                                  <div>
                                    <strong>Competenties:</strong> {cand.competencies.join(', ') || 'Geen'}
                                  </div>
                                  <div>
                                    <strong>Duur:</strong> {formatDuration(cand.estimated_duration_minutes)}
                                  </div>
                                  <div>
                                    <strong>Reisinfo:</strong> {cand.travel_note}
                                  </div>
                                </div>
                                <div className="space-y-1 pt-1">
                                  {cand.checks.map((chk, idx) => (
                                    <div key={idx} className="flex items-start gap-1.5 text-[11px]">
                                      {chk.passed === true ? (
                                        <CheckCircle2 className="w-3.5 h-3.5 text-[#54E1B5] shrink-0 mt-0.5" />
                                      ) : chk.passed === false ? (
                                        <XCircle className="w-3.5 h-3.5 text-[#F46B6B] shrink-0 mt-0.5" />
                                      ) : (
                                        <AlertTriangle className="w-3.5 h-3.5 text-[#F5B942] shrink-0 mt-0.5" />
                                      )}
                                      <span className="text-slate-700 dark:text-[#A7B0C5]">
                                        <strong className="text-slate-900 dark:text-[#F3F5FF]">{chk.rule}:</strong> {chk.detail}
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
                      <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#758096]">
                          <Users className="w-3.5 h-3.5" />
                          <span>Teamcombinaties ({activeRun.team_combinations.length})</span>
                        </div>
                        {activeRun.team_combinations.map((tc) => {
                          const isWin = selectionKnown && tc.selected;
                          return (
                            <div
                              key={tc.id}
                              className={`rounded-xl border p-2.5 text-xs ${
                                isWin
                                  ? 'border-[#54E1B5] bg-[#54E1B5]/10'
                                  : 'border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-[#151927]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900 dark:text-[#F3F5FF] truncate">
                                  {tc.label}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 shrink-0">
                                  {isWin ? 'Gekozen' : tc.feasible ? 'Haalbaar' : 'Onbeschikbaar'}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5] mt-0.5">
                                {tc.warehouse_name} ·{' '}
                                {tc.slot_start_iso
                                  ? `${formatDateBE(tc.slot_start_iso)} ${formatTimeBE(tc.slot_start_iso)}`
                                  : tc.reasons[0]}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {rightTab === 'events' && (
              <div className="space-y-3">
                <p className="text-[11px] text-slate-500 dark:text-[#A7B0C5]">
                  Opgeslagen backend-gebeurtenissen voor geselecteerde werkbon &amp; run (gesynchroniseerd per snapshot, geen verzonnen stappen).
                </p>
                {workflowEventsError && <p className="text-xs text-rose-500">{workflowEventsError}</p>}
                {workflowEvents.length === 0 && visibleEvents.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">Nog geen opgeslagen events.</p>
                ) : (
                  <div className="space-y-2">
                    {[...workflowEvents, ...visibleEvents.map((ev) => ({ ...ev, evidence: undefined }))].map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#151927] p-2.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedWorkflowEvent((cur) => (cur === ev.id ? null : ev.id))}
                          className="w-full flex items-center justify-between gap-2 text-left"
                        >
                          <span className="font-mono text-[11px] font-semibold text-[#0EA57A] dark:text-[#54E1B5] truncate">
                            {ev.step_id.replaceAll('_', ' ')}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            {formatTimeBE(ev.timestamp)}
                          </span>
                        </button>
                        <p className="text-[11px] text-slate-600 dark:text-[#A7B0C5] mt-1">{ev.message}</p>
                        {expandedWorkflowEvent === ev.id && ev.source_type && (
                          <div className="text-[10px] text-slate-400 mt-1">
                            Bron: {SOURCE_LABELS[ev.source_type as keyof typeof SOURCE_LABELS] || ev.source_type}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {rightTab === 'whatsapp' && (
              <div className="space-y-2">
                {!whatsAppMessages.length ? (
                  <div className="text-xs text-slate-400 py-8 text-center">
                    Geen opgeslagen WhatsApp-berichten voor deze opdracht.
                  </div>
                ) : (
                  whatsAppMessages.map((message) => (
                    <div
                      key={message.id}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>{message.direction === 'uitgaand' ? 'OptiGrid → klant' : `${message.sender} → OptiGrid`}</span>
                        <span>{formatTimeBE(message.created_at)}</span>
                      </div>
                      <div className="mt-1 whitespace-pre-wrap break-words text-slate-700 dark:text-[#F3F5FF]">
                        {message.message}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {rightTab === 'klantreis' && selectedJobId && (
              <CustomerJourneyTimeline
                companyId={companyId}
                jobId={selectedJobId}
                job={jobs.find((j) => j.id === selectedJobId) || null}
                appointments={testMode ? proposalsVisible : appointments}
                runs={testMode ? (activeRun ? [activeRun] : []) : runs}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
