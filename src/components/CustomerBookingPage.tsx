import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Clock3, LoaderCircle, ShieldCheck } from 'lucide-react';
import { ApiError, api } from '../lib/api';

type Booking = Extract<Awaited<ReturnType<typeof api.getPublicBooking>>, { job: unknown }>;
type Slot = { start_iso: string; end_iso: string; label: string };

const dateOnly = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const mondayOf = (date: Date) => {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
};

const addDays = (date: Date, count: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + count);
  return next;
};

const dateLabel = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', ...options }).format(date);

const periodLabel = (startIso: string, endIso: string) => {
  if (Date.parse(endIso) - Date.parse(startIso) > 6 * 60 * 60_000) return 'volledige werkdag';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: '2-digit', hourCycle: 'h23' }).format(new Date(startIso)));
  return hour < 12 ? 'voormiddag' : 'namiddag';
};

const slotDay = (slot: Slot) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(slot.start_iso));
  const part = (name: string) => parts.find((item) => item.type === name)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};

export function CustomerBookingPage({ token }: { token: string }) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [week, setWeek] = useState(() => mondayOf(new Date()));
  const [selected, setSelected] = useState<Slot | null>(null);
  const [confirmed, setConfirmed] = useState<Pick<Slot, 'start_iso' | 'end_iso'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [inviteLoaded, setInviteLoaded] = useState(false);
  const idempotencyKey = useRef<{ slot_start: string; slot_end: string; key: string } | null>(null);

  const weekEnd = useMemo(() => addDays(week, 6), [week]);
  const todayMonday = useMemo(() => mondayOf(new Date()), []);
  const dates = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(week, index)), [week]);
  const slotsByDay = useMemo(() => {
    const grouped = new Map<string, Slot[]>();
    for (const slot of slots) {
      const key = slotDay(slot);
      grouped.set(key, [...(grouped.get(key) || []), slot]);
    }
    return grouped;
  }, [slots]);

  const loadSlots = useCallback(async (targetWeek: Date, initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      const endExclusive = addDays(targetWeek, 7);
      const result = await api.getPublicBookingSlots(token, dateOnly(targetWeek), dateOnly(endExclusive));
      setSlots(result.slots);
      setSelected((current) => current && result.slots.some((slot) => slot.start_iso === current.start_iso && slot.end_iso === current.end_iso)
        ? current : null);
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.code === 'BOOKING_LINK_EXPIRED' || apiError.status === 410) {
        setError('Deze boekingslink is verlopen. Neem contact op met FavorCool voor een nieuwe uitnodiging.');
      } else if (apiError.code === 'BOOKING_LINK_INVALID' || apiError.code === 'BOOKING_LINK_REVOKED' || apiError.status === 404) {
        setError('Deze boekingslink is niet meer geldig. Neem contact op met FavorCool voor hulp.');
      } else {
        setError(err instanceof Error ? err.message : 'De beschikbare momenten konden niet worden opgehaald. Probeer het opnieuw.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const result = await api.getPublicBooking(token);
        if (!active) return;
        if ('appointment' in result) {
          setConfirmed({ start_iso: result.appointment.start_iso, end_iso: result.appointment.end_iso });
          setBooking(null);
          return;
        }
        if ('job' in result) setBooking(result);
        if (active) setInviteLoaded(true);
      } catch (err) {
        if (!active) return;
        const apiError = err as ApiError;
        if (apiError.code === 'BOOKING_LINK_EXPIRED' || apiError.status === 410) {
          setError('Deze boekingslink is verlopen. Neem contact op met FavorCool voor een nieuwe uitnodiging.');
        } else if (apiError.code === 'BOOKING_LINK_INVALID' || apiError.code === 'BOOKING_LINK_REVOKED' || apiError.status === 404) {
          setError('Deze boekingslink is niet meer geldig. Neem contact op met FavorCool voor hulp.');
        } else {
          setError(err instanceof Error ? err.message : 'De boekingsgegevens konden niet worden opgehaald.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (inviteLoaded && !loading) void loadSlots(week);
  }, [week, loading, inviteLoaded, loadSlots]);

  const moveWeek = (direction: -1 | 1) => {
    setNotice('');
    setWeek((current) => addDays(current, direction * 7));
  };

  const confirm = async () => {
    if (!selected || confirming || confirmed) return;
    setConfirming(true);
    setError('');
    setNotice('');
    try {
      if (!idempotencyKey.current || idempotencyKey.current.slot_start !== selected.start_iso || idempotencyKey.current.slot_end !== selected.end_iso) {
        idempotencyKey.current = { slot_start: selected.start_iso, slot_end: selected.end_iso, key: crypto.randomUUID() };
      }
      const result = await api.confirmPublicBooking(token, {
        start_iso: selected.start_iso,
        end_iso: selected.end_iso,
        idempotency_key: idempotencyKey.current.key,
      });
      setConfirmed({ start_iso: result.appointment.start_iso, end_iso: result.appointment.end_iso });
      idempotencyKey.current = null;
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.code === 'BOOKING_SLOT_UNAVAILABLE') {
        setSelected(null);
        idempotencyKey.current = null;
        setNotice('Dat moment is ondertussen ingenomen. Kies een van de actuele beschikbare momenten.');
        await loadSlots(week);
      } else if (apiError.code === 'BOOKING_LINK_EXPIRED' || apiError.status === 410) {
        setError('Deze boekingslink is verlopen. Neem contact op met FavorCool voor een nieuwe uitnodiging.');
      } else if (apiError.code === 'BOOKING_ALREADY_CONFIRMED') {
        setError('Voor deze werkbon is al een afspraak bevestigd. Neem contact op met FavorCool als je iets wilt wijzigen.');
        setSelected(null);
      } else {
        setError(err instanceof Error ? err.message : 'De afspraak kon niet worden bevestigd. Probeer het opnieuw.');
      }
    } finally {
      setConfirming(false);
    }
  };

  const reliableDuration = booking?.advice.duration_minutes != null && booking.advice.duration_minutes > 0;
  const durationLabel = booking && reliableDuration
    ? `${Math.floor(booking.advice.duration_minutes! / 60)} u${booking.advice.duration_minutes! % 60 ? ` ${booking.advice.duration_minutes! % 60} min` : ''}`
    : 'Nog niet betrouwbaar ingeschat';

  return (
    <main className="min-h-screen bg-[#F0F5F9] px-4 py-8 text-[#0B1220] dark:bg-[#0B1220] dark:text-[#F0F5F9] sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-6 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#167f69] dark:text-[#36D9AE]">OptiGrid · FavorCool</div>
            <h1 className="mt-1 font-display text-2xl font-bold sm:text-3xl">Kies je installatiemoment</h1>
          </div>
          <div aria-label="Beveiligde boekingspagina" className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 sm:flex">
            <ShieldCheck className="h-4 w-4 text-emerald-600" /> Beveiligde link
          </div>
        </header>

        {error && (
          <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" /> <p>{error}</p>
          </div>
        )}

        {notice && !confirmed && (
          <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">{notice}</div>
        )}

        {loading && !booking && !confirmed ? (
          <div className="flex min-h-56 items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <LoaderCircle className="h-5 w-5 animate-spin text-emerald-600" /> <span className="text-sm text-slate-600 dark:text-slate-300">Boekingsgegevens laden…</span>
          </div>
        ) : null}

        {confirmed && (
          <section className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 dark:border-emerald-900 dark:bg-emerald-950/30" role="status">
            <div className="flex gap-3">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h2 className="font-display text-lg font-bold">Je afspraak is bevestigd</h2>
                <p className="mt-1 text-sm text-emerald-900 dark:text-emerald-100">{dateLabel(new Date(confirmed.start_iso), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, {periodLabel(confirmed.start_iso, confirmed.end_iso)}.</p>
                <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-200">Je afspraak is vastgelegd in de installatieagenda.</p>
              </div>
            </div>
          </section>
        )}

        {booking && !confirmed && (
          <>
            <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Werkbon {booking.job.reference_code}</div>
                  <div className="mt-1 text-lg font-bold">{booking.job.city || 'Installatie'}</div>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2 text-right dark:bg-slate-800">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Inschatting installatieduur</div>
                  <div className="mt-0.5 font-display text-lg font-bold">{durationLabel}</div>
                  {!reliableDuration && <div className="mt-1 max-w-44 text-[10px] leading-4 text-amber-700 dark:text-amber-300">De duur is onzeker; er wordt geen nulminutenschatting gebruikt.</div>}
                </div>
              </div>
              <p className="mt-4 text-sm leading-6 text-slate-700 dark:text-slate-200">{booking.job.service_type}</p>
              {booking.job.indoor_unit_count != null && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Binnenunits: {booking.job.indoor_unit_count}</p>}
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Link geldig tot {dateLabel(new Date(booking.expires_at), { dateStyle: 'long', timeStyle: 'short' })}.</p>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                    <h2 className="font-display text-lg font-bold">Beschikbare momenten</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => moveWeek(-1)} disabled={week <= todayMonday || refreshing} aria-label="Vorige week" className="rounded-lg border border-slate-200 p-2 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700">
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-36 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">{dateLabel(week, { day: 'numeric', month: 'short' })} – {dateLabel(weekEnd, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                    <button type="button" onClick={() => moveWeek(1)} disabled={refreshing} aria-label="Volgende week" className="rounded-lg border border-slate-200 p-2 disabled:opacity-50 dark:border-slate-700">
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {refreshing && <div className="mt-4 flex items-center gap-2 text-xs text-slate-500"><LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Actuele beschikbaarheid ophalen…</div>}
                {!refreshing && slots.length === 0 && !error && (
                  <div className="mt-5 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">Er zijn deze week geen boekbare momenten. Bekijk een andere week.</div>
                )}

                <div className="mt-5 space-y-4">
                  {dates.map((date) => {
                    const daySlots = slotsByDay.get(dateOnly(date)) || [];
                    if (daySlots.length === 0) return null;
                    return (
                      <div key={dateOnly(date)} className="grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[145px_1fr] dark:border-slate-800">
                        <div className="pt-1 text-sm font-semibold capitalize">{dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
                        <div className="flex flex-wrap gap-2">
                          {daySlots.map((slot) => {
                            const active = selected?.start_iso === slot.start_iso && selected?.end_iso === slot.end_iso;
                            return <button key={`${slot.start_iso}-${slot.end_iso}`} type="button" disabled={refreshing} onClick={() => { setSelected(slot); idempotencyKey.current = null; }} aria-pressed={active} className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition ${active ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-200 bg-white hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-emerald-950/40'}`}>
                              <Clock3 className="h-3.5 w-3.5" /> {slot.label}
                            </button>;
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {selected && (
                  <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-slate-700 dark:text-slate-200">Gekozen: <strong>{dateLabel(new Date(selected.start_iso), { weekday: 'long', day: 'numeric', month: 'long' })}, {periodLabel(selected.start_iso, selected.end_iso)}</strong></p>
                    <button type="button" onClick={() => void confirm()} disabled={confirming || refreshing || Boolean(error)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
                      {confirming && <LoaderCircle className="h-4 w-4 animate-spin" />}
                      {confirming ? 'Beschikbaarheid controleren…' : 'Bevestig afspraak'}
                    </button>
                  </div>
                )}
                <p className="mt-5 text-xs leading-5 text-slate-500 dark:text-slate-400">Beschikbaarheid wordt opnieuw gecontroleerd wanneer je bevestigt. Het kiezen van een moment houdt geen plaats vooraf vast.</p>
            </section>
          </>
        )}
        <footer className="mt-6 text-center text-[11px] text-slate-500 dark:text-slate-400">OptiGrid by Fourth Grid · Planning voor FavorCool</footer>
      </div>
    </main>
  );
}
