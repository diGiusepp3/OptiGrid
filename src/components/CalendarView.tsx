import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DataSet } from 'vis-data';
import { Timeline } from 'vis-timeline/standalone';
import 'vis-timeline/styles/vis-timeline-graph2d.min.css';
import { formatDateBE, formatDuration, formatTimeBE } from '../lib/format';
import type { Appointment, Job, Team, Technician, Warehouse } from '../types';

type CalendarMode = 'dag' | 'week' | 'maand' | 'jaar' | 'technieker' | 'team';

interface CalendarViewProps {
  appointments: Appointment[];
  jobs: Job[];
  technicians: Technician[];
  teams: Team[];
  warehouses: Warehouse[];
  onMoveAppointment: (appointmentId: string, startIso: string, endIso: string, technicianIds?: string[]) => Promise<void>;
  onCreateAppointment: (job: Job, dateYmd: string, technicianIds: string[]) => Promise<void>;
  onUpdateStatus: (appointmentId: string, status: 'voorstel' | 'gereserveerd' | 'bevestigd') => Promise<void>;
  onDeleteAppointment: (appointmentId: string) => Promise<void>;
  onOpenJobDossier: (jobId: string) => void;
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

const NL_MONTHS = [
  'januari', 'februari', 'maart', 'april', 'mei', 'juni',
  'juli', 'augustus', 'september', 'oktober', 'november', 'december',
];
const NL_DAYS_SHORT = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
const TECHNICIAN_COLOR_PALETTE = [
  '#22C55E', '#3B82F6', '#F59E0B', '#A855F7', '#EF4444', '#06B6D4',
  '#F97316', '#14B8A6', '#EC4899', '#84CC16', '#6366F1', '#64748B',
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
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timelineElRef = useRef<HTMLDivElement | null>(null);
  const timelineInstanceRef = useRef<Timeline | null>(null);

  const [mode, setMode] = useState<CalendarMode>('technieker');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [warehouseFilter, setWarehouseFilter] = useState<string>('all');
  const [showUnplanned, setShowUnplanned] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [selectedApptId, setSelectedApptId] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [moveFeedback, setMoveFeedback] = useState<{ kind: 'checking' | 'success'; message: string } | null>(null);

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
    [jobs]
  );

  const navigateStep = (dir: -1 | 1) => {
    const d = new Date(cursorDate);
    if (mode === 'dag') d.setDate(d.getDate() + dir);
    else if (mode === 'week' || mode === 'technieker' || mode === 'team') d.setDate(d.getDate() + dir * 7);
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

  const handleDropOnDate = async (e: React.DragEvent, targetYmd: string, targetTechId?: string) => {
    e.preventDefault();
    setConflictError(null);
    const apptId = e.dataTransfer.getData('text/appt-id');
    const jobId = e.dataTransfer.getData('text/job-id');

    try {
      if (apptId) {
        const appt = appointments.find((a) => a.id === apptId);
        if (!appt) return;
        const startTime = appt.start_iso.slice(11, 19) || '08:00:00';
        const endTime = appt.end_iso.slice(11, 19) || '12:00:00';
        const nextTechs = targetTechId ? [targetTechId] : appt.technician_ids;
        const nextStart = `${targetYmd}T${startTime}`;
        const nextEnd = `${targetYmd}T${endTime}`;
        setMoveFeedback({ kind: 'checking', message: 'Herplanning controleren…' });
        await onMoveAppointment(apptId, nextStart, nextEnd, nextTechs);
        setMoveFeedback({
          kind: 'success',
          message: `Herplanning bevestigd: ${formatDateBE(targetYmd)} · ${formatTimeBE(nextStart)}–${formatTimeBE(nextEnd)} · ${nextTechs.map((id) => technicians.find((t) => t.id === id)?.name || 'Onbekend').join(', ') || 'geen technieker'}`,
        });
      } else if (jobId) {
        const job = jobs.find((j) => j.id === jobId);
        if (!job) return;
        const techIds = targetTechId
          ? [targetTechId]
          : technicians[0]
            ? [technicians[0].id]
            : [];
        if (techIds.length === 0) {
          setConflictError('Voeg eerst minstens één technieker toe om een opdracht in te plannen.');
          return;
        }
        await onCreateAppointment(job, targetYmd, techIds);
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

  // Mount & sync Vis Timeline for 'technieker' and 'team' resource scheduling views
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
      (t) => warehouseFilter === 'all' || t.main_warehouse_id === warehouseFilter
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

      if (mode === 'technieker') {
        const targetGroups = appt.technician_ids.filter((tid) => groupsData.some((g) => g.id === tid));
        const assignGroup = targetGroups[0];
        if (!assignGroup) continue;
        itemsArray.push({
          id: appt.id,
          group: assignGroup,
          content: appt.title,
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
          content: appt.title,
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
      minHeight: 420,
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
        setMoveFeedback({ kind: 'checking', message: 'Herplanning controleren…' });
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
      if (appt.created_by === 'OptiGrid WhatsApp' && appt.status === 'gereserveerd') return 'border-dashed border-sky-500 bg-sky-50/90 dark:bg-sky-950/40 text-sky-950 dark:text-sky-100';
      if (appt.created_by === 'OptiGrid WhatsApp' && appt.status === 'bevestigd') return 'border-dashed border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100';
      return 'border-dashed border-amber-500 bg-amber-50/90 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100';
    }
    if (appt.status === 'bevestigd') {
      return 'border-emerald-500/70 bg-emerald-50/90 dark:bg-[#132C2A] text-emerald-950 dark:text-[#F0F5F9]';
    }
    if (appt.status === 'gereserveerd') {
      return 'border-sky-500/70 bg-sky-50/90 dark:bg-[#13263E] text-sky-950 dark:text-[#F0F5F9]';
    }
    return 'border-amber-400/80 bg-amber-50/80 dark:bg-[#2A2212] text-amber-950 dark:text-amber-100';
  };

  const renderAppointmentChip = (appt: Appointment) => {
    const assignedTechnicians = appt.technician_ids.map((id) => technicians.find((t) => t.id === id));
    const techNames = assignedTechnicians.map((technician) => technician?.name || 'Technieker').join(', ');
    const primaryColor = getTechnicianColor(assignedTechnicians[0]);

    return (
      <div
        key={appt.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/appt-id', appt.id);
        }}
        onClick={() => setSelectedApptId(appt.id)}
        className={`rounded-lg border border-l-4 p-2 text-xs cursor-grab active:cursor-grabbing transition-all hover:shadow-sm ${statusClasses(appt)}`}
        style={{ borderLeftColor: primaryColor }}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono text-[10px] font-semibold tabular-nums">
            {formatTimeBE(appt.start_iso)}–{formatTimeBE(appt.end_iso)}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wide opacity-80">
            {appt.created_by === 'OptiGrid WhatsApp' ? (appt.status === 'gereserveerd' ? 'Testreservering' : 'Testafspraak') : appt.is_simulation ? 'Simulatie' : appt.status}
          </span>
        </div>
        <div className="font-semibold truncate mt-0.5">{appt.title}</div>
        <div className="text-[11px] opacity-80 truncate">{techNames || 'Geen technieker'}</div>
      </div>
    );
  };

  const selectedAppt = appointments.find((a) => a.id === selectedApptId) || null;

  return (
    <div
      ref={containerRef}
      className={`flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1220] overflow-hidden ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none' : 'h-[calc(100vh-7.5rem)] min-h-[650px]'
      }`}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111C30]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] hover:bg-slate-50"
          >
            Vandaag
          </button>
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220]">
            <button type="button" onClick={() => navigateStep(-1)} className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-[#0B1220]">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => navigateStep(1)} className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-[#0B1220]">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <span className="font-display font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9] ml-1 capitalize">
            {mode === 'jaar'
              ? cursorDate.getFullYear()
              : mode === 'week'
                ? `${weekDays[0].toLocaleDateString('nl-BE', { day: 'numeric', month: 'short' })} – ${weekDays[6].toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' })}`
                : `${NL_MONTHS[cursorDate.getMonth()]} ${cursorDate.getFullYear()}`}
          </span>
        </div>

        {/* View switcher */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#0B1220] border border-slate-200/80 dark:border-slate-800">
          {([
            ['technieker', 'Technieker (Timeline)'],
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
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === id
                  ? 'bg-white dark:bg-[#17283E] text-[#0B1220] dark:text-[#36D9AE] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1220] dark:hover:text-[#F0F5F9]'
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
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-xs text-[#0B1220] dark:text-[#F0F5F9]"
          >
            <option value="all">Alle magazijnen</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                Magazijn {w.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowUnplanned((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
              showUnplanned
                ? 'border-[#36D9AE] bg-[#36D9AE]/15 text-[#0B1220] dark:text-[#36D9AE]'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            Ongepland ({unplannedJobs.length})
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Volledig scherm"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] text-slate-600 dark:text-slate-300"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Conflict Alert */}
      {conflictError && (
        <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-800 flex items-center justify-between text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{conflictError}</span>
          </div>
          <button type="button" onClick={() => setConflictError(null)} className="underline font-semibold">
            Sluiten
          </button>
        </div>
      )}
      {moveFeedback && (
        <div
          role={moveFeedback.kind === 'success' ? 'status' : 'status'}
          aria-live="polite"
          className={`px-4 py-2.5 border-b flex items-center gap-2 text-xs ${
            moveFeedback.kind === 'checking'
              ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900 text-sky-800 dark:text-sky-200'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {moveFeedback.kind === 'checking' ? <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" /> : <Check className="w-4 h-4" />}
          <span>{moveFeedback.message}</span>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Unplanned Jobs Drawer */}
        {showUnplanned && (
          <div className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0E1728] flex flex-col">
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9]">
              Ongeplande opdrachten
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
                Sleep een opdracht naar de tijdlijn of een kalenderdag om manueel in te plannen.
              </div>
              {unplannedJobs.length === 0 ? (
                <div className="text-xs text-slate-400 py-6 text-center">Geen ongeplande opdrachten.</div>
              ) : (
                unplannedJobs.map((job) => (
                  <div
                    key={job.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/job-id', job.id)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-2.5 text-xs cursor-grab active:cursor-grabbing hover:border-[#36D9AE]/70"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenJobDossier(job.id)}
                        className="font-mono font-semibold text-[11px] text-[#17283E] dark:text-[#36D9AE] hover:underline"
                      >
                        {job.reference_code}
                      </button>
                      <span className="text-[10px] text-slate-500">{job.planning_status}</span>
                    </div>
                    <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9] truncate mt-0.5">{job.customer_name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {job.postal_code} {job.city} · {formatDuration(job.estimated_duration_minutes)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Calendar Grid / Vis Timeline Area */}
        <div className="flex-1 min-w-0 overflow-auto p-4">
          {(mode === 'technieker' || mode === 'team') && (
            <div className="space-y-3 h-full flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Sleep een afspraak naar een ander moment of een andere technieker; OptiGrid controleert conflicten. <strong>Vis Timeline</strong> ({mode === 'technieker' ? 'per technieker' : 'per ploeg'}), zoom met muiswiel.
                </span>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-[#36D9AE]/60 border border-[#36D9AE]" /> Bevestigd</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-sky-500/40 border border-sky-500" /> Gereserveerd</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-amber-500/40 border border-amber-500" /> Voorstel</span>
                </div>
              </div>

              {(mode === 'technieker' && technicians.length === 0) || (mode === 'team' && teams.length === 0) ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-500">
                  {mode === 'technieker'
                    ? 'Nog geen techniekers geregistreerd in deze werkruimte. Voeg techniekers toe om de resource-tijdlijn te vullen.'
                    : 'Nog geen vaste teams aangemaakt. Schakel naar Technieker-weergave of maak een vast team aan.'}
                </div>
              ) : (
                <div
                  className="optigrid-vis-timeline flex-1 min-h-[460px]"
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
              <div className="font-display font-bold text-base text-[#0B1220] dark:text-[#F0F5F9]">
                {formatDateBE(toYmd(cursorDate))}
              </div>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDropOnDate(e, toYmd(cursorDate))}
                className="min-h-[420px] rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 bg-slate-50/40 dark:bg-[#0E1728]"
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
              <div className="grid grid-cols-7 gap-2 min-w-[700px] min-h-full">
                {weekDays.map((day, idx) => {
                  const ymd = toYmd(day);
                  const dayAppts = filteredAppointments.filter((a) => a.start_iso.startsWith(ymd));
                  const isToday = ymd === toYmd(new Date());
                  return (
                    <div
                      key={ymd}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropOnDate(e, ymd)}
                      className={`flex min-w-0 flex-col rounded-xl border p-2.5 min-h-[480px] ${
                        isToday
                          ? 'border-[#36D9AE] bg-[#36D9AE]/5'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-[#0E1728]'
                      }`}
                    >
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/70 dark:border-slate-800">
                        <span className="text-xs font-semibold uppercase text-slate-500">{NL_DAYS_SHORT[idx]}</span>
                        <span className="font-mono text-xs font-bold tabular-nums text-[#0B1220] dark:text-[#F0F5F9]">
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
                      className={`min-h-[105px] rounded-lg border p-1.5 ${
                        inMonth
                          ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30]'
                          : 'border-slate-100 dark:border-slate-900 bg-slate-50/50 dark:bg-[#0B1220] opacity-55'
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
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-4 text-left hover:border-[#36D9AE] transition-colors"
                  >
                    <div className="font-display font-bold text-sm capitalize text-[#0B1220] dark:text-[#F0F5F9]">{mName}</div>
                    <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#17283E] dark:text-[#36D9AE]">
                      {count}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">geplande installatie(s)</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Appointment Quick Inspector Drawer */}
        {selectedAppt && (
          <div className="w-72 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-4 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-slate-400">Afspraakdetails</span>
                <button type="button" onClick={() => setSelectedApptId(null)} className="text-xs text-slate-400 hover:text-slate-600">
                  Sluiten
                </button>
              </div>
              <h3 className="font-display font-bold text-sm text-[#0B1220] dark:text-[#F0F5F9]">{selectedAppt.title}</h3>
              <div className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                {formatDateBE(selectedAppt.start_iso)} · {formatTimeBE(selectedAppt.start_iso)}–{formatTimeBE(selectedAppt.end_iso)}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <strong>Techniekers:</strong>{' '}
                <span className="inline-flex flex-wrap gap-1.5 align-middle">
                  {selectedAppt.technician_ids.map((id) => {
                    const technician = technicians.find((t) => t.id === id);
                    return (
                      <span key={id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: getTechnicianColor(technician) }} />
                        {technician?.name || 'Onbekend'}
                      </span>
                    );
                  })}
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <strong>Geplande duur:</strong>{' '}
                {formatDuration(Math.max(0, Math.round((Date.parse(selectedAppt.end_iso) - Date.parse(selectedAppt.start_iso)) / 60000)))}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <strong>Ploeggrootte:</strong> {selectedAppt.technician_ids.length} technieker(s)
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <strong>Type:</strong>{' '}
                {selectedAppt.created_by === 'OptiGrid WhatsApp'
                  ? `${selectedAppt.status === 'gereserveerd' ? 'WhatsApp-testreservering' : selectedAppt.status === 'bevestigd' ? 'WhatsApp-testafspraak' : 'WhatsApp-testvoorstel'} · geen echte klantafspraak`
                  : selectedAppt.is_simulation
                    ? 'Test-/simulatievoorstel · niet bevestigd'
                    : selectedAppt.status === 'bevestigd'
                      ? 'Klantafspraak bevestigd'
                      : 'Planningsvoorstel · nog niet bevestigd'}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <strong>Status:</strong> {selectedAppt.created_by === 'OptiGrid WhatsApp' ? `${selectedAppt.status === 'gereserveerd' ? 'Tijdelijke testreservering' : 'Bevestigde testafspraak'} · geen klantafspraak` : selectedAppt.is_simulation ? 'Voorlopige simulatie' : selectedAppt.status}
              </div>
              {selectedAppt.notes && (
                <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#0B1220] rounded-lg p-2.5">
                  {selectedAppt.notes}
                </div>
              )}

              <div className="pt-2 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase text-slate-400">Status wijzigen</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['voorstel', 'gereserveerd', 'bevestigd'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onUpdateStatus(selectedAppt.id, st)}
                      className={`py-1.5 rounded text-[11px] font-semibold capitalize border ${
                        selectedAppt.status === st
                          ? 'border-[#36D9AE] bg-[#36D9AE]/15 text-[#0B1220] dark:text-[#36D9AE]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <button
                type="button"
                onClick={() => onOpenJobDossier(selectedAppt.job_id)}
                className="w-full py-2 rounded-lg bg-[#17283E] text-[#F0F5F9] text-xs font-semibold hover:bg-[#1f3552] flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5 text-[#36D9AE]" />
                <span>Open opdrachtdossier</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteAppointment(selectedAppt.id);
                  setSelectedApptId(null);
                }}
                className="w-full py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Verwijder van kalender</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
