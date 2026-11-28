import { AlertTriangle, CheckCircle2, Clock3, Link2, LoaderCircle, MessageCircle, Power, Send, ShieldCheck, Unplug, UserRoundCheck } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, type WhatsAppConnection, type WhatsAppMessage, type WhatsAppTestJob } from '../lib/api';

interface WhatsAppConnectViewProps {
  companyId: string;
  onDataChanged: () => Promise<void>;
  onOpenLive: () => void;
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

export const WhatsAppConnectView: React.FC<WhatsAppConnectViewProps> = ({ companyId, onDataChanged, onOpenLive }) => {
  const [connection, setConnection] = useState<WhatsAppConnection | null>(null);
  const [jobs, setJobs] = useState<WhatsAppTestJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmConnect, setConfirmConnect] = useState(false);
  const [riskAccepted, setRiskAccepted] = useState(false);
  const [error, setError] = useState('');
  const conversationSignature = useRef('');

  const refresh = useCallback(async () => {
    try {
      const [status, testJobs] = await Promise.all([api.getWhatsAppStatus(companyId), api.getWhatsAppTestJobs(companyId)]);
      setConnection(status);
      setJobs(testJobs);
      setSelectedJobId((current) => current && testJobs.some((job) => job.id === current) ? current : testJobs[0]?.id || '');
      const signature = JSON.stringify({ phase: status.conversation.phase, options: status.conversation.options.map((option) => option.appointment_id), automatic: status.conversation.automatic });
      if (conversationSignature.current && signature !== conversationSignature.current) void onDataChanged();
      conversationSignature.current = signature;
      setError('');
    } catch (err: any) {
      setError(err.message || 'WhatsApp-status kon niet worden opgehaald.');
    } finally {
      setLoading(false);
    }
  }, [companyId, onDataChanged]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!selectedJobId) { setMessages([]); return; }
    let active = true;
    const loadMessages = () => api.getWhatsAppMessages(companyId, selectedJobId)
      .then((items) => { if (active) setMessages(items); })
      .catch((err: any) => { if (active) setError(err.message || 'Berichten konden niet worden geladen.'); });
    void api.selectWhatsAppTestJob(companyId, selectedJobId).then(loadMessages).catch((err: any) => setError(err.message || 'Testopdracht selecteren is mislukt.'));
    const timer = window.setInterval(loadMessages, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [companyId, selectedJobId]);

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
      setMessages(await api.getWhatsAppMessages(companyId, selectedJobId));
    } catch (err: any) {
      setError(err.message || 'WhatsApp-bericht verzenden is mislukt.');
    } finally { setBusy(false); }
  };

  const handleAutomationStart = async () => {
    if (!selectedJobId) return;
    setBusy(true); setError('');
    try { await api.startWhatsAppAutomation(companyId, selectedJobId); await onDataChanged(); await refresh(); }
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

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#101C2E]">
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
                <div className="mt-1 font-mono text-base font-semibold">{connection?.planner_number || '+32 456 20 73 54'}</div>
                <div className="mt-1 text-xs text-slate-500">WhatsApp-account dat je met QR koppelt</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Toegestane klanttelefoon</div>
                <div className="mt-1 font-mono text-base font-semibold">{connection?.client_number || '+32 478 11 84 30'}</div>
                <div className="mt-1 text-xs text-slate-500">Andere ontvangers worden door de server geweigerd</div>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/70 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-100"><ShieldCheck className="h-4 w-4" /> Testbeveiliging</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {(connection?.allowed_numbers || ['+32456207354', '+32478118430']).map((number) => <span key={number} className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-mono text-xs text-emerald-900 dark:border-emerald-900 dark:bg-[#101C2E] dark:text-emerald-100">{number}</span>)}
              </div>
              <p className="mt-2 text-xs leading-5 text-emerald-900/80 dark:text-emerald-100/80">Server-side allowlist: uitgaande WhatsApp-berichten kunnen alleen naar het klanttestnummer. Inkomende verwerking accepteert alleen dat nummer; eigen berichten en andere afzenders worden genegeerd.</p>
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
                  {connection.conversation.automatic ? <><button type="button" onClick={() => handleHandoff(true)} disabled={busy} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:text-amber-200"><UserRoundCheck className="mr-1 inline h-3.5 w-3.5" /> Neem over</button><button type="button" onClick={handleAutomationStop} disabled={busy} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:text-rose-200">Stop communicatie</button></> : connection.conversation.manual_handoff && (connection.conversation.options.length || connection.conversation.resume_phase === 'awaiting_information') ? <><button type="button" onClick={() => handleHandoff(false)} disabled={busy} className="rounded-lg bg-[#17283E] px-3 py-2 text-xs font-semibold text-[#36D9AE]">Automatisering hervatten</button><button type="button" onClick={handleAutomationStop} disabled={busy} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:text-rose-200">Stop en slots vrijgeven</button></> : <button type="button" onClick={handleAutomationStart} disabled={busy || !selectedJobId || connection.conversation.phase === 'confirmed'} className="rounded-lg bg-[#17283E] px-3 py-2 text-xs font-semibold text-[#36D9AE] disabled:opacity-50"><Power className="mr-1 inline h-3.5 w-3.5" /> Start echte testconversatie</button>}
                </div>
              </div>
              {connection.conversation.automatic && <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">{connection.conversation.phase === 'awaiting_information' ? 'Er is nog geen datum gereserveerd: OptiGrid wacht op de ontbrekende installatiegegevens.' : `${connection.conversation.options.length} tijdelijke tijdslotreservering(en) actief in de testkalender. OptiGrid wacht op klantakkoord vóór definitieve bevestiging.`}</p>}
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

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#101C2E]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div><h3 className="text-sm font-bold">Testconversatie</h3><p className="mt-1 text-xs text-slate-500">Werkelijke berichten van de gekoppelde testnummers worden in MySQL bewaard.</p></div>
          <select value={selectedJobId} onChange={(event) => setSelectedJobId(event.target.value)} className="max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0B1423]" aria-label="Testopdracht kiezen">
            <option value="">Selecteer een testopdracht</option>
            {jobs.map((job) => <option key={job.id} value={job.id}>{job.reference_code} · {job.city || job.description || 'Installatieopdracht'}</option>)}
          </select>
        </div>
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
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#101C2E]">
          <h3 id="whatsapp-connect-title" className="text-base font-bold">WhatsApp-planner koppelen?</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">Dit start een niet-officiële WhatsApp Web-sessie. WhatsApp kan de koppeling verbreken of het nummer beperken. Na scannen kan OptiGrid inkomende berichten van {connection?.client_number || '+32478118430'} ontvangen en handmatige berichten namens de planner sturen.</p>
          <p className="mt-2 text-xs leading-5 text-slate-500">De sessie wordt buiten de repository opgeslagen met beperkte serverbestandsrechten. Stoppen verbreekt OptiGrid, maar verwijder de gekoppelde sessie ook in WhatsApp zelf als je de toegang volledig wilt intrekken.</p>
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" checked={riskAccepted} onChange={(event) => setRiskAccepted(event.target.checked)} className="mt-1 accent-[#36D9AE]" /><span>Ik begrijp het risico en wil de QR-code voor het plannernummer tonen.</span></label>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => { setConfirmConnect(false); setRiskAccepted(false); }} className="rounded-xl border border-slate-300 px-4 py-2 text-sm dark:border-slate-700">Annuleren</button><button type="button" onClick={handleConnect} disabled={!riskAccepted || busy} className="rounded-xl bg-[#17283E] px-4 py-2 text-sm font-semibold text-[#36D9AE] disabled:opacity-50">QR tonen</button></div>
        </div>
      </div>}
    </div>
  );
};
