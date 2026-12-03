import React, { useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight,
  CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  CircleHelp, Clock3, Command, Cpu, FileText, Gauge, Grid2X2, Home, Image,
  Layers3, Menu, MessageCircle, MoreHorizontal, Pause, Play, RotateCcw,
  Search, ShieldCheck, Sparkles, Square, Users, Wrench, X, Zap,
} from 'lucide-react';
import { DEMO_SCENARIO, DEMO_TEAMS, DEMO_TECHNICIANS, DemoStateProvider, useDemoState } from './DemoState';
import './demo.css';

type DemoRoute = 'dashboard' | 'workspace' | 'kanban' | 'planning' | 'opdrachten' | 'uitzonderingen' | 'klant';
const ROUTES: { id: DemoRoute; label: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'workspace', label: 'Intelligentie werkruimte', icon: Sparkles },
  { id: 'kanban', label: 'Kanban', icon: Layers3 },
  { id: 'planning', label: 'Ploegenplanning', icon: CalendarDays },
  { id: 'opdrachten', label: 'Opdrachten', icon: FileText },
  { id: 'uitzonderingen', label: 'Interventies', icon: AlertTriangle },
  { id: 'klant', label: 'Klantportaal', icon: MessageCircle },
];

const FLOW = [
  ['Offerte ontvangen', "PDF · 6 pagina's"],
  ['Dossier analyseren', "Offerte + 4 foto's"],
  ['Technisch voorbereiden', 'Toestellen · materiaal'],
  ['Haalbaarheid berekenen', 'Ploegen · capaciteit'],
  ['Klant laat kiezen', '3 voorstellen'],
  ['Afspraak bevestigen', 'Agenda · ploeg'],
];
const TEAMS = DEMO_TEAMS.slice(0, 5).map((team) => team.name);
const DAYS = ['MA 07 DEC', 'DI 08', 'WO 09', 'DO 10', 'VR 11'];
const EXAMPLE_JOBS = [
  { id: 'FC-DEMO-2841', name: 'Verbeek', town: 'Leuven', type: 'Lucht-water warmtepomp', units: '2 / 1', stage: 'AI-analyse', duration: '1 werkdag · demo' },
  { id: 'FC-D-2842', name: 'Vermeulen', town: 'Herent', type: 'Multi-split', units: '3 / 1', stage: 'Technische voorbereiding', duration: '-' },
  { id: 'FC-D-2843', name: 'Peeters', town: 'Kessel-Lo', type: 'Lucht-lucht', units: '2 / 1', stage: 'Wacht op klant', duration: '5 uur' },
  { id: 'FC-D-2844', name: 'Claes', town: 'Tienen', type: 'Warmtepomp', units: '1 / 1', stage: 'Nieuw', duration: '-' },
  { id: 'FC-D-2838', name: 'Jacobs', town: 'Aarschot', type: 'Lucht-lucht', units: '2 / 1', stage: 'Ingepland', duration: '6 uur' },
];

function routeFromPath(): DemoRoute {
  const tail = window.location.pathname.replace(/\/+$/, '').split('/').pop() || 'dashboard';
  return ROUTES.some((r) => r.id === tail) ? tail as DemoRoute : 'dashboard';
}
function phaseLabel(phase: string) {
  return ({ nieuw: 'Nieuw dossier', analyseren: 'OptiGrid analyseert', vraag: 'Wacht op adviseur', plannen: 'Planning berekenen', klantkeuze: 'Wacht op klantkeuze', bevestigd: 'Afspraak bevestigd', geinstalleerd: 'Installatie afgerond', escalatie: 'Menselijke beslissing nodig' } as Record<string, string>)[phase] || 'Demonstratie klaar';
}
function activeFlowIndex(phase: string, stepIndex: number) {
  if (phase === 'nieuw') return 0;
  if (phase === 'analyseren') return Math.min(2, Math.max(1, stepIndex));
  if (phase === 'vraag') return 2;
  if (phase === 'plannen') return 3;
  if (phase === 'klantkeuze') return 4;
  return 5;
}
function dateLabel(date: string) {
  const d = new Date(`${date}T12:00:00`);
  return Number.isNaN(d.getTime()) ? date : new Intl.DateTimeFormat('nl-BE', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
}

export function DemoApp() {
  return <DemoStateProvider><DemoAppContent /></DemoStateProvider>;
}

function DemoAppContent() {
  const demo = useDemoState();
  const route = routeFromPath();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [popupsBlocked, setPopupsBlocked] = useState(false);
  const [questionDraft, setQuestionDraft] = useState('');
  const [search, setSearch] = useState('');
  const [speedMenu, setSpeedMenu] = useState(false);
  const [selectedNode, setSelectedNode] = useState(2);
  const [questionSubmitted, setQuestionSubmitted] = useState(false);
  const compact = route === 'kanban' || route === 'planning' || route === 'klant';
  const currentStage = activeFlowIndex(demo.state.phase, demo.state.stepIndex);

  function answer() {
    if (!questionDraft.trim()) return;
    demo.answerQuestion(questionDraft.trim());
    setQuestionSubmitted(true);
    setQuestionDraft('');
  }
  function openWorkspace() {
    const destinations = [
      ['/demo/kanban', 'OptiGrid demonstratie - Kanban'],
      ['/demo/workspace', 'OptiGrid demonstratie - Werkruimte'],
      ['/demo/planning', 'OptiGrid demonstratie - Planning'],
    ];
    const opened = destinations.map(([url, name]) => window.open(url, name));
    setPopupsBlocked(opened.some((w) => !w));
  }

  return <div className={`demo-app ${compact ? 'demo-compact' : ''} ${route === 'kanban' || route === 'planning' ? 'demo-fullscreen' : ''}`}>
    {sidebarOpen && <aside className="demo-sidebar">
      <a className="demo-brand" href="/demo/dashboard" aria-label="OptiGrid demo startpagina">
        <span className="demo-brandmark"><Grid2X2 size={21} strokeWidth={2.2} /></span>
        <span><b>OPTIGRID</b><small>by FOURTH GRID</small></span>
      </a>
      <div className="demo-tenant"><span className="tenant-mark">FC</span><span><b>FavorCool</b><small>Demowerkruimte</small></span><ChevronDown size={14} /></div>
      <div className="demo-nav-label">WERKPLEK</div>
      <nav className="demo-nav">{ROUTES.slice(0, 5).map((item) => <a key={item.id} href={`/demo/${item.id}`} className={route === item.id ? 'active' : ''}><item.icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{item.id === 'uitzonderingen' && <i>2</i>}</a>)}</nav>
      <div className="demo-nav-label extra-label">DEMONSTRATIE</div>
      <nav className="demo-nav">{ROUTES.slice(5).map((item) => <a key={item.id} href={`/demo/${item.id}`} className={route === item.id ? 'active' : ''}><item.icon size={17} strokeWidth={1.8} /><span>{item.label}</span></a>)}</nav>
      <div className="demo-sidebar-bottom">
        <button className="demo-open-workspace" onClick={openWorkspace}><Grid2X2 size={16} /> Open demonstratiewerkplek <ArrowUpRight size={14} /></button>
        {popupsBlocked && <p className="demo-popup-note">Vensters geblokkeerd. Sta pop-ups toe voor deze site en probeer opnieuw.</p>}
        <div className="demo-safety"><ShieldCheck size={16} /><span><b>Veilige demonstratie</b><small>Geen productiegegevens of klantcontact</small></span></div>
      </div>
    </aside>}
    <main className="demo-main">
      <header className="demo-topbar">
        <div className="top-left"><button className="icon-button" onClick={() => setSidebarOpen((v) => !v)} title="Navigatie in- of uitklappen"><Menu size={18} /></button><div className="breadcrumbs">OptiGrid <ChevronRight size={13} /> <b>{ROUTES.find((x) => x.id === route)?.label}</b></div></div>
        <div className="top-right"><span className="demo-ribbon"><span className="pulse-dot" /> INTERACTIEVE DEMO</span><span className="demo-record">{DEMO_SCENARIO.workOrder} <span>·</span> RUN D-01</span><button className="icon-button" onClick={() => openWorkspace()} title="Werkplek openen"><Grid2X2 size={17} /></button><button className="avatar-button" title="Demo-presentator">M</button></div>
      </header>
      <section className="demo-body">
        <div className="demo-page-heading">
          <div><div className="eyebrow">AUTONOME INSTALLATIEPLANNING <span>·</span> VOORBEELDDATA</div><h1>{route === 'workspace' ? 'Adaptive Intelligence Workspace' : ROUTES.find((x) => x.id === route)?.label}</h1><p>Volg hoe OptiGrid een installatie voorbereidt, plant en met de klant bevestigt.</p></div>
          {!compact && <div className="heading-meta"><span className={`phase-pill phase-${demo.state.phase}`}><i />{phaseLabel(demo.state.phase)}</span><button className="button button-secondary" onClick={openWorkspace}><Grid2X2 size={15} /> Open 3 schermen</button></div>}
        </div>
        <div className="demo-controls">
          <div className="control-left"><span className="control-label"><span className="control-live" /> DEMOREGIE</span><button className="button button-primary" onClick={demo.state.status === 'gepauzeerd' ? demo.resume : demo.start}><Play size={14} fill="currentColor" /> {demo.state.status === 'gepauzeerd' ? 'Hervat' : 'Start demonstratie'}</button><button className="button button-secondary" onClick={demo.pause} disabled={demo.state.status === 'gepauzeerd' || demo.state.status === 'klaar' || demo.state.status === 'afgerond'}><Pause size={14} /> Pauzeer</button><button className="button button-secondary" onClick={demo.next}><ArrowRight size={14} /> Volgende stap</button><button className="button button-quiet" onClick={demo.reset} title="Demo resetten"><RotateCcw size={15} /> Reset</button></div>
          <div className="control-right"><button className="button button-quiet" onClick={demo.previous}><ArrowLeft size={14} /> Vorige stap</button><span className="speed-wrap"><button className="button button-secondary speed-button" onClick={() => setSpeedMenu((v) => !v)}><Gauge size={14} /> {demo.state.speed}x <ChevronDown size={13} /></button>{speedMenu && <div className="speed-menu">{[0.5, 1, 2, 5].map((s) => <button key={s} onClick={() => { demo.setSpeed(s as 0.5 | 1 | 2 | 5); setSpeedMenu(false); }}>{s}x {demo.state.speed === s && <Check size={13} />}</button>)}</div>}</span><button className={`mode-toggle ${demo.state.mode === 'step' ? 'selected' : ''}`} onClick={() => demo.setMode(demo.state.mode === 'step' ? 'automatic' : 'step')}><span /> Stap voor stap</button></div>
        </div>
        {popupsBlocked && <div className="popup-fallback"><b>Pop-ups werden geblokkeerd</b><span>Open de vensters afzonderlijk via deze links.</span><a href="/demo/kanban">Kanban <ArrowUpRight size={12} /></a><a href="/demo/workspace">Werkruimte <ArrowUpRight size={12} /></a><a href="/demo/planning">Planning <ArrowUpRight size={12} /></a></div>}
        {route === 'workspace' && <WorkspacePage demo={demo} currentStage={currentStage} selectedNode={selectedNode} setSelectedNode={setSelectedNode} questionDraft={questionDraft} setQuestionDraft={setQuestionDraft} answer={answer} questionSubmitted={questionSubmitted} />}
        {route === 'dashboard' && <DashboardPage demo={demo} currentStage={currentStage} onAnswer={answer} questionDraft={questionDraft} setQuestionDraft={setQuestionDraft} search={search} setSearch={setSearch} />}
        {route === 'kanban' && <KanbanPage demo={demo} currentStage={currentStage} search={search} setSearch={setSearch} />}
        {route === 'planning' && <PlanningPage demo={demo} />}
        {route === 'opdrachten' && <JobsPage demo={demo} search={search} setSearch={setSearch} />}
        {route === 'uitzonderingen' && <ExceptionsPage demo={demo} />}
        {route === 'klant' && <CustomerPage demo={demo} />}
        <footer className="demo-footnote"><ShieldCheck size={13} /> Alleen fictieve demonstratiegegevens <span>·</span> Geen klantcontact <span>·</span> Geen wijzigingen in productie</footer>
      </section>
    </main>
  </div>;
}

function Panel({ title, icon: Icon, action, className = '', children }: { title: string; icon?: React.ComponentType<{ size?: number; strokeWidth?: number }>; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return <section className={`d-panel ${className}`}><div className="d-panel-head">{Icon && <span className="panel-icon"><Icon size={16} /></span>}<h2>{title}</h2><span className="panel-head-space" />{action}</div>{children}</section>;
}
function StatusTag({ children, tone = 'blue' }: { children: React.ReactNode; tone?: string }) { return <span className={`status-tag ${tone}`}><i />{children}</span>; }
function WorkflowTrack({ phase, stepIndex, selectedNode, onSelect, roomy = false }: { phase: string; stepIndex: number; selectedNode?: number; onSelect?: (n: number) => void; roomy?: boolean }) {
  const active = activeFlowIndex(phase, stepIndex);
  return <div className={`workflow-track ${roomy ? 'roomy' : ''}`}>{FLOW.map(([title, detail], i) => <React.Fragment key={title}>
    <button className={`flow-node ${i < active || phase === 'bevestigd' || phase === 'geinstalleerd' ? 'done' : ''} ${i === active ? 'current' : ''} ${phase === 'vraag' && i === 2 ? 'waiting' : ''} ${selectedNode === i ? 'inspected' : ''}`} onClick={() => onSelect?.(i)}>
      <span className="flow-node-top"><b>{i < active || phase === 'bevestigd' ? <Check size={15} /> : i === active ? <span className="node-spinner"><i /></span> : <span>{String(i + 1).padStart(2, '0')}</span>}</b><small>{i < active || phase === 'bevestigd' ? 'VOLTOOID' : i === active ? (phase === 'vraag' ? 'WACHT OP INFO' : 'ACTIEF') : 'VOLGENDE'}</small></span>
      <strong>{title}</strong><span>{detail}</span>
    </button>{i < FLOW.length - 1 && <div className={`flow-connector ${i < active ? 'connected' : ''}`}><i /></div>}
  </React.Fragment>)}</div>;
}

function DashboardPage({ demo, currentStage, onAnswer, questionDraft, setQuestionDraft, search, setSearch }: any) {
  const question = demo.state.phase === 'vraag';
  return <div className="dashboard-grid">
    <Panel title="OptiGrid is aan het werk" icon={Sparkles} action={<StatusTag tone={question ? 'amber' : 'blue'}>{phaseLabel(demo.state.phase)}</StatusTag>} className="live-panel">
      <div className="active-job-line"><div><span className="job-code">{DEMO_SCENARIO.workOrder}</span><h3>{DEMO_SCENARIO.customer} <span>· Leuven</span></h3><p>{DEMO_SCENARIO.installation} · {DEMO_SCENARIO.indoorUnits} binnenunits · {DEMO_SCENARIO.outdoorUnits} buitenunit</p></div><div className="live-run"><span className="pulse-dot" /><span>DEMO RUN</span><b>D-01</b></div></div>
      <WorkflowTrack phase={demo.state.phase} stepIndex={demo.state.stepIndex} roomy />
      <div className={`inline-question ${question ? 'visible' : ''}`}><div className="question-badge"><CircleHelp size={17} /></div><div className="question-copy"><b>{question ? 'Korte vraag aan de adviseur' : 'Volgende stap in de workflow'}</b><span>{question ? 'Hoe lang is ongeveer het leidingtraject tussen de binnen- en buitenunit?' : demo.state.questionAnswered ? 'Leidinglengte bevestigd · OptiGrid kan de planning hervatten.' : 'OptiGrid controleert het dossier en bereidt de juiste ploeg voor.'}</span></div><div className="question-answer">{question ? <><input aria-label="Leidingtraject in meter" value={questionDraft} onChange={(e) => setQuestionDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onAnswer()} placeholder="Bijv. 8 meter" /><button className="button button-primary" onClick={onAnswer}>Antwoord opslaan <ArrowRight size={14} /></button></> : <span className="answer-state"><CheckCircle2 size={15} /> Automatische verwerking</span>}</div></div>
    </Panel>
    <Panel title="Actief dossier" icon={FileText} action={<a className="text-link" href="/demo/workspace">Dossier openen <ArrowUpRight size={13} /></a>} className="dossier-panel">
      <div className="dossier-photo"><img src="/demo/worksite-photo-sheet.png" style={{ width: '300%', maxWidth: 'none' }} alt="Fictieve foto van installatie en werf" /><span>FICTIEVE DEMOFOTO · INSTALLATIE</span></div>
      <div className="dossier-facts"><div><small>Installatie</small><b>{DEMO_SCENARIO.installation}</b></div><div><small>Technische controle</small><b><CheckCircle2 size={13} /> 4 van 5 feiten</b></div><div><small>Montageplek</small><b>Gevel achteraan</b></div><div><small>Leidingtraject</small><b className={question ? 'amber-text' : ''}>{demo.state.questionAnswer || 'Nog te bevestigen'}</b></div></div>
    </Panel>
    <Panel title="Ploegcapaciteit" icon={Users} action={<a className="text-link" href="/demo/planning">Planning <ArrowUpRight size={13} /></a>} className="capacity-panel">
      <div className="capacity-hero"><div><span>DEZE WEEK</span><b>18 <small>/ 25 ploegen beschikbaar</small></b></div><div className="capacity-ring"><strong>72%</strong><span>vrij</span></div></div>
      <div className="capacity-bars">{TEAMS.slice(0, 4).map((team, i) => <div key={team}><span>{team}</span><div><i style={{ width: `${[78, 42, 63, 26][i]}%` }} /></div><b>{[4, 2, 3, 1][i]} vrij</b></div>)}</div>
      <p className="sim-label"><span /> Capaciteitsbeeld · fictieve demodata</p>
    </Panel>
    <Panel title="Klant kiest een moment" icon={MessageCircle} action={<StatusTag tone={demo.state.phase === 'klantkeuze' ? 'violet' : 'green'}>{demo.state.phase === 'klantkeuze' ? 'Wacht op klant' : 'Demo-klantreis'}</StatusTag>} className="journey-panel">
      <div className="journey-progress"><div className="journey-step done"><i><Check size={12} /></i><span>Offerte akkoord</span></div><div className="journey-step done"><i><Check size={12} /></i><span>Dossier klaar</span></div><div className={`journey-step ${demo.state.phase === 'klantkeuze' ? 'active' : demo.state.phase === 'bevestigd' ? 'done' : ''}`}><i>{demo.state.phase === 'bevestigd' ? <Check size={12} /> : '3'}</i><span>Klant kiest</span></div><div className={`journey-step ${demo.state.phase === 'bevestigd' ? 'done' : ''}`}><i>{demo.state.phase === 'bevestigd' ? <Check size={12} /> : '4'}</i><span>Bevestigd</span></div></div>
      {demo.state.reservations.slice(0, 2).map((slot: any) => <div className="slot-row" key={slot.id}><div><b>{dateLabel(slot.date)}</b><span>{slot.team} · {slot.period}</span></div><span className={`slot-status ${slot.status}`}>{slot.status === 'bevestigd' ? 'Bevestigd' : slot.status === 'vrijgegeven' ? 'Vrijgegeven' : 'Voorstel'}</span><button className="slot-action" onClick={() => window.location.href = '/demo/klant'} disabled={demo.state.phase !== 'klantkeuze' || slot.status !== 'voorstel'}>{slot.status === 'voorstel' ? 'Open' : <ArrowRight size={14} />}</button></div>)}
    </Panel>
    <Panel title="Operationele Kanban" icon={Layers3} action={<a className="text-link" href="/demo/kanban">Volledig bord <ArrowUpRight size={13} /></a>} className="mini-kanban-panel">
      <div className="mini-kanban">{[['Voorbereiding', 12, 'blue'], ['Planning', 8, 'violet'], ['Klant kiest', 6, 'amber'], ['Ingepland', 24, 'green']].map(([label, count, tone], col) => <div className="mini-kanban-col" key={label as string}><div className="mini-col-head"><i className={tone as string} />{label}<b>{count}</b></div>{(col === 0 ? EXAMPLE_JOBS.slice(0, 2) : col === 1 ? EXAMPLE_JOBS.slice(2, 3) : col === 2 ? EXAMPLE_JOBS.slice(2, 4) : EXAMPLE_JOBS.slice(4)).map((j) => <div className={`mini-job ${j.id === 'FC-DEMO-2841' ? 'selected' : ''}`} key={j.id}><b>{j.id}</b><span>{j.name} · {j.town}</span></div>)}</div>)}</div>
    </Panel>
     <Panel title="Ploegenplanning · week 50" icon={CalendarDays} action={<a className="text-link" href="/demo/planning">Vergroot <ArrowUpRight size={13} /></a>} className="mini-calendar-panel">
      <MiniCalendar demo={demo} />
    </Panel>
    <Panel title="Live activiteit" icon={Activity} action={<span className="live-badge"><i /> LIVE</span>} className="activity-panel">
      <ActivityList events={demo.state.events.slice(-4).reverse()} />
    </Panel>
    <Panel title="Menselijke interventie" icon={AlertTriangle} action={<a className="text-link" href="/demo/uitzonderingen">2 open <ArrowUpRight size={13} /></a>} className="intervention-panel">
      <div className="human-card"><span className="human-icon"><AlertTriangle size={15} /></span><div><b>Team Noord · onverwachte uitval</b><small>Vervanging voorstellen voor FC-D-2836</small></div><ArrowRight size={14} /></div>
      <div className="human-card muted"><span className="human-icon"><Wrench size={15} /></span><div><b>Werftoegang · FC-D-2829</b><small>Beoordeling nodig voor doorgang</small></div><ArrowRight size={14} /></div>
      <p className="human-note">Normale vragen blijven bij adviseur of klant. Alleen echte uitzonderingen vragen hier een beslissing.</p>
    </Panel>
  </div>;
}

function WorkspacePage({ demo, currentStage, selectedNode, setSelectedNode, questionDraft, setQuestionDraft, answer, questionSubmitted }: any) {
  const [photo, setPhoto] = useState(0);
  const photos = DEMO_SCENARIO.photos.map((item) => ["/demo/worksite-photo-sheet.png", item.label] as const);
  return <div className="workspace-grid">
    <Panel title="Installatiedossier" icon={FileText} action={<span className="tiny-tabs">Techniek <span>Offerte</span> <span>Activiteit</span></span>} className="workspace-dossier">
      <div className="workspace-photo"><img src={photos[photo][0]} style={{ width: '300%', maxWidth: 'none', transform: `translateX(-${photo * 33.333}%)` }} alt={photos[photo][1]} /><button className="photo-prev" onClick={() => setPhoto((photo + photos.length - 1) % photos.length)}><ChevronLeft size={16} /></button><button className="photo-next" onClick={() => setPhoto((photo + 1) % photos.length)}><ChevronRight size={16} /></button><span>{photo + 1} / 3 · {photos[photo][1]}</span></div>
      <div className="job-summary"><span className="job-code">{DEMO_SCENARIO.workOrder}</span><b>{DEMO_SCENARIO.customer} · Leuven</b><small>Adviseur: {DEMO_SCENARIO.advisor} · 2 BU / 1 BU</small></div>
      <div className="fact-list"><div><span>Toestel</span><b>Mitsubishi Electric</b></div><div><span>Montage</span><b>Gevel achteraan</b></div><div><span>Elektrische voeding</span><b>230V · offerte p. 3</b></div><div className="unknown-fact"><span>Leidingtraject</span><b>{demo.state.questionAnswer || "Onbekend · vereist"}</b></div></div>
      <div className="dossier-doc"><FileText size={17} /><div><b>Offerte_FC-DEMO-2841.pdf</b><small>6 pagina's · getekend</small></div><button title="Offerte bekijken"><ArrowUpRight size={14} /></button></div>
    </Panel>
    <Panel title="Workflowcanvas" icon={Zap} action={<><span className="run-label">RUN D-01 · {demo.state.status === 'actief' ? 'VERWERKT' : 'DEMO'}</span><button className="icon-button small" title="Canvas vergroten" onClick={() => document.querySelector(".workflow-panel")?.requestFullscreen()}><ArrowUpRight size={14} /></button></>} className="workflow-panel">
      <div className="workflow-canvas-top"><span>INSTALLATIEFLOW <span>/</span> FC-DEMO-2841</span><span className="sim-label"><i /> SIMULATIE</span></div>
      <WorkflowTrack phase={demo.state.phase} stepIndex={demo.state.stepIndex} selectedNode={selectedNode} onSelect={setSelectedNode} roomy />
      <div className="workflow-insight"><div className="insight-mark"><Sparkles size={16} /></div><div><b>{demo.state.phase === 'vraag' ? 'OptiGrid vindt ontbrekende informatie' : demo.state.phase === 'bevestigd' ? 'Afspraak staat definitief in de demoplanning' : 'OptiGrid verwerkt het dossier stap voor stap'}</b><span>{demo.state.questionAnswered ? 'Antwoord adviseur ontvangen · duur en materiaal worden bijgewerkt.' : 'Feiten uit offerte en beelden worden gecontroleerd. Onbekende waarden blijven open.'}</span></div><small>DEMO · geen productieactie</small></div>
      <div className="canvas-lower"><div className="canvas-checks"><span><CheckCircle2 size={14} /> Offerte gelezen</span><span><CheckCircle2 size={14} /> Foto's geladen</span><span className={demo.state.questionAnswered ? '' : 'wait-check'}>{demo.state.questionAnswered ? <CheckCircle2 size={14} /> : <CircleHelp size={14} />} Leidinglengte {demo.state.questionAnswered ? 'bevestigd' : 'nog onbekend'}</span></div><button className="button button-secondary" onClick={demo.next}>Volgende controle <ArrowRight size={14} /></button></div>
      <div className="workflow-trace"><div className="trace-heading"><b>RUNLOG · D-01</b><span>Laatste controleerbare gebeurtenissen</span></div><div className="trace-events">{demo.state.events.slice(-3).reverse().map((event: any) => <div className="trace-event" key={event.id}><time>{event.time}</time><i className={event.category} /><div><b>{event.label}</b><small>{event.detail || 'Demo-workflow bijgewerkt.'}</small></div></div>)}</div></div>
    </Panel>
    <Panel title="Beslissingsinspecteur" icon={Cpu} action={<span className="inspect-run">NODE {String(selectedNode + 1).padStart(2, '0')}</span>} className="inspector-panel">
      <div className="inspector-title"><StatusTag tone={demo.state.phase === 'vraag' ? 'amber' : 'blue'}>{selectedNode === currentStage ? (demo.state.phase === 'vraag' ? 'Wacht op informatie' : 'Actief') : selectedNode < currentStage ? 'Voltooid' : 'Nog niet gestart'}</StatusTag><h3>{FLOW[selectedNode]?.[0] || 'Werkvoorbereiding'}</h3><p>Run D-01 · FC-DEMO-2841 · {selectedNode === 1 ? 'Documentanalyse' : 'Technische voorbereiding'}</p></div>
      <div className="inspector-sections"><div className="inspect-section"><b>INVOER</b><span>Offerte PDF · p. 3 <strong>Gelezen</strong></span><span>Werffoto's <strong>4 bestanden</strong></span><span>Configuratie <strong>2 binnen · 1 buiten</strong></span></div><div className="inspect-section"><b>UITVOER</b><span>Installatietype <strong>{DEMO_SCENARIO.installation}</strong></span><span>Montageplek <strong>Gevel · foto 1</strong></span><span>Leidinglengte <strong className={demo.state.questionAnswered ? 'green-text' : 'amber-text'}>{demo.state.questionAnswer || 'Onbekend'}</strong></span></div><div className="inspect-validation"><b><ShieldCheck size={14} /> CONTROLEERBARE BESLISSING</b><p>{demo.state.questionAnswered ? 'Leidinglengte is aangeleverd. De materiaalraming kan worden bijgewerkt.' : 'Planning wacht op leidinglengte. Dit bepaalt materiaalbehoefte en de haalbare ploegduur. OptiGrid doet geen schatting op basis van de foto.'}</p></div></div>
      {demo.state.phase === 'vraag' && <div className="inspector-question"><div className="question-head"><span>VRAAG AAN ADVISEUR</span><small>Vereist voor planning</small></div><b>Hoe lang is het leidingtraject?</b><p>Een benadering in meters volstaat voor materiaal en ploegduur.</p><div className="answer-line"><input value={questionDraft} onChange={(e) => setQuestionDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && answer()} placeholder="Bijv. 8 meter" /><button className="button button-primary" onClick={answer}>Opslaan</button></div></div>}
      {demo.state.questionAnswered && <div className="answer-confirmed"><CheckCircle2 size={15} /> Antwoord verwerkt · workflow wordt hervat{questionSubmitted && <small> · net opgeslagen</small>}</div>}
    </Panel>
    <Panel title="Activiteiten" icon={Activity} action={<span className="live-badge"><i /> LIVE DEMO</span>} className="workspace-activity"><ActivityList events={demo.state.events.slice(-6).reverse()} /></Panel>
    <Panel title="Klantreis" icon={MessageCircle} action={<a className="text-link" href="/demo/klant">Klantweergave <ArrowUpRight size={13} /></a>} className="workspace-journey"><div className="journey-compact">{['Offerte akkoord', 'Dossiercontrole', 'Datumvoorstel', 'Klant kiest', 'Bevestigd'].map((step, i) => <div key={step} className={i < (demo.state.phase === 'bevestigd' ? 5 : demo.state.phase === 'klantkeuze' ? 3 : 2) ? 'done' : i === 2 ? 'active' : ''}><i>{i < (demo.state.phase === 'bevestigd' ? 5 : 2) ? <Check size={11} /> : i + 1}</i><span>{step}</span></div>)}</div><p>Test-outbox actief · geen echt WhatsApp- of e-mailbericht verstuurd</p></Panel>
  </div>;
}

function ActivityList({ events }: { events: any[] }) {
  const colors: Record<string, string> = { workflow: 'blue', planning: 'green', customer: 'violet', escalation: 'amber' };
  return <div className="activity-list">{events.map((event) => <div className="activity-item" key={event.id}><time>{event.time}</time><i className={colors[event.category] || 'blue'} /><div><b>{event.label}</b>{event.detail && <small>{event.detail}</small>}</div></div>)}</div>;
}
function MiniCalendar({ demo }: any) {
  return <div className="mini-calendar"><div className="mini-cal-head"><span />{DAYS.map((d) => <b key={d}>{d}</b>)}</div>{TEAMS.slice(0, 3).map((team, ti) => <div className="mini-cal-row" key={team}><b>{team}</b>{DAYS.map((day, di) => {const reservation = demo.state.reservations.find((r: any) => r.status !== 'vrijgegeven' && r.team === team && new Date(`${r.date}T12:00:00`).getDay() === ((di + 1) % 7)); const booked = [[1, 4], [2], [0, 3]][ti].includes(di); return <span key={day} title={reservation ? `${reservation.status === 'bevestigd' ? 'Bevestigd' : 'Voorstel'} · ${reservation.date} · ${team}` : booked ? 'Bestaande fictieve afspraak' : 'Beschikbaar · voorbeeldgegevens'} className={reservation ? (reservation.status === 'bevestigd' ? 'new-slot' : 'proposal-slot') : booked ? 'busy-slot' : 'free-slot'}>{reservation ? 'FC-DEMO-2841' : booked ? `FC-D-${2835 - ti * 3 - di}` : 'Vrij'}</span>})}</div>)}</div>;
}

function KanbanPage({ demo, currentStage, search, setSearch }: any) {
  const activeStatus = demo.state.phase === 'bevestigd' || demo.state.phase === 'geinstalleerd' ? 'Ingepland' : demo.state.phase === 'klantkeuze' ? 'Klant kiest' : demo.state.phase === 'plannen' ? 'Planning' : demo.state.phase === 'vraag' ? 'Wacht op info' : demo.state.phase === 'analyseren' ? 'AI-analyse' : 'Nieuw';
  const baseColumns = ['Nieuw', 'Technische voorbereiding', 'AI-analyse', 'Wacht op info', 'Planning', 'Klant kiest', 'Ingepland', 'Afgerond'];
  return <div className="kanban-page"><div className="kanban-tools"><div className="search-box"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Zoek op bon, klant of gemeente" /></div><span className="filter-tag">Installaties</span><span className="filter-tag">Alle statussen</span><span className="kanban-result">5 fictieve opdrachten</span></div>
    <div className="kanban-board">{baseColumns.map((column, i) => {const cards = EXAMPLE_JOBS.filter((job) => {let stage = job.stage; if (job.id === 'FC-DEMO-2841') stage = activeStatus; return (stage === column || (column === 'Technische voorbereiding' && stage === 'Technische voorbereiding')) && `${job.id} ${job.name} ${job.town}`.toLowerCase().includes(search.toLowerCase());});return <div className="kanban-column" key={column}><div className="kanban-column-head"><i className={`column-dot c${i}`} /><b>{column}</b><span>{cards.length + (i === 0 ? 2 : 0)}</span><MoreHorizontal size={15} /></div><div className="kanban-card-stack">{cards.map((job) => <div className={`kanban-card ${job.id === 'FC-DEMO-2841' ? 'active-card' : ''}`} key={job.id} onClick={() => { if (job.id === 'FC-DEMO-2841') window.location.href = '/demo/workspace'; }}><div className="card-top"><span>{job.id}</span>{job.id === 'FC-DEMO-2841' && <span className="card-live"><i /> DEMO</span>}</div><b>{job.name} · {job.town}</b><span>{job.type}</span><div className="card-meta"><small>{job.units} units</small><small><Clock3 size={12} /> {job.id === 'FC-DEMO-2841' ? (demo.state.questionAnswered ? '6,5 uur' : 'in voorbereiding') : job.duration}</small></div><div className="card-next">{job.id === 'FC-DEMO-2841' ? phaseLabel(demo.state.phase) : 'Volgende stap automatisch'}</div></div>)}{cards.length === 0 && <div className="kanban-empty">Geen opdrachten</div>}</div><div className="column-add"><span>·</span> Nieuwe bon komt automatisch binnen</div></div>})}</div>
    <div className="kanban-bottom"><span><i className="column-dot c2" /> Automatische verwerking</span><span><i className="column-dot c3" /> Wacht op adviseur of klant</span><span><i className="column-dot c6" /> Bevestigd</span><a href="/demo/workspace">Open actieve opdracht <ArrowRight size={14} /></a></div>
  </div>;
}

function PlanningPage({ demo }: any) {
  const [week, setWeek] = useState(50);
  const [selected, setSelected] = useState<string | null>(null);
  const proposed = demo.state.reservations;
  const monday = new Date(Date.UTC(2026, 11, 7 + (week - 50) * 7));
  const days = Array.from({ length: 5 }, (_, i) => { const d = new Date(monday); d.setUTCDate(monday.getUTCDate() + i); return { iso: d.toISOString().slice(0, 10), day: new Intl.DateTimeFormat('nl-BE', { weekday: 'short', timeZone: 'UTC' }).format(d).toUpperCase(), label: new Intl.DateTimeFormat('nl-BE', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(d).toUpperCase() }; });
  return <div className="planning-page"><div className="planning-toolbar"><div className="week-controls"><button className="icon-button" onClick={() => setWeek((n) => n - 1)} aria-label="Vorige week"><ChevronLeft size={17} /></button><button className="button button-secondary" onClick={() => setWeek(50)}>Vandaag</button><button className="icon-button" onClick={() => setWeek((n) => n + 1)} aria-label="Volgende week"><ChevronRight size={17} /></button><b>Week {week} <small>· {days[0].label} - {days[4].label} 2026</small></b></div><div className="cal-legend"><span><i className="lg-free" /> Beschikbaar</span><span><i className="lg-proposal" /> Voorstel</span><span><i className="lg-booked" /> Bevestigd</span><span><i className="lg-blocked" /> Geblokkeerd</span></div></div>
    <div className="planning-table-wrap"><div className="planning-table"><div className="planning-head"><div className="team-head">PLOEG <small>25 fictieve ploegen · {DEMO_TECHNICIANS.length} techniekers</small></div>{days.map((d) => <div key={d.iso} className="day-head">{d.day} <b>{d.label}</b><span>VM <i /> NM</span></div>)}</div>{DEMO_TEAMS.map((team, ti) => <div className="planning-row" key={team.id}><div className="team-cell"><span className={'team-avatar t' + (ti % 5)}>{team.name.replace('Ploeg ', '').slice(0, 2).toUpperCase()}</span><div><b>{team.name}</b><small>{team.members.length} techniekers · {team.available ? 'beschikbaar' : team.availabilityNote}</small></div></div>{days.map((day, di) => ['VM','NM'].map((period, pi) => {const reservation = proposed.find((r: any) => r.team === team.name && r.date === day.iso && (r.period === period || r.period === 'Volledag'));const unavailable = !team.available || (ti === 1 && di === 0 && pi === 0);const occupied = ((ti + di * 2 + pi) % 11 === 0) && !reservation && !unavailable;const cellKey = team.id + '-' + day.iso + '-' + period;return <button key={day.iso + '-' + period} onClick={() => {setSelected(cellKey); }} className={'planning-cell ' + (reservation?.status === 'bevestigd' ? 'confirmed-slot' : reservation?.status === 'voorstel' ? 'proposal-slot' : reservation?.status === 'vrijgegeven' ? 'released-slot' : unavailable ? 'blocked-slot' : occupied ? 'busy-slot' : 'free-slot') + (selected === cellKey ? ' picked-slot' : '')}><small>{period}</small><b>{reservation ? (reservation.status === 'bevestigd' ? DEMO_SCENARIO.workOrder : reservation.status === 'vrijgegeven' ? 'Vrij' : 'Voorstel') : unavailable ? (team.available ? 'Blok' : 'Afwezig') : occupied ? 'FC-D-' + (2810 + ti * 4 + di) : 'Vrij'}</b>{reservation?.status === 'voorstel' && <span>Klik om te kiezen</span>}</button>}))}</div>)}</div></div>
    <div className="planning-insight"><div className="insight-mark"><Zap size={16} /></div><div><b>{demo.state.phase === 'bevestigd' ? 'Afspraak bevestigd voor de demo-klant' : 'Voorstellen volgen fictieve demo-uitkomsten'}</b><span>Deze planning is gesimuleerd; de productiesolver is niet aangeroepen. Kies een voorstel om de klantreis in de demo voort te zetten.</span></div><StatusTag tone={demo.state.phase === 'bevestigd' ? 'green' : 'violet'}>{demo.state.phase === 'bevestigd' ? 'Bevestigd' : 'Simulatie'}</StatusTag></div>
  </div>;
}
function JobsPage({ demo, search, setSearch }: any) {
  return <div className="jobs-page"><div className="jobs-toolbar"><div className="search-box"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Zoek opdracht, klant of gemeente" /></div><span className="filter-tag">Alle statussen</span><span className="filter-tag">Installatie</span><button className="button button-secondary"><Grid2X2 size={14} /> Kolommen</button><span className="kanban-result">Fictief register · 5 opdrachten</span></div><div className="jobs-table-wrap"><table className="jobs-table"><thead><tr><th>WERKBON</th><th>KLANT</th><th>GEMEENTE</th><th>INSTALLATIE</th><th>UNITS</th><th>DUUR</th><th>STATUS</th><th>NEXT STEP</th></tr></thead><tbody>{EXAMPLE_JOBS.filter((job) => `${job.id} ${job.name} ${job.town}`.toLowerCase().includes(search.toLowerCase())).map((job) => <tr key={job.id} className={job.id === 'FC-DEMO-2841' ? 'selected-row' : ''}><td><a href="/demo/workspace">{job.id}</a></td><td><b>{job.name}</b></td><td>{job.town}</td><td>{job.type}</td><td>{job.units}</td><td>{job.id === 'FC-DEMO-2841' ? demo.state.questionAnswered ? '6,5 uur*' : 'In berekening' : job.duration}</td><td><StatusTag tone={job.id === 'FC-DEMO-2841' ? demo.state.phase === 'vraag' ? 'amber' : 'blue' : job.stage === 'Ingepland' ? 'green' : 'violet'}>{job.id === 'FC-DEMO-2841' ? phaseLabel(demo.state.phase) : job.stage}</StatusTag></td><td>{job.id === 'FC-DEMO-2841' ? demo.state.questionAnswered ? 'Planning hervatten' : 'Leidinglengte opvragen' : 'Automatisch bewaken'}</td></tr>)}</tbody></table></div><div className="jobs-foot"><span>* Voorbeeldwaarde uit dit demo-scenario, geen bedrijfsresultaat.</span><a href="/demo/workspace">Open installatiedossier <ArrowRight size={14} /></a></div></div>;
}

function ExceptionsPage({ demo }: any) {
  return <div className="exceptions-page"><div className="exception-intro"><span className="exception-mark"><ShieldCheck size={20} /></span><div><b>Normale vragen blijven in de workflow</b><p>Alleen onverwachte operationele situaties vragen een menselijke beslissing. Ontbrekende dossierinformatie wordt rechtstreeks aan adviseur of klant gevraagd.</p></div></div><div className="exception-grid"><Panel title="Actieve menselijke beslissingen" icon={AlertTriangle} action={<StatusTag tone="amber">2 open</StatusTag>}><div className="exception-list"><div className="exception-item"><span className="exception-icon"><Users size={17} /></span><div><div className="exception-top"><b>Onverwachte ploeguitval</b><span>HOOG · 09:14</span></div><p>Team Noord valt vandaag uit. 2 fictieve afspraken zijn geraakt.</p><div className="impact-tags"><span>FC-D-2836</span><span>FC-D-2840</span><span>Leuven-regio</span></div><button className="button button-primary" onClick={() => demo.triggerEscalation()}>Bekijk vervangingsopties <ArrowRight size={14} /></button></div></div><div className="exception-item"><span className="exception-icon access"><Wrench size={17} /></span><div><div className="exception-top"><b>Onverwachte werftoegang</b><span>MEDIUM · 08:42</span></div><p>Doorgang op de werf vraagt een beoordeling voor de materiaalwagen.</p><div className="impact-tags"><span>FC-D-2829</span><span>Foto-inspectie</span></div><button className="button button-secondary" onClick={() => demo.triggerEscalation()}>Onderzoek dossier <ArrowRight size={14} /></button></div></div></div></Panel><Panel title="OptiGrid bereidt opties voor" icon={Sparkles} className="options-panel"><div className="option-card recommended"><span>AANBEVOLEN · GESIMULEERD</span><b>Team Centrum neemt Leuven over</b><p>Competenties beschikbaar · fictieve capaciteit gecontroleerd · klantbericht klaar voor beoordeling.</p><div><CheckCircle2 size={14} /> Planningimpact: 1 verplaatsing</div><button className="button button-primary" onClick={() => demo.resolveEscalation()}>Bevestig demobesluit</button></div><div className="option-card"><span>ALTERNATIEF · GESIMULEERD</span><b>Datum een werkdag verplaatsen</b><p>Geen andere afspraken verschuiven; klantkeuze vereist.</p><div><Clock3 size={14} /> Planningimpact: +1 dag</div><button className="button button-secondary" onClick={() => demo.resolveEscalation()}>Kies alternatief</button></div></Panel></div><div className={`escalation-demo ${demo.state.escalationOpen ? 'active' : ''}`}><span className="pulse-dot" /><b>{demo.state.escalationOpen ? 'Escalatie loopt in de demo' : 'Toon het escalatiescenario'}</b><span>Simuleer onverwachte uitval van een technieker en bekijk hoe OptiGrid alternatieven voorbereidt.</span><button className="button button-secondary" onClick={() => demo.triggerEscalation()}>{demo.state.escalationOpen ? 'Scenario opnieuw tonen' : 'Start scenario'} <ArrowRight size={14} /></button></div></div>;
}

function CustomerPage({ demo }: any) {
  const [chosen, setChosen] = useState<string | null>(demo.state.selectedSlot);
  const selectedSlot = demo.state.selectedSlot || chosen;
  const confirmed = demo.state.phase === 'bevestigd' && Boolean(demo.state.selectedSlot);
  return (
    <div className="customer-page">
      <div className="customer-preview-label"><span>KLANTWEERGAVE · VEILIGE DEMO</span><small>Geen bericht verzonden · geen echte afspraak gemaakt</small></div>
      <div className="customer-layout">
        <section className="customer-device">
          <div className="customer-brand"><span className="demo-brandmark"><Grid2X2 size={18} /></span><b>OptiGrid</b><small>namens FavorCool</small></div>
          <div className="customer-greeting"><div className="customer-eyebrow">UW INSTALLATIE</div><h2>{confirmed ? 'Uw afspraak is bevestigd' : 'Kies een moment dat u past'}</h2><p>{confirmed ? 'We hebben uw keuze verwerkt in deze demonstratie.' : 'Goed nieuws, uw offerte is goedgekeurd. Kies hieronder een van de voorgestelde momenten.'}</p></div>
          <div className="customer-order"><span>INSTALLATIE · DEMO</span><b>{DEMO_SCENARIO.customer}</b><small>{DEMO_SCENARIO.address} · 2 binnenunits · 1 buitenunit</small></div>
          <div className="customer-slots"><b>Voorgestelde momenten</b>{demo.state.reservations.map((slot: any) => <button key={slot.id} onClick={() => setChosen(slot.id)} className={'customer-slot ' + (selectedSlot === slot.id || slot.status === 'bevestigd' ? 'chosen ' : '') + (slot.status === 'vrijgegeven' ? 'released' : '')} disabled={slot.status === 'vrijgegeven' || confirmed || demo.state.phase !== 'klantkeuze'}><span className="slot-radio">{selectedSlot === slot.id || slot.status === 'bevestigd' ? <i /> : null}</span><span><b>{dateLabel(slot.date)}</b><small>{slot.team} · {slot.period === 'VM' ? 'voormiddag' : slot.period === 'NM' ? 'namiddag' : 'volledige dag'}</small></span><span className="slot-tag">{slot.status === 'bevestigd' ? 'Gekozen' : slot.status === 'vrijgegeven' ? 'Vrijgegeven' : 'Beschikbaar'}</span></button>)}</div>
          <button className="button button-primary customer-confirm" onClick={() => selectedSlot && demo.chooseSlot(selectedSlot)} disabled={!selectedSlot || confirmed || demo.state.phase !== 'klantkeuze'}>{confirmed ? <><CheckCircle2 size={15} /> Afspraak bevestigd</> : <>Bevestig mijn keuze <ArrowRight size={15} /></>}</button>
          <p className="customer-privacy"><ShieldCheck size={13} /> Dit is een demonstratieportaal. Uw keuze wijzigt geen echte planning.</p>
        </section>
        <aside className="customer-side">
          <div className="message-preview"><span className="message-icon whatsapp"><MessageCircle size={16} /></span><div><b>WhatsApp-voorbeeld</b><small>Test-outbox · niet verzonden</small></div><span className="preview-dot">PREVIEW</span><p>Dag {DEMO_SCENARIO.customer}, uw installatie is technisch voorbereid. Kies een geschikt moment via uw persoonlijke boekingspagina.</p><a>Open boekingspagina <ArrowUpRight size={13} /></a></div>
          <div className="message-preview email-preview"><span className="message-icon"><FileText size={16} /></span><div><b>E-mailvoorbeeld</b><small>Test-outbox · niet verzonden</small></div><span className="preview-dot">PREVIEW</span><p><b>Onderwerp:</b> Kies uw installatiemoment<br />Uw installatie is voorbereid. We stellen drie geschikte momenten voor.</p><a>Voorbeeld bekijken <ArrowUpRight size={13} /></a></div>
          <div className="customer-safe"><ShieldCheck size={17} /><div><b>Veilig afgeschermd</b><span>De boekingskeuze wordt alleen in de lokale demostatus verwerkt. Geen API-verzoek of productieboeking.</span></div></div>
        </aside>
      </div>
      <div className="customer-journey-bar"><b>KLANTREIS</b>{['Offerte akkoord','Technisch dossier','Datumvoorstel','Klant kiest','Afspraak bevestigd'].map((step, i) => <div key={step} className={confirmed ? 'done' : i < 3 ? 'done' : i === 3 ? 'active' : ''}><i>{confirmed || i < 3 ? <Check size={11} /> : i + 1}</i><span>{step}</span></div>)}</div>
    </div>
  );
}
function EyeIcon() { return <span className="eye-symbol">○</span>; }
