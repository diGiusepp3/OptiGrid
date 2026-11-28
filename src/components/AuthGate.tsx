import React, { useState } from 'react';
import { LockKeyhole, LogIn } from 'lucide-react';
import { api, type AuthSession } from '../lib/api';
import { OptiGridLogo } from './OptiGridLogo';

export const LoginScreen: React.FC<{ onLogin: (session: AuthSession) => void }> = ({ onLogin }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setBusy(true);
    try { onLogin(await api.login(username, password)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Aanmelden is mislukt.'); }
    finally { setBusy(false); }
  };
  return <AuthFrame>
    <form onSubmit={submit} className="space-y-5">
      <div><h1 className="text-2xl font-bold">Aanmelden bij OptiGrid</h1><p className="mt-1 text-sm text-slate-500">Gebruik je bedrijfsaccount.</p></div>
      <label className="block text-sm font-medium">Gebruikersnaam<input autoComplete="username" required value={username} onChange={e => setUsername(e.target.value)} className={inputClass} /></label>
      <label className="block text-sm font-medium">Wachtwoord<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} className={inputClass} /></label>
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      <button disabled={busy} className={buttonClass}><LogIn className="h-4 w-4" />{busy ? 'Bezig…' : 'Aanmelden'}</button>
    </form>
  </AuthFrame>;
};

export const ChangePasswordScreen: React.FC<{
  onChanged: (session: AuthSession) => void;
  onLogout: () => void;
}> = ({ onChanged, onLogout }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    if (next !== confirm) { setError('De nieuwe wachtwoorden komen niet overeen.'); return; }
    setBusy(true);
    try { onChanged(await api.changePassword(current, next)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Wachtwoord wijzigen is mislukt.'); }
    finally { setBusy(false); }
  };
  return <AuthFrame>
    <form onSubmit={submit} className="space-y-5">
      <div><h1 className="text-2xl font-bold">Kies een nieuw wachtwoord</h1><p className="mt-1 text-sm text-slate-500">Dit is vereist voor de eerste aanmelding. Minstens 14 tekens.</p></div>
      <label className="block text-sm font-medium">Tijdelijk wachtwoord<input type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} className={inputClass} /></label>
      <label className="block text-sm font-medium">Nieuw wachtwoord<input type="password" autoComplete="new-password" minLength={14} maxLength={128} required value={next} onChange={e => setNext(e.target.value)} className={inputClass} /></label>
      <label className="block text-sm font-medium">Herhaal nieuw wachtwoord<input type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} className={inputClass} /></label>
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      <button disabled={busy} className={buttonClass}><LockKeyhole className="h-4 w-4" />{busy ? 'Bezig…' : 'Wachtwoord opslaan'}</button>
      <button type="button" onClick={onLogout} className="w-full text-sm text-slate-500 hover:text-slate-800">Afmelden</button>
    </form>
  </AuthFrame>;
};

const inputClass = 'mt-1.5 block w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2.5 outline-none focus:ring-2 focus:ring-[#36D9AE]';
const buttonClass = 'flex w-full items-center justify-center gap-2 rounded-lg bg-[#17283E] px-4 py-2.5 font-semibold text-[#36D9AE] disabled:opacity-60';
const AuthFrame: React.FC<React.PropsWithChildren> = ({ children }) => <main className="min-h-screen flex items-center justify-center bg-[#F0F5F9] dark:bg-[#0B1220] px-4 text-[#0B1220] dark:text-[#F0F5F9]">
  <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-8 shadow-xl">
    <div className="mb-8"><OptiGridLogo /></div>{children}
  </div>
</main>;
