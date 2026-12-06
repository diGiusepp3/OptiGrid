import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  Link2,
  MessageCircle,
  Send,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTimeBE } from '../lib/format';
import type {
  AIQuestion,
  Appointment,
  Job,
  JobCommunication,
  JobPhoto,
  PlanningRun,
  WorkflowEventRecord,
  WorkflowJob,
} from '../types';
import { StatusIndicator } from './ui/OptiGridUI';

interface CustomerJourneyTimelineProps {
  companyId: string;
  jobId: string;
  workflowJob?: WorkflowJob | null;
  job?: Job | null;
  appointments?: Appointment[];
  runs?: PlanningRun[];
}

interface JourneyStep {
  stepNumber: number;
  title: string;
  description: string;
  status: 'voltooid' | 'actief' | 'wachtend' | 'aandacht' | 'mislukt';
  timestamp?: string | null;
  icon: React.ComponentType<{ className?: string }>;
  note?: string;
}

export const CustomerJourneyTimeline: React.FC<CustomerJourneyTimelineProps> = ({
  companyId,
  jobId,
  workflowJob,
  job: propJob,
  appointments: propAppointments = [],
  runs: propRuns = [],
}) => {
  const [loading, setLoading] = useState(true);
  const [job, setJob] = useState<Job | null>(propJob || null);
  const [photos, setPhotos] = useState<JobPhoto[]>([]);
  const [questions, setQuestions] = useState<AIQuestion[]>([]);
  const [communications, setCommunications] = useState<JobCommunication[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>(propAppointments);
  const [runs, setRuns] = useState<PlanningRun[]>(propRuns);
  const [events, setEvents] = useState<WorkflowEventRecord[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      api.getJobDetails(jobId).catch(() => null),
      api.getWorkflowJobEvents(jobId, companyId).catch(() => ({ events: [] })),
    ]).then(([details, evRes]) => {
      if (!active) return;
      if (details) {
        setJob(details.job);
        setPhotos(details.photos || []);
        setQuestions(details.questions || []);
        setCommunications(details.communications || []);
        setAppointments(details.appointments || []);
        setRuns(details.runs || []);
      }
      setEvents(evRes?.events || []);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [companyId, jobId]);

  const hasEvent = (key: string) => events.find((e) => e.step_id === key);
  const wfStatus = workflowJob?.workflow_status || (job as any)?.workflow_status || 'nieuw_binnengekomen';
  const openQuestions = questions.filter((q) => q.status === 'open');
  const latestRun = runs[0];
  const confirmedAppt = appointments.find((a) => a.status === 'bevestigd');
  const adviceApprovedEv = hasEvent('planning_advice_approved');
  const adviceGeneratedEv = hasEvent('planning_advice_generated');
  const adviceAdjustedEv = hasEvent('planning_advice_adjusted');
  const bookingConfirmedEv = events.find((e) => e.step_id === 'customer_booking_confirmed');
  const hasAddress = Boolean(job?.installation_address || job?.city);
  const hasIndoorScope = Boolean(job?.indoor_unit_count && job.indoor_unit_count >= 1 && job.indoor_unit_count <= 50);
  const inboundWa = communications.filter((c) => c.direction === 'inkomend');
  const outboundWa = communications.filter((c) => c.direction === 'uitgaand');
  const inviteFailed = events.some((e) => e.message.toLowerCase().includes('niet verzonden') || e.message.toLowerCase().includes('mislukt'));

  const steps: JourneyStep[] = [
    {
      stepNumber: 1,
      title: 'Offerte of werkbon ontvangen',
      description: `Dossier ${job?.reference_code || workflowJob?.reference_code || '—'} geregistreerd in OptiGrid.`,
      status: 'voltooid',
      timestamp: job?.created_at || null,
      icon: FileCheck2,
    },
    {
      stepNumber: 2,
      title: 'Installatieadres & contactgegevens gecontroleerd',
      description: hasAddress ? `${job?.installation_address || ''} ${job?.postal_code || ''} ${job?.city || ''}`.trim() : 'Adres nog aan te vullen.',
      status: hasAddress ? 'voltooid' : 'aandacht',
      icon: UserCheck,
    },
    {
      stepNumber: 3,
      title: 'Binnenunits & scope vastgesteld',
      description: hasIndoorScope ? `${job?.indoor_unit_count} binnenunit(s) geregistreerd; controleer de bedrijfsgrens.` : `Aantal binnenunits: ${job?.indoor_unit_count ?? 'onbekend'} (validatie vereist).`,
      status: hasIndoorScope ? 'voltooid' : 'aandacht',
      icon: Sparkles,
    },
    {
      stepNumber: 4,
      title: 'Werffoto aanwezig ter documentatie',
      description: photos.length > 0 ? `${photos.length} werffoto('s) gekoppeld aan dossier.` : 'Werffoto vereist vóór AI Planner-start.',
      status: photos.length > 0 ? 'voltooid' : 'aandacht',
      timestamp: photos[0]?.created_at || null,
      icon: Camera,
      note: 'Foto-aanwezigheid gecontroleerd; visuele route-inhoud wordt door werkvoorbereider geverifieerd.',
    },
    {
      stepNumber: 5,
      title: 'In voorbereiding genomen',
      description: 'Werkbon gecontroleerd door werkvoorbereiding.',
      status: wfStatus !== 'nieuw_binnengekomen' ? 'voltooid' : 'wachtend',
      icon: Clock,
    },
    {
      stepNumber: 6,
      title: 'Open AI-vragen beantwoord',
      description: openQuestions.length === 0 ? 'Geen blokkerende technische vragen open.' : `${openQuestions.length} open technische vraag/vragen vereisen antwoord.`,
      status: openQuestions.length === 0 ? 'voltooid' : 'aandacht',
      icon: AlertTriangle,
    },
    {
      stepNumber: 7,
      title: 'Verplaatst naar AI Planner',
      description: 'Dossier vrijgegeven voor deterministische planningscontrole.',
      status: ['ai_planner', 'in_afwachting', 'ingepland'].includes(wfStatus) || Boolean(latestRun) ? 'voltooid' : 'wachtend',
      icon: Sparkles,
    },
    {
      stepNumber: 8,
      title: 'Deterministische planningsrun uitgevoerd',
      description: latestRun ? latestRun.summary_text : 'Wacht op eerste planningsberekening.',
      status: latestRun
        ? latestRun.status === 'voltooid'
          ? 'voltooid'
          : latestRun.status === 'bezig'
            ? 'actief'
            : 'aandacht'
        : 'wachtend',
      timestamp: latestRun?.completed_at || latestRun?.started_at || null,
      icon: Sparkles,
    },
    {
      stepNumber: 9,
      title: 'Planningsadvies gegenereerd',
      description: adviceGeneratedEv ? 'Adviesversie opgesteld met duur, geschikte ploegen en aannames.' : 'Nog geen adviesversie opgeslagen.',
      status: adviceGeneratedEv ? 'voltooid' : 'wachtend',
      timestamp: adviceGeneratedEv?.timestamp || null,
      icon: FileCheck2,
    },
    {
      stepNumber: 10,
      title: 'Eventuele aanpassing door planner',
      description: adviceAdjustedEv ? 'Duur of ploegselectie herzien en opnieuw gevalideerd.' : 'Geen handmatige aanpassing geregistreerd.',
      status: adviceAdjustedEv ? 'voltooid' : 'wachtend',
      timestamp: adviceAdjustedEv?.timestamp || null,
      icon: UserCheck,
    },
    {
      stepNumber: 11,
      title: 'Expliciete goedkeuring planningsadvies',
      description: adviceApprovedEv ? 'Advies goedgekeurd door bevoegde medewerker.' : 'Wacht op goedkeuring (Approve) in de Planning Workflow.',
      status: adviceApprovedEv ? 'voltooid' : wfStatus === 'ai_planner' ? 'actief' : 'wachtend',
      timestamp: adviceApprovedEv?.timestamp || null,
      icon: CheckCircle2,
    },
    {
      stepNumber: 12,
      title: 'Persoonlijke boekingslink aangemaakt',
      description: adviceApprovedEv ? 'Token-gebaseerde boekingslink /boeken/:token gegenereerd.' : 'Wordt aangemaakt bij goedkeuring.',
      status: adviceApprovedEv ? 'voltooid' : 'wachtend',
      timestamp: adviceApprovedEv?.timestamp || null,
      icon: Link2,
    },
    {
      stepNumber: 13,
      title: 'Uitnodiging verstuurd naar klant',
      description: outboundWa.length > 0
        ? `${outboundWa.length} uitgaand(e) bericht(en) geregistreerd (WhatsApp/simulatie).`
        : inviteFailed
          ? 'Uitnodiging via WhatsApp mislukt — aparte boekingslink blijft wel beschikbaar.'
          : 'Uitnodiging nog niet verzonden of wacht op klanttoestemming.',
      status: outboundWa.length > 0 ? 'voltooid' : inviteFailed ? 'mislukt' : 'wachtend',
      timestamp: outboundWa[0]?.created_at || null,
      icon: Send,
    },
    {
      stepNumber: 14,
      title: 'Klant bekijkt & kiest tijdslot',
      description: inboundWa.length > 0
        ? `Klantreactie ontvangen (${inboundWa.length} bericht(en)).`
        : wfStatus === 'in_afwachting'
          ? 'Klant kan actuele dagdelen (Voormiddag / Namiddag / Dag) kiezen.'
          : wfStatus === 'ingepland'
            ? 'Tijdslot gekozen door klant.'
            : 'Nog niet aangeboden aan klant.',
      status: wfStatus === 'ingepland' || bookingConfirmedEv || confirmedAppt ? 'voltooid' : wfStatus === 'in_afwachting' ? 'actief' : 'wachtend',
      icon: MessageCircle,
    },
    {
      stepNumber: 15,
      title: 'Definitieve afspraak vastgelegd',
      description: confirmedAppt
        ? `Bevestigd: ${formatDateTimeBE(confirmedAppt.start_iso)} → ${formatDateTimeBE(confirmedAppt.end_iso)}`
        : 'Nog geen definitieve bevestigde afspraak.',
      status: confirmedAppt ? 'voltooid' : 'wachtend',
      timestamp: confirmedAppt?.created_at || bookingConfirmedEv?.timestamp || null,
      icon: CalendarCheck,
    },
    {
      stepNumber: 16,
      title: 'Installatieroute & bevestiging afgerond',
      description: confirmedAppt
        ? 'Afspraak staat op de kalender; bevestigingscommunicatie afzonderlijk gelogd.'
        : 'Wordt afgerond na definitieve boeking door klant of planner.',
      status: confirmedAppt ? 'voltooid' : 'wachtend',
      icon: CheckCircle2,
    },
  ];

  const completedCount = steps.filter((s) => s.status === 'voltooid').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927]/70 p-4">
        <div>
          <div className="text-xs font-semibold text-slate-900 dark:text-[#F3F5FF]">
            Klantreis · 16 werkbonstappen (werkelijke backendstatus)
          </div>
          <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5] mt-0.5">
            Communicatie- en boekingsstatus worden strikt gescheiden weergegeven.
          </div>
        </div>
        <StatusIndicator
          label={`${completedCount} / 16 afgerond`}
          tone={completedCount === 16 ? 'mint' : completedCount >= 7 ? 'cyan' : 'amber'}
        />
      </div>

      {loading ? (
        <div className="text-xs text-slate-500 dark:text-[#A7B0C5] py-6 text-center">
          Werkbon-tijdlijn laden...
        </div>
      ) : (
        <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-white/10">
          {steps.map((step) => {
            const Icon = step.icon;
            const dotClass =
              step.status === 'voltooid'
                ? 'bg-[#0EA57A] dark:bg-[#54E1B5] border-[#0EA57A]/30 text-[#080B14]'
                : step.status === 'actief'
                  ? 'bg-[#635BFF] dark:bg-[#8275FF] border-[#8275FF]/40 text-white'
                  : step.status === 'mislukt'
                    ? 'bg-rose-500 border-rose-400 text-white'
                    : step.status === 'aandacht'
                      ? 'bg-amber-500 border-amber-400 text-[#080B14]'
                      : 'bg-slate-200 dark:bg-[#1C2132] border-slate-300 dark:border-white/15 text-slate-500 dark:text-[#758096]';
            return (
              <div key={step.stepNumber} className="relative flex items-start gap-3">
                <div
                  className={`-left-5 relative w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${dotClass}`}
                >
                  <Icon className="w-3 h-3" />
                </div>
                <div className="flex-1 min-w-0 rounded-xl border border-slate-200/80 dark:border-white/8 bg-white dark:bg-[#151927]/75 px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-[#F3F5FF]">
                      <span className="font-mono text-[11px] text-slate-400 dark:text-[#758096] mr-1.5">
                        #{String(step.stepNumber).padStart(2, '0')}
                      </span>
                      {step.title}
                    </div>
                    {step.timestamp && (
                      <span className="text-[10px] font-mono text-slate-400 dark:text-[#758096]">
                        {formatDateTimeBE(step.timestamp)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-[#A7B0C5] mt-1">{step.description}</p>
                  {step.note && (
                    <p className="text-[10px] text-slate-400 dark:text-[#758096] mt-1 italic">{step.note}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
