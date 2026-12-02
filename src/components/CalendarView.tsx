import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  GitCommitHorizontal,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DataSet } from 'vis-data';
import { Timeline } from 'vis-timeline/standalone';
import 'vis-timeline/styles/vis-timeline-graph2d.min.css';
import { formatDateBE, formatDuration, formatTimeBE } from '../lib/format';
import type { Appointment, Job, Team, Technician, Warehouse } from '../types';
import { CustomerJourneyTimeline } from './CustomerJourneyTimeline';
import { Modal } from './ui/OptiGridUI';

type CalendarMode = 'dag' | 'week' | 'maand' | 'jaar' | 'technieker' | 'team' | 'dagdelen';

interface CalendarViewProps {
  appointments: Appointment[];
  jobs: Job[];
  technicians: Technician[];
  teams: Team[];
  warehouses: Warehouse[];
  onMoveAppointment: (appointmentId: string, startIso: string, endIso: string, technicianIds?: string[]) => Promise<void>;
  onCreateAppointment: (job: Job, dateYmd: string, technicianIds: string[], daypart?: 'VM' | 'NM' | 'DAG') => Promise<void>;
  onUpdateStatus: (appointmentId: string, status: 'voorstel' | 'gereserveerd' | 'bevestigd') => Promise<void>;
  onDeleteAppointment: (appointmentId: string) => Promise<void>;
  onOpenJobDossier: (jobId: string) => void;
  companyId?: string;
}

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalBrusselsIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}:00`;
}

function getMonday(d: Date): Date {
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
  copy.setDate(diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function getDaypartLabel(startIso: string, endIso: string): 'VM' | 'NM' | 'DAG' | 'FLEX' {
  const sH = Number(startIso.slice(11, 13));
  const eH = Number(endIso.slice(11, 13));
  if (!Number.isFinite(sH) || !Number.isFinite(eH)) return 'FLEX';
  if (sH <= 9 && eH >= 15) return 'DAG';
  if (sH < 12 && eH <= 13) return 'VM';
  if (sH >= 12) return 'NM';
  return 'FLEX';
}

const NL_MONTHS = [
  'januari', 'februari', 'maart', 'april', 'mei', 'juni',
  'juli', 'augustus', 'september', 'oktober', 'november', 'december',
];
const NL_DAYS_SHORT = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
const TECHNICIAN_COLOR_PALETTE = [
  '#54E1B5', '#36C9F5', '#8275FF', '#F5B942', '#EF72BD', '#568EFF',
  '#22C55E', '#F97316', '#14B8A6', '#84CC16', '#6366F1', '#64748B',
];

function getTechnicianColor(technician?: Technician): string {
  const savedColor = (technician as (Technician & { calendar_color?: string }) | undefined)?.calendar_color;
  if (savedColor && /^#[0-9a-f]{6}$/i.test(savedColor)) return savedColor;
  const key = technician?.id || technician?.name || 'default';
  const hash = Array.from(key).reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
  return TECHNICIAN_COLOR_PALETTE[hash % TECHNICIAN_COLOR_PALETTE.length];
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  appointments,
  jobs,
  technicians,
  teams,
  warehouses,
  onMoveAppointment,
  onCreateAppointment,
  onUpdateStatus,
  onDeleteAppointment,
  onOpenJobDossier,
  companyId,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timelineElRef = useRef<HTMLDivElement | null>(null);
  const timelineInstanceRef = useRef<Timeline | null>(null);

  const [mode, setMode] = useState<CalendarMode>('dagdelen');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [warehouseFilter, setWarehouseFilter] = useState<string>('all');
  const [showUnplanned, setShowUnplanned] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [selectedApptId, setSelectedApptId] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [moveFeedback, setMoveFeedback] = useState<{ kind: 'checking' | 'success'; message: string } | null>(null);
  const [journeyJobId, setJourneyJobId] = useState<string | null>(null);

  const filteredAppointments = useMemo(() => {
    return appointments.filter((a) => {
      if (warehouseFilter === 'all') return true;
      if (a.warehouse_id === warehouseFilter) return true;
      return a.technician_ids.some((tid) => {
        const t = technicians.find((x) => x.id === tid);
        return t?.main_warehouse_id === warehouseFilter;
      });
    });
  }, [appointments, warehouseFilter, technicians]);

  const unplannedJobs = useMemo(
    () => jobs.filter((j) => !j.archived && ['ongepland', 'wacht_op_info', 'uitzondering'].includes(j.planning_status)),
    [jobs],
  );

  const navigateStep = (dir: -1 | 1) => {
    const d = new Date(cursorDate);
    if (mode === 'dag') d.setDate(d.getDate() + dir);
    else if (mode === 'week' || mode === 'technieker' || mode === 'team' || mode === 'dagdelen') d.setDate(d.getDate() + dir * 7);
    else if (mode === 'maand') d.setMonth(d.getMonth() + dir);
    else d.setFullYear(d.getFullYear() + dir);
    setCursorDate(d);
  };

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

  const handleDropOnDate = async (e: React.DragEvent, targetYmd: string, targetTechId?: string, targetDaypart?: 'VM' | 'NM' | 'DAG') => {
    e.preventDefault();
    setConflictError(null);
    const apptId = e.dataTransfer.getData('text/appt-id');
    const jobId = e.dataTransfer.getData('text/job-id');

    try {
      if (apptId) {
        const appt = appointments.find((a) => a.id === apptId);
        if (!appt) return;
        const startTime = targetDaypart ? (targetDaypart === 'NM' ? '13:00:00' : '08:00:00') : appt.start_iso.slice(11, 19) || '08:00:00';
        const endTime = targetDaypart ? (targetDaypart === 'VM' ? '12:00:00' : '17:00:00') : appt.end_iso.slice(11, 19) || '12:00:00';
        const nextTechs = targetTechId ? [targetTechId] : appt.technician_ids;
        const nextStart = `${targetYmd}T${startTime}`;
        const nextEnd = `${targetYmd}T${endTime}`;
        setMoveFeedback({ kind: 'checking', message: 'Herplanning controleren...' });
        await onMoveAppointment(apptId, nextStart, nextEnd, nextTechs);
        setMoveFeedback({
          kind: 'success',
          message: `Herplanning bevestigd: ${formatDateBE(targetYmd)} · ${formatTimeBE(nextStart)}–${formatTimeBE(nextEnd)} · ${nextTechs.map((id) => technicians.find((t) => t.id === id)?.name || 'Onbekend').join(', ') || 'geen technieker'}`,
        });
      } else if (jobId) {
        const job = jobs.find((j) => j.id === jobId);
        if (!job) return;
        const techIds = targetTechId ? [targetTechId] : technicians[0] ? [technicians[0].id] : [];
        if (techIds.length === 0) {
          setConflictError('Voeg eerst minstens één technieker toe om een opdracht in te plannen.');
          return;
        }
        await onCreateAppointment(job, targetYmd, techIds, targetDaypart);
      }
    } catch (err: any) {
      setMoveFeedback(null);
      setConflictError(`OptiGrid heeft de wijziging geweigerd: ${err.message || 'de planningscontrole is mislukt.'}`);
    }
  };

  const weekDays = useMemo(() => {
    const mon = getMonday(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const monthDays = useMemo(() => {
    const first = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const startMon = getMonday(first);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(startMon);
      d.setDate(startMon.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  useEffect(() => {
    if (mode !== 'technieker' && mode !== 'team') {
      if (timelineInstanceRef.current) {
        timelineInstanceRef.current.destroy();
        timelineInstanceRef.current = null;
      }
      return;
    }

    const host = timelineElRef.current;
    if (!host) return;

    const visibleTechs = technicians.filter(
      (t) => warehouseFilter === 'all' || t.main_warehouse_id === warehouseFilter,
    );

    const groupsData =
      mode === 'technieker'
        ? visibleTechs.map((t) => {
            const whName = warehouses.find((w) => w.id === t.main_warehouse_id)?.name || '—';
            return {
              id: t.id,
              content: t.name,
              subtext: `${whName} · ${t.daily_capacity_hours ?? 8}u/dag`,
              color: getTechnicianColor(t),
            };
          })
        : teams.map((tm) => ({
            id: tm.id,
            content: tm.name,
            subtext:
              tm.member_ids
                .map((id) => technicians.find((t) => t.id === id)?.name)
                .filter(Boolean)
                .join(', ') || 'Geen leden',
            color: getTechnicianColor(technicians.find((technician) => tm.member_ids.includes(technician.id))),
          }));

    if (groupsData.length === 0) {
      if (timelineInstanceRef.current) {
        timelineInstanceRef.current.destroy();
        timelineInstanceRef.current = null;
      }
      return;
    }

    const itemsArray: any[] = [];
    for (const appt of filteredAppointments) {
      const cls = appt.is_simulation
        ? 'og-status-simulatie'
        : appt.status === 'bevestigd'
          ? 'og-status-bevestigd'
          : appt.status === 'gereserveerd'
            ? 'og-status-gereserveerd'
            : 'og-status-voorstel';

      const blockCode = getDaypartLabel(appt.start_iso, appt.end_iso);
      const label = `[${blockCode}] ${appt.title}`;

      if (mode === 'technieker') {
        const targetGroups = appt.technician_ids.filter((tid) => groupsData.some((g) => g.id === tid));
        const assignGroup = targetGroups[0];
        if (!assignGroup) continue;
        itemsArray.push({
          id: appt.id,
          group: assignGroup,
          content: label,
          start: new Date(appt.start_iso),
          end: new Date(appt.end_iso),
          className: cls,
          style: `border-left: 5px solid ${getTechnicianColor(technicians.find((technician) => technician.id === appt.technician_ids[0]))}`,
          title: `${appt.title} (${formatTimeBE(appt.start_iso)}–${formatTimeBE(appt.end_iso)})`,
        });
      } else {
        const matchingTeam =
          teams.find((tm) => tm.id === appt.team_id) ||
          teams.find((tm) => tm.member_ids.some((m) => appt.technician_ids.includes(m)));
        if (!matchingTeam) continue;
        itemsArray.push({
          id: appt.id,
          group: matchingTeam.id,
          content: label,
          start: new Date(appt.start_iso),
          end: new Date(appt.end_iso),
          className: cls,
          style: `border-left: 5px solid ${getTechnicianColor(technicians.find((technician) => technician.id === appt.technician_ids[0]))}`,
          title: `${appt.title} (${formatTimeBE(appt.start_iso)}–${formatTimeBE(appt.end_iso)})`,
        });
      }
    }

    const groupsDs = new DataSet(groupsData);
    const itemsDs = new DataSet(itemsArray);

    const mon = getMonday(cursorDate);
    const winStart = new Date(mon);
    winStart.setHours(6, 0, 0, 0);
    const winEnd = new Date(mon);
    winEnd.setDate(winEnd.getDate() + 5);
    winEnd.setHours(20, 0, 0, 0);

    if (timelineInstanceRef.current) {
      timelineInstanceRef.current.destroy();
      timelineInstanceRef.current = null;
    }

    const timeline = new Timeline(host, itemsDs, groupsDs, {
      locale: 'nl',
      stack: true,
      editable: {
        updateTime: true,
        updateGroup: mode === 'technieker',
        add: false,
        remove: false,
      },
      snap: (date: Date) => {
        const ms = 30 * 60 * 1000;
        return new Date(Math.round(date.getTime() / ms) * ms);
      },
      start: winStart,
      end: winEnd,
      minHeight: 460,
      margin: { item: 8, axis: 6 },
      orientation: 'top',
      groupTemplate: (group: any) => {
        const wrap = document.createElement('div');
        if (!group) return wrap;
        const title = document.createElement('div');
        title.className = 'font-semibold text-xs';
        title.textContent = group.content || '';
        const colorMark = document.createElement('span');
        colorMark.setAttribute('aria-hidden', 'true');
        colorMark.style.cssText = `display:inline-block;width:9px;height:9px;border-radius:9999px;background:${group.color || '#64748B'};margin-right:6px;`;
        title.prepend(colorMark);
        const sub = document.createElement('div');
        sub.className = 'text-[10px] opacity-70';
        sub.textContent = group.subtext || '';
        wrap.appendChild(title);
        wrap.appendChild(sub);
        return wrap;
      },
      template: (item: any) => {
        const wrap = document.createElement('div');
        wrap.className = 'px-1 py-0.5 truncate';
        wrap.textContent = item.content || '';
        return wrap;
      },
      onMove: (item: any, callback: (it: any | null) => void) => {
        const apptId = String(item.id);
        const startIso = toLocalBrusselsIso(new Date(item.start));
        const endIso = toLocalBrusselsIso(new Date(item.end || new Date(new Date(item.start).getTime() + 4 * 3600000)));
        const orig = appointments.find((a) => a.id === apptId);
        const nextTechIds = mode === 'technieker' && item.group ? [String(item.group)] : orig?.technician_ids;
        setConflictError(null);
        setMoveFeedback({ kind: 'checking', message: 'Herplanning controleren...' });
        onMoveAppointment(apptId, startIso, endIso, nextTechIds)
          .then(() => {
            const dateLabel = formatDateBE(toYmd(new Date(startIso)));
            const techNames = (nextTechIds || [])
              .map((id) => technicians.find((t) => t.id === id)?.name || 'Onbekend')
              .join(', ');
            setMoveFeedback({
              kind: 'success',
              message: `Herplanning bevestigd: ${dateLabel} · ${formatTimeBE(startIso)}–${formatTimeBE(endIso)} · ${techNames || 'teamplanning'}`,
            });
            callback(item);
          })
          .catch((err: any) => {
            setMoveFeedback(null);
            setConflictError(`OptiGrid heeft de wijziging geweigerd: ${err?.message || 'de planningscontrole heeft een conflict gevonden.'}`);
            callback(null);
          });
      },
    });

    timeline.on('select', (props: { items: string[] }) => {
      if (props.items && props.items.length > 0) {
        setSelectedApptId(String(props.items[0]));
      }
    });

    timelineInstanceRef.current = timeline;

    return () => {
      timeline.destroy();
      timelineInstanceRef.current = null;
    };
  }, [mode, filteredAppointments, technicians, teams, warehouses, warehouseFilter, cursorDate, appointments, onMoveAppointment]);

  const statusClasses = (appt: Appointment) => {
    if (appt.is_simulation) {
      if (appt.created_by === 'OptiGrid WhatsApp' && appt.status === 'gereserveerd') {
        return 'border-dashed border-sky-500 bg-sky-50/90 dark:bg-sky-950/40 text-sky-950 dark:text-sky-100';
      }
      if (appt.created_by === 'OptiGrid WhatsApp' && appt.status === 'bevestigd') {
        return 'border-dashed border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100';
      }
      return 'border-dashed border-[#8275FF] bg-[#8275FF]/10 text-violet-950 dark:text-[#F3F5FF]';
    }
    if (appt.status === 'bevestigd') {
      return 'border-[#0EA57A]/60 dark:border-[#54E1B5]/50 bg-emerald-50/90 dark:bg-[#54E1B5]/12 text-emerald-950 dark:text-[#F3F5FF]';
    }
    if (appt.status === 'gereserveerd') {
      return 'border-[#0284C7]/60 dark:border-[#36C9F5]/50 bg-sky-50/90 dark:bg-[#36C9F5]/12 text-sky-950 dark:text-[#F3F5FF]';
    }
    return 'border-[#D97706]/60 dark:border-[#F5B942]/50 bg-amber-50/85 dark:bg-[#F5B942]/12 text-amber-950 dark:text-[#FEF3C7]';
  };

  const renderAppointmentChip = (appt: Appointment) => {
    const assignedTechnicians = appt.technician_ids.map((id) => technicians.find((t) => t.id === id));
    const techNames = assignedTechnicians.map((technician) => technician?.name || 'Technieker').join(', ');
    const primaryColor = getTechnicianColor(assignedTechnicians[0]);
    const daypart = getDaypartLabel(appt.start_iso, appt.end_iso);

    return (
      <div
        key={appt.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/appt-id', appt.id);
        }}
        onClick={() => setSelectedApptId(appt.id)}
        className={`rounded-xl border border-l-4 p-2.5 text-xs cursor-grab active:cursor-grabbing transition-all hover:shadow-sm ${statusClasses(appt)}`}
        style={{ borderLeftColor: primaryColor }}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono text-[10px] font-semibold tabular-nums">
            {daypart} · {formatTimeBE(appt.start_iso)}–{formatTimeBE(appt.end_iso)}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wide opacity-80">
            {appt.created_by === 'OptiGrid WhatsApp'
              ? appt.status === 'gereserveerd'
                ? 'Testres.'
                : 'Testafspr.'
              : appt.is_simulation
                ? 'Simulatie'
                : appt.status}
          </span>
        </div>
        <div className="font-semibold truncate mt-0.5">{appt.title}</div>
        <div className="text-[11px] opacity-80 truncate">{techNames || 'Geen technieker'}</div>
      </div>
    );
  };

  const selectedAppt = appointments.find((a) => a.id === selectedApptId) || null;
  const journeyJob = journeyJobId ? jobs.find((j) => j.id === journeyJobId) || null : null;

  return (
    <div
      ref={containerRef}
      className={`flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E111C] overflow-hidden shadow-sm ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none' : 'h-[calc(100vh-7rem)] min-h-[680px]'
      }`}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#151927]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0E111C] text-xs font-semibold text-slate-900 dark:text-[#F3F5FF] hover:border-[#54E1B5]/40"
          >
            Vandaag
          </button>
          <div className="flex items-center rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0E111C]">
            <button type="button" onClick={() => navigateStep(-1)} aria-label="Vorige periode" className="p-1.5 text-slate-600 dark:text-[#A7B0C5] hover:text-slate-900 dark:hover:text-white">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => navigateStep(1)} aria-label="Volgende periode" className="p-1.5 text-slate-600 dark:text-[#A7B0C5] hover:text-slate-900 dark:hover:text-white">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <span className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF] ml-1 capitalize">
            {mode === 'jaar'
              ? cursorDate.getFullYear()
              : mode === 'week' || mode === 'dagdelen'
                ? `${weekDays[0].toLocaleDateString('nl-BE', { day: 'numeric', month: 'short' })} – ${weekDays[4].toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' })}`
                : `${NL_MONTHS[cursorDate.getMonth()]} ${cursorDate.getFullYear()}`}
          </span>
        </div>

        {/* View switcher */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#080B14] border border-slate-200/80 dark:border-white/10">
          {([
            ['dagdelen', 'Week · dagdelen'],
            ['technieker', 'Tijdlijn'],
            ['team', 'Team'],
            ['week', 'Week'],
            ['dag', 'Dag'],
            ['maand', 'Maand'],
            ['jaar', 'Jaar'],
          ] as [CalendarMode, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === id
                  ? 'bg-white dark:bg-[#151927] text-[#0B7A5A] dark:text-[#54E1B5] shadow-xs'
                  : 'text-slate-600 dark:text-[#A7B0C5] hover:text-slate-900 dark:hover:text-[#F3F5FF]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Filters & Actions */}
        <div className="flex items-center gap-2">
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            aria-label="Filter op magazijn"
            className="rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0E111C] px-2.5 py-1.5 text-xs text-slate-900 dark:text-[#F3F5FF]"
          >
            <option value="all">Alle magazijnen</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowUnplanned((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
              showUnplanned
                ? 'border-[#0EA57A] dark:border-[#54E1B5] bg-[#0EA57A]/12 dark:bg-[#54E1B5]/12 text-[#0B7A5A] dark:text-[#54E1B5]'
                : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-[#A7B0C5]'
            }`}
          >
            {showUnplanned ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
            Ongepland ({unplannedJobs.length})
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Volledig scherm"
            className="p-2 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0E111C] text-slate-600 dark:text-[#A7B0C5]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Conflict Alert */}
      {conflictError && (
        <div className="px-4 py-2.5 bg-rose-50 dark:bg-[#F46B6B]/12 border-b border-rose-200 dark:border-[#F46B6B]/30 flex items-center justify-between text-xs text-rose-800 dark:text-[#F3F5FF]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500 dark:text-[#F46B6B] shrink-0" />
            <span>{conflictError}</span>
          </div>
          <button type="button" onClick={() => setConflictError(null)} className="underline font-semibold">
            Sluiten
          </button>
        </div>
      )}
      {moveFeedback && (
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-2.5 border-b flex items-center gap-2 text-xs ${
            moveFeedback.kind === 'checking'
              ? 'bg-sky-50 dark:bg-[#36C9F5]/12 border-sky-200 dark:border-[#36C9F5]/30 text-sky-800 dark:text-[#F3F5FF]'
              : 'bg-emerald-50 dark:bg-[#54E1B5]/12 border-emerald-200 dark:border-[#54E1B5]/30 text-emerald-800 dark:text-[#F3F5FF]'
          }`}
        >
          {moveFeedback.kind === 'checking' ? (
            <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
          ) : (
            <Check className="w-4 h-4 text-[#0EA57A] dark:text-[#54E1B5]" />
          )}
          <span>{moveFeedback.message}</span>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Collapsible Unplanned Jobs Drawer */}
        {showUnplanned && (
          <div className="w-64 shrink-0 border-r border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#080B14] flex flex-col">
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-[#F3F5FF]">
              Ongeplande opdrachten
            </div>
            <div className="flex-1 overflow-y-auto og-scrollbar p-3 space-y-2">
              <div className="text-[11px] text-slate-500 dark:text-[#758096] mb-2">
                Sleep een opdracht naar de tijdlijn of een kalenderdag.
              </div>
              {unplannedJobs.length === 0 ? (
                <div className="text-xs text-slate-400 py-6 text-center">Geen ongeplande opdrachten.</div>
              ) : (
                unplannedJobs.map((job) => (
                  <div
                    key={job.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/job-id', job.id)}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] p-2.5 text-xs cursor-grab active:cursor-grabbing hover:border-[#54E1B5]/50"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenJobDossier(job.id)}
                        className="font-mono font-bold text-[11px] text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
                      >
                        {job.reference_code}
                      </button>
                      <span className="text-[10px] text-slate-500 dark:text-[#758096]">{job.planning_status}</span>
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-[#F3F5FF] truncate mt-0.5">
                      {job.customer_name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#A7B0C5] truncate">
                      {job.postal_code} {job.city} · {formatDuration(job.estimated_duration_minutes)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Calendar Grid / Vis Timeline Area */}
        <div className="flex-1 min-w-0 overflow-auto og-scrollbar p-4">
          {mode === 'dagdelen' && (
            <div className="h-full overflow-auto rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E111C]">
              <div className="min-w-[1360px]">
                <div className="sticky top-0 z-20 grid grid-cols-[220px_repeat(5,minmax(220px,1fr))] border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#151927]">
                  <div className="sticky left-0 z-30 flex items-center px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#A7B0C5] bg-slate-50 dark:bg-[#151927]">Technieker</div>
                  {weekDays.slice(0, 5).map((day, idx) => (
                    <div key={toYmd(day)} className="border-l border-slate-200 dark:border-white/10 text-center">
                      <div className="py-2 text-xs font-semibold capitalize text-slate-800 dark:text-[#F3F5FF]">{NL_DAYS_SHORT[idx]} {day.getDate()} {NL_MONTHS[day.getMonth()]}</div>
                      <div className="grid grid-cols-2 border-t border-slate-200 dark:border-white/10 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#A7B0C5]">
                        <div className="py-1.5">VM · voormiddag</div><div className="border-l border-slate-200 dark:border-white/10 py-1.5">NM · namiddag</div>
                      </div>
                    </div>
                  ))}
                </div>
                {technicians.filter((t) => warehouseFilter === 'all' || t.main_warehouse_id === warehouseFilter).map((technician) => {
                  const weekStart = toYmd(weekDays[0]);
                  const weekEnd = toYmd(weekDays[4]);
                  const techAppointments = filteredAppointments.filter((appt) => appt.technician_ids.includes(technician.id) && appt.start_iso.slice(0, 10) >= weekStart && appt.start_iso.slice(0, 10) <= weekEnd);
                  const warehouseName = warehouses.find((warehouse) => warehouse.id === technician.main_warehouse_id)?.name;
                  return (
                    <div key={technician.id} className="grid grid-cols-[220px_repeat(5,minmax(220px,1fr))] border-b border-slate-200/80 dark:border-white/8 last:border-b-0">
                      <div className="sticky left-0 z-10 flex min-w-0 items-center gap-2 border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E111C] px-3 py-3">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: getTechnicianColor(technician) }} />
                        <div className="min-w-0"><div className="truncate text-xs font-semibold text-slate-900 dark:text-[#F3F5FF]">{technician.name}</div><div className="truncate text-[10px] text-slate-500 dark:text-[#A7B0C5]">{warehouseName || 'Geen magazijn'} · {technician.daily_capacity_hours ?? 8}u/dag</div></div>
                      </div>
                      {weekDays.slice(0, 5).map((day) => {
                        const ymd = toYmd(day);
                        const dayAppointments = techAppointments.filter((appt) => appt.start_iso.slice(0, 10) === ymd);
                        const today = ymd === toYmd(new Date());
                        const occupancy = (['VM', 'NM'] as const).map((part) => dayAppointments.some((appt) => {
                          const block = getDaypartLabel(appt.start_iso, appt.end_iso);
                          return block === 'DAG' || block === part || (block === 'FLEX' && (part === 'VM' ? Number(appt.start_iso.slice(11, 13)) < 12 : Number(appt.start_iso.slice(11, 13)) >= 12));
                        }));
                        const fullDayAppointments = dayAppointments.filter((appt) => getDaypartLabel(appt.start_iso, appt.end_iso) === 'DAG');
                        return (
                          <div key={ymd} className={`grid grid-cols-2 items-stretch border-l border-slate-200/80 dark:border-white/8 ${today ? 'bg-[#54E1B5]/[0.04]' : ''}`}>
                            {fullDayAppointments.map((appt) => {
                              const job = jobs.find((entry) => entry.id === appt.job_id);
                              const statusLabel = appt.is_simulation ? 'Voorstel' : appt.status === 'bevestigd' ? 'Bevestigd' : appt.status === 'gereserveerd' ? 'Gereserveerd' : 'Voorstel';
                              return <button key={appt.id} type="button" title={`${job?.reference_code || appt.title} · ${job?.customer_name || ''} · ${statusLabel}`} onClick={() => setSelectedApptId(appt.id)} draggable onDragStart={(event) => event.dataTransfer.setData('text/appt-id', appt.id)} className={`col-span-2 m-1.5 rounded-lg border-l-[3px] p-2 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${statusClasses(appt)}`} style={{ borderLeftColor: getTechnicianColor(technician) }}><div className="flex items-center justify-between gap-2"><span className="truncate font-mono text-[10px] font-bold">{job?.reference_code || 'Opdracht'}</span><span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[9px] font-semibold dark:bg-black/20">DAG · volledige werkdag</span></div><div className="mt-1 truncate text-[11px] font-semibold">{job?.customer_name || appt.title}</div><div className="mt-1 flex justify-between gap-2 text-[9px] opacity-75"><span>{statusLabel}</span><span>{formatTimeBE(appt.start_iso)}–{formatTimeBE(appt.end_iso)}</span></div></button>;
                            })}
                            {(['VM', 'NM'] as const).map((part) => {
                              const slotAppointments = dayAppointments.filter((appt) => {
                                const block = getDaypartLabel(appt.start_iso, appt.end_iso);
                                return block !== 'DAG' && (block === part || (block === 'FLEX' && (part === 'VM' ? Number(appt.start_iso.slice(11, 13)) < 12 : Number(appt.start_iso.slice(11, 13)) >= 12)));
                              });
                              return (
                                <div key={part} onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDropOnDate(event, ymd, technician.id, part)} className={`min-h-[116px] border-r border-slate-200/60 dark:border-white/6 p-1.5 last:border-r-0 ${part === 'NM' ? 'bg-slate-50/60 dark:bg-white/[0.015]' : ''}`}>
                                  <div className="grid grid-cols-1 gap-1.5">
                                    {slotAppointments.map((appt) => {
                                      const job = jobs.find((entry) => entry.id === appt.job_id);
                                      const statusLabel = appt.is_simulation ? 'Voorstel' : appt.status === 'bevestigd' ? 'Bevestigd' : appt.status === 'gereserveerd' ? 'Gereserveerd' : 'Voorstel';
                                      return (
                                        <button key={appt.id} type="button" title={`${job?.reference_code || appt.title} · ${job?.customer_name || ''} · ${statusLabel} · ${formatTimeBE(appt.start_iso)}–${formatTimeBE(appt.end_iso)}`} onClick={() => setSelectedApptId(appt.id)} draggable onDragStart={(event) => event.dataTransfer.setData('text/appt-id', appt.id)} className={`w-full rounded-lg border-l-[3px] p-2 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${statusClasses(appt)}`} style={{ borderLeftColor: getTechnicianColor(technician) }}>
                                        <div className="flex items-start justify-between gap-1"><span className="min-w-0 truncate font-mono text-[10px] font-bold">{job?.reference_code || 'Opdracht'}</span><span className="shrink-0 rounded-full bg-white/70 px-1.5 py-0.5 text-[9px] font-semibold dark:bg-black/20">{getDaypartLabel(appt.start_iso, appt.end_iso)}</span></div>
                                          <div className="mt-1 truncate text-[11px] font-semibold">{job?.customer_name || appt.title}</div>
                                          <div className="mt-1 flex items-center justify-between gap-1 text-[9px] opacity-75"><span className="truncate">{statusLabel}</span><span className="shrink-0">{formatTimeBE(appt.start_iso)}–{formatTimeBE(appt.end_iso)}</span></div>
                                        </button>
                                      );
                                    })}
                                    {slotAppointments.length === 0 && <div className="flex min-h-[76px] items-center justify-center rounded-lg border border-dashed border-slate-200/80 text-[10px] text-slate-400 dark:border-white/10 dark:text-slate-600">{occupancy[part === 'VM' ? 0 : 1] ? 'Bezet' : 'Vrij'}</div>}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(mode === 'technieker' || mode === 'team') && (
            <div className="space-y-3 h-full flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#A7B0C5]">
                <span>
                  Sleep afspraken om te herplannen; OptiGrid controleert conflicten en capaciteit. <strong>Dagblokken:</strong> VM (voormiddag), NM (namiddag), DAG (volledig), FLEX.
                </span>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#54E1B5]/50 border border-[#54E1B5]" /> Bevestigd
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#36C9F5]/40 border border-[#36C9F5]" /> Gereserveerd
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#F5B942]/40 border border-[#F5B942]" /> Voorstel
                  </span>
                </div>
              </div>

              {(mode === 'technieker' && technicians.length === 0) || (mode === 'team' && teams.length === 0) ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/12 p-10 text-center text-xs text-slate-500 dark:text-[#A7B0C5]">
                  {mode === 'technieker'
                    ? 'Nog geen techniekers geregistreerd in deze werkruimte.'
                    : 'Nog geen vaste teams aangemaakt. Schakel naar Technieker-weergave of maak een team aan.'}
                </div>
              ) : (
                <div
                  className="optigrid-vis-timeline flex-1 min-h-[480px]"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const jobId = e.dataTransfer.getData('text/job-id');
                    if (jobId) {
                      handleDropOnDate(e, toYmd(cursorDate), technicians[0]?.id);
                    }
                  }}
                >
                  <div ref={timelineElRef} className="w-full h-full" />
                </div>
              )}
            </div>
          )}

          {mode === 'dag' && (
            <div className="space-y-3">
              <div className="font-display font-bold text-base text-slate-900 dark:text-[#F3F5FF]">
                {formatDateBE(toYmd(cursorDate))}
              </div>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDropOnDate(e, toYmd(cursorDate))}
                className="min-h-[420px] rounded-2xl border border-slate-200 dark:border-white/10 p-4 space-y-2.5 bg-slate-50/40 dark:bg-[#151927]/60"
              >
                {filteredAppointments.filter((a) => a.start_iso.startsWith(toYmd(cursorDate))).length === 0 ? (
                  <div className="text-xs text-slate-400 py-12 text-center">
                    Geen afspraken op deze dag. Sleep een opdracht hierheen.
                  </div>
                ) : (
                  filteredAppointments
                    .filter((a) => a.start_iso.startsWith(toYmd(cursorDate)))
                    .map(renderAppointmentChip)
                )}
              </div>
            </div>
          )}

          {mode === 'week' && (
            <div className="w-full min-w-0 overflow-x-auto pb-2">
              <div className="grid grid-cols-7 gap-2.5 min-w-[760px] min-h-full">
                {weekDays.map((day, idx) => {
                  const ymd = toYmd(day);
                  const dayAppts = filteredAppointments.filter((a) => a.start_iso.startsWith(ymd));
                  const isToday = ymd === toYmd(new Date());
                  return (
                    <div
                      key={ymd}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropOnDate(e, ymd)}
                      className={`flex min-w-0 flex-col rounded-2xl border p-2.5 min-h-[480px] ${
                        isToday
                          ? 'border-[#0EA57A] dark:border-[#54E1B5] bg-[#54E1B5]/5'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50/40 dark:bg-[#151927]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/70 dark:border-white/10">
                        <span className="text-xs font-semibold uppercase text-slate-500 dark:text-[#A7B0C5]">
                          {NL_DAYS_SHORT[idx]}
                        </span>
                        <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-[#F3F5FF]">
                          {day.getDate()}/{day.getMonth() + 1}
                        </span>
                      </div>
                      <div className="space-y-2 flex-1">{dayAppts.map(renderAppointmentChip)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'maand' && (
            <div className="min-w-[820px]">
              <div className="grid grid-cols-7 gap-1 mb-1">
                {NL_DAYS_SHORT.map((d) => (
                  <div key={d} className="text-center text-[11px] font-semibold uppercase text-slate-500 py-1">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {monthDays.map((day) => {
                  const ymd = toYmd(day);
                  const inMonth = day.getMonth() === cursorDate.getMonth();
                  const dayAppts = filteredAppointments.filter((a) => a.start_iso.startsWith(ymd));
                  return (
                    <div
                      key={ymd}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropOnDate(e, ymd)}
                      className={`min-h-[110px] rounded-xl border p-1.5 ${
                        inMonth
                          ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927]'
                          : 'border-slate-100 dark:border-white/5 bg-slate-50/50 dark:bg-[#080B14] opacity-55'
                      }`}
                    >
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 mb-1">{day.getDate()}</div>
                      <div className="space-y-1">{dayAppts.map(renderAppointmentChip)}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'jaar' && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {NL_MONTHS.map((mName, mIdx) => {
                const prefix = `${cursorDate.getFullYear()}-${String(mIdx + 1).padStart(2, '0')}`;
                const count = filteredAppointments.filter((a) => a.start_iso.startsWith(prefix)).length;
                return (
                  <button
                    key={mName}
                    type="button"
                    onClick={() => {
                      const next = new Date(cursorDate.getFullYear(), mIdx, 1);
                      setCursorDate(next);
                      setMode('maand');
                    }}
                    className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151927] p-4 text-left hover:border-[#54E1B5] transition-colors"
                  >
                    <div className="font-display font-bold text-sm capitalize text-slate-900 dark:text-[#F3F5FF]">
                      {mName}
                    </div>
                    <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#0EA57A] dark:text-[#54E1B5]">
                      {count}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#758096] mt-0.5">geplande installatie(s)</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Appointment Quick Inspector Drawer */}
        {selectedAppt && (
          <div className="w-80 shrink-0 border-l border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E111C] p-5 flex flex-col justify-between overflow-y-auto og-scrollbar">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-semibold uppercase text-slate-400 dark:text-[#758096]">
                  Afspraakdetails
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedApptId(null)}
                  className="text-xs text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Sluiten
                </button>
              </div>
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-[#F3F5FF]">
                {selectedAppt.title}
              </h3>
              <div className="text-xs font-mono text-slate-600 dark:text-[#A7B0C5] tabular-nums">
                {formatDateBE(selectedAppt.start_iso)} · {formatTimeBE(selectedAppt.start_iso)}–{formatTimeBE(selectedAppt.end_iso)} ({getDaypartLabel(selectedAppt.start_iso, selectedAppt.end_iso)})
              </div>
              <div className="text-xs text-slate-600 dark:text-[#A7B0C5]">
                <strong className="text-slate-900 dark:text-[#F3F5FF]">Techniekers:</strong>{' '}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedAppt.technician_ids.map((id) => {
                    const technician = technicians.find((t) => t.id === id);
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-[#151927] border border-slate-200/80 dark:border-white/10 px-2 py-1 text-[11px]"
                      >
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: getTechnicianColor(technician) }}
                        />
                        {technician?.name || 'Onbekend'}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="text-xs text-slate-600 dark:text-[#A7B0C5]">
                <strong className="text-slate-900 dark:text-[#F3F5FF]">Geplande duur:</strong>{' '}
                {formatDuration(
                  Math.max(0, Math.round((Date.parse(selectedAppt.end_iso) - Date.parse(selectedAppt.start_iso)) / 60000)),
                )}
              </div>
              <div className="text-xs text-slate-600 dark:text-[#A7B0C5]">
                <strong className="text-slate-900 dark:text-[#F3F5FF]">Type:</strong>{' '}
                {selectedAppt.created_by === 'OptiGrid WhatsApp'
                  ? `${selectedAppt.status === 'gereserveerd' ? 'WhatsApp-testreservering' : 'WhatsApp-testafspraak'} · geen echte klantafspraak`
                  : selectedAppt.is_simulation
                    ? 'Test-/simulatievoorstel · niet bevestigd'
                    : selectedAppt.status === 'bevestigd'
                      ? 'Klantafspraak bevestigd'
                      : 'Planningsvoorstel · nog niet bevestigd'}
              </div>
              {selectedAppt.notes && (
                <div className="text-xs text-slate-500 dark:text-[#A7B0C5] bg-slate-50 dark:bg-[#151927] border border-slate-200/80 dark:border-white/8 rounded-xl p-2.5">
                  {selectedAppt.notes}
                </div>
              )}

              <div className="pt-2 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase text-slate-400">Status wijzigen</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['voorstel', 'gereserveerd', 'bevestigd'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onUpdateStatus(selectedAppt.id, st)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize border ${
                        selectedAppt.status === st
                          ? 'border-[#0EA57A] dark:border-[#54E1B5] bg-[#0EA57A]/12 dark:bg-[#54E1B5]/12 text-[#0B7A5A] dark:text-[#54E1B5]'
                          : 'border-slate-200 dark:border-white/12 text-slate-600 dark:text-[#A7B0C5]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2 mt-4">
              {companyId && (
                <button
                  type="button"
                  onClick={() => setJourneyJobId(selectedAppt.job_id)}
                  className="w-full py-2 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] text-slate-800 dark:text-[#F3F5FF] text-xs font-semibold hover:border-[#54E1B5]/40 flex items-center justify-center gap-1.5"
                >
                  <GitCommitHorizontal className="w-3.5 h-3.5 text-[#0EA57A] dark:text-[#54E1B5]" />
                  <span>Klantreis bekijken</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenJobDossier(selectedAppt.job_id)}
                className="w-full py-2 rounded-xl bg-[#0EA57A] dark:bg-[#54E1B5] text-[#080B14] text-xs font-bold hover:opacity-90 flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Open opdrachtdossier</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteAppointment(selectedAppt.id);
                  setSelectedApptId(null);
                }}
                className="w-full py-2 rounded-xl border border-rose-200 dark:border-[#F46B6B]/30 text-rose-600 dark:text-[#F46B6B] text-xs font-semibold hover:bg-rose-50 dark:hover:bg-[#F46B6B]/10 flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Verwijder van kalender</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Customer Journey Modal */}
      <Modal
        open={Boolean(journeyJobId && companyId)}
        onClose={() => setJourneyJobId(null)}
        title={journeyJob ? `Klantreis · ${journeyJob.reference_code}` : 'Klantreis'}
        subtitle={journeyJob ? `${journeyJob.customer_name} · ${journeyJob.city}` : ''}
      >
        {journeyJobId && companyId && (
          <CustomerJourneyTimeline companyId={companyId} jobId={journeyJobId} job={journeyJob} />
        )}
      </Modal>
    </div>
  );
};
