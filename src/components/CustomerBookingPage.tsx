import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { OptiGridLogo } from './OptiGridLogo';

type Booking = Extract<Awaited<ReturnType<typeof api.getPublicBooking>>, { job: unknown }>;
type Slot = { start_iso: string; end_iso: string; label: string };
type Daypart = 'voormiddag' | 'namiddag' | 'volledige werkdag';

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

const periodLabel = (startIso: string, endIso: string): Daypart => {
  if (Date.parse(endIso) - Date.parse(startIso) > 6 * 60 * 60_000) return 'volledige werkdag';
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Brussels',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(startIso)),
  );
  return hour < 12 ? 'voormiddag' : 'namiddag';
};

const slotDay = (slot: Slot) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Brussels',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(slot.start_iso));
  const part = (name: string) => parts.find((item) => item.type === name)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};

export function CustomerBookingPage({ token }: { token: string }) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [week, setWeek] = useState(() => mondayOf(new Date()));
  const [selected, setSelected] = useState<Slot | null>(null);
  const [confirmed, setConfirmed] = useState<Pick<Slot, 'start_iso' | 'end_iso'> | null>(null);
  const [whatsappConfirmation, setWhatsappConfirmation] = useState<{
    status?: 'queued' | 'simulation' | 'failed';
    error?: string | null;
  } | null>(null);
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

  const loadSlots = useCallback(
    async (targetWeek: Date, initial = false) => {
      if (initial) setLoading(true);
      else setRefreshing(true);
      setError('');
      try {
        const endExclusive = addDays(targetWeek, 7);
        const result = await api.getPublicBookingSlots(token, dateOnly(targetWeek), dateOnly(endExclusive));
        setSlots(result.slots);
        setSelected((current) =>
          current && result.slots.some((slot) => slot.start_iso === current.start_iso && slot.end_iso === current.end_iso)
            ? current
            : null,
        );
      } catch (err) {
        const apiError = err as ApiError;
        if (apiError.code === 'BOOKING_LINK_EXPIRED' || apiError.status === 410) {
          setError('Deze boekingslink is verlopen. Neem contact op met FavorCool voor een nieuwe uitnodiging.');
        } else if (
          apiError.code === 'BOOKING_LINK_INVALID' ||
          apiError.code === 'BOOKING_LINK_REVOKED' ||
          apiError.status === 404
        ) {
          setError('Deze boekingslink is niet meer geldig. Neem contact op met FavorCool voor hulp.');
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'De beschikbare momenten konden niet worden opgehaald. Probeer het opnieuw.',
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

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
        } else if (
          apiError.code === 'BOOKING_LINK_INVALID' ||
          apiError.code === 'BOOKING_LINK_REVOKED' ||
          apiError.status === 404
        ) {
          setError('Deze boekingslink is niet meer geldig. Neem contact op met FavorCool voor hulp.');
        } else {
          setError(err instanceof Error ? err.message : 'De boekingsgegevens konden niet worden opgehaald.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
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
      if (
        !idempotencyKey.current ||
        idempotencyKey.current.slot_start !== selected.start_iso ||
        idempotencyKey.current.slot_end !== selected.end_iso
      ) {
        idempotencyKey.current = {
          slot_start: selected.start_iso,
          slot_end: selected.end_iso,
          key: crypto.randomUUID(),
        };
      }
      const result = await api.confirmPublicBooking(token, {
        start_iso: selected.start_iso,
        end_iso: selected.end_iso,
        idempotency_key: idempotencyKey.current.key,
      });
      setConfirmed({ start_iso: result.appointment.start_iso, end_iso: result.appointment.end_iso });
      setWhatsappConfirmation({
        status: result.confirmation_status,
        error: result.confirmation_error,
      });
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
  const durationLabel =
    booking && reliableDuration
      ? `${Math.floor(booking.advice.duration_minutes! / 60)} u${
          booking.advice.duration_minutes! % 60 ? ` ${booking.advice.duration_minutes! % 60} min` : ''
        }`
      : 'Nog niet betrouwbaar ingeschat';

  const currentStep = confirmed ? 4 : selected ? 3 : booking ? 2 : 1;

  return (
    <main className="min-h-screen bg-[#F4F6FB] text-[#0F172A] px-4 py-6 sm:py-10 sm:px-6">
      <div className="mx-auto w-full max-w-3xl space-y-5">
        {/* Top Consumer Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-sm">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-[#0EA57A]">
              <span>FavorCool</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500 font-medium">Airco & Klimaattechniek</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
              Kies uw installatiemoment
            </h1>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
            <ShieldCheck className="h-4 w-4 text-[#0EA57A]" />
            <span>Beveiligde boekingslink</span>
          </div>
        </header>

        {/* 4-Step Progress Bar */}
        <nav aria-label="Boekingsstappen" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { num: 1, label: 'Uw installatie' },
            { num: 2, label: 'Kies moment' },
            { num: 3, label: 'Controleer keuze' },
            { num: 4, label: 'Bevestigd' },
          ].map((step) => {
            const done = currentStep > step.num || (step.num === 4 && confirmed);
            const active = currentStep === step.num;
            return (
              <div
                key={step.num}
                className={`rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                  done
                    ? 'border-[#0EA57A]/35 bg-[#0EA57A]/10 text-[#0B7A5A] font-semibold'
                    : active
                      ? 'border-[#635BFF]/40 bg-white text-[#0F172A] font-bold shadow-xs'
                      : 'border-slate-200 bg-white/60 text-slate-400'
                }`}
              >
                <span className="font-mono mr-1.5">0{step.num}.</span>
                <span>{step.label}</span>
              </div>
            );
          })}
        </nav>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <p>{error}</p>
          </div>
        )}

        {notice && !confirmed && (
          <div
            role="status"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          >
            {notice}
          </div>
        )}

        {loading && !booking && !confirmed ? (
          <div className="flex min-h-56 items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white shadow-sm">
            <LoaderCircle className="h-5 w-5 animate-spin text-[#0EA57A]" />
            <span className="text-sm text-slate-600">Boekingsgegevens laden…</span>
          </div>
        ) : null}

        {/* Step 4: Confirmed */}
        {confirmed && (
          <section
            className="rounded-2xl border border-[#0EA57A]/30 bg-white p-6 shadow-sm space-y-4"
            role="status"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#0EA57A]/12 border border-[#0EA57A]/25 flex items-center justify-center shrink-0">
                <CheckCircle2 className="h-6 w-6 text-[#0EA57A]" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-[#0F172A]">
                  Uw afspraak is definitief bevestigd
                </h2>
                <p className="text-sm text-slate-700 capitalize">
                  {dateLabel(new Date(confirmed.start_iso), {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                  {' · '}
                  <span className="font-semibold">{periodLabel(confirmed.start_iso, confirmed.end_iso)}</span>
                </p>
                <p className="text-xs text-slate-500">
                  Uw installatiemoment is vastgelegd in de FavorCool-planning.
                </p>
              </div>
            </div>

            {whatsappConfirmation && (
              <div
                className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
                  whatsappConfirmation.status === 'failed'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <MessageCircle className="w-4 h-4 shrink-0 mt-0.5 text-slate-500" />
                <div>
                  {whatsappConfirmation.status === 'queued' && (
                    <span>Een bevestigingsbericht via WhatsApp staat klaar voor verzending.</span>
                  )}
                  {whatsappConfirmation.status === 'simulation' && (
                    <span>
                      Afspraak vastgelegd (WhatsApp-bevestiging gelogd in test-/simulatiemodus).
                    </span>
                  )}
                  {whatsappConfirmation.status === 'failed' && (
                    <span>
                      Uw afspraak blijft bevestigd, maar het WhatsApp-bevestigingsbericht kon niet worden verstuurd
                      {whatsappConfirmation.error ? ` (${whatsappConfirmation.error})` : ''}.
                    </span>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Steps 1 - 3 */}
        {booking && !confirmed && (
          <>
            {/* Step 1: Installation Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-mono font-semibold text-slate-500">
                    Werkbon {booking.job.reference_code}
                  </div>
                  <div className="mt-1 font-display text-lg font-bold text-[#0F172A]">
                    {booking.job.city || 'Installatieadres'}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{booking.job.service_type}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-right">
                  <div className="text-[11px] font-medium text-slate-500">Geschatte installatieduur</div>
                  <div className="mt-0.5 font-display text-lg font-bold tabular-nums text-[#0F172A]">
                    {durationLabel}
                  </div>
                  {!reliableDuration && (
                    <div className="mt-1 max-w-48 text-[10px] leading-4 text-amber-700">
                      Duur wordt samen met de werkvoorbereiding geverifieerd.
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs text-slate-500">
                <span>
                  {booking.job.indoor_unit_count != null
                    ? `Aantal binnenunits: ${booking.job.indoor_unit_count}`
                    : 'Installatiedetails gecontroleerd'}
                </span>
                <span>
                  Link geldig tot{' '}
                  {dateLabel(new Date(booking.expires_at), { dateStyle: 'long', timeStyle: 'short' })}
                </span>
              </div>
            </section>

            {/* Step 2: Day & Period Selector */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-5 w-5 text-[#0EA57A]" />
                  <h2 className="font-display text-lg font-bold text-[#0F172A]">
                    Beschikbare installatiemomenten
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => moveWeek(-1)}
                    disabled={week <= todayMonday || refreshing}
                    aria-label="Vorige week"
                    className="rounded-xl border border-slate-200 p-2 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-40 text-center text-xs font-semibold text-slate-700 tabular-nums">
                    {dateLabel(week, { day: 'numeric', month: 'short' })} –{' '}
                    {dateLabel(weekEnd, { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                  <button
                    type="button"
                    onClick={() => moveWeek(1)}
                    disabled={refreshing}
                    aria-label="Volgende week"
                    className="rounded-xl border border-slate-200 p-2 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {refreshing && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin text-[#0EA57A]" />
                  <span>Actuele beschikbaarheid ophalen…</span>
                </div>
              )}

              {!refreshing && slots.length === 0 && !error && (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
                  Er zijn deze week geen boekbare momenten. Bekijk een volgende week met de pijltjes hierboven.
                </div>
              )}

              <div className="space-y-3">
                {dates.map((date) => {
                  const daySlots = slotsByDay.get(dateOnly(date)) || [];
                  if (daySlots.length === 0) return null;
                  const grouped: Record<Daypart, Slot[]> = {
                    voormiddag: [],
                    namiddag: [],
                    'volledige werkdag': [],
                  };
                  for (const slot of daySlots) {
                    grouped[periodLabel(slot.start_iso, slot.end_iso)].push(slot);
                  }
                  return (
                    <div
                      key={dateOnly(date)}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-3"
                    >
                      <div className="text-sm font-bold capitalize text-[#0F172A]">
                        {dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {(['voormiddag', 'namiddag', 'volledige werkdag'] as Daypart[]).map((dp) => {
                          const items = grouped[dp];
                          if (items.length === 0) return null;
                          const Icon =
                            dp === 'voormiddag' ? Sunrise : dp === 'namiddag' ? Sunset : Sun;
                          return (
                            <div key={dp} className="space-y-1.5">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 capitalize">
                                <Icon className="w-3.5 h-3.5 text-[#0EA57A]" />
                                <span>{dp}</span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {items.map((slot) => {
                                  const active =
                                    selected?.start_iso === slot.start_iso && selected?.end_iso === slot.end_iso;
                                  return (
                                    <button
                                      key={`${slot.start_iso}-${slot.end_iso}`}
                                      type="button"
                                      disabled={refreshing}
                                      onClick={() => {
                                        setSelected(slot);
                                        idempotencyKey.current = null;
                                      }}
                                      aria-pressed={active}
                                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                                        active
                                          ? 'border-[#0EA57A] bg-[#0EA57A] text-white shadow-sm'
                                          : 'border-slate-200 bg-white text-slate-800 hover:border-[#0EA57A] hover:bg-[#0EA57A]/5'
                                      }`}
                                    >
                                      <Clock3 className="h-3.5 w-3.5" />
                                      <span>{slot.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Step 3: Confirmation bar */}
              {selected && (
                <div className="rounded-2xl border border-[#0EA57A]/35 bg-[#0EA57A]/6 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="text-sm text-[#0F172A]">
                    <div className="text-xs font-semibold text-[#0B7A5A] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Stap 3 · Controleer uw gekozen moment</span>
                    </div>
                    <div className="font-bold mt-0.5 capitalize">
                      {dateLabel(new Date(selected.start_iso), {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                      })}
                      , {periodLabel(selected.start_iso, selected.end_iso)} ({selected.label})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void confirm()}
                    disabled={confirming || refreshing || Boolean(error)}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0EA57A] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0B8F69] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {confirming && <LoaderCircle className="h-4 w-4 animate-spin" />}
                    {confirming ? 'Beschikbaarheid controleren…' : 'Bevestig afspraak'}
                  </button>
                </div>
              )}

              <p className="text-xs leading-5 text-slate-500">
                Beschikbaarheid wordt opnieuw gecontroleerd wanneer u bevestigt. Het selecteren van een tijdslot reserveert nog geen capaciteit vooraf.
              </p>
            </section>
          </>
        )}

        <footer className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Planning voor FavorCool</span>
          <span className="inline-flex items-center gap-1.5">
            <span>Powered by</span>
            <OptiGridLogo />
          </span>
        </footer>
      </div>
    </main>
  );
}
