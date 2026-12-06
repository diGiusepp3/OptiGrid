import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Loader2, LogOut, Plus, Upload } from 'lucide-react';
import { api, type AuthSession } from '../lib/api';
import type { Device, Job } from '../types';
import { ChangePasswordScreen, LoginScreen } from './AuthGate';
import { PhotoAnnotationEditor } from './PhotoAnnotationEditor';
import { PWAInstallButton } from './PWAInstallButton';

const emptySession: AuthSession = { user: null, company: null };
type CustomerAddress = Pick<Job, 'installation_address' | 'postal_code' | 'city'>;
type ExistingCustomer = { key: string; name: string; email: string; phone: string; addresses: CustomerAddress[] };

const normalize = (value: string) => value.trim().toLocaleLowerCase();

function buildExistingCustomers(jobs: Job[]): ExistingCustomer[] {
  const grouped = new Map<string, ExistingCustomer>();
  for (const job of jobs) {
    const name = job.customer_name?.trim();
    const description = job.description || '';
    if (!name || /synthetische testklant/i.test(name) || /\[SYNTHETISCHE LEERCASE/i.test(description)) continue;
    const contactKey = normalize(job.customer_email || job.customer_phone || '');
    const key = `${normalize(name)}|${contactKey}`;
    let customer = grouped.get(key);
    if (!customer) {
      customer = { key, name, email: job.customer_email || '', phone: job.customer_phone || '', addresses: [] };
      grouped.set(key, customer);
    } else {
      if (!customer.email && job.customer_email) customer.email = job.customer_email;
      if (!customer.phone && job.customer_phone) customer.phone = job.customer_phone;
    }
    if (job.installation_address?.trim()) {
      const addressKey = [job.installation_address, job.postal_code, job.city].map(normalize).join('|');
      if (!customer.addresses.some((address) => [address.installation_address, address.postal_code, address.city].map(normalize).join('|') === addressKey)) {
        customer.addresses.push({ installation_address: job.installation_address, postal_code: job.postal_code || '', city: job.city || '' });
      }
    }
  }
  return [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name, 'nl-BE'));
}

export const AdvisorApp: React.FC = () => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [customerName, setCustomerName] = useState('');
  const [customerKind, setCustomerKind] = useState<'new' | 'existing'>('new');
  const [customerJobs, setCustomerJobs] = useState<Job[]>([]);
  const [customersLoading, setCustomersLoading] = useState(true);
  const [selectedCustomerKey, setSelectedCustomerKey] = useState('');
  const [addressKind, setAddressKind] = useState<'existing' | 'new' | ''>('');
  const [selectedAddressKey, setSelectedAddressKey] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [deviceType, setDeviceType] = useState('');
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [indoorUnits, setIndoorUnits] = useState('1');
  const [outdoorUnits, setOutdoorUnits] = useState('1');
  const [description, setDescription] = useState('');
  const [estimatedDuration, setEstimatedDuration] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [customerPreferences, setCustomerPreferences] = useState('');
  const [priority, setPriority] = useState<'normaal' | 'hoog' | 'dringend'>('normaal');
  const [offerFile, setOfferFile] = useState<File | null>(null);
  const [worksitePhotos, setWorksitePhotos] = useState<File[]>([]);
  const [annotatingIndex, setAnnotatingIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ reference: string; duplicate: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    const updateOnline = () => setOnline(navigator.onLine);
    const handleAuthRequired = () => setSession(emptySession);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    window.addEventListener('og-auth-required', handleAuthRequired);
    api.getAuthSession()
      .then((result) => {
        if (!active) return;
        setSession(result);
        if (result.company) {
          void api.getDevices(result.company.id).then((items) => { if (active) setDevices(items); }).catch(() => undefined);
          void api.getJobs(result.company.id, true)
            .then((items) => { if (active) setCustomerJobs(items); })
            .catch(() => undefined)
            .finally(() => { if (active) setCustomersLoading(false); });
        } else setCustomersLoading(false);
      })
      .catch(() => { if (active) { setSession(emptySession); setCustomersLoading(false); } })
      .finally(() => { if (active) setLoadingSession(false); });
    return () => {
      active = false;
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
      window.removeEventListener('og-auth-required', handleAuthRequired);
    };
  }, []);

  const existingCustomers = useMemo(() => buildExistingCustomers(customerJobs), [customerJobs]);
  const selectedCustomer = existingCustomers.find((customer) => customer.key === selectedCustomerKey);
  const selectedAddress = selectedCustomer?.addresses.find((address) => [address.installation_address, address.postal_code, address.city].map(normalize).join('|') === selectedAddressKey);

  const resetForm = () => {
    setCustomerName('');
    setCustomerKind('new');
    setSelectedCustomerKey('');
    setAddressKind('');
    setSelectedAddressKey('');
    setCustomerEmail('');
    setCustomerPhone('');
    setAddress('');
    setPostalCode('');
    setCity('');
    setDeviceType('');
    setSelectedDeviceId('');
    setIndoorUnits('1');
    setOutdoorUnits('1');
    setDescription('');
    setEstimatedDuration('');
    setTeamSize('');
    setCustomerPreferences('');
    setPriority('normaal');
    setOfferFile(null);
    setWorksitePhotos([]);
    setCreated(null);
    setError('');
  };

  const logout = async () => {
    try { await api.logout(); } finally { setSession(emptySession); }
  };

  const toDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Kon ${file.name} niet lezen.`));
    reader.readAsDataURL(file);
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!navigator.onLine) {
      setOnline(false);
      setError('Geen internetverbinding. De bon is nog niet verstuurd; het formulier blijft open. Probeer opnieuw zodra de verbinding terug is.');
      return;
    }
    if (!session?.user || !session.company) {
      setError('Meld aan met het bedrijfsaccount van de adviseur.');
      return;
    }
    if (customerKind === 'existing' && !selectedCustomer) {
      setError('Kies een bestaande klant uit de lijst.');
      return;
    }
    if (customerKind === 'existing' && !addressKind) {
      setError('Kies voor deze bestaande klant een bestaand of nieuw adres.');
      return;
    }
    if (customerKind === 'existing' && addressKind === 'existing' && !selectedAddress) {
      setError('Kies het bestaande installatieadres.');
      return;
    }
    if (!customerEmail.trim() && !customerPhone.trim()) {
      setError('Vul een telefoonnummer of e-mailadres in.');
      return;
    }
    if (!offerFile) {
      setError('Voeg de ondertekende offerte toe.');
      return;
    }
    if (!worksitePhotos.length) {
      setError('Voeg minstens één werffoto toe. Een foto van het toestel is niet nodig.');
      return;
    }
    const files = [offerFile, ...worksitePhotos];
    if (files.reduce((total, file) => total + file.size, 0) > 16 * 1024 * 1024) {
      setError('De offerte en werffoto’s zijn samen groter dan 16 MB.');
      return;
    }

    setSaving(true);
    try {
      const [offerData, ...photoData] = await Promise.all(files.map(toDataUrl));
      const selectedDevice = devices.find((device) => device.id === selectedDeviceId);
      const result = await api.createWonOffer({
        company_id: session.company.id,
        customer_name: customerName.trim(),
        customer_email: customerEmail.trim(),
        customer_phone: customerPhone.trim(),
        installation_address: address.trim(),
        postal_code: postalCode.trim(),
        city: city.trim(),
        advisor_name: session.user.display_name,
        description: [
          description.trim(),
          `Type toestel/model: ${deviceType.trim()}`,
          estimatedDuration ? `Geschatte duur: ${estimatedDuration} minuten` : '',
          teamSize ? `Ploegsterkte: ${teamSize}` : '',
        ].filter(Boolean).join('\n'),
        indoor_unit_count: indoorUnits ? Number(indoorUnits) : null,
        outdoor_unit_count: outdoorUnits ? Number(outdoorUnits) : null,
        estimated_duration_minutes: estimatedDuration ? Number(estimatedDuration) : null,
        suggested_team_size: teamSize ? Number(teamSize) : null,
        customer_preferences: customerPreferences.trim(),
        priority,
        products: [{
          ...(selectedDevice ? { device_id: selectedDevice.id, unit_type: selectedDevice.unit_type } : {}),
          name: [deviceType.trim(), selectedDevice ? `${selectedDevice.brand} ${selectedDevice.model}` : ''].filter(Boolean).join(' · '),
          quantity: Number(indoorUnits) || 1,
        }],
        signed_offer: { filename: offerFile.name, mime_type: offerFile.type || 'application/pdf', data_url: offerData },
        photos: worksitePhotos.map((file, index) => ({
          filename: file.name,
          mime_type: file.type || 'image/jpeg',
          data_url: photoData[index],
        })),
      });
      setCreated({ reference: result.job.reference_code, duplicate: result.duplicate });
    } catch (submitError) {
      setError(submitError instanceof TypeError
        ? 'Geen antwoord van OptiGrid ontvangen. De bon is niet bevestigd en het formulier blijft staan. Controleer in OptiGrid of de bon is aangekomen; hetzelfde offertebestand opnieuw versturen maakt geen dubbele bon aan.'
        : submitError instanceof Error ? submitError.message : 'De bon kon niet naar OptiGrid worden gestuurd.');
    } finally {
      setSaving(false);
    }
  };

  if (loadingSession) {
    return <main className="min-h-screen grid place-items-center bg-[#080B14] text-white"><Loader2 className="h-7 w-7 animate-spin text-[#54E1B5]" /></main>;
  }
  if (!session?.user) return <LoginScreen onLogin={setSession} />;
  if (session.user.must_change_password) return <ChangePasswordScreen onChanged={setSession} onLogout={logout} />;
  if (!session.company) {
    return (
      <main className="min-h-screen grid place-items-center bg-[#080B14] p-5 text-white">
        <div className="max-w-md rounded-3xl border border-white/10 bg-white/5 p-7 text-center">
          <img src="/assets/optigrid-splash.png" alt="" className="mx-auto mb-4 h-16 w-16 object-contain" />
          <h1 className="text-xl font-bold">Nieuwe offerte</h1>
          <p className="mt-2 text-sm text-slate-300">Deze app vereist een adviseursaccount dat aan een bedrijfsomgeving gekoppeld is.</p>
          <button onClick={logout} className="mt-5 rounded-xl border border-white/15 px-4 py-2 text-sm">Afmelden</button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F4F6FB] pb-24 text-[#0B1220] dark:bg-[#080B14] dark:text-[#F3F5FF]">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-[#0B1220]/95">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/assets/optigrid-splash.png" alt="OptiGrid" className="h-10 w-10 shrink-0 rounded-xl bg-[#080B14] p-1.5 object-contain" />
            <div className="min-w-0">
              <div className="text-sm font-bold">Nieuwe offerte</div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">{session.company.name} · {session.user.display_name}</div>
            </div>
          </div>
          <button type="button" onClick={logout} title="Afmelden" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><LogOut className="h-5 w-5" /></button>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        {created ? (
          <section className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm dark:border-emerald-900/60 dark:bg-[#111C30] sm:p-8">
            <div className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300"><CheckCircle2 className="h-8 w-8" /></div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">{created.duplicate ? 'Bon stond al in OptiGrid' : 'Naar OptiGrid verstuurd'}</p>
            <h1 className="mt-2 text-2xl font-bold">Bon {created.reference}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">De bon, ondertekende offerte, werffoto’s en aantekeningen zijn toegevoegd aan de bestaande OptiGrid-werkruimte van {session.company.name}.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <a href="/opdrachten" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#36D9AE] px-4 py-3 text-sm font-bold text-[#0B1220]">Open OptiGrid <ArrowUpRight className="h-4 w-4" /></a>
              <button onClick={resetForm} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold dark:border-white/15"><Plus className="h-4 w-4" /> Nieuwe bon</button>
            </div>
          </section>
        ) : (
          <>
            <div className="mb-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0C9473] dark:text-[#54E1B5]">OptiGrid · Adviseurs</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Nieuwe installatiebon</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 dark:text-slate-300">Vul de klant- en installatiegegevens in. Na verzenden verschijnt de bon direct in OptiGrid.</p>
            </div>

            {!online && <p role="status" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">Offline: je kunt het formulier bekijken en invullen, maar een bon wordt pas verstuurd wanneer internet terug is. Gegevens blijven alleen in dit open formulier bewaard.</p>}

            <form onSubmit={submit} className="space-y-5">
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#111C30] sm:p-6">
                <h2 className="mb-4 text-base font-bold">Klant en installatieadres</h2>
                <fieldset className="mb-4">
                  <legend className="mb-2 text-sm font-semibold">Klanttype *</legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <ChoiceCard selected={customerKind === 'new'} onClick={() => {
                      setCustomerKind('new'); setCustomerName(''); setSelectedCustomerKey(''); setCustomerEmail(''); setCustomerPhone('');
                      setAddressKind(''); setSelectedAddressKey(''); setAddress(''); setPostalCode(''); setCity('');
                    }}>Nieuwe klant</ChoiceCard>
                    <ChoiceCard selected={customerKind === 'existing'} onClick={() => {
                      setCustomerKind('existing'); setCustomerName(''); setSelectedCustomerKey(''); setCustomerEmail(''); setCustomerPhone('');
                      setAddressKind(''); setSelectedAddressKey(''); setAddress(''); setPostalCode(''); setCity('');
                    }}>Bestaande klant</ChoiceCard>
                  </div>
                </fieldset>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {customerKind === 'new' ? (
                    <Field label="Klantnaam *" className="sm:col-span-2"><input required autoComplete="name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Naam klant of bedrijf" className={inputClass} /></Field>
                  ) : (
                    <Field label="Selecteer bestaande klant *" className="sm:col-span-2">
                      <select required disabled={customersLoading} value={selectedCustomerKey} onChange={(event) => {
                        const customer = existingCustomers.find((item) => item.key === event.target.value);
                        setSelectedCustomerKey(event.target.value);
                        setCustomerName(customer?.name || '');
                        setCustomerEmail(customer?.email || '');
                        setCustomerPhone(customer?.phone || '');
                        setAddressKind(''); setSelectedAddressKey(''); setAddress(''); setPostalCode(''); setCity('');
                      }} className={inputClass}>
                        <option value="">{customersLoading ? 'Klanten laden…' : 'Kies bestaande klant'}</option>
                        {existingCustomers.map((customer) => <option key={customer.key} value={customer.key}>{customer.name} · {customer.addresses.length} {customer.addresses.length === 1 ? 'adres' : 'adressen'}</option>)}
                      </select>
                      {!customersLoading && existingCustomers.length === 0 && <span className="mt-1 block text-xs font-normal text-amber-700 dark:text-amber-300">Geen bestaande klanten gevonden in deze OptiGrid-omgeving.</span>}
                    </Field>
                  )}
                  <Field label="E-mailadres"><input type="email" autoComplete="email" value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} placeholder="naam@bedrijf.be" className={inputClass} /></Field>
                  <Field label="Telefoonnummer"><input autoComplete="tel" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="+32 ..." className={inputClass} /></Field>
                  <p className="-mt-2 text-xs font-normal text-slate-500 sm:col-span-2">Vul minstens een e-mailadres of telefoonnummer in.</p>
                  {customerKind === 'existing' && selectedCustomer && (
                    <fieldset className="sm:col-span-2">
                      <legend className="mb-2 text-sm font-semibold">Adres voor deze offerte *</legend>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <ChoiceCard disabled={!selectedCustomer.addresses.length} selected={addressKind === 'existing'} onClick={() => {
                          setAddressKind('existing'); setSelectedAddressKey(''); setAddress(''); setPostalCode(''); setCity('');
                        }}>Bestaand adres{!selectedCustomer.addresses.length ? ' (geen opgeslagen adressen)' : ''}</ChoiceCard>
                        <ChoiceCard selected={addressKind === 'new'} onClick={() => {
                          setAddressKind('new'); setSelectedAddressKey(''); setAddress(''); setPostalCode(''); setCity('');
                        }}>Nieuw adres</ChoiceCard>
                      </div>
                    </fieldset>
                  )}
                  {customerKind === 'existing' && selectedCustomer && addressKind === 'existing' && (
                    <Field label="Kies bestaand adres *" className="sm:col-span-2">
                      <select required value={selectedAddressKey} onChange={(event) => {
                        const key = event.target.value;
                        const match = selectedCustomer.addresses.find((item) => [item.installation_address, item.postal_code, item.city].map(normalize).join('|') === key);
                        setSelectedAddressKey(key); setAddress(match?.installation_address || ''); setPostalCode(match?.postal_code || ''); setCity(match?.city || '');
                      }} className={inputClass}>
                        <option value="">Kies bestaand adres</option>
                        {selectedCustomer.addresses.map((item) => {
                          const key = [item.installation_address, item.postal_code, item.city].map(normalize).join('|');
                          return <option key={key} value={key}>{item.installation_address}, {item.postal_code} {item.city}</option>;
                        })}
                      </select>
                      {selectedAddress && <span className="mt-1 block text-xs font-normal text-slate-500">Adres uit een eerder OptiGrid-dossier.</span>}
                    </Field>
                  )}
                  {(customerKind === 'new' || (customerKind === 'existing' && addressKind === 'new')) && <>
                    <Field label="Installatieadres *" className="sm:col-span-2"><input required autoComplete="street-address" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Straat en huisnummer" className={inputClass} /></Field>
                    <Field label="Postcode *"><input required autoComplete="postal-code" value={postalCode} onChange={(event) => setPostalCode(event.target.value)} placeholder="9690" className={inputClass} /></Field>
                    <Field label="Gemeente *"><input required autoComplete="address-level2" value={city} onChange={(event) => setCity(event.target.value)} placeholder="Kluisbergen" className={inputClass} /></Field>
                  </>}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#111C30] sm:p-6">
                <h2 className="mb-1 text-base font-bold">Installatiegegevens</h2>
                <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">Geen foto van het toestel nodig. Geef het toesteltype en de aantallen op.</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Type toestel / model *" className="sm:col-span-2"><input required value={deviceType} onChange={(event) => setDeviceType(event.target.value)} placeholder="bv. lucht-lucht airco, monosplit, multisplit of warmtepomp" className={inputClass} /></Field>
                  <Field label="Aantal binnenunits"><input type="number" min="0" max="50" value={indoorUnits} onChange={(event) => setIndoorUnits(event.target.value)} className={inputClass} /></Field>
                  <Field label="Aantal buitenunits"><input type="number" min="0" max="10" value={outdoorUnits} onChange={(event) => setOutdoorUnits(event.target.value)} className={inputClass} /></Field>
                  <Field label="Exact toestel uit databank (optioneel)" className="sm:col-span-2">
                    <select value={selectedDeviceId} onChange={(event) => setSelectedDeviceId(event.target.value)} className={inputClass}>
                      <option value="">Kies toestel (optioneel)</option>
                      {devices.map((device) => <option key={device.id} value={device.id}>{device.brand} {device.model} ({device.split_type})</option>)}
                    </select>
                  </Field>
                  <Field label="Geschatte duur in minuten (optioneel)"><input type="number" min="1" value={estimatedDuration} onChange={(event) => setEstimatedDuration(event.target.value)} placeholder="Leeg laten als onbekend" className={inputClass} /></Field>
                  <Field label="Ploegsterkte (optioneel)"><input type="number" min="1" value={teamSize} onChange={(event) => setTeamSize(event.target.value)} placeholder="bv. 1 of 2" className={inputClass} /></Field>
                  <Field label="Prioriteit" className="sm:col-span-2">
                    <select value={priority} onChange={(event) => setPriority(event.target.value as typeof priority)} className={inputClass}>
                      <option value="normaal">Normaal</option><option value="hoog">Hoog</option><option value="dringend">Dringend</option>
                    </select>
                  </Field>
                  <Field label="Werkomschrijving (optioneel)" className="sm:col-span-2"><textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Bijzonderheden voor de installateurs" className={inputClass} /></Field>
                  <Field label="Klantvoorkeuren (optioneel)" className="sm:col-span-2"><input value={customerPreferences} onChange={(event) => setCustomerPreferences(event.target.value)} placeholder="bv. voorkeur voor de voormiddag" className={inputClass} /></Field>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#111C30] sm:p-6">
                <h2 className="mb-1 text-base font-bold">Offerte en werffoto’s</h2>
                <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">De werffoto mag je intekenen: plaats de units en teken de leidingroutes.</p>
                <div className="space-y-4">
                  <Field label="Ondertekende offerte (PDF of afbeelding) *">
                    <input required type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setOfferFile(event.target.files?.[0] || null)} className={fileInputClass} />
                  </Field>
                  <Field label="Werffoto’s (minstens 1) *">
                    <input required type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(event) => { setWorksitePhotos(Array.from(event.target.files || [])); setAnnotatingIndex(null); }} className={fileInputClass} />
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Een foto van de plaatsingsruimte of werfsituatie volstaat.</p>
                    {worksitePhotos.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {worksitePhotos.map((file, index) => (
                          <li key={`${file.name}-${index}`} className="flex min-w-0 items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 dark:bg-[#0B1220]">
                            <span className="truncate text-xs">{file.name}</span>
                            <button type="button" onClick={() => setAnnotatingIndex(index)} className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold dark:border-white/15">Foto intekenen</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Field>
                </div>
              </section>

              {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
              <button type="submit" disabled={saving || !online} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#36D9AE] px-5 py-4 text-base font-extrabold text-[#0B1220] shadow-sm disabled:opacity-60">
                {saving ? <><Loader2 className="h-5 w-5 animate-spin" /> Bon naar OptiGrid sturen</> : <><Upload className="h-5 w-5" /> Bon maken en naar OptiGrid sturen</>}
              </button>
              <p className="text-center text-xs text-slate-500 dark:text-slate-400">De bon wordt opgeslagen in {session.company.name} en is daarna zichtbaar in de bestaande OptiGrid-app.</p>
            </form>
          </>
        )}
      </div>

      <PWAInstallButton />
      {annotatingIndex !== null && worksitePhotos[annotatingIndex] && (
        <PhotoAnnotationEditor
          file={worksitePhotos[annotatingIndex]}
          onCancel={() => setAnnotatingIndex(null)}
          onSave={(annotated) => {
            setWorksitePhotos((current) => current.map((file, index) => index === annotatingIndex ? annotated : file));
            setAnnotatingIndex(null);
          }}
        />
      )}
    </main>
  );
};

const Field: React.FC<React.PropsWithChildren<{ label: string; className?: string }>> = ({ label, className = '', children }) => (
  <label className={`block text-sm font-semibold ${className}`}>
    {label}
    {children}
  </label>
);

const ChoiceCard: React.FC<React.PropsWithChildren<{ selected: boolean; disabled?: boolean; onClick: () => void }>> = ({ selected, disabled = false, onClick, children }) => (
  <button
    type="button"
    aria-pressed={selected}
    disabled={disabled}
    onClick={onClick}
    className={`min-h-12 rounded-xl border px-4 py-3 text-left text-sm font-bold transition ${selected ? 'border-[#0C9473] bg-emerald-50 text-[#075E4B] ring-2 ring-[#36D9AE]/30 dark:bg-emerald-950/30 dark:text-emerald-200' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-white/10 dark:bg-[#0B1220] dark:text-slate-200'} disabled:cursor-not-allowed disabled:opacity-45`}
  >{children}</button>
);

const inputClass = 'mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-[#36D9AE] focus:ring-2 focus:ring-[#36D9AE]/20 dark:border-white/10 dark:bg-[#0B1220] dark:text-white';
const fileInputClass = 'mt-1.5 block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-sm dark:border-white/20 dark:bg-[#0B1220]';
