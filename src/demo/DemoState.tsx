import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

/**
 * Local-only presentation state. This module deliberately has no API imports and
 * only reads/writes the optigrid-demo-state-v1 browser key.
 */
export type DemoPhase = 'nieuw' | 'analyseren' | 'vraag' | 'plannen' | 'klantkeuze' | 'bevestigd' | 'geinstalleerd' | 'escalatie';
export type DemoSpeed = 0.5 | 1 | 2 | 5;
export type DemoMode = 'automatic' | 'step';
export type DemoEvent = {
  id: string;
  label: string;
  time: string;
  category: 'workflow' | 'planning' | 'customer' | 'escalation';
  detail?: string;
};
export type DemoReservation = {
  id: string;
  date: string;
  team: string;
  period: 'VM' | 'NM' | 'Volledag';
  status: 'voorstel' | 'bevestigd' | 'vrijgegeven';
};
export type DemoStatus = 'klaar' | 'actief' | 'wacht' | 'gepauzeerd' | 'afgerond';

export type DemoState = {
  phase: DemoPhase;
  stepIndex: number;
  status: DemoStatus;
  speed: DemoSpeed;
  mode: DemoMode;
  questionAnswered: boolean;
  questionAnswer: string | null;
  selectedSlot: string | null;
  events: DemoEvent[];
  reservations: DemoReservation[];
  escalationOpen: boolean;
  escalationReason: string | null;
  escalationReturnPhase: DemoPhase | null;
  lastUpdated: string;
  revision: number;
};

const STORAGE_KEY = 'optigrid-demo-state-v1';
const CHANNEL_NAME = 'optigrid-demo-state-v1';
const STORAGE_VERSION = 1;

export const DEMO_SCENARIO = {
  label: 'INTERACTIEVE DEMONSTRATIE · ALLE GEGEVENS FICTIEF',
  workOrder: 'FC-DEMO-2841',
  customer: 'Noor & Milan Verbeek',
  address: 'Parklaan 18, 3000 Leuven',
  advisor: 'Eva Martens',
  installation: 'Mitsubishi Electric lucht-water warmtepomp',
  indoorUnits: 2,
  outdoorUnits: 1,
  duration: '1 werkdag · demonstratiewaarde',
  question: 'Hoe lang is het leidingtraject tussen de binnen- en buitenunit?',
  answer: 'Ongeveer 17 meter',
  appointments: [
    { id: '2026-12-10-am', date: '2026-12-10', team: 'Ploeg Noord', period: 'VM' as const },
    { id: '2026-12-11-full', date: '2026-12-11', team: 'Ploeg Centrum', period: 'Volledag' as const },
    { id: '2026-12-14-am', date: '2026-12-14', team: 'Ploeg Zuid', period: 'VM' as const },
  ],
  photos: [
    { id: 'gevel', label: 'Gevel en plaats buitenunit', color: 'from-slate-300 to-emerald-100' },
    { id: 'binnen', label: 'Binnenopstelling', color: 'from-stone-200 to-amber-100' },
    { id: 'leiding', label: 'Ingetekend leidingtraject', color: 'from-sky-200 to-blue-100' },
  ],
} as const;

const TEAM_NAMES = [
  'Noord', 'Centrum', 'Zuid', 'Leuven', 'Brabant', 'Kempen', 'Mechelen', 'Antwerpen', 'Gent', 'Hageland',
  'Limburg', 'Waasland', 'Dender', 'Aalst', 'Diest', 'Tienen', 'Aarschot', 'Turnhout', 'Herentals', 'Lier',
  'Vilvoorde', 'Hasselt', 'Genk', 'Geel', 'Mol',
];
const TECHNICIAN_FIRST_NAMES = ['Mats', 'Lars', 'Yara', 'Noah', 'Lina', 'Amir', 'Jules', 'Mila', 'Finn', 'Nora'];
const TECHNICIAN_LAST_NAMES = ['Peeters', 'Janssens', 'Maes', 'Wouters', 'Claes'];

/** Fictional roster used by every page of the demonstration. */
export const DEMO_TEAMS = TEAM_NAMES.map((name, index) => ({
  id: `demo-team-${String(index + 1).padStart(2, '0')}`,
  name: `Ploeg ${name}`,
  region: ['Vlaams-Brabant', 'Antwerpen', 'Limburg', 'Oost-Vlaanderen', 'West-Vlaanderen'][index % 5],
  members: [index * 2, index * 2 + 1].map((personIndex) => ({
    id: `demo-tech-${String(personIndex + 1).padStart(2, '0')}`,
    name: `${TECHNICIAN_FIRST_NAMES[personIndex % TECHNICIAN_FIRST_NAMES.length]} ${TECHNICIAN_LAST_NAMES[Math.floor(personIndex / TECHNICIAN_FIRST_NAMES.length) % TECHNICIAN_LAST_NAMES.length]}`,
    skills: ['warmtepompen', 'Mitsubishi Electric', 'koeltechniek'],
  })),
  available: ![4, 10, 17, 22].includes(index),
  availabilityNote: [4, 10, 17, 22].includes(index) ? 'Afwezig · voorbeeldgegevens' : 'Beschikbaar · voorbeeldgegevens',
}));

export const DEMO_TECHNICIANS = DEMO_TEAMS.flatMap((team) => team.members.map((person) => ({ ...person, team: team.name })));

const initialReservations: DemoReservation[] = DEMO_SCENARIO.appointments.map((appointment) => ({
  ...appointment,
  status: 'voorstel',
}));

function initialState(): DemoState {
  return {
    phase: 'nieuw',
    stepIndex: 0,
    status: 'klaar',
    speed: 1,
    mode: 'automatic',
    questionAnswered: false,
    questionAnswer: null,
    selectedSlot: null,
    events: [
      { id: 'demo-created', label: 'Demo-opdracht ontvangen', time: '09:41', category: 'workflow', detail: 'Ondertekende offerte en drie voorbeeldfoto’s zijn toegevoegd.' },
      { id: 'demo-scope', label: 'Dossier binnen demonstratiescope', time: '09:41', category: 'workflow', detail: '2 binnenunits en 1 buitenunit · alle gegevens fictief.' },
    ],
    reservations: initialReservations,
    escalationOpen: false,
    escalationReason: null,
    escalationReturnPhase: null,
    lastUpdated: new Date().toISOString(),
    revision: 0,
  };
}

function validPhase(value: unknown): value is DemoPhase {
  return ['nieuw', 'analyseren', 'vraag', 'plannen', 'klantkeuze', 'bevestigd', 'geinstalleerd', 'escalatie'].includes(String(value));
}

function readStoredState(): DemoState | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoState> & { version?: number };
    if (parsed.version !== STORAGE_VERSION || !validPhase(parsed.phase) || !Array.isArray(parsed.events) || !Array.isArray(parsed.reservations)) return null;
    return {
      ...initialState(),
      ...parsed,
      phase: parsed.phase,
      stepIndex: Math.max(0, Math.min(6, Number(parsed.stepIndex) || 0)),
      status: ['klaar', 'actief', 'wacht', 'gepauzeerd', 'afgerond'].includes(String(parsed.status)) ? parsed.status as DemoStatus : 'klaar',
      speed: ([0.5, 1, 2, 5] as number[]).includes(Number(parsed.speed)) ? parsed.speed as DemoSpeed : 1,
      mode: parsed.mode === 'step' ? 'step' : 'automatic',
      events: parsed.events.slice(-80) as DemoEvent[],
      reservations: parsed.reservations as DemoReservation[],
    };
  } catch {
    return null;
  }
}

function currentState(fallback: DemoState): DemoState {
  const stored = readStoredState();
  if (!stored) return fallback;
  if (stored.revision > fallback.revision) return stored;
  if (stored.revision === fallback.revision && stored.lastUpdated >= fallback.lastUpdated) return stored;
  return fallback;
}

function saveState(state: DemoState): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, version: STORAGE_VERSION }));
  } catch {
    // The active tab continues in memory when browser storage is disabled/full.
  }
  try {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channel.postMessage(state);
      channel.close();
    }
  } catch {
    // The storage event is the fallback where channels are unavailable.
  }
}

function event(label: string, category: DemoEvent['category'], detail?: string): DemoEvent {
  return { id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, label, category, detail, time: new Date().toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' }) };
}

function updateState(previous: DemoState, patch: Partial<DemoState>, newEvent?: DemoEvent): DemoState {
  const next = {
    ...previous,
    ...patch,
    events: newEvent ? [...previous.events, newEvent].slice(-80) : previous.events,
    lastUpdated: new Date().toISOString(),
    revision: previous.revision + 1,
  };
  saveState(next);
  return next;
}

const DemoStateContext = createContext<ReturnType<typeof useDemoStateInternal> | null>(null);

function useDemoStateInternal() {
  const [state, setState] = useState<DemoState>(() => readStoredState() || initialState());
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try {
      if ('BroadcastChannel' in window) {
        const channel = new BroadcastChannel(CHANNEL_NAME);
        channel.onmessage = (message: MessageEvent<DemoState>) => {
          const incoming = message.data;
          if (incoming && validPhase(incoming.phase) && (
            Number(incoming.revision) > stateRef.current.revision ||
            Number(incoming.revision) === stateRef.current.revision && incoming.lastUpdated > stateRef.current.lastUpdated
          )) {
            stateRef.current = incoming;
            setState(incoming);
          }
        };
        return () => channel.close();
      }
    } catch { /* The storage event below remains available. */ }
  }, [state.revision]);

  useEffect(() => {
    const onStorage = (storageEvent: StorageEvent) => {
      if (storageEvent.key !== STORAGE_KEY || !storageEvent.newValue) return;
      const incoming = readStoredState();
      if (incoming && (
        incoming.revision > stateRef.current.revision ||
        incoming.revision === stateRef.current.revision && incoming.lastUpdated > stateRef.current.lastUpdated
      )) {
        stateRef.current = incoming;
        setState(incoming);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [state.revision]);

  const mutate = useCallback((updater: (current: DemoState) => DemoState) => {
    const latest = currentState(stateRef.current);
    const next = updater(latest);
    if (next === latest) return;
    stateRef.current = next;
    setState(next);
  }, []);

  const transitionTo = useCallback((phase: DemoPhase, status: DemoStatus, title: string, detail: string, stepIndex: number) => {
    mutate((current) => {
      if (current.phase === phase && current.status === status) return current;
      return updateState(current, { phase, status, stepIndex }, event(title, phase === 'plannen' || phase === 'klantkeuze' || phase === 'bevestigd' ? 'planning' : 'workflow', detail));
    });
  }, [mutate]);

  const start = useCallback(() => {
    mutate((current) => {
      if (current.phase !== 'nieuw' || current.status === 'actief') return current;
      return updateState(current, { phase: 'analyseren', stepIndex: 1, status: 'actief' }, event('Technische voorbereiding gestart', 'workflow', 'Offerte en werffoto’s worden in de demo stap voor stap verwerkt.'));
    });
  }, [mutate]);

  const pause = useCallback(() => mutate((current) => current.status !== 'actief' ? current : updateState(current, { status: 'gepauzeerd' }, event('Demonstratie gepauzeerd', 'workflow', 'Pauze na de huidige veilige demonstratiestap.'))), [mutate]);
  const resume = useCallback(() => mutate((current) => {
    if (current.status !== 'gepauzeerd') return current;
    return updateState(current, { status: 'actief' }, event('Demonstratie hervat', 'workflow'));
  }), [mutate]);

  const next = useCallback(() => {
    mutate((current) => {
      if (current.phase === 'escalatie' || current.phase === 'vraag' && !current.questionAnswered || current.phase === 'klantkeuze' || current.phase === 'geinstalleerd') return current;
      if (current.phase === 'nieuw') return updateState(current, { phase: 'analyseren', stepIndex: 1, status: 'actief' }, event('Offerteanalyse gestart', 'workflow', 'Stap voor stap · demonstratiegegevens.'));
      if (current.phase === 'analyseren') return updateState(current, { phase: 'vraag', stepIndex: 2, status: 'wacht' }, event('Aanvullende informatie nodig', 'workflow', 'Vraag direct aan de fictieve adviseur in de inspecteur.'));
      if (current.phase === 'vraag') return updateState(current, { phase: 'plannen', stepIndex: 3, status: 'actief' }, event('Technische vraag beantwoord', 'workflow', 'Het antwoord is uitsluitend in de demo opgeslagen.'));
      if (current.phase === 'plannen') return updateState(current, { phase: 'klantkeuze', stepIndex: 4, status: 'wacht' }, event('Drie demo-afspraakvoorstellen klaargezet', 'planning', 'Voorstellen en tijdelijke reservaties zijn fictief.'));
      if (current.phase === 'bevestigd') return updateState(current, { phase: 'geinstalleerd', stepIndex: 6, status: 'afgerond' }, event('Installatiedossier afgerond', 'workflow', 'Voorbeeld van de techniekerweergave is beschikbaar.'));
      return current;
    });
  }, [mutate]);

  const previous = useCallback(() => mutate((current) => {
    if (current.phase === 'escalatie') {
      const restore = current.escalationReturnPhase || 'plannen';
      return updateState(current, { phase: restore, stepIndex: phaseToStep(restore), status: 'gepauzeerd', escalationOpen: false, escalationReason: null, escalationReturnPhase: null }, event('Veilige replay: terug naar de workflow', 'workflow'));
    }
    const stepIndex = Math.max(0, current.stepIndex - 1);
    const phase = stepToPhase(stepIndex);
    const answerStillValid = stepIndex >= 3 && current.questionAnswered;
    return updateState(current, {
      phase,
      stepIndex,
      status: phase === 'nieuw' ? 'klaar' : phase === 'vraag' || phase === 'klantkeuze' ? 'wacht' : 'gepauzeerd',
      questionAnswered: answerStillValid,
      questionAnswer: answerStillValid ? current.questionAnswer : null,
      selectedSlot: stepIndex >= 5 ? current.selectedSlot : null,
      reservations: stepIndex >= 5 && current.selectedSlot ? confirmedReservations(current.reservations, current.selectedSlot) : initialReservations,
      escalationOpen: false,
      escalationReason: null,
    }, event('Veilige replay: vorige stap', 'workflow', `Terug naar stap ${stepIndex}.`));
  }), [mutate]);

  const setSpeed = useCallback((speed: DemoSpeed) => mutate((current) => updateState(current, { speed }, event(`Demotempo aangepast naar ${speed}×`, 'workflow'))), [mutate]);
  const setMode = useCallback((mode: DemoMode) => mutate((current) => updateState(current, { mode, status: current.status === 'actief' ? 'gepauzeerd' : current.status }, event(mode === 'step' ? 'Stap-voor-stapmodus ingeschakeld' : 'Automatische modus ingeschakeld', 'workflow'))), [mutate]);

  const answerQuestion = useCallback((answer: string) => mutate((current) => {
    if (current.phase !== 'vraag' || !answer.trim()) return current;
    return updateState(current, { phase: 'plannen', stepIndex: 3, questionAnswered: true, questionAnswer: answer.trim(), status: current.mode === 'automatic' ? 'actief' : 'gepauzeerd' }, event('Adviseursantwoord verwerkt', 'workflow', `Leidingtraject: ${answer.trim()}. De planning wordt opnieuw bepaald in de demo.`));
  }), [mutate]);

  const chooseSlot = useCallback((slotId: string) => mutate((current) => {
    if (!['klantkeuze', 'plannen'].includes(current.phase) || !current.reservations.some((reservation) => reservation.id === slotId && reservation.status !== 'vrijgegeven')) return current;
    const selected = current.reservations.find((reservation) => reservation.id === slotId)!;
    const reservations = current.reservations.map((reservation) => ({ ...reservation, status: reservation.id === slotId ? 'bevestigd' as const : 'vrijgegeven' as const }));
    return updateState(current, { phase: 'bevestigd', stepIndex: 5, status: 'afgerond', selectedSlot: slotId, reservations }, event('Klant koos een afspraak', 'customer', `${selected.date} · ${selected.team} · ${selected.period}. Andere demo-reservaties vrijgegeven.`));
  }), [mutate]);

  const triggerEscalation = useCallback((reason = 'Een technieker is onverwacht afwezig.') => mutate((current) => {
    if (current.escalationOpen) return current;
    return updateState(current, { phase: 'escalatie', status: 'wacht', escalationOpen: true, escalationReason: reason, escalationReturnPhase: current.phase }, event('Menselijke interventie gevraagd', 'escalation', reason));
  }), [mutate]);

  const resolveEscalation = useCallback(() => mutate((current) => {
    if (!current.escalationOpen) return current;
    const phase = current.escalationReturnPhase || 'plannen';
    return updateState(current, { phase, status: current.mode === 'automatic' ? 'actief' : 'gepauzeerd', escalationOpen: false, escalationReason: null, escalationReturnPhase: null, stepIndex: phaseToStep(phase) }, event('Escalatiebesluit vastgelegd', 'escalation', 'De demo-workflow is hervat na de menselijke beslissing.'));
  }), [mutate]);

  const reset = useCallback(() => {
    const fresh = { ...initialState(), revision: currentState(stateRef.current).revision + 1 };
    stateRef.current = fresh;
    saveState(fresh);
    setState(fresh);
  }, []);

  useEffect(() => {
    if (state.status !== 'actief' || state.mode !== 'automatic' || !['analyseren', 'plannen'].includes(state.phase)) return;
    const expectedPhase = state.phase;
    const delay = Math.max(1300, 6200 / state.speed);
    const timer = window.setTimeout(() => {
      const current = currentState(state);
      if (current.status !== 'actief' || current.mode !== 'automatic' || current.phase !== expectedPhase) return;
      if (expectedPhase === 'analyseren') {
        transitionTo('vraag', 'wacht', 'Gerichte technische vraag aangemaakt', DEMO_SCENARIO.question, 2);
      } else {
        transitionTo('klantkeuze', 'wacht', 'Planning voltooid · wacht op klantkeuze', 'Drie haalbare demo-voorstellen zijn tijdelijk gereserveerd.', 4);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [state, transitionTo]);

  return { state, start, pause, resume, next, previous, setSpeed, setMode, answerQuestion, chooseSlot, triggerEscalation, resolveEscalation, reset };
}

function phaseToStep(phase: DemoPhase): number {
  return ({ nieuw: 0, analyseren: 1, vraag: 2, plannen: 3, klantkeuze: 4, bevestigd: 5, geinstalleerd: 6, escalatie: 3 })[phase];
}

function stepToPhase(step: number): DemoPhase {
  return (['nieuw', 'analyseren', 'vraag', 'plannen', 'klantkeuze', 'bevestigd', 'geinstalleerd'] as DemoPhase[])[Math.max(0, Math.min(6, step))];
}

function confirmedReservations(reservations: DemoReservation[], slotId: string): DemoReservation[] {
  return reservations.map((reservation) => ({ ...reservation, status: reservation.id === slotId ? 'bevestigd' : 'vrijgegeven' }));
}

export function DemoStateProvider({ children }: { children: React.ReactNode }) {
  const value = useDemoStateInternal();
  return <DemoStateContext.Provider value={value}>{children}</DemoStateContext.Provider>;
}

export function useDemoState() {
  const context = useContext(DemoStateContext);
  if (!context) throw new Error('useDemoState moet binnen DemoStateProvider worden gebruikt.');
  return context;
}

export type DemoStateActions = ReturnType<typeof useDemoStateInternal>;
