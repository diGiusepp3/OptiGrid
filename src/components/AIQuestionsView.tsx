import { Archive, CheckCircle2, HelpCircle, Image as ImageIcon } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatDateTimeBE } from '../lib/format';
import type { AIQuestion, JobPhoto } from '../types';

interface AIQuestionsViewProps {
  companyId: string;
  onRefresh: () => Promise<void>;
  onOpenJobDossier: (jobId: string) => void;
  onPlanJobAfterAnswer: (jobId: string) => Promise<void>;
}

export const AIQuestionsView: React.FC<AIQuestionsViewProps> = ({
  companyId,
  onRefresh,
  onOpenJobDossier,
  onPlanJobAfterAnswer,
}) => {
  const [questions, setQuestions] = useState<(AIQuestion & { job_reference?: string; job_customer?: string })[]>([]);
  const [photosByJob, setPhotosByJob] = useState<Record<string, JobPhoto[]>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [scopes, setScopes] = useState<Record<string, 'opdracht' | 'toestelmodel' | 'installatietype' | 'bedrijf'>>({});
  const [filter, setFilter] = useState<'open' | 'beantwoord' | 'alle'>('open');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const load = async () => {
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
      })
    );
    setPhotosByJob(photoMap);
  };

  useEffect(() => {
    load();
  }, [companyId, filter]);

  const handleConfirm = async (q: AIQuestion) => {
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1220] dark:text-[#F0F5F9]">AI Vragen</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Wanneer OptiGrid essentiële informatie mist, stelt het systeem hier gerichte vragen. Gevalideerde antwoorden worden opgeslagen als herbruikbare kennis.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#111C30] border border-slate-200 dark:border-slate-800">
          {([
            ['open', 'Openstaand'],
            ['beantwoord', 'Beantwoord'],
            ['alle', 'Alles'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                filter === id ? 'bg-white dark:bg-[#17283E] text-[#0B1220] dark:text-[#36D9AE]' : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {questions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-12 text-center space-y-2">
          <HelpCircle className="w-6 h-6 text-[#36D9AE] mx-auto" />
          <div className="text-sm font-semibold text-[#0B1220] dark:text-[#F0F5F9]">
            Geen {filter === 'open' ? 'openstaande' : ''} AI-vragen
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Zodra Codex CLI, een lokaal model of de planner ontbrekende gegevens detecteert (zoals installatieduur, leidinglengte of hoogtewerk), verschijnen de vragen automatisch hier.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q) => {
            const jobPhotos = q.job_id ? photosByJob[q.job_id] || [] : [];
            return (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C30] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      {q.job_id && (
                        <button
                          type="button"
                          onClick={() => onOpenJobDossier(q.job_id!)}
                          className="font-mono font-semibold text-[#17283E] dark:text-[#36D9AE] hover:underline"
                        >
                          {q.job_reference || 'Opdracht'} · {q.job_customer || ''}
                        </button>
                      )}
                      <span>·</span>
                      <span>{formatDateTimeBE(q.created_at)}</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-[#0B1220] dark:text-[#F0F5F9]">{q.question}</h3>
                    {q.reason && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>Waarom nodig:</strong> {q.reason}
                      </p>
                    )}
                  </div>

                  <span
                    className={`text-xs font-semibold ${
                      q.status === 'open' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-[#36D9AE]'
                    }`}
                  >
                    {q.status === 'open' ? 'Antwoord vereist' : 'Beantwoord & opgeslagen'}
                  </span>
                </div>

                {/* Associated Photos */}
                {jobPhotos.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                    {jobPhotos.map((p) => (
                      <img
                        key={p.id}
                        src={p.data_url}
                        alt={p.filename}
                        referrerPolicy="no-referrer"
                        className="w-20 h-16 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ))}
                  </div>
                )}

                {q.status === 'open' ? (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {q.suggested_answer && (
                      <div className="text-xs text-slate-500">
                        Suggestie van AI: <strong className="text-slate-700 dark:text-slate-200">{q.suggested_answer}</strong>
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={answers[q.id] || ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Typ het gevalideerde antwoord..."
                        className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2 text-xs"
                      />
                      <select
                        value={scopes[q.id] || 'opdracht'}
                        onChange={(e) => setScopes((prev) => ({ ...prev, [q.id]: e.target.value as any }))}
                        aria-label="Toepassingsbereik"
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2 text-xs"
                      >
                        <option value="opdracht">Alleen deze opdracht</option>
                        <option value="toestelmodel">Dit toestelmodel</option>
                        <option value="installatietype">Dit installatietype</option>
                        <option value="bedrijf">Algemene bedrijfsregel</option>
                      </select>
                      <button
                        type="button"
                        disabled={submittingId === q.id}
                        onClick={() => handleConfirm(q)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#36D9AE] hover:bg-[#2cc49b] text-[#0B1220] text-xs font-bold whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{submittingId === q.id ? 'Opslaan...' : 'Bevestig & leer'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.archiveAIQuestion(q.id);
                          await load();
                          await onRefresh();
                        }}
                        title="Archiveren"
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-600"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <strong>Gevalideerd antwoord:</strong> {q.answer}{' '}
                      <span className="text-slate-400">(Bereik: {q.scope})</span>
                    </div>
                    {q.job_id && (
                      <button
                        type="button"
                        onClick={() => onPlanJobAfterAnswer(q.job_id!)}
                        className="px-3 py-1.5 rounded-lg bg-[#17283E] text-[#36D9AE] font-semibold"
                      >
                        Opdracht nu plannen
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
