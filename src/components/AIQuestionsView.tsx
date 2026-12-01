import { Archive, CheckCircle2, HelpCircle, Image as ImageIcon, Play } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatDateTimeBE } from '../lib/format';
import type { AIQuestion, JobPhoto } from '../types';
import { BentoCard, EmptyState, HeroCard, StatusIndicator } from './ui/OptiGridUI';

interface AIQuestionsViewProps {
  companyId: string;
  onRefresh: () => Promise<void>;
  onOpenJobDossier: (jobId: string) => void;
  onPlanJobAfterAnswer: (jobId: string) => Promise<void>;
  previewQuestions?: (AIQuestion & { job_reference?: string; job_customer?: string })[] | null;
}

export const AIQuestionsView: React.FC<AIQuestionsViewProps> = ({
  companyId,
  onRefresh,
  onOpenJobDossier,
  onPlanJobAfterAnswer,
  previewQuestions = null,
}) => {
  const [questions, setQuestions] = useState<
    (AIQuestion & { job_reference?: string; job_customer?: string })[]
  >([]);
  const [photosByJob, setPhotosByJob] = useState<Record<string, JobPhoto[]>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [scopes, setScopes] = useState<
    Record<string, 'opdracht' | 'toestelmodel' | 'installatietype' | 'bedrijf'>
  >({});
  const [filter, setFilter] = useState<'open' | 'beantwoord' | 'alle'>('open');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const load = async () => {
    if (previewQuestions) {
      const filtered = previewQuestions.filter((q) => (filter === 'alle' ? true : q.status === filter));
      setQuestions(filtered);
      const ansInit: Record<string, string> = {};
      const scopeInit: Record<string, any> = {};
      for (const q of filtered) {
        ansInit[q.id] = q.answer || q.suggested_answer || '';
        scopeInit[q.id] = q.scope || 'opdracht';
      }
      setAnswers((prev) => ({ ...ansInit, ...prev }));
      setScopes((prev) => ({ ...scopeInit, ...prev }));
      return;
    }

    const list = await api.getAIQuestions(companyId, filter === 'alle' ? undefined : filter);
    setQuestions(list);
    const ansInit: Record<string, string> = {};
    const scopeInit: Record<string, any> = {};
    const jobIds = Array.from(new Set(list.map((q) => q.job_id).filter(Boolean))) as string[];

    for (const q of list) {
      ansInit[q.id] = q.answer || q.suggested_answer || '';
      scopeInit[q.id] = q.scope || 'opdracht';
    }
    setAnswers((prev) => ({ ...ansInit, ...prev }));
    setScopes((prev) => ({ ...scopeInit, ...prev }));

    const photoMap: Record<string, JobPhoto[]> = {};
    await Promise.all(
      jobIds.slice(0, 12).map(async (jid) => {
        try {
          const det = await api.getJobDetails(jid);
          photoMap[jid] = det.photos || [];
        } catch {
          photoMap[jid] = [];
        }
      }),
    );
    setPhotosByJob(photoMap);
  };

  useEffect(() => {
    void load();
  }, [companyId, filter, previewQuestions]);

  const handleConfirm = async (q: AIQuestion) => {
    if (previewQuestions) return;
    const val = (answers[q.id] || '').trim();
    if (!val) return;
    setSubmittingId(q.id);
    try {
      await api.answerAIQuestion(q.id, {
        answer: val,
        scope: scopes[q.id] || 'opdracht',
      });
      await load();
      await onRefresh();
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <HeroCard>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-[#F5B942]">
              <HelpCircle className="w-4 h-4" />
              <span>Expert Inbox · Human-in-the-Loop</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F3F5FF]">
              AI Vragen & Kennisvalidatie
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#A7B0C5]">
              Wanneer OptiGrid essentiële gegevens mist, stelt het systeem hier gerichte vragen. Gevalideerde antwoorden worden opgeslagen als herbruikbare kennis.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#151927] border border-slate-200 dark:border-white/10">
            {([
              ['open', 'Openstaand'],
              ['beantwoord', 'Beantwoord'],
              ['alle', 'Alles'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  filter === id
                    ? 'bg-white dark:bg-[#1C2132] text-[#0EA57A] dark:text-[#54E1B5]'
                    : 'text-slate-500 dark:text-[#A7B0C5]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </HeroCard>

      {questions.length === 0 ? (
        <EmptyState
          title={`Geen ${filter === 'open' ? 'openstaande' : ''} AI-vragen`}
          description="Zodra Codex CLI, OpenAI, een lokaal model of de planner ontbrekende gegevens detecteert (zoals installatieduur, leidinglengte of hoogtewerk), verschijnen de vragen automatisch hier."
          icon={HelpCircle}
        />
      ) : (
        <div className="space-y-4">
          {questions.map((q) => {
            const jobPhotos = q.job_id ? photosByJob[q.job_id] || [] : [];
            return (
              <BentoCard key={q.id} className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#A7B0C5]">
                      {q.job_id && (
                        <button
                          type="button"
                          onClick={() => onOpenJobDossier(q.job_id!)}
                          className="font-mono font-semibold text-[#0EA57A] dark:text-[#54E1B5] hover:underline"
                        >
                          {q.job_reference || 'Opdracht'} · {q.job_customer || ''}
                        </button>
                      )}
                      <span>·</span>
                      <span>{formatDateTimeBE(q.created_at)}</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#F3F5FF]">
                      {q.question}
                    </h3>
                    {q.reason && (
                      <p className="text-xs text-slate-600 dark:text-[#A7B0C5]">
                        <strong>Waarom nodig:</strong> {q.reason}
                      </p>
                    )}
                  </div>

                  <StatusIndicator
                    compact
                    label={q.status === 'open' ? 'Antwoord vereist' : 'Beantwoord & opgeslagen'}
                    tone={q.status === 'open' ? 'amber' : 'mint'}
                  />
                </div>

                {jobPhotos.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                    {jobPhotos.map((p) => (
                      <img
                        key={p.id}
                        src={p.data_url}
                        alt={p.filename}
                        referrerPolicy="no-referrer"
                        className="w-20 h-16 object-cover rounded-xl border border-slate-200 dark:border-white/10 shrink-0"
                      />
                    ))}
                  </div>
                )}

                {q.status === 'open' ? (
                  <div className="space-y-3 pt-3 border-t border-slate-200/70 dark:border-white/8">
                    {q.suggested_answer && (
                      <div className="text-xs text-slate-500 dark:text-[#A7B0C5]">
                        Suggestie van AI:{' '}
                        <strong className="text-slate-800 dark:text-[#F3F5FF]">{q.suggested_answer}</strong>
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={answers[q.id] || ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Typ het gevalideerde antwoord..."
                        className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-xs text-slate-900 dark:text-[#F3F5FF]"
                      />
                      <select
                        value={scopes[q.id] || 'opdracht'}
                        onChange={(e) => setScopes((prev) => ({ ...prev, [q.id]: e.target.value as any }))}
                        aria-label="Toepassingsbereik"
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#151927] px-3 py-2 text-xs text-slate-900 dark:text-[#F3F5FF]"
                      >
                        <option value="opdracht">Alleen deze opdracht</option>
                        <option value="toestelmodel">Dit toestelmodel</option>
                        <option value="installatietype">Dit installatietype</option>
                        <option value="bedrijf">Algemene bedrijfsregel</option>
                      </select>
                      <button
                        type="button"
                        disabled={submittingId === q.id || Boolean(previewQuestions)}
                        onClick={() => handleConfirm(q)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#54E1B5] to-[#36C9F5] text-[#080B14] text-xs font-bold whitespace-nowrap disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{submittingId === q.id ? 'Opslaan...' : 'Bevestig & leer'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(previewQuestions)}
                        onClick={async () => {
                          await api.archiveAIQuestion(q.id);
                          await load();
                          await onRefresh();
                        }}
                        title="Archiveren"
                        className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-[#F3F5FF] disabled:opacity-50"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-slate-200/70 dark:border-white/8 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-700 dark:text-[#A7B0C5]">
                      <strong className="text-slate-900 dark:text-[#F3F5FF]">Gevalideerd antwoord:</strong>{' '}
                      {q.answer} <span className="text-slate-400">(Bereik: {q.scope})</span>
                    </div>
                    {q.job_id && (
                      <button
                        type="button"
                        onClick={() => onPlanJobAfterAnswer(q.job_id!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0EA57A] dark:bg-[#54E1B5] text-[#080B14] font-bold"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Opdracht nu plannen</span>
                      </button>
                    )}
                  </div>
                )}
              </BentoCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
