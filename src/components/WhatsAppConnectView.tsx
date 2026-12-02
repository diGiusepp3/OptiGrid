import { AlertTriangle, CheckCircle2, Clock3, Link2, LoaderCircle, MessageCircle, Power, Send, ShieldCheck, Unplug, UserRoundCheck } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, type WhatsAppConnection, type WhatsAppInboxState, type WhatsAppMessage, type WhatsAppTestJob } from '../lib/api';

interface WhatsAppConnectViewProps {
  companyId: string;
  onDataChanged: () => Promise<void>;
  onOpenLive: () => void;
  initialJobId?: string | null;
}

const statusText: Record<WhatsAppConnection['state'], string> = {
  not_connected: 'Niet gekoppeld',
  connecting: 'Verbinding maken',
  waiting_for_qr: 'Wacht op QR-scan',
  connected: 'Verbonden',
  stopped: 'Gestopt',
  error: 'Verbindingsfout',
};

const statusTone: Record<WhatsAppConnection['state'], string> = {
  not_connected: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  connecting: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  waiting_for_qr: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  connected: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  stopped: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  error: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
};

function formatSlotDate(iso: string) {
  return new Intl.DateTimeFormat('nl-BE', {
    timeZone: 'Europe/Brussels',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));
}

function formatSlotTime(iso: string) {
  return iso.slice(11, 16);
}

export const WhatsAppConnectView: React.FC<WhatsAppConnectViewProps> = ({ companyId, onDataChanged, onOpenLive, initialJobId }) => {
  const [connection, setConnection] = useState<WhatsAppConnection | null>(null);
  const [jobs, setJobs] = useState<WhatsAppTestJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [inboxState, setInboxState] = useState<WhatsAppInboxState[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmConnect, setConfirmConnect] = useState(false);
  const [riskAccepted, setRiskAccepted] = useState(false);
  const [startPreviewOpen, setStartPreviewOpen] = useState(false);
  const [outreachApproved, setOutreachApproved] = useState(false);
  const [error, setError] = useState('');
  const conversationSignature = useRef('');
  const lastAppliedInitialJobId = useRef<string | null>(null);
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;
  const selectedJobAvailable = jobs.some((job) => job.id === selectedJobId);

  const refresh = useCallback(async () => {
    try {
      const [status, testJobs] = await Promise.all([api.getWhatsAppStatus(companyId), api.getWhatsAppTestJobs(companyId)]);
      setConnection(status);
      setJobs(testJobs);
      setSelectedJobId((current) => {
        if (initialJobId && lastAppliedInitialJobId.current !== initialJobId && testJobs.some((job) => job.id === initialJobId)) return initialJobId;
        if (!current && status.conversation.selected_job_id && testJobs.some((job) => job.id === status.conversation.selected_job_id)) return status.conversation.selected_job_id;
        return current && testJobs.some((job) => job.id === current) ? current : testJobs[0]?.id || '';
      });
      const signature = JSON.stringify({ phase: status.conversation.phase, options: status.conversation.options.map((option) => option.appointment_id), automatic: status.conversation.automatic });
      if (conversationSignature.current && signature !== conversationSignature.current) void onDataChanged();
      conversationSignature.current = signature;
      setError('');
    } catch (err: any) {
      setError(err.message || 'WhatsApp-status kon niet worden opgehaald.');
    } finally {
      setLoading(false);
    }
  }, [companyId, initialJobId, onDataChanged]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!initialJobId || lastAppliedInitialJobId.current === initialJobId) return;
    if (!jobs.some((job) => job.id === initialJobId)) return;
    lastAppliedInitialJobId.current = initialJobId;
    setSelectedJobId(initialJobId);
    setStartPreviewOpen(false);
    setOutreachApproved(false);
  }, [initialJobId, jobs]);

  useEffect(() => {
    if (!selectedJobId) { setMessages([]); setInboxState([]); return; }
    // The test connector only supports jobs still present in its SIM test-job list.
    // A stale selection (for example a retired LEARN offer) must not be polled.
    if (!selectedJobAvailable) return;
    let active = true;
    const handleLoadError = (err: any) => {
      if (!active) return;
      if (err?.status === 404) {
        setError('De geselecteerde WhatsApp-testopdracht bestaat niet meer. De testlijst is bijgewerkt.');
        setSelectedJobId((current) => current === selectedJobId
          ? jobsRef.current.find((job) => job.id !== selectedJobId)?.id || ''
          : current);
        return;
      }
      setError(err.message || 'Berichten konden niet worden geladen.');
    };
    const loadMessages = () => Promise.all([
      api.getWhatsAppMessages(companyId, selectedJobId),
      api.getWhatsAppInboxState(companyId, selectedJobId),
    ]).then(([items, states]) => {
      if (active) { setMessages(items); setInboxState(states); }
    }).catch(handleLoadError);
    void api.selectWhatsAppTestJob(companyId, selectedJobId).then(loadMessages).catch(handleLoadError);
    const timer = window.setInterval(loadMessages, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [companyId, selectedJobId, selectedJobAvailable]);

  const handleConnect = async () => {
    if (!riskAccepted) return;
    setBusy(true);
    setError('');
    try {
      await api.connectWhatsApp(companyId);
      await refresh();
      setConfirmConnect(false);
      setRiskAccepted(false);
    } catch (err: any) {
      setError(err.message || 'WhatsApp-sessie starten is mislukt.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setError('');
    try { await api.disconnectWhatsApp(companyId); await refresh(); }
    catch (err: any) { setError(err.message || 'WhatsApp-verbinding stoppen is mislukt.'); }
    finally { setBusy(false); }
  };

  const handleSend = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedJobId || !draft.trim()) return;
    setBusy(true);
    setError('');
    try {
      await api.sendWhatsAppMessage(companyId, selectedJobId, draft);
      setDraft('');
      const [items, states] = await Promise.all([api.getWhatsAppMessages(companyId, selectedJobId), api.getWhatsAppInboxState(companyId, selectedJobId)]);
      setMessages(items);
      setInboxState(states);
    } catch (err: any) {
      setError(err.message || 'WhatsApp-bericht verzenden is mislukt.');
    } finally { setBusy(false); }
  };

  const handleAutomationStart = async () => {
    if (!selectedJobId || !outreachApproved) return;
    setBusy(true); setError('');
    try {
      await api.startWhatsAppAutomation(companyId, selectedJobId);
      setStartPreviewOpen(false);
      setOutreachApproved(false);
      await onDataChanged();
      await refresh();
    }
    catch (err: any) { setError(err.message || 'Automatische testconversatie starten is mislukt.'); }
    finally { setBusy(false); }
  };

  const handleAutomationStop = async () => {
    setBusy(true); setError('');
    try { await api.stopWhatsAppAutomation(companyId); await onDataChanged(); await refresh(); }
    catch (err: any) { setError(err.message || 'Automatische testconversatie stoppen is mislukt.'); }
    finally { setBusy(false); }
  };

  const handleHandoff = async (active: boolean) => {
    setBusy(true); setError('');
    try { await api.setWhatsAppHandoff(companyId, active); await refresh(); }
    catch (err: any) { setError(err.message || 'Overnamestatus wijzigen is mislukt.'); }
    finally { setBusy(false); }
  };

  const selectedJob = jobs.find((job) => job.id === selectedJobId);
  const conversation = connection?.conversation;
  const datePreferenceAsked = messages.some((message) =>
    message.direction === 'uitgaand'
    && /gewenste datum|datum of periode|voorkeur.{0,30}datum|welke (dag|datum|periode)|dag\/tijd beter past/i.test(message.message),
  );
  const optionsSent = messages.some((message) => message.direction === 'uitgaand' && /werkelijk beschikbare momenten|antwoord met 1, 2 of 3/i.test(message.message));
  const customerChoiceReceived = Boolean(conversation?.selected_option_id)
    || conversation?.phase === 'awaiting_confirmation'
    || conversation?.phase === 'confirmed';
  const appointmentConfirmed = conversation?.phase === 'confirmed';
  const evidenceSteps = [
    { key: 'preference', label: 'Datumvoorkeur gevraagd', available: datePreferenceAsked },
    { key: 'options', label: 'Werkelijke opties verstuurd', available: optionsSent },
    { key: 'choice', label: 'Klantkeuze ontvangen', available: customerChoiceReceived },
    { key: 'confirmed', label: 'Testafspraak bevestigd', available: appointmentConfirmed },
  ].filter((step) => step.available);

  const conversationStatus = conversation?.phase === 'awaiting_information'
    ? 'Wacht op klantinformatie'
    : conversation?.phase === 'awaiting_date'
      ? 'Wacht op klantkeuze uit de opties'
      : conversation?.phase === 'awaiting_confirmation'
        ? 'Wacht op expliciet klantakkoord'
        : conversation?.phase === 'confirmed'
          ? 'Testafspraak bevestigd'
          : conversation?.phase === 'handoff'
            ? 'Handmatige overname actief'
            : 'Nog niet gestart';

  const selectedOptionId = conversation?.selected_option_id;

  return (
    <div className="space-y-5">
      <section className="og-bento rounded-2xl p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-[#36D9AE]" />
              <h2 className="text-lg font-bold">WhatsApp Connect</h2>
            </div>
            <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">Geïsoleerde conversatietest met een FavorCool-testopdracht en uitsluitend de twee goedgekeurde nummers.</p>
          </div>
          {connection && <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${statusTone[connection.state]}`}>
            {connection.state === 'connecting' || connection.state === 'waiting_for_qr' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : connection.state === 'connected' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
            {statusText[connection.state]}
          </span>}
        </div>
        {error && <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}

        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Plannertelefoon</div>
                <div className="mt-1 font-mono text-base font-semibold">{connection?.planner_number || 'Niet geconfigureerd'}</div>
                <div className="mt-1 text-xs text-slate-500">WhatsApp-account dat je met QR koppelt</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Ontvangers</div>
                <div className="mt-1 font-mono text-base font-semibold">{connection?.client_number || 'Volgens servermodus'}</div>
                <div className="mt-1 text-xs text-slate-500">Test-, demo- en productienummers volgen serverconfiguratie en toestemming.</div>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/70 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-100"><ShieldCheck className="h-4 w-4" /> Testbeveiliging</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {(connection?.allowed_numbers || []).map((number) => <span key={number} className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-mono text-xs text-emerald-900 dark:border-emerald-900 dark:bg-[#101C2E] dark:text-emerald-100">{number}</span>)}
              </div>
              <p className="mt-2 text-xs leading-5 text-emerald-900/80 dark:text-emerald-100/80">Test gebruikt het geconfigureerde testnummer; demo gebruikt goedgekeurde nummers. Productie koppelt het klantnummer aan de werkbon en vereist geregistreerde toestemming.</p>
            </div>

            <div className="flex flex-wrap gap-2">
              {connection?.state !== 'connected' ? <button type="button" onClick={() => setConfirmConnect(true)} disabled={loading || busy || connection?.state === 'connecting' || connection?.state === 'waiting_for_qr'} className="inline-flex items-center gap-2 rounded-xl bg-[#17283E] px-4 py-2.5 text-sm font-semibold text-[#36D9AE] disabled:opacity-50"><Link2 className="h-4 w-4" /> WhatsApp koppelen</button> : <button type="button" onClick={handleDisconnect} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><Unplug className="h-4 w-4" /> Verbinding stoppen</button>}
              <button type="button" onClick={onOpenLive} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Open OptiGrid Live</button>
              {connection?.state === 'connected' && <span className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-700"><UserRoundCheck className="h-4 w-4" /> Handmatige overname actief</span>}
            </div>
            {connection?.state === 'connected' && <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><div className="text-sm font-semibold">Automatische communicatie</div><div className="mt-1 text-xs text-slate-500">{connection.conversation.automatic ? connection.conversation.phase === 'awaiting_information' ? 'Wacht op klantinformatie; het antwoord wordt bij de opdracht opgeslagen.' : connection.conversation.phase === 'awaiting_confirmation' ? 'Wacht op expliciet klantakkoord; er is nog niets bevestigd.' : 'Actief · Planner controleert echte klantberichten.' : connection.conversation.manual_handoff && (connection.conversation.options.length || connection.conversation.resume_phase === 'awaiting_information') ? 'Gepauzeerd · handmatige overname actief.' : connection.conversation.phase === 'confirmed' ? 'Testafspraak bevestigd · conversatie afgerond.' : 'Uitgeschakeld tot je een testconversatie start.'}</div></div>
                <div className="flex flex-wrap gap-2">
                  {connection.conversation.automatic ? <><button type="button" onClick={() => handleHandoff(true)} disabled={busy} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:text-amber-200"><UserRoundCheck className="mr-1 inline h-3.5 w-3.5" /> Neem over</button><button type="button" onClick={handleAutomationStop} disabled={busy} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:text-rose-200">Stop communicatie</button></> : connection.conversation.manual_handoff && (connection.conversation.options.length || connection.conversation.resume_phase === 'awaiting_information' || connection.conversation.resume_phase === 'confirmed') ? <><button type="button" onClick={() => handleHandoff(false)} disabled={busy} className="rounded-lg bg-[#17283E] px-3 py-2 text-xs font-semibold text-[#36D9AE]">Automatisering hervatten</button><button type="button" onClick={handleAutomationStop} disabled={busy} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:text-rose-200">Stop en voorstellen verwijderen</button></> : <button type="button" onClick={() => { setStartPreviewOpen((open) => !open); setOutreachApproved(false); }} disabled={busy || !selectedJobId} className="rounded-lg bg-[#17283E] px-3 py-2 text-xs font-semibold text-[#36D9AE] disabled:opacity-50"><MessageCircle className="mr-1 inline h-3.5 w-3.5" /> {startPreviewOpen ? 'Preview sluiten' : 'Datumvraag en opties bekijken'}</button>}
                </div>
              </div>
              {connection.conversation.automatic && <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">{connection.conversation.phase === 'awaiting_information' ? 'Er is nog geen afspraak voorgesteld: OptiGrid wacht op de ontbrekende installatiegegevens.' : `${connection.conversation.options.length} onbevestigd testvoorstel(len). Er wordt geen capaciteit vastgehouden; OptiGrid controleert opnieuw na expliciet klantakkoord.`}</p>}
            </div>}
          </div>

          <div className="flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center dark:border-slate-700 dark:bg-[#0B1423]">
            {connection?.qr_data_url ? <>
              <img src={connection.qr_data_url} alt="WhatsApp QR-code om de plannertelefoon te koppelen" className="h-[260px] w-[260px] rounded-xl bg-white p-2" />
              <div className="mt-3 text-sm font-semibold">Scan met de plannertelefoon</div>
              <div className="mt-1 text-xs text-slate-500">WhatsApp → Gekoppelde apparaten → Apparaat koppelen</div>
            </> : connection?.state === 'connected' ? <>
              <CheckCircle2 className="h-12 w-12 text-emerald-500" />
              <div className="mt-3 text-sm font-semibold">Verbonden met {connection.connected_number}</div>
              <div className="mt-1 text-xs text-slate-500">Automatisch opnieuw proberen staat uit.</div>
            </> : <>
              <Link2 className="h-10 w-10 text-slate-400" />
              <div className="mt-3 text-sm font-semibold">Nog geen QR-code</div>
              <div className="mt-1 max-w-xs text-xs leading-5 text-slate-500">De server start de QR-sessie alleen na een expliciete actie via “WhatsApp koppelen”.</div>
            </>}
          </div>
        </div>
      </section>

      {startPreviewOpen && connection?.state === 'connected' && !connection.conversation.automatic && <section className="overflow-hidden rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 via-white to-cyan-50 shadow-sm dark:border-teal-900/70 dark:from-teal-950/30 dark:via-[#101C2E] dark:to-cyan-950/20" aria-labelledby="date-outreach-preview-title">
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-teal-700 shadow-sm dark:bg-[#132238] dark:text-teal-300"><MessageCircle className="h-5 w-5" /></div>
            <div>
              <h3 id="date-outreach-preview-title" className="text-base font-bold text-teal-950 dark:text-teal-100">Controleer de datumvraag vóór verzending</h3>
              <p className="mt-1 text-sm text-teal-900/80 dark:text-teal-100/80">Dit start een geïsoleerde FavorCool-testconversatie. Er wordt niets verstuurd totdat je de bevestiging aanvinkt en op de verzendknop klikt.</p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-teal-200/80 bg-white/90 p-3.5 dark:border-teal-900/70 dark:bg-[#101C2E]/90">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Opdracht</div>
              <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">{selectedJob?.reference_code || 'Geen opdracht geselecteerd'}</div>
              <div className="mt-1 text-xs text-slate-500">{selectedJob?.description || selectedJob?.products.map((product) => product.name).filter(Boolean).join(', ') || selectedJob?.city || ''}</div>
            </div>
            <div className="rounded-xl border border-teal-200/80 bg-white/90 p-3.5 dark:border-teal-900/70 dark:bg-[#101C2E]/90">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Enige toegestane klanttestontvanger</div>
              <div className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">{connection.client_number}</div>
              <div className="mt-1 text-xs text-slate-500">Server-allowlist blijft actief.</div>
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-white/80 bg-white/90 p-4 text-sm leading-6 text-slate-700 dark:border-slate-700 dark:bg-[#101C2E]/90 dark:text-slate-200">
            <div className="font-bold text-slate-900 dark:text-white">Wat er na de planningsrun gebeurt</div>
            <p className="mt-1">Zodra de planner een FavorCool-testbon heeft verwerkt en WhatsApp verbonden is, start de klantvraag automatisch naar dit ingestelde testnummer. Open installatievragen gaan eerst naar de klant; daarna berekent de planner één tot drie werkelijk beschikbare testmomenten en vraagt welke past. Als WhatsApp niet verbonden is, verschijnt dat als geblokkeerde gebeurtenis en kun je de test hier handmatig starten.</p>
            <p className="mt-2">De momenten zijn onbevestigde testvoorstellen. Ze houden geen capaciteit vast. Pas na expliciet klantakkoord en een nieuwe beschikbaarheidscontrole wordt één moment bevestigd.</p>
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm leading-5 text-teal-950 dark:text-teal-100">
            <input type="checkbox" checked={outreachApproved} onChange={(event) => setOutreachApproved(event.target.checked)} className="mt-1 h-4 w-4 accent-teal-700" />
            <span>Ik heb opdracht en ontvanger gecontroleerd. Ik wil de testvraag of datumopties nu naar dit testnummer sturen.</span>
          </label>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => { setStartPreviewOpen(false); setOutreachApproved(false); }} className="rounded-xl border border-teal-300 px-4 py-2.5 text-sm font-semibold text-teal-950 hover:bg-white dark:border-teal-800 dark:text-teal-100 dark:hover:bg-[#132238]">Annuleren</button>
            <button type="button" onClick={handleAutomationStart} disabled={busy || !selectedJobId || !outreachApproved || connection.state !== 'connected'} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{busy ? 'Testconversatie starten…' : 'Verstuur testvraag en start'}</button>
          </div>
        </div>
      </section>}

      {connection && <section className="og-bento rounded-2xl p-5 shadow-sm" aria-labelledby="customer-date-flow-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-700 dark:text-teal-300">Klantdatumcommunicatie</div>
            <h3 id="customer-date-flow-title" className="mt-1 text-base font-bold text-slate-950 dark:text-white">Voorkeur, opties en akkoord</h3>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">Alleen vastgelegde berichten en de actuele conversatiestatus verschijnen hieronder.</p>
          </div>
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${conversation?.phase === 'confirmed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' : conversation?.phase === 'awaiting_confirmation' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
            <span className={`h-2 w-2 rounded-full ${conversation?.phase === 'confirmed' ? 'bg-emerald-500' : conversation?.automatic ? 'bg-amber-500' : 'bg-slate-400'}`} />
            {conversationStatus}
          </span>
        </div>

        {evidenceSteps.length > 0 ? <ol className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {evidenceSteps.map((step, index) => (
            <li key={step.key} className="relative rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 dark:border-teal-900/70 dark:bg-teal-950/20">
              <div className="flex items-center gap-2"><span className="grid h-6 w-6 place-items-center rounded-full bg-teal-700 text-[11px] font-bold text-white dark:bg-teal-500 dark:text-slate-950">{index + 1}</span><CheckCircle2 className="h-4 w-4 text-teal-700 dark:text-teal-300" /></div>
              <div className="mt-2 text-xs font-bold text-teal-950 dark:text-teal-100">{step.label}</div>
              <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-teal-800/70 dark:text-teal-200/70">Afgeleid uit opgeslagen data</div>
            </li>
          ))}
        </ol> : <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center dark:border-slate-700 dark:bg-[#0B1423]">
          <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">Nog geen datumvraag of opties vastgelegd</div>
          <p className="mt-1 text-xs text-slate-500">Open eerst de preview hierboven om de testvraag te controleren. Er zijn nog geen klantstappen aangetoond door berichten of conversatiestatus.</p>
        </div>}

        {conversation?.options.length ? <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Werkelijk berekende testmomenten</h4><p className="mt-0.5 text-xs text-slate-500">Bron: de actieve WhatsApp-conversatie.</p></div>
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">Onbevestigde testvoorstellen</span>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {conversation.options.map((option, index) => {
              const selected = option.appointment_id === selectedOptionId;
              const confirmed = conversation.phase === 'confirmed' && (!selectedOptionId || selected);
              const waitingForAgreement = selected && conversation.phase === 'awaiting_confirmation';
              return <article key={option.appointment_id} className={`overflow-hidden rounded-xl border bg-gradient-to-br p-4 shadow-sm ${confirmed ? 'border-emerald-300 from-emerald-50 to-white dark:border-emerald-900 dark:from-emerald-950/40 dark:to-[#101C2E]' : selected ? 'border-amber-300 from-amber-50 to-white dark:border-amber-900 dark:from-amber-950/40 dark:to-[#101C2E]' : 'border-sky-200 from-sky-50 to-white dark:border-sky-900/70 dark:from-sky-950/30 dark:to-[#101C2E]'}`}>
                <div className="flex items-start justify-between gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-sm font-bold text-slate-700 shadow-sm dark:bg-[#132238] dark:text-slate-100">{index + 1}</span>
                <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${confirmed ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200' : waitingForAgreement ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200' : 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200'}`}>{confirmed ? 'Testafspraak bevestigd' : waitingForAgreement ? 'Wacht op expliciet akkoord' : 'Voorstel · geen capaciteitsblokkering'}</span>
                </div>
                <div className="mt-3 text-sm font-bold capitalize text-slate-950 dark:text-white">{formatSlotDate(option.start_iso)}</div>
                <div className="mt-1 flex items-baseline gap-2 text-slate-700 dark:text-slate-200"><Clock3 className="h-4 w-4 text-teal-700 dark:text-teal-300" /><span className="font-mono text-base font-bold tabular-nums">{formatSlotTime(option.start_iso)}–{formatSlotTime(option.end_iso)}</span></div>
                <p className="mt-3 border-t border-slate-200/80 pt-2.5 text-[11px] leading-4 text-slate-600 dark:border-slate-700 dark:text-slate-300">Voorstel verloopt {option.expires_at ? new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', dateStyle: 'short', timeStyle: 'short' }).format(new Date(option.expires_at)) : '48 uur na aanmaak'}. Er wordt geen capaciteit vastgehouden.</p>
              </article>;
            })}
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3 text-xs leading-5 text-sky-950 dark:border-sky-900/70 dark:bg-sky-950/30 dark:text-sky-100"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /><p>Deze onbevestigde voorstellen houden geen capaciteit vast. Een gekozen moment wordt pas een bevestigde testafspraak na een expliciet “Ja, akkoord” en een nieuwe beschikbaarheidscontrole. Andere voorstellen worden daarna verwijderd.</p></div>
        </div> : null}
      </section>}

      <section className="og-bento overflow-hidden rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div><h3 className="text-sm font-bold">Testconversatie</h3><p className="mt-1 text-xs text-slate-500">Werkelijke berichten van de gekoppelde testnummers worden in MySQL bewaard.</p></div>
          <select value={selectedJobId} onChange={(event) => { setSelectedJobId(event.target.value); setStartPreviewOpen(false); setOutreachApproved(false); }} className="max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0B1423]" aria-label="Testopdracht kiezen">
            <option value="">Selecteer een testopdracht</option>
            {jobs.map((job) => <option key={job.id} value={job.id}>{job.reference_code} · {job.city || job.description || 'Installatieopdracht'}</option>)}
          </select>
        </div>
        {selectedJob && inboxState.length > 0 && <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-[#0B1423]" aria-label="Duurzame WhatsApp-inboxstatus">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">Inboxstatus</span>
          {inboxState.slice(0, 6).map((item) => <span key={item.id} title={item.error || `${item.attempts} pogingen`} className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${item.status === 'failed' || item.status === 'uncertain' ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200' : item.status === 'pending' || item.status === 'processing' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'}`}>
            {item.direction === 'inbound' ? 'In' : 'Uit'} · {item.status === 'processed' ? 'verwerkt' : item.status === 'sent' ? 'verzonden' : item.status === 'uncertain' ? 'status onzeker' : item.status === 'processing' ? 'in verwerking' : item.status === 'pending' ? 'in wachtrij' : item.status === 'failed' ? 'mislukt' : item.status}
          </span>)}
        </div>}
        <div className="grid min-h-[330px] lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-h-[330px] flex-col border-b border-slate-200 dark:border-slate-800 lg:border-b-0 lg:border-r">
            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4 dark:bg-[#0B1423]/50">
              {!selectedJob ? <div className="grid h-full min-h-[250px] place-items-center text-sm text-slate-500">{jobs.length ? 'Kies een testopdracht om de berichten te tonen.' : 'Geen SIM-testopdrachten gevonden in FavorCool.'}</div> : messages.length === 0 ? <div className="grid h-full min-h-[250px] place-items-center text-sm text-slate-500">Nog geen opgeslagen WhatsApp-berichten voor {selectedJob.reference_code}.</div> : messages.map((item) => <div key={item.id} className={`flex ${item.direction === 'uitgaand' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${item.direction === 'uitgaand' ? 'bg-[#17283E] text-white' : 'border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#132238]'}`}>
                  <div className="whitespace-pre-wrap break-words">{item.message}</div>
                  <div className={`mt-1.5 text-[10px] ${item.direction === 'uitgaand' ? 'text-slate-300' : 'text-slate-500'}`}>{item.direction === 'uitgaand' ? 'OptiGrid' : item.sender} · {new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.created_at))}</div>
                </div>
              </div>)}
            </div>
            <form onSubmit={handleSend} className="flex gap-2 p-3">
              <input value={draft} onChange={(event) => setDraft(event.target.value)} disabled={!selectedJob || connection?.state !== 'connected' || busy} maxLength={4000} placeholder={connection?.state === 'connected' ? 'Handmatig testbericht…' : 'Koppel WhatsApp om te berichten'} className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#0B1423]" />
              <button type="submit" disabled={!selectedJob || connection?.state !== 'connected' || busy || !draft.trim()} className="rounded-xl bg-[#36D9AE] px-4 text-sm font-semibold text-[#0B1220] disabled:opacity-40" aria-label="WhatsApp-bericht versturen"><Send className="h-4 w-4" /></button>
            </form>
          </div>
          <aside className="space-y-4 p-4">
            <div><div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Geselecteerde opdracht</div><div className="mt-1 text-sm font-semibold">{selectedJob?.reference_code || '—'}</div><div className="mt-1 text-xs leading-5 text-slate-500">{selectedJob?.description || selectedJob?.products.map((p) => p.name).filter(Boolean).join(', ') || 'Geen omschrijving'}</div></div>
            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><div className="text-xs font-semibold">Handmatige overname</div><p className="mt-1 text-xs leading-5 text-slate-500">Bij een onbegrepen bericht pauzeert OptiGrid automatisch en kun je hier het gesprek overnemen.</p></div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/20"><div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-100"><AlertTriangle className="h-4 w-4" /> Niet-officiële koppeling</div><p className="mt-1 text-xs leading-5 text-amber-900/80 dark:text-amber-100/80">WhatsApp kan onofficiële clients blokkeren. Koppel alleen een testaccount.</p></div>
            <div className="text-xs text-slate-500">{messages.length} bericht(en) · logopslag via de bestaande MySQL-opdrachtcommunicatie</div>
          </aside>
        </div>
      </section>

      {confirmConnect && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="whatsapp-connect-title">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-[#0E111C]">
          <h3 id="whatsapp-connect-title" className="text-base font-bold">WhatsApp-planner koppelen?</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">Dit start een niet-officiële WhatsApp Web-sessie. WhatsApp kan de koppeling verbreken of het nummer beperken. Na scannen kan OptiGrid inkomende berichten van de geconfigureerde ontvanger ontvangen en handmatige berichten namens de planner sturen.</p>
          <p className="mt-2 text-xs leading-5 text-slate-500">De sessie wordt buiten de repository opgeslagen met beperkte serverbestandsrechten. Stoppen verbreekt OptiGrid, maar verwijder de gekoppelde sessie ook in WhatsApp zelf als je de toegang volledig wilt intrekken.</p>
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" checked={riskAccepted} onChange={(event) => setRiskAccepted(event.target.checked)} className="mt-1 accent-[#36D9AE]" /><span>Ik begrijp het risico en wil de QR-code voor het plannernummer tonen.</span></label>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => { setConfirmConnect(false); setRiskAccepted(false); }} className="rounded-xl border border-slate-300 px-4 py-2 text-sm dark:border-slate-700">Annuleren</button><button type="button" onClick={handleConnect} disabled={!riskAccepted || busy} className="rounded-xl bg-[#17283E] px-4 py-2 text-sm font-semibold text-[#36D9AE] disabled:opacity-50">QR tonen</button></div>
        </div>
      </div>}
    </div>
  );
};
