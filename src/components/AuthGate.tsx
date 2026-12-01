import React, { useState } from 'react';
import { LockKeyhole, LogIn, ShieldCheck } from 'lucide-react';
import { api, type AuthSession } from '../lib/api';
import { OptiGridLogo } from './OptiGridLogo';

export const LoginScreen: React.FC<{ onLogin: (session: AuthSession) => void }> = ({ onLogin }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      onLogin(await api.login(username, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aanmelden is mislukt.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <form onSubmit={submit} className="space-y-5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0EA57A] dark:text-[#54E1B5] mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Beveiligde Werkruimte</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F3F5FF]">
            Aanmelden bij OptiGrid
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#A7B0C5]">
            Gebruik uw toegekende bedrijfsaccount.
          </p>
        </div>

        <label className="block text-xs font-semibold text-slate-700 dark:text-[#A7B0C5]">
          Gebruikersnaam
          <input
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="block text-xs font-semibold text-slate-700 dark:text-[#A7B0C5]">
          Wachtwoord
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </label>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-[#F46B6B]/30 bg-rose-50 dark:bg-[#F46B6B]/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-[#F46B6B]"
          >
            {error}
          </p>
        )}

        <button disabled={busy} className={buttonClass}>
          <LogIn className="h-4 w-4" />
          <span>{busy ? 'Bezig…' : 'Aanmelden'}</span>
        </button>
      </form>
    </AuthFrame>
  );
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
    event.preventDefault();
    setError('');
    if (next !== confirm) {
      setError('De nieuwe wachtwoorden komen niet overeen.');
      return;
    }
    setBusy(true);
    try {
      onChanged(await api.changePassword(current, next));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wachtwoord wijzigen is mislukt.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <form onSubmit={submit} className="space-y-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F3F5FF]">
            Kies een nieuw wachtwoord
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#A7B0C5]">
            Dit is vereist bij de eerste aanmelding. Minstens 14 tekens.
          </p>
        </div>

        <label className="block text-xs font-semibold text-slate-700 dark:text-[#A7B0C5]">
          Tijdelijk wachtwoord
          <input
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="block text-xs font-semibold text-slate-700 dark:text-[#A7B0C5]">
          Nieuw wachtwoord
          <input
            type="password"
            autoComplete="new-password"
            minLength={14}
            maxLength={128}
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="block text-xs font-semibold text-slate-700 dark:text-[#A7B0C5]">
          Herhaal nieuw wachtwoord
          <input
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={inputClass}
          />
        </label>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-[#F46B6B]/30 bg-rose-50 dark:bg-[#F46B6B]/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-[#F46B6B]"
          >
            {error}
          </p>
        )}

        <button disabled={busy} className={buttonClass}>
          <LockKeyhole className="h-4 w-4" />
          <span>{busy ? 'Bezig…' : 'Wachtwoord opslaan'}</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full text-xs text-slate-500 hover:text-slate-900 dark:text-[#A7B0C5] dark:hover:text-[#F3F5FF]"
        >
          Afmelden
        </button>
      </form>
    </AuthFrame>
  );
};

const inputClass =
  'mt-1.5 block w-full rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#151927] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F3F5FF] outline-none focus:ring-2 focus:ring-[#54E1B5]/50';
const buttonClass =
  'flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] px-4 py-2.5 text-sm font-bold text-[#080B14] shadow-sm hover:opacity-95 disabled:opacity-60';

const AuthFrame: React.FC<React.PropsWithChildren> = ({ children }) => (
  <main className="min-h-screen flex items-center justify-center bg-[#F4F6FB] dark:bg-[#080B14] px-4 text-slate-900 dark:text-[#F3F5FF] relative overflow-hidden">
    <div className="w-full max-w-md rounded-3xl og-hero-surface p-8 shadow-2xl relative z-10">
      <div className="mb-8">
        <OptiGridLogo />
      </div>
      {children}
    </div>
  </main>
);
