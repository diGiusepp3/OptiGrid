import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  GitCommitHorizontal,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import {
  exportBelgianCsv,
  formatDateBE,
  formatDateTimeBE,
  formatDuration,
  formatTimeBE,
  JOB_STATUS_LABELS,
  SOURCE_LABELS,
} from '../lib/format';
import type {
  ActivityLog,
  AIQuestion,
  Appointment,
  Device,
  Job,
  JobCommunication,
  JobDocument,
  JobPhoto,
  PlanningRun,
} from '../types';
import { CustomerJourneyTimeline } from './CustomerJourneyTimeline';
import { PhotoAnnotationEditor } from './PhotoAnnotationEditor';

type DossierTab = 'overzicht' | 'klantreis' | 'bonnen' | 'toestellen' | 'documenten' | 'planning' | 'ai-analyse' | 'historiek';

interface JobsViewProps {
  companyId: string;
  jobs: Job[];
  devices: Device[];
  selectedJobId: string | null;
  onSelectJob: (id: string | null) => void;
  onRefresh: () => Promise<void>;
  onRunPlannerForJob: (jobId: string) => Promise<void>;
  onGoToImport?: () => void;
  openNewModalTrigger?: boolean;
  onConsumeNewModalTrigger?: () => void;
}

export const JobsView: React.FC<JobsViewProps> = ({
  companyId,
  jobs,
  devices,
  selectedJobId,
  onSelectJob,
  onRefresh,
  onRunPlannerForJob,
  onGoToImport,
  openNewModalTrigger,
  onConsumeNewModalTrigger,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('alle');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<'manual' | 'won-offer'>('manual');

  // Create Job Form
  const [newCustomer, setNewCustomer] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPostal, setNewPostal] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newIndoorCount, setNewIndoorCount] = useState<string>('1');
  const [newOutdoorCount, setNewOutdoorCount] = useState<string>('1');
  const [newDuration, setNewDuration] = useState<string>('');
  const [newTeamSize, setNewTeamSize] = useState<string>('');
  const [newPrefs, setNewPrefs] = useState('');
  const [newSelectedDeviceId, setNewSelectedDeviceId] = useState('');
  const [newDeviceType, setNewDeviceType] = useState('');
  const [newPriority, setNewPriority] = useState<'normaal' | 'hoog' | 'dringend'>('normaal');
  const [newAdvisor, setNewAdvisor] = useState('');
  const [signedOfferFile, setSignedOfferFile] = useState<File | null>(null);
  const [offerPhotoFiles, setOfferPhotoFiles] = useState<File[]>([]);
  const [annotationFileIndex, setAnnotationFileIndex] = useState<number | null>(null);
  const [savingNew, setSavingNew] = useState(false);
  const [bloxImportLimit, setBloxImportLimit] = useState<1 | 4>(1);
  const [bloxImporting, setBloxImporting] = useState(false);
  const [bloxImportMessage, setBloxImportMessage] = useState('');

  // Dossier State
  const [activeTab, setActiveTab] = useState<DossierTab>('overzicht');
  const [dossier, setDossier] = useState<{
    job: Job;
    photos: JobPhoto[];
    documents: JobDocument[];
    communications: JobCommunication[];
    appointments: Appointment[];
    questions: AIQuestion[];
    runs: PlanningRun[];
    history: ActivityLog[];
  } | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [whatsappConsentSaving, setWhatsAppConsentSaving] = useState(false);

  // Validation edits
  const [valDuration, setValDuration] = useState<string>('');
  const [valTeamSize, setValTeamSize] = useState<string>('');
  const [valSkills, setValSkills] = useState<string>('');
  const [valReqs, setValReqs] = useState<string>('');
  const [saveAsKnowledge, setSaveAsKnowledge] = useState(true);
  const [validating, setValidating] = useState(false);

  // Communication & Doc add
  const [commMessage, setCommMessage] = useState('');
  const [commChannel, setCommChannel] = useState<'intern' | 'email' | 'telefoon'>('intern');
  const [docName, setDocName] = useState('');
  const [docText, setDocText] = useState('');

  useEffect(() => {
    if (openNewModalTrigger) {
      setShowCreateModal(true);
      onConsumeNewModalTrigger?.();
    }
  }, [openNewModalTrigger, onConsumeNewModalTrigger]);

  const loadDossier = async (id: string) => {
    setLoadingDossier(true);
    setAnalyzeError(null);
    try {
      const data = await api.getJobDetails(id);
      setDossier(data);
      setValDuration(
        String(data.job.estimated_duration_minutes ?? data.job.ai_analysis?.proposed_duration_minutes ?? '')
      );
      setValTeamSize(String(data.job.suggested_team_size ?? data.job.ai_analysis?.proposed_team_size ?? ''));
      setValSkills(
        (data.job.required_skills.length > 0 ? data.job.required_skills : data.job.ai_analysis?.proposed_skills || []).join(', ')
      );
      setValReqs(data.job.technical_requirements.join(', '));
    } finally {
      setLoadingDossier(false);
    }
  };

  useEffect(() => {
    if (selectedJobId) {
      loadDossier(selectedJobId);
    } else {
      setDossier(null);
    }
  }, [selectedJobId]);

  const filteredJobs = useMemo(() => {
    return jobs.filter((j) => {
      if (statusFilter !== 'alle' && j.planning_status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${j.reference_code} ${j.customer_name} ${j.city} ${j.postal_code} ${j.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jobs, statusFilter, search]);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createMode === 'manual' && !newCustomer.trim()) return;
    if (createMode === 'won-offer') {
      const missing: string[] = [];
      if (!newCustomer.trim()) missing.push('klantnaam');
      if (!newEmail.trim() && !newPhone.trim()) missing.push('telefoonnummer of e-mailadres');
      if (!newAddress.trim()) missing.push('installatieadres');
      if (!newPostal.trim()) missing.push('postcode');
      if (!newCity.trim()) missing.push('gemeente');
      if (!newDeviceType.trim()) missing.push('type toestel/model');
      if (offerPhotoFiles.length === 0) missing.push('minstens één werffoto');
      if (!signedOfferFile) missing.push('ondertekende offerte');
      if (missing.length) {
        setAnalyzeError(`Vul nog in: ${missing.join(', ')}.`);
        return;
      }
    }
    setSavingNew(true);
    try {
      const chosenDevice = devices.find((d) => d.id === newSelectedDeviceId);
      const base = {
        company_id: companyId,
        customer_name: newCustomer.trim() || 'Nog uit offerte te lezen',
        customer_email: newEmail.trim(),
        customer_phone: newPhone.trim(),
        advisor_name: newAdvisor.trim(),
        installation_address: newAddress.trim(),
        postal_code: newPostal.trim(),
        city: newCity.trim(),
        description: [newDesc.trim(), createMode === 'won-offer' && newDeviceType.trim() ? `Type toestel/model: ${newDeviceType.trim()}` : ''].filter(Boolean).join('\n'),
        indoor_unit_count: newIndoorCount ? Number(newIndoorCount) : null,
        outdoor_unit_count: newOutdoorCount ? Number(newOutdoorCount) : null,
        estimated_duration_minutes: newDuration ? Number(newDuration) : null,
        suggested_team_size: newTeamSize ? Number(newTeamSize) : null,
        customer_preferences: newPrefs.trim(),
        priority: newPriority,
        products: chosenDevice
          ? [{ device_id: chosenDevice.id, name: [createMode === 'won-offer' ? newDeviceType.trim() : '', `${chosenDevice.brand} ${chosenDevice.model}`].filter(Boolean).join(' · '), quantity: Number(newIndoorCount) || 1, unit_type: chosenDevice.unit_type }]
          : createMode === 'won-offer' && newDeviceType.trim()
            ? [{ name: newDeviceType.trim(), quantity: Number(newIndoorCount) || 1 }]
            : [],
        required_skills: chosenDevice ? chosenDevice.required_skills : [],
        technical_requirements: chosenDevice ? chosenDevice.installation_requirements : [],
      };
      let created: Job;
      if (createMode === 'won-offer' && signedOfferFile) {
        const files = [signedOfferFile, ...offerPhotoFiles];
        const totalSize = files.reduce((total, file) => total + file.size, 0);
        if (totalSize > 16 * 1024 * 1024) throw new Error('Offerte en foto’s zijn samen groter dan 16 MB.');
        const toDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error(`Kon ${file.name} niet lezen.`));
          reader.readAsDataURL(file);
        });
        const [offerData, ...photoData] = await Promise.all(files.map(toDataUrl));
        const result = await api.createWonOffer({
          ...base,
          signed_offer: { filename: signedOfferFile.name, mime_type: signedOfferFile.type || 'application/pdf', data_url: offerData },
          photos: offerPhotoFiles.map((file, index) => ({ filename: file.name, mime_type: file.type || 'image/jpeg', data_url: photoData[index] })),
        });
        created = result.job;
        setAnalyzeError(result.duplicate ? 'Deze ondertekende offerte was al ontvangen. Bestaande werkbon geopend.' : null);
      } else {
        created = await api.createJob({ ...base, customer_name: newCustomer.trim() });
      }
      setShowCreateModal(false);
      setNewCustomer('');
      setNewEmail('');
      setNewPhone('');
      setNewAddress('');
      setNewPostal('');
      setNewCity('');
      setNewDesc('');
      setNewDuration('');
      setNewTeamSize('');
      setNewPrefs('');
      setNewDeviceType('');
      setNewAdvisor('');
      setSignedOfferFile(null);
      setOfferPhotoFiles([]);
      await onRefresh();
      onSelectJob(created.id);
    } catch (err: any) {
      setAnalyzeError(err.message || 'De werkbon kon niet worden aangemaakt.');
    } finally {
      setSavingNew(false);
    }
  };

  const handlePhotoFiles = async (files: FileList | null) => {
    if (!files || !selectedJobId) return;
    setUploadingPhotos(true);
    setAnalyzeError(null);
    try {
      const encoded: { filename: string; mime_type: string; data_url: string }[] = [];
      for (const file of Array.from(files)) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        encoded.push({ filename: file.name, mime_type: file.type || 'image/jpeg', data_url: dataUrl });
      }
      await api.uploadJobPhotos(selectedJobId, encoded);
      await loadDossier(selectedJobId);
    } catch (err: any) {
      setAnalyzeError(err.message || "Fout bij uploaden van foto's.");
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleAnalyzeWithCodex = async (forceRefresh = false) => {
    if (!selectedJobId) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      await api.analyzeJob(selectedJobId, forceRefresh);
      await loadDossier(selectedJobId);
      await onRefresh();
      setActiveTab('ai-analyse');
    } catch (err: any) {
      setAnalyzeError(err.message || 'AI-analyse kon niet worden uitgevoerd.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleValidateAnalysis = async () => {
    if (!selectedJobId || !dossier) return;
    setValidating(true);
    try {
      await api.validateJobAnalysis(selectedJobId, {
        analysis: dossier.job.ai_analysis,
        estimated_duration_minutes: valDuration ? Number(valDuration) : undefined,
        suggested_team_size: valTeamSize ? Number(valTeamSize) : undefined,
        required_skills: valSkills.split(',').map((s) => s.trim()).filter(Boolean),
        technical_requirements: valReqs.split(',').map((s) => s.trim()).filter(Boolean),
        save_as_knowledge: saveAsKnowledge,
      });
      await loadDossier(selectedJobId);
      await onRefresh();
    } finally {
      setValidating(false);
    }
  };

  // ---------------- DOSSIER VIEW ----------------
  if (selectedJobId && dossier) {
    const { job, photos, documents, communications, appointments, questions, runs, history } = dossier;
    const ai = job.ai_analysis;

    return (
      <div className="space-y-6">
        {/* Top Dossier Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectJob(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Terug naar opdrachten</span>
            </button>
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold text-[#17283E] dark:text-[#36D9AE]">{job.reference_code}</span>
                <span aria-hidden="true">·</span>
                <span>{JOB_STATUS_LABELS[job.planning_status]}</span>
                <span aria-hidden="true">·</span>
                <span>Prioriteit: {job.priority}</span>
              </div>
              <h1 className="font-display text-xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">
                {job.customer_name}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={analyzing}
              onClick={() => handleAnalyzeWithCodex(false)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#17283E] text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] hover:border-[#36D9AE] transition-colors"
            >
              {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#36D9AE]" /> : <Sparkles className="w-3.5 h-3.5 text-[#36D9AE]" />}
              <span>{analyzing ? 'AI analyseert...' : 'Analyseer met AI'}</span>
            </button>

            <button
              type="button"
              onClick={() => onRunPlannerForJob(job.id)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#36D9AE] hover:bg-[#2cc49b] text-[#0B1220] text-xs font-bold transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Plan in OptiGrid Live</span>
            </button>
          </div>
        </div>

        {analyzeError && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{analyzeError}</span>
          </div>
        )}

        {/* Main 2-column ERP Dossier + Right-Side Photo Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 cols: Dossier Tabs + Content + Communication underneath */}
          <div className="lg:col-span-8 space-y-6">
            <div className="og-bento rounded-2xl overflow-hidden">
              {/* 8 ERP + Klantreis Tabs */}
              <div className="flex overflow-x-auto border-b border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#151927] px-2">
                {([
                  ['overzicht', 'Overzicht'],
                  ['klantreis', 'Klantreis (16)'],
                  ['bonnen', 'Bonnen'],
                  ['toestellen', 'Toestellen'],
                  ['documenten', 'Documenten'],
                  ['planning', 'Planning'],
                  ['ai-analyse', 'AI-analyse'],
                  ['historiek', 'Historiek'],
                ] as [DossierTab, string][]).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`px-3.5 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      activeTab === id
                        ? 'border-[#0EA57A] dark:border-[#54E1B5] text-[#0B1220] dark:text-[#54E1B5]'
                        : 'border-transparent text-slate-500 hover:text-[#0B1220] dark:text-[#A7B0C5] dark:hover:text-[#F3F5FF]'
                    }`}
                  >
                    {id === 'klantreis' && <GitCommitHorizontal className="w-3.5 h-3.5" />}
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="p-6">
                {loadingDossier ? (
                  <div className="py-12 text-center text-xs text-slate-400">Dossier laden...</div>
                ) : (
                  <>
                    {activeTab === 'overzicht' && (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                          <div>
                            <div className="text-xs text-slate-500">Installatieadres</div>
                            <div className="font-medium text-[#0B1220] dark:text-[#F0F5F9] mt-0.5">
                              {job.installation_address || 'Niet opgegeven'}
                            </div>
                            <div className="text-slate-600 dark:text-slate-300">
                              {job.postal_code} {job.city}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs text-slate-500">Klantcontact</div>
                            <div className="text-[#0B1220] dark:text-[#F0F5F9] mt-0.5">{job.customer_email || '—'}</div>
                            <div className="text-slate-600 dark:text-slate-300 font-mono text-xs">{job.customer_phone || '—'}</div>
                          </div>
                        </div>

                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start gap-3">
                          <input type="checkbox" id={`whatsapp-consent-${job.id}`} checked={Boolean(dossier?.job.whatsapp_consent)} disabled={whatsappConsentSaving}
                            onChange={async (event) => {
                              const consent = event.target.checked;
                              setWhatsAppConsentSaving(true);
                              try {
                                const updated = await api.updateJob(job.id, { whatsapp_consent: consent });
                                setDossier((current) => current ? { ...current, job: updated } : current);
                                await onRefresh();
                              } catch (error) {
                                setAnalyzeError(error instanceof Error ? error.message : 'Toestemming opslaan is mislukt.');
                              } finally { setWhatsAppConsentSaving(false); }
                            }}
                            className="mt-0.5 accent-[#36D9AE]" />
                          <label htmlFor={`whatsapp-consent-${job.id}`} className="text-xs cursor-pointer">
                            <span className="font-semibold">Klant gaf toestemming voor WhatsApp-contact</span>
                            <span className="block text-slate-500 mt-0.5">Dit wordt geregistreerd met medewerker en tijdstip. Zonder vinkje blijft productieverzending geblokkeerd.</span>
                            {dossier?.job.whatsapp_consent_updated_at && <span className="block text-slate-500 mt-1">Bevestigd door {dossier.job.whatsapp_consent_updated_by || 'medewerker'} · {formatDateBE(dossier.job.whatsapp_consent_updated_at)}</span>}
                          </label>
                        </div>

                        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                          <div className="text-xs font-semibold text-slate-500 mb-1.5">Opdrachtomschrijving</div>
                          <p className="text-sm text-[#0B1220] dark:text-[#F0F5F9] leading-relaxed">
                            {job.description || 'Geen omschrijving toegevoegd.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-sm">
                          <div>
                            <div className="text-xs text-slate-500">Binnenunits (BU)</div>
                            <div className="font-mono font-bold tabular-nums mt-0.5">{job.indoor_unit_count ?? 'Onbekend'}</div>
                          </div>
                          <div>
                            <div className="text-xs text-slate-500">Buitenunits</div>
                            <div className="font-mono font-bold tabular-nums mt-0.5">{job.outdoor_unit_count ?? 'Onbekend'}</div>
                          </div>
                          <div>
                            <div className="text-xs text-slate-500">Geschatte duur</div>
                            <div className="font-mono font-bold tabular-nums mt-0.5">{formatDuration(job.estimated_duration_minutes)}</div>
                          </div>
                          <div>
                            <div className="text-xs text-slate-500">Voorgestelde ploeg</div>
                            <div className="font-mono font-bold tabular-nums mt-0.5">
                              {job.suggested_team_size ? `${job.suggested_team_size} pers.` : 'Onbekend'}
                            </div>
                          </div>
                        </div>

                        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                          <div>
                            <div className="font-semibold text-slate-500 mb-1">Vereiste competenties</div>
                            <div className="text-[#0B1220] dark:text-[#F0F5F9]">
                              {job.required_skills.length > 0 ? job.required_skills.join(' · ') : 'Nog niet gespecificeerd'}
                            </div>
                          </div>
                          <div>
                            <div className="font-semibold text-slate-500 mb-1">Klantvoorkeuren</div>
                            <div className="text-[#0B1220] dark:text-[#F0F5F9]">{job.customer_preferences || 'Geen opgegeven'}</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {activeTab === 'klantreis' && (
                      <CustomerJourneyTimeline
                        companyId={companyId}
                        jobId={job.id}
                        job={job}
                        appointments={appointments}
                        runs={runs}
                      />
                    )}

                    {activeTab === 'bonnen' && (
                      <div className="space-y-4 text-sm">
                        <div className="flex items-center justify-between">
                          <h3 className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Werkbonnen & uitvoering</h3>
                          <span className="font-mono text-xs text-slate-500">{job.reference_code}</span>
                        </div>
                        {appointments.length === 0 ? (
                          <p className="text-xs text-slate-500">Nog geen werkbon-afspraken aangemaakt. Gebruik de AI Planner om een voorstel te genereren.</p>
                        ) : (
                          <div className="space-y-2">
                            {appointments.map((a) => (
                              <div key={a.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between text-xs">
                                <div>
                                  <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{a.title}</div>
                                  <div className="text-slate-500 font-mono mt-0.5">
                                    {formatDateBE(a.start_iso)} · {formatTimeBE(a.start_iso)}–{formatTimeBE(a.end_iso)}
                                  </div>
                                </div>
                                <span className="font-semibold uppercase text-slate-600 dark:text-[#36D9AE]">{a.status}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {activeTab === 'toestellen' && (
                      <div className="space-y-4 text-sm">
                        <h3 className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Gekoppelde toestellen</h3>
                        {job.products.length === 0 ? (
                          <p className="text-xs text-slate-500">Geen toestellen gekoppeld aan deze opdracht.</p>
                        ) : (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {job.products.map((p, i) => {
                              const device = devices.find((item) => item.id === p.device_id)
                                || devices.find((item) => item.model.trim().toLowerCase() === p.name.trim().toLowerCase());
                              const specs = device ? [
                                device.capacity_kw == null ? 'Vermogen onbekend' : `${device.capacity_kw} kW`,
                                device.dimensions || 'Afmetingen onbekend',
                                device.weight_kg == null ? 'Gewicht onbekend' : `${device.weight_kg} kg`,
                              ] : ['Geen toestelspecificaties gekoppeld'];
                              return <div key={i} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                                <div>
                                  <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{p.name}</span>
                                  <div className="mt-1 text-slate-500">{specs.join(' · ')}</div>
                                  {device?.installation_requirements.length ? <div className="mt-1 text-slate-500">Installatie: {device.installation_requirements.join(', ')}</div> : null}
                                </div>
                                <span className="shrink-0 font-mono text-slate-500">{p.quantity}x · {p.unit_type || 'unit'}</span>
                              </div>;
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {activeTab === 'documenten' && (
                      <div className="space-y-4">
                        <div className="text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Document of offerte toevoegen</div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            placeholder="Bestandsnaam (bv. offerte.txt)"
                            value={docName}
                            onChange={(e) => setDocName(e.target.value)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="Inhoud of samenvatting..."
                            value={docText}
                            onChange={(e) => setDocText(e.target.value)}
                            className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2 text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!docName.trim()) return;
                            await api.addJobDocument(job.id, { filename: docName.trim(), doc_type: 'offerte', content_text: docText });
                            setDocName('');
                            setDocText('');
                            await loadDossier(job.id);
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-[#17283E] text-[#F0F5F9] text-xs font-semibold"
                        >
                          Document opslaan
                        </button>

                        <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
                          {documents.length === 0 ? (
                            <div className="text-xs text-slate-400 py-4">Nog geen documenten bijgevoegd.</div>
                          ) : (
                            documents.map((d) => (
                              <div key={d.id} className="py-2.5 text-xs">
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold flex items-center gap-1.5">
                                    <FileText className="w-3.5 h-3.5 text-[#36D9AE]" />
                                    {d.filename}
                                  </span>
                                  <span className="font-mono text-slate-400">{formatDateTimeBE(d.created_at)}</span>
                                </div>
                                {d.has_file && (
                                  <button type="button" className="mt-1 inline-flex items-center gap-1 text-[#118A70] dark:text-[#36D9AE]" onClick={async () => {
                                    const file = await api.getJobDocumentContent(job.id, d.id);
                                    const link = document.createElement('a');
                                    link.href = file.data_url;
                                    link.download = file.filename;
                                    link.click();
                                  }}><Download className="w-3 h-3" /> Origineel downloaden</button>
                                )}
                                {d.content_text && <p className="text-slate-600 dark:text-slate-300 mt-1">{d.content_text}</p>}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {activeTab === 'planning' && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Planningshistoriek & voorstellen</h3>
                          <button
                            type="button"
                            onClick={() => onRunPlannerForJob(job.id)}
                            className="px-3 py-1.5 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold"
                          >
                            Nieuw voorstel berekenen
                          </button>
                        </div>
                        {runs.length === 0 ? (
                          <div className="text-xs text-slate-500">Deze opdracht is nog niet door de AI Planner verwerkt.</div>
                        ) : (
                          <div className="space-y-2.5">
                            {runs.map((r) => (
                              <div key={r.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs">
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold">{r.summary_text}</span>
                                  <span className="font-mono text-slate-400">{formatDateTimeBE(r.started_at)}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {activeTab === 'ai-analyse' && (
                      <div className="space-y-5">
                        {!ai ? (
                          <div className="py-8 text-center space-y-3">
                            <p className="text-xs text-slate-500">
                              Nog geen multimodale AI-fotoanalyse uitgevoerd voor deze opdracht. Upload eventueel eerst foto’s aan de rechterzijde en klik op analyseren.
                            </p>
                            <button
                              type="button"
                              disabled={analyzing}
                              onClick={() => handleAnalyzeWithCodex(false)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>{analyzing ? 'Analyseren...' : 'Start AI-analyse'}</span>
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                              <div className="text-xs text-slate-500">
                                Bron: <strong className="text-[#0B1220] dark:text-[#F0F5F9]">{SOURCE_LABELS[ai.source_type]}</strong> ·{' '}
                                {formatDateTimeBE(ai.analyzed_at)}
                              </div>
                              <div className="flex items-center gap-2">
                                {job.ai_analysis_validated ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-[#36D9AE]">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Gevalideerd door expert
                                  </span>
                                ) : (
                                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                                    Voorlopige AI-bevindingen (controleer & valideer)
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                              <strong>Veiligheids- en meetprincipe:</strong> {ai.safety_disclaimer}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                              <div>
                                <div className="font-semibold text-slate-500">Zichtbare locatie</div>
                                <div className="mt-0.5 text-[#0B1220] dark:text-[#F0F5F9]">{ai.visible_location}</div>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-500">Bereikbaarheid & complexiteit</div>
                                <div className="mt-0.5 text-[#0B1220] dark:text-[#F0F5F9]">
                                  {ai.accessibility} · Complexiteit: <strong>{ai.visible_complexity}</strong>
                                </div>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-500">Montageplaats binnenunit (BU)</div>
                                <div className="mt-0.5 text-[#0B1220] dark:text-[#F0F5F9]">{ai.indoor_mounting_location}</div>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-500">Montageplaats buitenunit</div>
                                <div className="mt-0.5 text-[#0B1220] dark:text-[#F0F5F9]">{ai.outdoor_mounting_location}</div>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-500">Mogelijke leidingtracés</div>
                                <div className="mt-0.5 text-[#0B1220] dark:text-[#F0F5F9]">{ai.possible_pipe_routes}</div>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-500">Muurdoorvoeren & hoogte/hijs-indicatie</div>
                                <div className="mt-0.5 text-[#0B1220] dark:text-[#F0F5F9]">
                                  {ai.possible_wall_penetrations} · Hoogtewerk indicatie:{' '}
                                  {ai.potential_height_work === true ? 'Mogelijk nodig (valideer)' : ai.potential_height_work === false ? 'Niet waargenomen' : 'Onbekend'}
                                </div>
                              </div>
                            </div>

                            {(ai.obstacles.length > 0 || ai.potential_materials.length > 0 || ai.missing_information.length > 0) && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2">
                                <div>
                                  <div className="font-semibold text-slate-500 mb-1">Obstakels</div>
                                  <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
                                    {ai.obstacles.map((o, i) => <li key={i}>{o}</li>)}
                                  </ul>
                                </div>
                                <div>
                                  <div className="font-semibold text-slate-500 mb-1">Potentiële materialen</div>
                                  <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
                                    {ai.potential_materials.map((m, i) => <li key={i}>{m}</li>)}
                                  </ul>
                                </div>
                                <div>
                                  <div className="font-semibold text-slate-500 mb-1">Ontbrekende info</div>
                                  <ul className="list-disc pl-4 space-y-0.5 text-amber-700 dark:text-amber-300">
                                    {ai.missing_information.map((m, i) => <li key={i}>{m}</li>)}
                                  </ul>
                                </div>
                              </div>
                            )}

                            {/* Human Validation & Correction Form */}
                            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                              <div className="text-xs font-bold text-[#0B1220] dark:text-[#F0F5F9]">
                                Bevindingen corrigeren en valideren
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                <div>
                                  <label className="block text-slate-500 mb-1">Installatieduur (minuten)</label>
                                  <input
                                    type="number"
                                    value={valDuration}
                                    onChange={(e) => setValDuration(e.target.value)}
                                    placeholder="bv. 240"
                                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-1.5"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-500 mb-1">Ploegsterkte (aantal techniekers)</label>
                                  <input
                                    type="number"
                                    value={valTeamSize}
                                    onChange={(e) => setValTeamSize(e.target.value)}
                                    placeholder="bv. 1 of 2"
                                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-1.5"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-500 mb-1">Vereiste competenties (komma-gescheiden)</label>
                                  <input
                                    type="text"
                                    value={valSkills}
                                    onChange={(e) => setValSkills(e.target.value)}
                                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-1.5"
                                  />
                                </div>
                                <div>
                                  <label className="block text-slate-500 mb-1">Technische vereisten (komma-gescheiden)</label>
                                  <input
                                    type="text"
                                    value={valReqs}
                                    onChange={(e) => setValReqs(e.target.value)}
                                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-1.5"
                                  />
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={saveAsKnowledge}
                                    onChange={(e) => setSaveAsKnowledge(e.target.checked)}
                                    className="accent-[#36D9AE]"
                                  />
                                  <span>Gevalideerde bevinding ook opslaan in lokale kennisbank</span>
                                </label>
                                <button
                                  type="button"
                                  disabled={validating}
                                  onClick={handleValidateAnalysis}
                                  className="px-4 py-2 rounded-lg bg-[#17283E] text-[#36D9AE] text-xs font-bold hover:bg-[#1f3552]"
                                >
                                  {validating ? 'Opslaan...' : 'Valideer & sla op'}
                                </button>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {activeTab === 'historiek' && (
                      <div className="space-y-2.5 text-xs">
                        {history.length === 0 ? (
                          <div className="text-slate-400">Nog geen historiek voor dit dossier.</div>
                        ) : (
                          history.map((h) => (
                            <div key={h.id} className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2">
                              <div>
                                <span className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{h.action}</span>
                                <span className="mx-1.5 text-slate-400">·</span>
                                <span className="text-slate-600 dark:text-slate-300">{h.details}</span>
                              </div>
                              <span className="font-mono text-slate-400 shrink-0">{formatDateTimeBE(h.created_at)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Communication Underneath Dossier */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#0B1220] dark:text-[#F0F5F9] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#36D9AE]" />
                  <span>Communicatie & interne notities</span>
                </h2>
                <span className="text-xs text-slate-400">{communications.length} bericht(en)</span>
              </div>

              <div className="flex gap-2">
                <select
                  value={commChannel}
                  onChange={(e) => setCommChannel(e.target.value as any)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 py-2 text-xs"
                >
                  <option value="intern">Interne notitie</option>
                  <option value="email">E-mail (log)</option>
                  <option value="telefoon">Telefoon (log)</option>
                </select>
                <input
                  type="text"
                  value={commMessage}
                  onChange={(e) => setCommMessage(e.target.value)}
                  placeholder="Schrijf een notitie of klantcommunicatie..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!commMessage.trim()) return;
                    await api.addJobCommunication(job.id, {
                      channel: commChannel,
                      sender: 'Planner',
                      message: commMessage.trim(),
                      direction: commChannel === 'intern' ? 'notitie' : 'uitgaand',
                    });
                    setCommMessage('');
                    await loadDossier(job.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#17283E] text-[#F0F5F9] text-xs font-semibold"
                >
                  <Send className="w-3.5 h-3.5 text-[#36D9AE]" />
                  <span>Toevoegen</span>
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {communications.length === 0 ? (
                  <div className="text-xs text-slate-400">Nog geen communicatie geregistreerd.</div>
                ) : (
                  communications.map((c) => (
                    <div key={c.id} className="rounded-lg bg-slate-50 dark:bg-[#0B1220] p-3 text-xs border border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>{c.sender} · {c.channel}</span>
                        <span className="font-mono">{formatDateTimeBE(c.created_at)}</span>
                      </div>
                      <div className="mt-1 text-slate-700 dark:text-slate-200">{c.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right 4 cols: Associated Photographs & AI Trigger */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#0B1220] dark:text-[#F0F5F9] flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#36D9AE]" />
                  <span>Werffoto’s ({photos.length})</span>
                </h2>
              </div>

              <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center cursor-pointer hover:border-[#36D9AE] transition-colors bg-slate-50/50 dark:bg-[#0B1220]">
                <Upload className="w-5 h-5 text-[#36D9AE] mb-1.5" />
                <span className="text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9]">
                  {uploadingPhotos ? "Foto's uploaden..." : "Sleep of kies meerdere foto's"}
                </span>
                <span className="text-[11px] text-slate-400 mt-0.5">JPG, PNG, WEBP · dubbels worden herkend</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handlePhotoFiles(e.target.files)}
                />
              </label>

              {photos.length > 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    {photos.map((p) => (
                      <div key={p.id} className="group relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0B1220]">
                        <img
                          src={p.data_url}
                          alt={p.filename}
                          referrerPolicy="no-referrer"
                          className="w-full h-28 object-cover"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await api.deleteJobPhoto(job.id, p.id);
                            await loadDossier(job.id);
                          }}
                          title="Foto verwijderen"
                          className="absolute top-1.5 right-1.5 p-1 rounded bg-black/65 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <div className="px-2 py-1 text-[10px] truncate text-slate-600 dark:text-slate-300">{p.filename}</div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => handleAnalyzeWithCodex(false)}
                    className="w-full py-2.5 rounded-lg bg-[#17283E] text-[#36D9AE] text-xs font-bold hover:bg-[#1f3552] transition-colors flex items-center justify-center gap-2"
                  >
                    {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>{analyzing ? 'Analyseren...' : "Analyseer foto's met AI"}</span>
                  </button>
                </div>
              )}

              {questions.filter((q) => q.status === 'open').length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                    Openstaande AI-vragen bij deze opdracht ({questions.filter((q) => q.status === 'open').length})
                  </div>
                  {questions
                    .filter((q) => q.status === 'open')
                    .map((q) => (
                      <div key={q.id} className="rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-2.5 text-xs">
                        {q.question}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- JOBS LIST VIEW ----------------
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">Opdrachten</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Beheer installatie-opdrachten, werffoto’s, offertes en AI-analyses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] px-2.5 py-2 text-xs font-semibold">
            <span>Batch</span>
            <select value={bloxImportLimit} onChange={(event) => setBloxImportLimit(Number(event.target.value) as 1 | 4)} className="bg-transparent">
              <option value={1}>1 offerte</option>
              <option value={4}>4 offertes</option>
            </select>
          </label>
          <button
            type="button"
            disabled={bloxImporting}
            onClick={async () => {
              setBloxImporting(true);
              setBloxImportMessage('');
              try {
                const result = await api.importBloxOffers(companyId, bloxImportLimit);
                const created = result.results.filter((item) => item.status.startsWith('geïmporteerd')).length;
                const existing = result.results.filter((item) => item.status === 'bestond_al').length;
                const waiting = result.results.filter((item) => item.status === 'geïmporteerd_wacht_op_info').length;
                setBloxImportMessage(`${created} nieuw geïmporteerd, ${existing} bestond al${waiting ? `, ${waiting} wachten op ontbrekende gegevens` : ''}.`);
                await onRefresh();
              } catch (error: any) {
                setBloxImportMessage(error.message || 'Centrale BLOX-offertes konden niet worden opgehaald.');
              } finally {
                setBloxImporting(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#36D9AE]/50 bg-[#36D9AE]/10 text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] disabled:opacity-50"
          >
            {bloxImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5 text-[#36D9AE]" />}
            <span>{bloxImporting ? 'BLOX ophalen...' : 'BLOX-offertes ophalen'}</span>
          </button>
          {onGoToImport && (
            <button
              type="button"
              onClick={onGoToImport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] hover:border-[#36D9AE] transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-[#36D9AE]" />
              <span>Opdrachten importeren</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportBelgianCsv(
                'optigrid_opdrachten.csv',
                ['Referentie', 'Klant', 'Adres', 'Postcode', 'Gemeente', 'BU', 'Duur_min', 'Status'],
                filteredJobs.map((j) => [
                  j.reference_code,
                  j.customer_name,
                  j.installation_address,
                  j.postal_code,
                  j.city,
                  j.indoor_unit_count,
                  j.estimated_duration_minutes,
                  JOB_STATUS_LABELS[j.planning_status],
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV exporteren</span>
          </button>
          <button
            type="button"
            onClick={() => { setCreateMode('won-offer'); setNewCustomer(''); setNewIndoorCount(''); setNewOutdoorCount(''); setShowCreateModal(true); setAnalyzeError(null); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#36D9AE] hover:bg-[#2cc49b] text-[#0B1220] text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>Nieuwe gewonnen offerte</span>
          </button>
          <button type="button" onClick={() => { setCreateMode('manual'); setNewIndoorCount('1'); setNewOutdoorCount('1'); setShowCreateModal(true); setAnalyzeError(null); }} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold">Nieuwe opdracht</button>
        </div>
      </div>

      {bloxImportMessage && <p role="status" className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] px-4 py-2 text-sm text-slate-600 dark:text-slate-300">{bloxImportMessage}</p>}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Zoek op referentie, klant, gemeente of omschrijving..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] px-3 py-2 text-sm"
        >
          <option value="alle">Alle statussen</option>
          {Object.entries(JOB_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>

      {/* Jobs Table */}
      <div className="og-bento rounded-2xl overflow-hidden">
        {filteredJobs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="text-sm font-semibold text-[#0B1220] dark:text-[#F0F5F9]">Nog geen opdrachten gevonden</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Maak een nieuwe installatie-opdracht aan of importeer uw opdrachten via het Importcentrum.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {onGoToImport && (
                <button
                  type="button"
                  onClick={onGoToImport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] text-xs font-semibold text-[#0B1220] dark:text-[#F0F5F9] hover:border-[#36D9AE]"
                >
                  <Upload className="w-3.5 h-3.5 text-[#36D9AE]" />
                  <span>CSV / Excel / JSON importeren</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold"
              >
                + Eerste opdracht aanmaken
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1728] text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">Referentie</th>
                  <th className="py-3 px-4 font-semibold">Klant & locatie</th>
                  <th className="py-3 px-4 font-semibold">Omschrijving</th>
                  <th className="py-3 px-4 font-semibold text-right">BU</th>
                  <th className="py-3 px-4 font-semibold text-right">Duur</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Acties</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredJobs.map((j) => (
                  <tr key={j.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-[#17283E] dark:text-[#36D9AE]">
                      <button type="button" onClick={() => onSelectJob(j.id)} className="hover:underline">
                        {j.reference_code}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <button type="button" onClick={() => onSelectJob(j.id)} className="text-left">
                        <div className="font-semibold text-[#0B1220] dark:text-[#F0F5F9]">{j.customer_name}</div>
                        <div className="text-slate-500">{j.postal_code} {j.city}</div>
                      </button>
                    </td>
                    <td className="py-3 px-4 max-w-xs truncate text-slate-600 dark:text-slate-300">{j.description || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{j.indoor_unit_count ?? '—'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatDuration(j.estimated_duration_minutes)}</td>
                    <td className="py-3 px-4 font-semibold">
                      <span
                        className={
                          j.planning_status === 'bevestigd'
                            ? 'text-emerald-600 dark:text-[#36D9AE]'
                            : j.planning_status === 'wacht_op_info'
                              ? 'text-amber-600 dark:text-amber-400'
                              : j.planning_status === 'uitzondering'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {JOB_STATUS_LABELS[j.planning_status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectJob(j.id)}
                        className="text-xs font-semibold text-[#17283E] dark:text-[#36D9AE] hover:underline"
                      >
                        Dossier
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.updateJob(j.id, { archived: true });
                          await onRefresh();
                        }}
                        title="Archiveren"
                        className="text-slate-400 hover:text-slate-600 inline-flex align-middle"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Job Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateJob}
            className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C30] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1220] dark:text-[#F0F5F9]">{createMode === 'won-offer' ? 'Nieuwe gewonnen offerte' : 'Nieuwe installatie-opdracht'}</h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-xs text-slate-500">
                Sluiten
              </button>
            </div>

            {createMode === 'won-offer' && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 p-4 space-y-3 text-xs">
                <p className="text-slate-600 dark:text-slate-300">De originele offerte en foto’s worden bewaard. Selecteerbare PDF-tekst wordt automatisch aan het dossier toegevoegd; ingescande PDF’s blijven als origineel bewaard. Een identieke offerte maakt geen tweede bon aan.</p>
                <div>
                  <label className="block font-semibold mb-1">Ondertekende offerte (PDF of afbeelding) *</label>
                  <input required type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setSignedOfferFile(e.target.files?.[0] || null)} className="block w-full" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Werffoto’s (minstens 1) *</label>
                  <input required={createMode === 'won-offer'} type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => setOfferPhotoFiles(Array.from(e.target.files || []))} className="block w-full" />
                  <p className="mt-1 text-slate-500 dark:text-slate-400">Een foto van de plaatsingsruimte of werfsituatie volstaat. Geen foto van het toestel nodig.</p>
                  {offerPhotoFiles.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {offerPhotoFiles.map((file, index) => (
                        <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-lg bg-white/70 dark:bg-[#0B1220]/70 px-3 py-2">
                          <span className="truncate">{file.name}</span>
                          <button type="button" onClick={() => setAnnotationFileIndex(index)} className="shrink-0 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 font-semibold">Annoteren</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <label className="block font-semibold mb-1">Adviseur</label>
                  <input list="known-advisors" value={newAdvisor} onChange={(e) => setNewAdvisor(e.target.value)} placeholder="Kies of typ adviseur" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2" />
                  <datalist id="known-advisors">{Array.from(new Set(jobs.map((job) => job.advisor_name).filter(Boolean))).map((advisor) => <option key={advisor} value={advisor} />)}</datalist>
                </div>
                {analyzeError && <p role="alert" className="text-rose-600">{analyzeError}</p>}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Klantnaam{createMode === 'manual' || createMode === 'won-offer' ? ' *' : ''}</label>
                <input
                  required={createMode === 'manual' || createMode === 'won-offer'}
                  value={newCustomer}
                  onChange={(e) => setNewCustomer(e.target.value)}
                  placeholder="bv. Familie Janssens"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Prioriteit</label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                >
                  <option value="normaal">Normaal</option>
                  <option value="hoog">Hoog</option>
                  <option value="dringend">Dringend</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">E-mail{createMode === 'won-offer' && !newPhone.trim() ? ' * (of telefoon)' : ''}</label>
                <input
                  type="email"
                  required={createMode === 'won-offer' && !newPhone.trim()}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Telefoon{createMode === 'won-offer' && !newEmail.trim() ? ' * (of e-mail)' : ''}</label>
                <input
                  required={createMode === 'won-offer' && !newEmail.trim()}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Installatieadres{createMode === 'won-offer' ? ' *' : ''}</label>
                <input
                  required={createMode === 'won-offer'}
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="Straat en huisnummer"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Postcode (België){createMode === 'won-offer' ? ' *' : ''}</label>
                <input
                  required={createMode === 'won-offer'}
                  value={newPostal}
                  onChange={(e) => setNewPostal(e.target.value)}
                  placeholder="bv. 3960"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Gemeente / Stad{createMode === 'won-offer' ? ' *' : ''}</label>
                <input
                  required={createMode === 'won-offer'}
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  placeholder="bv. Bree"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              {createMode === 'won-offer' && (
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Type toestel / model *</label>
                  <input
                    required
                    value={newDeviceType}
                    onChange={(e) => setNewDeviceType(e.target.value)}
                    placeholder="bv. lucht-lucht airco, monosplit, multisplit of warmtepomp"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Exact toestel uit databank (optioneel)</label>
                <select
                  value={newSelectedDeviceId}
                  onChange={(e) => setNewSelectedDeviceId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                >
                  <option value="">— Kies toestel (optioneel) —</option>
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.brand} {d.model} ({d.split_type}) · {d.weight_kg == null ? 'gewicht onbekend' : `${d.weight_kg} kg`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Aantal binnenunits (BU)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={newIndoorCount}
                  onChange={(e) => setNewIndoorCount(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Aantal buitenunits</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={newOutdoorCount}
                  onChange={(e) => setNewOutdoorCount(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Geschatte duur (min, laat leeg indien onbekend)</label>
                <input
                  type="number"
                  value={newDuration}
                  onChange={(e) => setNewDuration(e.target.value)}
                  placeholder="Laat leeg voor AI/vraag"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Ploegsterkte (optioneel)</label>
                <input
                  type="number"
                  value={newTeamSize}
                  onChange={(e) => setNewTeamSize(e.target.value)}
                  placeholder="bv. 1 of 2"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Omschrijving van de werken</label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Beschrijf de installatie, verdieping, muurdoorvoer, enz."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Klantvoorkeuren</label>
                <input
                  value={newPrefs}
                  onChange={(e) => setNewPrefs(e.target.value)}
                  placeholder="bv. Voorkeur voormiddag"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Annuleren
              </button>
              <button
                type="submit"
                disabled={savingNew}
                className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold"
              >
                {savingNew ? 'Opslaan...' : 'Opdracht aanmaken'}
              </button>
            </div>
          </form>
        </div>
      )}
      {annotationFileIndex !== null && offerPhotoFiles[annotationFileIndex] && (
        <PhotoAnnotationEditor
          file={offerPhotoFiles[annotationFileIndex]}
          onCancel={() => setAnnotationFileIndex(null)}
          onSave={(annotatedFile) => {
            setOfferPhotoFiles((current) => current.map((file, index) => index === annotationFileIndex ? annotatedFile : file));
            setAnnotationFileIndex(null);
          }}
        />
      )}
    </div>
  );
};
