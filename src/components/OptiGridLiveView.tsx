import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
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
  SkipBack,
  SkipForward,
  StepBack,
  Sparkles,
  Timer,
  Users,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, type WhatsAppMessage } from '../lib/api';
import { formatDateBE, formatDuration, formatTimeBE, SOURCE_LABELS } from '../lib/format';
import { filterPlannerQueue } from '../lib/planner-queue';
import type {
  AIQuestion,
  Appointment,
  CandidateEvaluation,
  Job,
  PlanningException,
  PlanningRun,
  Technician,
  Warehouse,
  WorkflowEventRecord,
  WorkflowNodeStatus,
  WorkflowStepState,
} from '../types';
import { CustomerJourneyTimeline } from './CustomerJourneyTimeline';
import { PlannerOrderQueue } from './PlannerOrderQueue';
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
  onRunPlanning: (
    jobId: string,
    simulationMode: boolean,
    onStepProgress?: (step: WorkflowStepState) => void,
  ) => Promise<void>;
  onWorkflowAdviceComplete: (jobId: string, runId?: string) => Promise<void>;
  onConfirmAppointment: (appointmentId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenJobDossier: (jobId: string) => void;
  onSelectJob?: (jobId: string) => void;
  onOpenWhatsApp: (jobId: string) => void;
  running: boolean;
  previewMode?: boolean;
  testMode?: boolean;
  readOnlyMode?: boolean;
  displayMode?: 'single' | 'planner' | 'queue' | 'week';
}

type NodeCategory = 'Trigger' | 'Kennis' | 'AI' | 'Logica' | 'Optimalisatie' | 'Goedkeuring' | 'Communicatie';

const WORKFLOW_STEP_TEMPLATE: Pick<WorkflowStepState, 'id' | 'label'>[] = [
  { id: 'opdracht_ontvangen', label: 'Opdracht ontvangen' },
  { id: 'kennisbank_raadplegen', label: 'Kennisbank raadplegen' },
  { id: 'toestellen_herkennen', label: 'Toestellen herkennen' },
  { id: 'fotos_analyseren', label: "Foto's analyseren" },
  { id: 'technische_vereisten_bepalen', label: 'Technische vereisten bepalen' },
  { id: 'ontbrekende_informatie_opvragen', label: 'Ontbrekende informatie opvragen' },
  { id: 'techniekers_zoeken', label: 'Techniekers zoeken' },
  { id: 'beschikbaarheid_controleren', label: 'Beschikbaarheid controleren' },
  { id: 'teams_samenstellen', label: 'Teams samenstellen' },
  { id: 'reistijden_bepalen', label: 'Reistijden bepalen' },
  { id: 'planning_optimaliseren', label: 'Planning optimaliseren' },
  { id: 'resultaat_valideren', label: 'Resultaat valideren' },
  { id: 'planning_opslaan', label: 'Planning opslaan' },
];

const makeWaitingWorkflowSteps = (): WorkflowStepState[] =>
  WORKFLOW_STEP_TEMPLATE.map((step) => ({
    ...step,
    status: 'wachtend',
    started_at: null,
    ended_at: null,
    detail: '',
  }));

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
  durationLabel: string;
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
      return 'border-[#54E1B5]/75 bg-[#151927] text-[#F3F5FF] shadow-[0_0_20px_rgba(130,117,255,0.22),0_0_12px_rgba(84,225,181,0.12)]';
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
      className={`og-workflow-node w-[232px] rounded-2xl border px-3.5 py-2.5 text-left transition-all duration-300 cursor-pointer backdrop-blur-md ${getNodeCardStyle(
        step.status,
      )} ${step.status === 'actief' ? 'og-node-active' : ''} ${selected ? 'ring-2 ring-[#54E1B5] ring-offset-2 ring-offset-[#080B14]' : ''}`}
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
        <div className="flex items-center gap-1.5">
          {data.durationLabel && <span className="text-[9px] font-mono tabular-nums text-[#A7B0C5]">{data.durationLabel}</span>}
          {renderStatusIcon(step.status)}
        </div>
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
  onRefresh,
  onOpenJobDossier,
  onSelectJob,
  onOpenWhatsApp,
  running,
  previewMode = false,
  testMode = false,
  readOnlyMode = false,
  displayMode = 'single',
}) => {
  const selectableJobs = useMemo(
    () => testMode ? jobs.filter((job) => !job.archived) : filterPlannerQueue(jobs, { bucket: 'alle', type: 'alle', query: '' }),
    [jobs, testMode],
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const flowInstanceRef = useRef<ReactFlowInstance<Node<WorkflowNodeData>, Edge> | null>(null);
  const [flowReady, setFlowReady] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [simulationMode, setSimulationMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [leftPct, setLeftPct] = useState(41);
  const [rightPct, setRightPct] = useState(31);
  const draggingRef = useRef<'left' | 'right' | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [streamedSteps, setStreamedSteps] = useState<WorkflowStepState[]>([]);
  const [expandedCandidateId, setExpandedCandidateId] = useState<string | null>(null);
  const [confirmingAppointmentId, setConfirmingAppointmentId] = useState<string | null>(null);
  const [appointmentConfirmError, setAppointmentConfirmError] = useState('');

  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<number>(1);
  const [elapsedClock, setElapsedClock] = useState(() => Date.now());
  const [clientRunStartedAt, setClientRunStartedAt] = useState<number | null>(null);
  const [proposalHistoryExpanded, setProposalHistoryExpanded] = useState(false);
  const [candidateFilter, setCandidateFilter] = useState<'geschikt' | 'uitgesloten' | 'alles'>('geschikt');
  const [showAllCandidates, setShowAllCandidates] = useState(false);
  const [whatsAppMessages, setWhatsAppMessages] = useState<WhatsAppMessage[]>([]);
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowEventRecord[]>([]);
  const [workflowEventsError, setWorkflowEventsError] = useState('');
  const [expandedWorkflowEvent, setExpandedWorkflowEvent] = useState<string | null>(null);
  const [workflowAdviceRunning, setWorkflowAdviceRunning] = useState(false);
  const [workflowAdviceError, setWorkflowAdviceError] = useState('');
  const [openQuestions, setOpenQuestions] = useState<(AIQuestion & { job_reference?: string; job_customer?: string })[]>([]);
  const [selectedExceptions, setSelectedExceptions] = useState<PlanningException[]>([]);
  const [exceptionsLoading, setExceptionsLoading] = useState(false);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionAnswers, setQuestionAnswers] = useState<Record<string, string>>({});
  const [questionScopes, setQuestionScopes] = useState<Record<string, AIQuestion['scope']>>({});
  const [questionSavingId, setQuestionSavingId] = useState<string | null>(null);
  const [questionError, setQuestionError] = useState('');
  const [questionsExpanded, setQuestionsExpanded] = useState(false);
  const [aiProviderStatus, setAIProviderStatus] = useState<any>(null);
  const [rightTab, setRightTab] = useState<'kandidaten' | 'events' | 'whatsapp' | 'klantreis' | 'fotos' | 'vragen' | 'planning'>('events');
  const [selectedJobDetails, setSelectedJobDetails] = useState<Awaited<ReturnType<typeof api.getJobDetails>> | null>(null);

  useEffect(() => {
    if (initialJobId) setSelectedJobId(initialJobId);
  }, [initialJobId]);

  useEffect(() => {
    if (!selectedJobId || previewMode) {
      setSelectedJobDetails(null);
      return;
    }
    let active = true;
    setSelectedJobDetails(null);
    api.getJobDetails(selectedJobId).then((details) => {
      if (active) setSelectedJobDetails(details);
    }).catch(() => {
      if (active) setSelectedJobDetails(null);
    });
    return () => { active = false; };
  }, [selectedJobId, previewMode]);

  useEffect(() => {
    if (!selectedJobId || !companyId || previewMode) {
      setSelectedExceptions([]);
      setExceptionsLoading(false);
      return;
    }
    let active = true;
    setSelectedExceptions([]);
    setExceptionsLoading(true);
    api.getExceptions(companyId, selectedJobId)
      .then((items) => {
        if (active) setSelectedExceptions(items.filter((item) => item.status === 'open'));
      })
      .catch(() => {
        if (active) setSelectedExceptions([]);
      })
      .finally(() => {
        if (active) setExceptionsLoading(false);
      });
    return () => { active = false; };
  }, [companyId, selectedJobId, previewMode]);

  const selectedJobStatus = selectableJobs.find((job) => job.id === selectedJobId)?.planning_status;
  useEffect(() => {
    setSelectedNodeId(!selectedJobId ? null : selectedJobStatus === 'wacht_op_info' || selectedJobStatus === 'uitzondering'
      ? 'ontbrekende_informatie_opvragen'
      : 'opdracht_ontvangen');
  }, [selectedJobId, selectedJobStatus]);

  useEffect(() => {
    const nodeId = selectedNodeId || '';
    if (nodeId === 'fotos_analyseren' || nodeId === 'toestellen_herkennen') setRightTab('fotos');
    else if (nodeId === 'ontbrekende_informatie_opvragen') setRightTab('vragen');
    else if (['techniekers_zoeken', 'beschikbaarheid_controleren', 'teams_samenstellen', 'reistijden_bepalen'].includes(nodeId)) setRightTab('kandidaten');
    else if (['planning_optimaliseren', 'resultaat_valideren', 'planning_opslaan'].includes(nodeId)) setRightTab('planning');
    else if (nodeId === 'communicatie') setRightTab('whatsapp');
    else setRightTab('events');
  }, [selectedNodeId]);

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
    if (previewMode || readOnlyMode || !companyId || !selectedJobId) {
      setOpenQuestions([]);
      setQuestionError('');
      setQuestionsLoading(false);
      return;
    }
    let active = true;
    setOpenQuestions([]);
    setQuestionsLoading(true);
    const loadQuestions = async () => {
      try {
        const forJob = await api.getAIQuestions(companyId, 'open', selectedJobId);
        if (!active) return;
        setOpenQuestions(forJob);
        setQuestionAnswers((current) => {
          const next = { ...current };
          for (const question of forJob) {
            if (next[question.id] === undefined) next[question.id] = question.suggested_answer || '';
          }
          return next;
        });
        setQuestionScopes((current) => {
          const next = { ...current };
          for (const question of forJob) {
            if (next[question.id] === undefined) next[question.id] = question.scope || 'opdracht';
          }
          return next;
        });
        setQuestionError('');
        setQuestionsLoading(false);
        if (forJob.length > 0 && activeRun?.status === 'wacht_op_info') setQuestionsExpanded(true);
      } catch (error) {
        if (active) {
          setQuestionError(error instanceof Error ? error.message : 'Open AI-vragen konden niet worden geladen.');
          setQuestionsLoading(false);
        }
      }
    };
    void loadQuestions();
    const timer = window.setInterval(() => void loadQuestions(), 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeRun?.status, companyId, previewMode, readOnlyMode, selectedJobId]);

  const saveInlineQuestion = async (question: AIQuestion) => {
    const answer = (questionAnswers[question.id] || '').trim();
    if (!answer) {
      setQuestionError('Vul eerst een antwoord in.');
      return;
    }
    setQuestionSavingId(question.id);
    setQuestionError('');
    try {
      await api.answerAIQuestion(question.id, {
        answer,
        scope: questionScopes[question.id] || question.scope || 'opdracht',
      });
      setOpenQuestions((current) => current.filter((item) => item.id !== question.id));
      await onRefresh();
    } catch (error) {
      setQuestionError(error instanceof Error ? error.message : 'Het antwoord kon niet worden opgeslagen.');
    } finally {
      setQuestionSavingId(null);
    }
  };

  const confirmAppointment = async (appointmentId: string) => {
    setConfirmingAppointmentId(appointmentId);
    setAppointmentConfirmError('');
    try {
      await onConfirmAppointment(appointmentId);
    } catch (error) {
      setAppointmentConfirmError(error instanceof Error ? error.message : 'Het voorstel kon niet worden bevestigd.');
    } finally {
      setConfirmingAppointmentId(null);
    }
  };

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
    if (!selectableJobs.some((job) => job.id === selectedJobId)) {
      const target =
        selectableJobs.find((j) => ['ongepland', 'wacht_op_info', 'uitzondering'].includes(j.planning_status)) || selectableJobs[0];
      setSelectedJobId(target?.id || '');
    }
  }, [selectableJobs, selectedJobId]);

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

  const receivePlanningStep = (step: WorkflowStepState) => {
    setStreamedSteps((current) => {
      const base = current.length ? current : makeWaitingWorkflowSteps();
      const stepIndex = base.findIndex((item) => item.id === step.id);
      if (stepIndex < 0) return base;
      return base.map((item, index) => {
        if (index < stepIndex) {
          return item.status === 'geblokkeerd' || item.status === 'mislukt'
            ? item
            : { ...item, status: 'voltooid' };
        }
        if (index === stepIndex) {
          return step;
        }
        return item;
      });
    });
    setSelectedNodeId(step.id);
  };

  const startPlanning = () => {
    if (!selectedJobId) return;
    setReplayIndex(null);
    setReplayPlaying(false);
    setSelectedNodeId(null);
    setClientRunStartedAt(Date.now());
    // Wait for the first backend step event; never show invented progress.
    setStreamedSteps([]);
    void onRunPlanning(selectedJobId, simulationMode, receivePlanningStep).catch(() => {
      setStreamedSteps([]);
    });
  };

  useEffect(() => {
    if (!running) setStreamedSteps([]);
  }, [running]);

  useEffect(() => {
    if (!running) setClientRunStartedAt(null);
  }, [running]);

  useEffect(() => {
    if (!running && !replayPlaying) return;
    const timer = window.setInterval(() => setElapsedClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running, replayPlaying]);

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

  const inspectorEvents = useMemo(() => {
    const unique = new Map<string, WorkflowEventRecord>();
    const sourceEvents = activeRun
      ? visibleEvents.map((event) => ({ ...event, evidence: undefined }))
      : workflowEvents;
    for (const event of sourceEvents) {
      unique.set(event.id || `${event.timestamp}:${event.step_id}:${event.status}:${event.message}`, event);
    }
    return [...unique.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }, [activeRun, workflowEvents, visibleEvents]);

  const formatElapsed = (milliseconds: number) => {
    if (!Number.isFinite(milliseconds) || milliseconds < 0) return '—';
    const totalSeconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, '0')}s` : `${seconds}s`;
  };

  const stepDuration = (step: WorkflowStepState) => {
    if (!step.started_at) return '';
    const start = Date.parse(step.started_at);
    if (!Number.isFinite(start)) return '';
    const end = step.ended_at ? Date.parse(step.ended_at) : step.status === 'actief' && running ? elapsedClock : NaN;
    return Number.isFinite(end) ? formatElapsed(Math.max(0, end - start)) : '';
  };

  const displayedSteps: WorkflowStepState[] = useMemo(() => {
    if (running) return streamedSteps.length ? streamedSteps : makeWaitingWorkflowSteps();
    if (!activeRun) {
      if (!selectedJobId) return [];
      const steps = makeWaitingWorkflowSteps();
      const receivedEvent = workflowEvents.find((event) => event.step_id === 'won_offer_received');
      if (receivedEvent) {
        const received = steps.find((step) => step.id === 'opdracht_ontvangen');
        if (received) {
          received.status = 'voltooid';
          received.started_at = receivedEvent.timestamp;
          received.ended_at = receivedEvent.timestamp;
          received.detail = 'De echte offerte is ontvangen en als dossier opgeslagen.';
          received.source_type = receivedEvent.source_type;
        }
      }

      const blockingReasons = [
        ...selectedExceptions.flatMap((exception) => exception.reasons),
        ...openQuestions.map((question) => question.question),
      ];
      const waitingForInformation = selectedJobStatus === 'wacht_op_info'
        || selectedJobStatus === 'uitzondering'
        || blockingReasons.length > 0;
      if (waitingForInformation) {
        const missing = steps.find((step) => step.id === 'ontbrekende_informatie_opvragen');
        if (missing) {
          missing.status = 'geblokkeerd';
          missing.started_at = selectedExceptions[0]?.created_at || receivedEvent?.timestamp || null;
          missing.detail = blockingReasons.length
            ? `Planning wacht op: ${[...new Set(blockingReasons)].join(', ')}.`
            : 'De backend markeert deze opdracht als wachtend op informatie; de reden is nog niet beschikbaar.';
          missing.source_type = 'deterministische_regels';
        }
      }
      return steps;
    }
    const storedSteps = WORKFLOW_STEP_TEMPLATE.map((template) => activeRun.workflow_steps.find((step) => step.id === template.id)
      || { ...template, status: 'wachtend' as const, started_at: null, ended_at: null, detail: '' });
    if (replayIndex === null) return storedSteps;

    const latestByStep = new Map<string, { status: WorkflowNodeStatus; detail: string; timestamp: string; source_type: any }>();
    for (const ev of visibleEvents) {
      latestByStep.set(ev.step_id, {
        status: ev.status,
        detail: ev.message,
        timestamp: ev.timestamp,
        source_type: ev.source_type,
      });
    }
    return storedSteps.map((s) => {
      const hit = latestByStep.get(s.id);
      if (!hit) {
        return { ...s, status: 'wachtend', detail: '', started_at: null, ended_at: null };
      }
      return {
        ...s,
        status: hit.status,
        detail: hit.detail,
        source_type: hit.source_type,
      };
    });
  }, [activeRun, openQuestions, replayIndex, running, selectedExceptions, selectedJobId, selectedJobStatus, streamedSteps, visibleEvents, workflowEvents]);

  const currentLiveStep = displayedSteps.find((step) => step.status === 'actief') || null;

  useEffect(() => {
    if (!currentLiveStep || !flowInstanceRef.current) return;
    const reducedMotion = document.documentElement.classList.contains('og-reduced-motion')
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = window.requestAnimationFrame(() => {
      void flowInstanceRef.current?.fitView({
        nodes: [{ id: currentLiveStep.id }],
        duration: reducedMotion ? 0 : 420,
        padding: 0.32,
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [currentLiveStep?.id, flowReady]);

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
              durationLabel: stepDuration(step),
          },
        };
      }),
    [displayedSteps, elapsedClock, running, selectedNodeId],
  );

  const flowEdges: Edge[] = useMemo(() => {
    const edges: Edge[] = [];
    const latestProgressStepId = [...displayedSteps].reverse().find((step) => step.status !== 'wachtend')?.id;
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
        animated: s2 === 'actief' || ((replayPlaying || running) && toId === latestProgressStepId),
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

  const candidateList = useMemo(() => {
    if (!activeRun || !candidatesVisible) return [];
    return [...activeRun.candidates]
      .sort((a, b) => {
        if (a.selected !== b.selected) return a.selected ? -1 : 1;
        if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
        return (a.estimated_travel_minutes ?? Number.MAX_SAFE_INTEGER) - (b.estimated_travel_minutes ?? Number.MAX_SAFE_INTEGER);
      })
      .filter((candidate) => candidateFilter === 'alles' || (candidateFilter === 'geschikt' ? candidate.eligible : !candidate.eligible));
  }, [activeRun, candidatesVisible, candidateFilter]);

  const currentStepIndex = currentLiveStep
    ? displayedSteps.findIndex((step) => step.id === currentLiveStep.id) + 1
    : (() => {
      const blockingIndex = displayedSteps.findIndex((step) => step.status === 'geblokkeerd' || step.status === 'mislukt');
      if (blockingIndex >= 0) return blockingIndex + 1;
      return displayedSteps.reduce((last, step, index) => (step.status === 'voltooid' ? index + 1 : last), 0);
    })();
  const blockingLiveStep = displayedSteps.find((step) => step.status === 'geblokkeerd' || step.status === 'mislukt') || null;
  const latestCompletedStep = [...displayedSteps].reverse().find((step) => step.status === 'voltooid') || null;
  const runStartedAt = running && clientRunStartedAt ? clientRunStartedAt : activeRun?.started_at ? Date.parse(activeRun.started_at) : null;
  const runElapsed = runStartedAt
    ? Math.max(0, (running ? elapsedClock : activeRun?.completed_at ? Date.parse(activeRun.completed_at) : elapsedClock) - runStartedAt)
    : 0;
  const liveStepDescriptions: Record<string, string> = {
    opdracht_ontvangen: 'Ik lees de opdracht en de bijbehorende klantgegevens.',
    kennisbank_raadplegen: 'Ik controleer relevante regels uit de kennisbank.',
    toestellen_herkennen: 'Ik herken de toestellen en controleer de combinatie.',
    fotos_analyseren: 'Ik beoordeel de beschikbare foto’s en installatiecontext.',
    technische_vereisten_bepalen: 'Ik bepaal de technische vereisten en benodigde tijd.',
    ontbrekende_informatie_opvragen: 'Ik controleer of essentiële informatie ontbreekt.',
    techniekers_zoeken: 'Ik zoek techniekers met de vereiste vaardigheden.',
    beschikbaarheid_controleren: 'Ik controleer agenda’s en beschikbaarheid.',
    teams_samenstellen: 'Ik vergelijk haalbare installatieploegen.',
    reistijden_bepalen: 'Ik bereken reistijden vanaf het juiste magazijn.',
    planning_optimaliseren: 'Ik zoek de best passende datum en ploeg.',
    resultaat_valideren: 'Ik controleer de planning op technische en praktische eisen.',
    planning_opslaan: 'Ik sla de uitkomst en het voorstel bij de opdracht op.',
  };
  const completedStepDescriptions: Record<string, string> = {
    opdracht_ontvangen: 'De opdracht en klantgegevens zijn ingelezen.',
    kennisbank_raadplegen: 'De relevante kennisbankregels zijn gecontroleerd.',
    toestellen_herkennen: 'De toestellen en hun combinatie zijn herkend.',
    fotos_analyseren: 'De beschikbare foto’s en installatiecontext zijn beoordeeld.',
    technische_vereisten_bepalen: 'De technische vereisten en benodigde tijd zijn bepaald.',
    ontbrekende_informatie_opvragen: 'De noodzakelijke opdrachtinformatie is gecontroleerd.',
    techniekers_zoeken: 'Techniekers met de vereiste vaardigheden zijn gevonden.',
    beschikbaarheid_controleren: 'De beschikbaarheid en agenda-conflicten zijn gecontroleerd.',
    teams_samenstellen: 'Haalbare installatieploegen zijn vergeleken.',
    reistijden_bepalen: 'Reistijden vanaf het magazijn zijn berekend.',
    planning_optimaliseren: 'De best passende datum en ploeg zijn geselecteerd.',
    resultaat_valideren: 'De planning is technisch en praktisch gevalideerd.',
    planning_opslaan: 'Het voorstel en de workflowresultaten zijn opgeslagen.',
  };
  const liveStepDescription = currentLiveStep
    ? liveStepDescriptions[currentLiveStep.id] || currentLiveStep.detail
    : blockingLiveStep?.detail
      || (latestCompletedStep ? completedStepDescriptions[latestCompletedStep.id] || latestCompletedStep.detail : '')
      || (running ? 'Ik wacht op het eerste voortgangsbericht van de planner.' : activeRun?.summary_text || 'Selecteer een opdracht of uitvoering om de voortgang te bekijken.');
  const liveStepTitle = currentLiveStep?.label || blockingLiveStep?.label || latestCompletedStep?.label || (running ? 'Planner voorbereiden' : 'Stappen');

  const selectedNode = displayedSteps.find((s) => s.id === selectedNodeId) || null;
  const centerPct = 100 - leftPct - rightPct;

  const liveCalendarItems = useMemo(() => {
    if (testMode) return proposalsVisible;
    const map = new Map<string, Appointment>();
    for (const a of appointments) map.set(a.id, a);
    for (const p of proposalsVisible) map.set(p.id, p);
    return Array.from(map.values()).sort((a, b) => a.start_iso.localeCompare(b.start_iso));
  }, [appointments, proposalsVisible, testMode]);

  const currentProposal = selectedProposal || liveCalendarItems.find((appointment) => appointment.job_id === selectedJobId) || null;
  const historicalAppointments = liveCalendarItems.filter((appointment) => appointment.id !== currentProposal?.id);
  const selectedCrewName = selectedTeam?.label || selectedCandidate?.technician_name || currentProposal?.technician_ids
    .map((id) => technicians.find((technician) => technician.id === id)?.name || 'Technieker')
    .join(' + ');
  const reservedBlockMinutes = currentProposal
    ? Math.max(0, (Date.parse(currentProposal.end_iso) - Date.parse(currentProposal.start_iso)) / 60000)
    : null;
  const replayPosition = replayIndex === null ? orderedEvents.length : replayIndex;

  const focusWorkflow = (stepId?: string) => {
    const reducedMotion = document.documentElement.classList.contains('og-reduced-motion')
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    void flowInstanceRef.current?.fitView({
      ...(stepId ? { nodes: [{ id: stepId }] } : {}),
      duration: reducedMotion ? 0 : 420,
      padding: stepId ? 0.32 : 0.14,
    });
  };

  return (
    <div
      ref={containerRef}
      className={`flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080B14] overflow-hidden ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none' : displayMode === 'single' ? 'h-[calc(100vh-7rem)] min-h-[620px]' : 'h-screen min-h-[620px] rounded-none'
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
            {selectableJobs.length === 0 && <option value="">Geen echte opdrachten beschikbaar</option>}
            {selectableJobs.map((j) => (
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
                onClick={startPlanning}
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
            <div className="flex min-w-0 items-center gap-1 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#151927] p-1">
              <button
                type="button"
                disabled={!orderedEvents.length}
                onClick={() => { setReplayPlaying(false); setReplayIndex(0); }}
                title="Naar begin van replay"
                aria-label="Naar begin van replay"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-40"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!orderedEvents.length || replayPosition <= 0}
                onClick={() => { setReplayPlaying(false); setReplayIndex(Math.max(0, replayPosition - 1)); }}
                title="Eén gebeurtenis terug"
                aria-label="Eén gebeurtenis terug"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-40"
              >
                <StepBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!orderedEvents.length}
                onClick={() => {
                  if (replayPlaying) {
                    setReplayPlaying(false);
                  } else {
                    if (replayIndex === null || replayIndex >= orderedEvents.length) setReplayIndex(1);
                    setReplayPlaying(true);
                  }
                }}
                title={replayPlaying ? 'Pauzeer replay' : 'Start replay'}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-900 dark:text-[#F3F5FF] hover:bg-slate-100 dark:hover:bg-white/6 disabled:opacity-40"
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
                disabled={!orderedEvents.length || replayPosition >= orderedEvents.length}
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex(Math.min(orderedEvents.length, replayPosition + 1));
                }}
                title="Volgende stap"
                aria-label="Eén gebeurtenis vooruit"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-40"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <span className="hidden min-w-[72px] text-center font-mono text-[10px] tabular-nums text-slate-500 xl:inline">
                {replayPosition}/{orderedEvents.length} events
              </span>
              <input
                type="range"
                min={0}
                max={orderedEvents.length}
                value={replayPosition}
                disabled={!orderedEvents.length}
                onChange={(event) => { setReplayPlaying(false); setReplayIndex(Number(event.target.value)); }}
                aria-label="Replay tijdlijn"
                title="Scrub door de opgeslagen workflowevents"
                className="hidden w-24 accent-[#54E1B5] md:block"
              />
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex(null);
                }}
                title="Terug naar actuele eindstatus"
                aria-label="Terug naar actuele eindstatus"
                className={`p-1 rounded-lg hover:text-slate-900 dark:hover:text-white ${replayIndex === null ? 'text-[#0EA57A] dark:text-[#54E1B5]' : 'text-slate-500'}`}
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
            label={running || activeRun?.status === 'bezig' ? 'Verwerking bezig' : activeRun?.status === 'voltooid' ? 'Verwerking voltooid' : activeRun?.status === 'wacht_op_info' ? 'Wacht op informatie' : activeRun?.status === 'uitzondering' ? 'Aandacht nodig' : activeRun?.status === 'mislukt' ? 'Verwerking mislukt' : 'Geen actieve run'}
            tone={
              running || activeRun?.status === 'bezig'
                ? 'violet'
                : activeRun?.status === 'voltooid'
                  ? 'mint'
                  : activeRun?.status === 'wacht_op_info'
                    ? 'amber'
                    : 'danger'
            }
            pulse={running || activeRun?.status === 'bezig'}
            compact
          />
          <div className="min-w-[220px] max-w-[460px] flex-1" aria-live="polite">
            <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-[#F3F5FF]">
              <span key={`${activeRun?.id || selectedJobId}-${currentStepIndex}`} className="og-count-value font-mono tabular-nums text-[#0EA57A] dark:text-[#54E1B5]">
                {currentStepIndex}/{displayedSteps.length || WORKFLOW_STEP_TEMPLATE.length}
              </span>
              <span className="truncate">{currentLiveStep ? 'Actief · ' : blockingLiveStep ? 'Wacht · ' : latestCompletedStep ? 'Laatste stap · ' : ''}{liveStepTitle}</span>
            </div>
            <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-[#A7B0C5]">{liveStepDescription}</div>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#A7B0C5]">
            <Timer className="h-3.5 w-3.5" />
            <span key={`${activeRun?.id || selectedJobId}-${Math.floor(runElapsed / 1000)}`} className="og-count-value">{formatElapsed(runElapsed)}</span>
          </div>
          {!running && activeRun && (
            <>
              <div className="text-slate-600 dark:text-[#A7B0C5]">
                Techniekers: <strong key={candidateSummary.total} className="og-count-value font-mono text-slate-900 dark:text-[#F3F5FF]">{candidateSummary.total}</strong>
              </div>
              <div className="text-[#0EA57A] dark:text-[#54E1B5]">
                Geschikt: <strong key={candidateSummary.eligible} className="og-count-value font-mono">{candidateSummary.eligible}</strong>
              </div>
              <div className="text-rose-600 dark:text-[#F46B6B]">
                Uitgesloten: <strong key={candidateSummary.excluded} className="og-count-value font-mono">{candidateSummary.excluded}</strong>
              </div>
              <div className="text-slate-600 dark:text-[#A7B0C5]">
                Voorstellen: <strong key={proposalsVisible.length} className="og-count-value font-mono text-slate-900 dark:text-[#F3F5FF]">{proposalsVisible.length}</strong>
              </div>
            </>
          )}
          {!readOnlyMode && !running && activeRun?.status === 'wacht_op_info' && (
            <button
              type="button"
              onClick={() => setQuestionsExpanded((expanded) => !expanded)}
              aria-expanded={questionsExpanded}
              className="ml-auto rounded-lg bg-amber-100 dark:bg-[#F5B942]/18 px-3 py-1.5 font-bold text-amber-900 dark:text-[#F5B942]"
            >
              {questionsExpanded ? 'AI-vragen verbergen' : `Beantwoord ${openQuestions.length || 'openstaande'} AI-vragen hier`}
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

      {activeRun && !running && orderedEvents.length > 0 && (
        <div className="og-replay-timeline flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-1.5 dark:border-white/10 dark:bg-[#0E111C]" aria-label="Interactieve workflow replay">
          <span className="mr-2 shrink-0 text-[9px] font-semibold uppercase tracking-wider text-slate-400">13 stappen</span>
          {displayedSteps.map((step, index) => {
            const eventIndex = orderedEvents.findIndex((event) => event.step_id === step.id);
            const reached = eventIndex >= 0;
            const selected = replayIndex !== null && reached && replayIndex > eventIndex;
            return (
              <button
                key={step.id}
                type="button"
                disabled={!reached}
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex(reached ? eventIndex + 1 : replayPosition);
                  setSelectedNodeId(step.id);
                }}
                title={`${String(index + 1).padStart(2, '0')} · ${step.label}${reached ? ` · ${formatTimeBE(orderedEvents[eventIndex].timestamp)}` : ' · Nog geen event'}`}
                aria-label={`Replay naar stap ${index + 1}: ${step.label}`}
                className={`og-replay-step group inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border px-1.5 py-1 text-[9px] font-semibold transition-colors disabled:cursor-default ${
                  step.status === 'actief'
                    ? 'border-violet-300 bg-violet-50 text-violet-700 dark:border-[#8275FF]/40 dark:bg-[#8275FF]/10 dark:text-[#B5ABFF]'
                    : selected || (replayIndex === null && step.status === 'voltooid')
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#54E1B5]/30 dark:bg-[#54E1B5]/8 dark:text-[#54E1B5]'
                      : reached
                        ? 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-[#151927] dark:text-[#A7B0C5]'
                        : 'border-transparent bg-transparent text-slate-300 dark:text-slate-600'
                }`}
              >
                <span className="font-mono tabular-nums">{String(index + 1).padStart(2, '0')}</span>
                <span className="hidden min-w-0 truncate 2xl:inline">{step.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3 Resizable Neon Panels */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {!testMode && (
          <PlannerOrderQueue
            jobs={jobs}
            runs={runs}
            selectedJobId={selectedJobId}
            onSelectJob={(jobId) => {
              setSelectedJobId(jobId);
              onSelectJob?.(jobId);
            }}
          />
        )}
        {/* LEFT PANEL: NEON REACT FLOW CANVAS */}
        <div
          style={{ width: testMode ? `${leftPct}%` : undefined }}
          className={`flex flex-col min-w-0 border-r border-slate-200 dark:border-white/10 bg-[#080B14] text-[#F3F5FF] ${testMode ? 'min-w-[290px]' : 'min-w-[340px] flex-1'}`}
        >
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-white/10 text-xs bg-[#0E111C]">
            <div className="min-w-0">
              <span className="font-semibold">AI Planner · live workflow</span>
              <span className="ml-2 text-[10px] font-mono text-[#758096] tabular-nums">
                {currentStepIndex}/{displayedSteps.length || WORKFLOW_STEP_TEMPLATE.length} · {displayedSteps.length || WORKFLOW_STEP_TEMPLATE.length} stappen
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <span className="mr-1 hidden text-[10px] font-mono tabular-nums text-[#758096] sm:inline">{formatElapsed(runElapsed)}</span>
              <button
                type="button"
                onClick={() => focusWorkflow(currentLiveStep?.id || selectedNodeId || undefined)}
                title={currentLiveStep ? 'Focus op actieve stap' : 'Zoom op workflow'}
                aria-label={currentLiveStep ? 'Focus op actieve stap' : 'Zoom op workflow'}
                className="rounded-lg p-1.5 text-[#A7B0C5] transition-colors hover:bg-white/8 hover:text-white"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 relative optigrid-neon-canvas">
            {!activeRun && !running && !selectedJobId && (
              <div className="absolute inset-0 z-10 grid place-items-center p-6 text-center text-xs text-[#A7B0C5]">
                Start een planning of selecteer een eerdere uitvoering om de workflowstappen te inspecteren.
              </div>
            )}
            <ReactFlow
              onInit={(instance) => { flowInstanceRef.current = instance; setFlowReady(true); }}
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
              <MiniMap
                pannable
                zoomable
                nodeColor={(node) => {
                  const step = (node.data as WorkflowNodeData).step;
                  return step.status === 'voltooid' ? '#54E1B5' : step.status === 'actief' ? '#8275FF' : step.status === 'geblokkeerd' ? '#F5B942' : step.status === 'mislukt' ? '#F46B6B' : '#475569';
                }}
                maskColor="rgba(8, 11, 20, 0.72)"
                className="!border !border-white/10 !bg-[#0E111C]"
              />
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
          className={`w-1.5 cursor-col-resize bg-transparent hover:bg-[#54E1B5]/40 transition-colors shrink-0 ${testMode ? '' : 'hidden'}`}
          title="Sleep om paneelbreedte aan te passen"
        />

        {/* CENTER PANEL: LIVE PLANNING & EXPLANATION */}
        <div
          style={{ width: `${centerPct}%` }}
          className={`flex flex-col min-w-[260px] border-r border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-[#0E111C]/70 ${testMode ? '' : 'hidden'}`}
        >
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-white/10 text-xs">
            <span className="font-semibold text-slate-900 dark:text-[#F3F5FF]">Live Planning</span>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {liveCalendarItems.length} afspra(a)k(en)
            </span>
          </div>

          <div className="flex-1 overflow-y-auto og-scrollbar p-3.5 space-y-3">
            {appointmentConfirmError && (
              <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] text-rose-800 dark:border-[#F46B6B]/30 dark:bg-[#F46B6B]/10 dark:text-[#F3F5FF]">
                {appointmentConfirmError}
              </p>
            )}
            {activeRun && !running && (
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
                    onClick={() => setQuestionsExpanded((expanded) => !expanded)}
                    aria-expanded={questionsExpanded}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-[#F5B942] underline"
                  >
                    {questionsExpanded ? 'Vragen verbergen' : `Beantwoord ${openQuestions.length || 'openstaande'} vragen hier`}
                  </button>
                )}
              </div>
            )}

            {!readOnlyMode && Boolean(selectedJobId) && (openQuestions.length > 0 || questionsLoading || Boolean(questionError) || activeRun?.status === 'wacht_op_info') && (
              <section className="rounded-xl border border-amber-300/80 dark:border-[#F5B942]/40 bg-amber-50/80 dark:bg-[#15130D] p-3.5 space-y-3" aria-label="Open AI-vragen beantwoorden">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-amber-950 dark:text-[#FEF3C7]">Open vragen voor dit dossier</h3>
                    <p className="mt-0.5 text-[11px] text-amber-800 dark:text-[#F5B942]">
                      {openQuestions.length > 0 ? `${openQuestions.length} antwoord(en) nodig om verder te plannen` : questionsLoading ? 'Vragen laden…' : questionError ? 'Vragen konden niet worden geladen' : 'Geen open vragen voor dit dossier'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuestionsExpanded((expanded) => !expanded)}
                    aria-expanded={questionsExpanded}
                    className="shrink-0 rounded-lg border border-amber-300 dark:border-[#F5B942]/40 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-[#FEF3C7]"
                  >
                    {questionsExpanded ? 'Verbergen' : 'Toon vragen'}
                  </button>
                </div>
                {questionsExpanded && (
                  <div className="space-y-3">
                    {questionError && <p role="alert" className="rounded-lg bg-rose-100 dark:bg-rose-950/40 px-2.5 py-2 text-[11px] text-rose-800 dark:text-rose-200">{questionError}</p>}
                    {openQuestions.length === 0 && questionsLoading && !questionError && (
                      <p className="rounded-lg border border-amber-200 dark:border-[#F5B942]/20 px-3 py-2 text-[11px] text-slate-600 dark:text-[#A7B0C5]">
                        De vragen worden opgehaald…
                      </p>
                    )}
                    {openQuestions.length === 0 && !questionsLoading && !questionError && (
                      <p className="rounded-lg border border-amber-200 dark:border-[#F5B942]/20 px-3 py-2 text-[11px] text-slate-600 dark:text-[#A7B0C5]">
                        Er zijn geen openstaande vragen meer voor dit dossier. Start de planner opnieuw om verder te gaan.
                      </p>
                    )}
                    {openQuestions.map((question) => (
                      <article key={question.id} className="rounded-xl border border-amber-200 dark:border-white/10 bg-white dark:bg-[#0E111C] p-3 space-y-2.5">
                        <div>
                          <h4 className="text-xs font-semibold leading-relaxed text-slate-900 dark:text-[#F3F5FF]">{question.question}</h4>
                          {question.reason && <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-[#A7B0C5]">{question.reason}</p>}
                          {question.suggested_answer && (
                            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-[#A7B0C5]">
                              AI-suggestie: <span className="font-medium text-slate-800 dark:text-[#F3F5FF]">{question.suggested_answer}</span>
                            </p>
                          )}
                        </div>
                        <textarea
                          value={questionAnswers[question.id] || ''}
                          onChange={(event) => setQuestionAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                          placeholder="Typ of verbeter het antwoord…"
                          rows={2}
                          aria-label={`Antwoord op: ${question.question}`}
                          className="w-full resize-y rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#151927] px-2.5 py-2 text-xs text-slate-900 dark:text-[#F3F5FF] outline-none focus:border-[#0EA57A] dark:focus:border-[#54E1B5]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <select
                            value={questionScopes[question.id] || question.scope || 'opdracht'}
                            onChange={(event) => setQuestionScopes((current) => ({ ...current, [question.id]: event.target.value as AIQuestion['scope'] }))}
                            aria-label="Toepassingsbereik van antwoord"
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] px-2 py-1.5 text-[11px] text-slate-700 dark:text-[#F3F5FF]"
                          >
                            <option value="opdracht">Alleen deze opdracht</option>
                            <option value="toestelmodel">Dit toestelmodel</option>
                            <option value="installatietype">Dit installatietype</option>
                            <option value="bedrijf">Algemene bedrijfsregel</option>
                          </select>
                          <button
                            type="button"
                            disabled={questionSavingId === question.id || !(questionAnswers[question.id] || '').trim()}
                            onClick={() => void saveInlineQuestion(question)}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] px-3 py-1.5 text-[11px] font-bold text-[#080B14] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {questionSavingId === question.id ? 'Opslaan…' : 'Bevestig & leer'}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {!running && currentProposal && (
              <section
                className={`og-proposal-result rounded-2xl border border-[#0EA57A]/40 dark:border-[#54E1B5]/40 bg-emerald-50/60 dark:bg-[#151927] p-3.5 text-xs space-y-2 ${activeRun?.status === 'voltooid' && selectionKnown && replayIndex === null ? 'og-proposal-complete' : ''}`}
                aria-label="Actueel planningsvoorstel"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#0B7A5A] dark:text-[#54E1B5]">Actueel voorstel</div>
                    <h3 className="mt-0.5 font-display font-bold text-slate-900 dark:text-[#F3F5FF]">{currentProposal.title}</h3>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-semibold ${currentProposal.is_simulation ? 'bg-sky-100 text-sky-800 dark:bg-sky-400/10 dark:text-sky-300' : currentProposal.status === 'bevestigd' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300'}`}>
                    {currentProposal.is_simulation ? 'Simulatie' : currentProposal.status === 'bevestigd' ? 'Bevestigd' : currentProposal.status === 'gereserveerd' ? 'Gereserveerd' : 'Voorstel'}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-slate-600 dark:text-[#A7B0C5]">
                  {formatDateBE(currentProposal.start_iso)} · {new Date(currentProposal.start_iso).getHours() < 12 ? 'voormiddag' : 'namiddag'} · {formatTimeBE(currentProposal.start_iso)}–{formatTimeBE(currentProposal.end_iso)} ·{' '}
                  {selectedTeam?.warehouse_name || warehouses.find((warehouse) => warehouse.id === currentProposal.warehouse_id)?.name || 'Magazijn niet opgegeven'}
                </p>
                <div className="rounded-xl border border-emerald-200/80 bg-white/80 p-2.5 dark:border-white/8 dark:bg-[#0E111C]">
                  <div className="font-semibold text-slate-900 dark:text-[#F3F5FF]">{selectedCrewName || 'Ploeg niet vastgelegd'}</div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-600 dark:text-[#A7B0C5]">
                    <span><strong>Werkduur:</strong> {selectedCandidate?.estimated_duration_minutes ? formatDuration(selectedCandidate.estimated_duration_minutes) : jobs.find((job) => job.id === currentProposal.job_id)?.estimated_duration_minutes ? formatDuration(jobs.find((job) => job.id === currentProposal.job_id)!.estimated_duration_minutes!) : 'Nog niet bepaald'}</span>
                    <span><strong>Agendablok:</strong> {reservedBlockMinutes !== null ? formatDuration(reservedBlockMinutes) : 'Onbekend'}</span>
                  </div>
                </div>
                {activeRun && selectionKnown && selectedChecks.length > 0 && (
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
                {currentProposal.assumptions.length > 0 && (
                  <p className="rounded-lg bg-amber-100/80 dark:bg-[#F5B942]/12 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-[#F5B942]">
                    <strong>Aandachtspunten:</strong> {currentProposal.assumptions.join(' · ')}
                  </p>
                )}
                {currentProposal.status === 'voorstel' && !currentProposal.is_simulation && !previewMode && !readOnlyMode && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={confirmingAppointmentId === currentProposal.id}
                      onClick={() => void confirmAppointment(currentProposal.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0EA57A] px-3 py-1.5 font-bold text-white transition-colors hover:bg-[#078764] disabled:opacity-60 dark:bg-[#54E1B5] dark:text-[#080B14] dark:hover:bg-[#6ce9c2]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {confirmingAppointmentId === currentProposal.id ? 'Bevestigen…' : 'Voorstel bevestigen'}
                    </button>
                  </div>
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
              {liveCalendarItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/12 p-6 text-center text-xs text-slate-500 dark:text-[#A7B0C5]">
                  Start de AI Planner om een haalbaar voorstel te berekenen.
                </div>
              ) : (
                historicalAppointments.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setProposalHistoryExpanded((expanded) => !expanded)}
                      aria-expanded={proposalHistoryExpanded}
                      className="flex w-full items-center justify-between gap-2 bg-slate-50 px-3 py-2.5 text-left text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:bg-[#151927] dark:text-[#A7B0C5] dark:hover:bg-white/5"
                    >
                      <span>Eerdere voorstellen en afspraken</span>
                      <span className="flex items-center gap-2 text-[10px] font-mono text-slate-500">
                        {historicalAppointments.length}
                        {proposalHistoryExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                    {proposalHistoryExpanded && (
                      <div className="space-y-2 p-2.5">
                        {historicalAppointments.map((appt) => {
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
                            disabled={confirmingAppointmentId === appt.id}
                            onClick={() => void confirmAppointment(appt.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#0EA57A] dark:bg-[#54E1B5] text-[#080B14] text-[11px] font-bold disabled:opacity-60"
                          >
                            {confirmingAppointmentId === appt.id ? 'Bevestigen…' : 'Voorstel bevestigen'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                        })}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        </div>

        {/* Right Splitter */}
        <div
          onMouseDown={() => {
            draggingRef.current = 'right';
          }}
          className={`w-1.5 cursor-col-resize bg-transparent hover:bg-[#54E1B5]/40 transition-colors shrink-0 ${testMode ? '' : 'hidden'}`}
          title="Sleep om paneelbreedte aan te passen"
        />

        {/* RIGHT PANEL: TABBED INSPECTOR */}
        <div style={{ width: testMode ? `${rightPct}%` : undefined }} className={`flex flex-col min-w-[300px] bg-white dark:bg-[#0E111C] ${testMode ? 'max-w-[460px]' : 'w-[min(34vw,440px)] shrink-0'}`}>
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-white/10">
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-slate-900 dark:text-[#F3F5FF]">{selectedNode?.label || 'Dossiercontext'}</div>
              <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-[#A7B0C5]">{jobs.find((job) => job.id === selectedJobId)?.reference_code || 'Selecteer een opdracht'} · {selectedNode?.status || 'status onbekend'}</div>
            </div>
            <div className="flex shrink-0 gap-1"><button type="button" onClick={() => setRightTab('whatsapp')} className="rounded-lg border border-slate-200 px-2 py-1 text-[9px] font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">WhatsApp</button><button type="button" onClick={() => setRightTab('klantreis')} className="rounded-lg border border-slate-200 px-2 py-1 text-[9px] font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300">Klantreis</button></div>
          </div>
          {selectedNode && <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[10px] leading-relaxed text-slate-600 dark:border-white/10 dark:bg-[#111722] dark:text-slate-300">{selectedNode.detail || 'Voor deze stap zijn nog geen backendresultaten opgeslagen.'}{selectedNode.source_type && <span className="mt-1 block text-[9px] text-slate-500">Bron: {SOURCE_LABELS[selectedNode.source_type] || selectedNode.source_type}</span>}</div>}
          <div className="flex-1 overflow-y-auto og-scrollbar p-3.5 space-y-4">
            {selectedNode && (
              <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#151927]">
                <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Resultaat van deze stap</h3>
                {inspectorEvents.filter((event) => event.step_id === selectedNode.id).length > 0 ? (
                  <div className="mt-2 space-y-2">
                    {inspectorEvents.filter((event) => event.step_id === selectedNode.id).map((event) => (
                      <article key={event.id} className="border-l-2 border-[#54E1B5] pl-2.5">
                        <div className="flex items-center justify-between gap-2 text-[9px] text-slate-500"><span>{event.status}</span><span>{formatTimeBE(event.timestamp)}</span></div>
                        <p className="mt-1 text-[10px] leading-relaxed text-slate-700 dark:text-slate-200">{event.message}</p>
                        <p className="mt-1 text-[9px] text-slate-500">Bron: {SOURCE_LABELS[event.source_type as keyof typeof SOURCE_LABELS] || event.source_type}</p>
                      </article>
                    ))}
                  </div>
                ) : <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">Geen gebeurtenis voor deze stap opgeslagen. De status blijft onbekend of wachtend.</p>}
              </section>
            )}

            {rightTab === 'fotos' && (
              <section className="space-y-2" aria-label="Werffoto's en technische bevindingen">
                <div className="flex items-center justify-between"><h3 className="text-xs font-bold">Werffoto’s en bevindingen</h3><span className="text-[10px] text-slate-500">{selectedJobDetails?.photos.length ?? '—'} foto’s</span></div>
                {previewMode ? <p className="rounded-lg border border-amber-300/50 bg-amber-50 p-2 text-[10px] text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">Voorbeeldmodus: gebruik Live data om echte werffoto’s te zien.</p>
                  : selectedJobDetails?.photos.length ? selectedJobDetails.photos.map((photo) => (
                    <article key={photo.id} className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/10">
                      <img src={photo.data_url} alt={photo.filename} loading="lazy" className="max-h-48 w-full object-contain bg-slate-100 dark:bg-black/20" />
                      <div className="p-2.5"><p className="truncate text-[10px] font-semibold">{photo.filename}</p>
                        {photo.analysis ? <div className="mt-1 space-y-1 text-[10px] text-slate-600 dark:text-slate-300">
                          {photo.analysis.visible_location && <p><b>Locatie:</b> {photo.analysis.visible_location}</p>}
                          {photo.analysis.accessibility && <p><b>Toegang:</b> {photo.analysis.accessibility}</p>}
                          {photo.analysis.possible_pipe_routes && <p><b>Mogelijke leidingroute:</b> {photo.analysis.possible_pipe_routes}</p>}
                          <p><b>Analyse:</b> {photo.validated ? 'Gevalideerd' : 'Niet gevalideerd'} · {photo.analysis_source ? SOURCE_LABELS[photo.analysis_source] || photo.analysis_source : 'Bron onbekend'}</p>
                        </div> : <p className="mt-1 text-[10px] text-slate-500">Nog geen technische analyse aan deze foto gekoppeld.</p>}
                      </div>
                    </article>
                  )) : <p className="rounded-xl border border-slate-200 p-3 text-[10px] text-slate-500 dark:border-white/10">Geen foto’s beschikbaar voor deze opdracht.</p>}
                {jobs.find((job) => job.id === selectedJobId)?.ai_analysis && <div className="rounded-xl border border-slate-200 p-3 text-[10px] dark:border-white/10"><b>Technische analyse opdracht</b><div className="mt-1 space-y-1 text-slate-600 dark:text-slate-300">{jobs.find((job) => job.id === selectedJobId)?.ai_analysis?.visible_location && <p><b>Zichtbare locatie:</b> {jobs.find((job) => job.id === selectedJobId)?.ai_analysis?.visible_location}</p>}{jobs.find((job) => job.id === selectedJobId)?.ai_analysis?.indoor_mounting_location && <p><b>Binnenunit:</b> {jobs.find((job) => job.id === selectedJobId)?.ai_analysis?.indoor_mounting_location}</p>}{jobs.find((job) => job.id === selectedJobId)?.ai_analysis?.outdoor_mounting_location && <p><b>Buitenunit:</b> {jobs.find((job) => job.id === selectedJobId)?.ai_analysis?.outdoor_mounting_location}</p>}{jobs.find((job) => job.id === selectedJobId)?.ai_analysis?.accessibility && <p><b>Toegang:</b> {jobs.find((job) => job.id === selectedJobId)?.ai_analysis?.accessibility}</p>}</div><p className="mt-1 text-slate-500">Validatie: {jobs.find((job) => job.id === selectedJobId)?.ai_analysis_validated ? 'gevalideerd' : 'niet gevalideerd'}</p></div>}
              </section>
            )}

            {rightTab === 'vragen' && (
              <section className="space-y-2.5" aria-label="Open vragen voor planning">
                <div><h3 className="text-xs font-bold">Ontbrekende informatie</h3><p className="mt-0.5 text-[10px] text-slate-500">Deze vraag blokkeert alleen dit dossier; de wachtrij gaat verder.</p></div>
                {exceptionsLoading && <p className="text-[10px] text-slate-500">Dossierblokkades ophalen?</p>}
                {selectedExceptions.map((exception) => (
                  <article key={exception.id} className="rounded-xl border border-amber-300/50 bg-amber-50/70 p-3 dark:border-amber-300/20 dark:bg-amber-900/10">
                    <h4 className="text-[11px] font-semibold">{exception.title}</h4>
                    <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-300">De planner heeft deze ontbrekende gegevens uit het dossier vastgesteld. Er is nog geen bericht naar de klant verstuurd.</p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] font-medium text-amber-900 dark:text-amber-100">
                      {exception.reasons.map((reason, index) => <li key={`${exception.id}-${index}`}>{reason}</li>)}
                    </ul>
                  </article>
                ))}
                {questionsLoading && openQuestions.length === 0 && <p className="text-[10px] text-slate-500">Open vragen ophalen…</p>}
                {questionError && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-[10px] text-rose-700 dark:bg-rose-950/30 dark:text-rose-200">{questionError}</p>}
                {!questionsLoading && openQuestions.length === 0 && selectedExceptions.length === 0 && !exceptionsLoading && !questionError && <p className="rounded-lg border border-slate-200 p-3 text-[10px] text-slate-500 dark:border-white/10">Geen open vragen of dossierblokkades geregistreerd.</p>}
                {openQuestions.map((question) => (
                  <article key={question.id} className="rounded-xl border border-amber-300/40 bg-amber-50/60 p-3 dark:border-amber-300/20 dark:bg-amber-900/10">
                    <h4 className="text-[11px] font-semibold">{question.question}</h4>
                    {question.reason && <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-300">Waarom nodig: {question.reason}</p>}
                    {question.suggested_answer && <p className="mt-1 text-[10px] text-violet-700 dark:text-violet-300">AI-suggestie: {question.suggested_answer}</p>}
                    {!readOnlyMode && <><textarea rows={2} value={questionAnswers[question.id] || ''} onChange={(event) => setQuestionAnswers((current) => ({ ...current, [question.id]: event.target.value }))} placeholder="Vul het antwoord in" aria-label={`Antwoord op: ${question.question}`} className="mt-2 w-full resize-y rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10px] dark:border-white/10 dark:bg-[#0E111C]" />
                      <button type="button" disabled={questionSavingId === question.id || !(questionAnswers[question.id] || '').trim()} onClick={() => void saveInlineQuestion(question)} className="mt-2 rounded-lg bg-[#0EA57A] px-3 py-1.5 text-[10px] font-bold text-white disabled:opacity-50 dark:bg-[#54E1B5] dark:text-[#080B14]">{questionSavingId === question.id ? 'Opslaan…' : 'Antwoord opslaan'}</button></>}
                  </article>
                ))}
              </section>
            )}

            {rightTab === 'planning' && (
              <section className="space-y-2.5" aria-label="Planningsresultaat en impact">
                <div><h3 className="text-xs font-bold">Planning en impact</h3><p className="mt-0.5 text-[10px] text-slate-500">Alleen opgeslagen voorstellen en afspraken. Niet gecontroleerde tijdsloten blijven onbekend.</p></div>
                {currentProposal && <article className="rounded-xl border border-[#54E1B5]/35 bg-[#54E1B5]/8 p-3">
                  <div className="flex items-center justify-between gap-2"><b className="text-[11px]">{currentProposal.title || 'Voorstel'}</b><span className="rounded-full bg-white/70 px-2 py-0.5 text-[9px] dark:bg-black/20">{currentProposal.is_simulation ? 'Simulatie' : currentProposal.status}</span></div>
                  <p className="mt-1.5 text-[10px] text-slate-600 dark:text-slate-300">{formatDateBE(currentProposal.start_iso)} · {formatTimeBE(currentProposal.start_iso)}–{formatTimeBE(currentProposal.end_iso)}</p>
                  <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-300">{selectedCrewName || 'Ploeg onbekend'} · {selectedTeam?.warehouse_name || warehouses.find((warehouse) => warehouse.id === currentProposal.warehouse_id)?.name || 'Magazijn onbekend'}</p>
                  {currentProposal.assumptions.length > 0 && <p className="mt-2 text-[10px] text-amber-700 dark:text-amber-200">Aandachtspunten: {currentProposal.assumptions.join(' · ')}</p>}
                  {currentProposal.status === 'voorstel' && !currentProposal.is_simulation && !previewMode && !readOnlyMode && <button type="button" disabled={confirmingAppointmentId === currentProposal.id} onClick={() => void confirmAppointment(currentProposal.id)} className="mt-2 rounded-lg bg-[#0EA57A] px-3 py-1.5 text-[10px] font-bold text-white disabled:opacity-50 dark:bg-[#54E1B5] dark:text-[#080B14]">{confirmingAppointmentId === currentProposal.id ? 'Bevestigen…' : 'Voorstel bevestigen'}</button>}
                </article>}
                {appointmentConfirmError && <p role="alert" className="text-[10px] text-rose-600">{appointmentConfirmError}</p>}
                <div className="space-y-1.5"><h4 className="text-[10px] font-semibold text-slate-500">Werkelijke afspraken · {liveCalendarItems.length}</h4>{liveCalendarItems.filter((appointment) => appointment.job_id !== selectedJobId).slice(0, 5).map((appointment) => <div key={appointment.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-[10px] dark:border-white/10"><span className="truncate">{jobs.find((job) => job.id === appointment.job_id)?.reference_code || appointment.title}</span><span className="shrink-0 text-slate-500">{formatDateBE(appointment.start_iso)} · {appointment.status}</span></div>)}{liveCalendarItems.filter((appointment) => appointment.job_id !== selectedJobId).length === 0 && <p className="text-[10px] text-slate-500">Geen andere afspraken in de geladen kalendergegevens.</p>}</div>
              </section>
            )}

            {rightTab === 'kandidaten' && (
              <>
                {!candidatesVisible || !activeRun ? (
                  <div className="text-xs text-slate-500 dark:text-[#A7B0C5] py-8 text-center">
                    Kandidaatcontroles verschijnen zodra een opgeslagen planningsrun geselecteerd is.
                  </div>
                ) : (
                  <>
                    {(selectedTeam || selectedCandidate) && (
                      <div className="og-selected-team rounded-2xl border border-[#54E1B5]/35 bg-gradient-to-br from-[#54E1B5]/10 to-[#36C9F5]/5 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#0B7A5A] dark:text-[#54E1B5]">Geselecteerde ploeg</div>
                          {selectionKnown && <CheckCircle2 className="h-4 w-4 text-[#0EA57A] dark:text-[#54E1B5]" />}
                        </div>
                        <div className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F3F5FF]">{selectedTeam?.label || selectedCandidate?.technician_name}</div>
                        <div className="mt-1 text-[10px] text-slate-600 dark:text-[#A7B0C5]">
                          {selectedTeam?.warehouse_name || selectedCandidate?.warehouse_name || 'Magazijn niet opgegeven'}
                          {selectedCandidate?.estimated_travel_minutes !== null && selectedCandidate?.estimated_travel_minutes !== undefined ? ` · circa ${selectedCandidate.estimated_travel_minutes} min reistijd` : ''}
                        </div>
                        {selectedChecks.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {selectedChecks.map((check) => <span key={check.rule} className="rounded-full border border-[#54E1B5]/20 bg-white/70 px-2 py-1 text-[9px] text-slate-600 dark:bg-[#0E111C]/70 dark:text-[#A7B0C5]">{check.rule}</span>)}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter kandidaten">
                      {([
                        ['geschikt', `Geschikt ${candidateSummary.eligible}`],
                        ['uitgesloten', `Uitgesloten ${candidateSummary.excluded}`],
                        ['alles', `Alles ${candidateSummary.total}`],
                      ] as const).map(([filter, label]) => (
                        <button
                          key={filter}
                          type="button"
                          onClick={() => { setCandidateFilter(filter); setShowAllCandidates(false); }}
                          aria-pressed={candidateFilter === filter}
                          className={`rounded-lg px-2.5 py-1.5 text-[10px] font-semibold transition-colors ${candidateFilter === filter ? 'bg-[#0EA57A]/12 text-[#087858] dark:bg-[#54E1B5]/12 dark:text-[#54E1B5]' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-[#151927] dark:text-[#A7B0C5] dark:hover:bg-white/8'}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#758096]">
                        <span>{candidateFilter === 'geschikt' ? 'Geschikte kandidaten' : candidateFilter === 'uitgesloten' ? 'Uitgesloten kandidaten' : 'Alle kandidaten'}</span>
                        <span className="font-mono tabular-nums">{candidateList.length}</span>
                      </div>
                      {candidateList.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500 dark:bg-[#151927] dark:text-[#A7B0C5]">Geen kandidaten in deze groep.</p>}
                      {candidateList.slice(0, showAllCandidates ? candidateList.length : 6).map((cand: CandidateEvaluation) => {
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
                                  Reden: {cand.rejection_reasons.slice(0, 2).join(' · ')}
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
                    {candidateList.length > 6 && (
                      <button type="button" onClick={() => setShowAllCandidates((showAll) => !showAll)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-[#A7B0C5] dark:hover:bg-white/5">
                        {showAllCandidates ? 'Toon minder kandidaten' : `Toon alle ${candidateList.length} kandidaten`}
                      </button>
                    )}

                    {teamCombinationsVisible && activeRun.team_combinations.length > 0 && (
                      <details className="group border-t border-slate-200 pt-2 dark:border-white/10">
                        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#758096]">
                          <Users className="h-3.5 w-3.5" />
                          <span>Teamcombinaties ({activeRun.team_combinations.length})</span>
                          <ChevronDown className="ml-auto h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="mt-2 space-y-2">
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
                      </details>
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
                {inspectorEvents.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">Nog geen opgeslagen events.</p>
                ) : (
                  <div className="space-y-2">
                    {inspectorEvents.map((ev) => (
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
