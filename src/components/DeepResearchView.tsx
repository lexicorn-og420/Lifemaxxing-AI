import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  Globe2,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';

interface DeepResearchViewProps {
  year: number;
  onSavedToMemory?: () => void;
}

interface ResearchState {
  interactionId: string;
  status: 'in_progress' | 'completed' | 'failed' | 'unknown';
  topic: string;
  thoughts: string[];
  reportMarkdown: string;
  searchQueries: string[];
  sources: Array<{ title: string; url: string }>;
  error?: string;
}

const STARTER_TOPICS = [
  'Best high-leverage skills to acquire for solo founders in 2027',
  'Practical emergency fund & inflation benchmarks in India for 2027',
  'Evidence-backed habits for sustained deep work and lower burnout',
  'How personal branding on LinkedIn affects consulting deal flow',
];

export const DeepResearchView: React.FC<DeepResearchViewProps> = ({
  year,
  onSavedToMemory,
}) => {
  const [topic, setTopic] = useState('');
  const [focusContext, setFocusContext] = useState('');
  const [lane, setLane] = useState<'Money' | 'Work' | 'Public' | 'Life' | 'Self'>('Work');
  const [starting, setStarting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedChunks, setSavedChunks] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<ResearchState | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopPolling();
  }, []);

  const pollStatus = async (interactionId: string) => {
    try {
      const res = await authFetch(`/api/research/${encodeURIComponent(interactionId)}`);
      const data = (await res.json()) as ResearchState & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Failed to poll research status.');
        stopPolling();
        return;
      }
      setJob(data);
      if (data.status === 'in_progress') {
        pollTimerRef.current = window.setTimeout(() => pollStatus(interactionId), 6000);
      } else {
        stopPolling();
        if (data.status === 'failed') {
          setError(data.error || 'Deep research task failed.');
        }
      }
    } catch {
      pollTimerRef.current = window.setTimeout(() => pollStatus(interactionId), 8000);
    }
  };

  const handleStart = async (rawTopic?: string) => {
    const query = (rawTopic ?? topic).trim();
    if (!query || starting) return;
    stopPolling();
    setTopic(query);
    setStarting(true);
    setError(null);
    setSavedChunks(null);
    setJob(null);

    try {
      const res = await authFetch('/api/research/start', {
        method: 'POST',
        body: JSON.stringify({
          topic: query,
          year,
          focusContext: focusContext.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        interactionId?: string;
        status?: string;
        topic?: string;
        error?: string;
      };
      if (!res.ok || !data.interactionId) {
        throw new Error(data.error || 'Could not start deep research.');
      }
      setJob({
        interactionId: data.interactionId,
        status: 'in_progress',
        topic: data.topic || query,
        thoughts: [],
        reportMarkdown: '',
        searchQueries: [],
        sources: [],
      });
      pollTimerRef.current = window.setTimeout(() => pollStatus(data.interactionId!), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch Deep Research.');
    } finally {
      setStarting(false);
    }
  };

  const handleSaveToMemory = async () => {
    if (!job || !job.reportMarkdown || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/research/save', {
        method: 'POST',
        body: JSON.stringify({
          year,
          topic: job.topic,
          reportMarkdown: job.reportMarkdown,
          lane,
        }),
      });
      const data = (await res.json()) as { indexed?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to save report to memory.');
      setSavedChunks(data.indexed ?? 1);
      onSavedToMemory?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save report.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[920px] mx-auto space-y-6">
      <section className="rounded-[24px] border border-[#E6E8E0] bg-white p-6 lg:p-7 space-y-5">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#C8F169] bg-[#ECFCCB] px-3 py-1 text-[11px] font-semibold text-[#365314]">
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
            Autonomous Web Research · Deep Research Agent
          </div>
          <h1 className="mt-3 text-[26px] font-extrabold tracking-tight text-[#0A0A0A]">
            Research decisions for {year + 1}.
          </h1>
          <p className="mt-1 text-sm text-[#4E5248]">
            Runs multi-step web research with live progress, reasoning updates, and cited URLs. Save finished reports straight into your RAG memory to sharpen your Next-Year Plan.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleStart();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="research-topic" className="block text-xs font-semibold text-[#0A0A0A] mb-1">
              What do you want to research deeply?
            </label>
            <input
              id="research-topic"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Best ways to turn consulting skills into recurring SaaS revenue in 2027"
              className="w-full rounded-2xl border border-[#E6E8E0] bg-[#F7F8F4] px-4 py-3 text-sm text-[#0A0A0A] focus:outline-none focus:ring-2 focus:ring-[#85C21F]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="research-context" className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                Optional constraints or goal context
              </label>
              <input
                id="research-context"
                type="text"
                value={focusContext}
                onChange={(e) => setFocusContext(e.target.value)}
                placeholder="e.g. India market, 10 hrs/week available, zero debt"
                className="w-full rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] px-3.5 py-2.5 text-sm text-[#0A0A0A] focus:outline-none focus:ring-2 focus:ring-[#85C21F]"
              />
            </div>
            <div>
              <label htmlFor="research-lane" className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                Life Area
              </label>
              <select
                id="research-lane"
                value={lane}
                onChange={(e) => setLane(e.target.value as typeof lane)}
                className="w-full rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] px-3 py-2.5 text-sm text-[#0A0A0A] focus:outline-none focus:ring-2 focus:ring-[#85C21F]"
              >
                {(['Money', 'Work', 'Public', 'Life', 'Self'] as const).map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={starting || !topic.trim() || job?.status === 'in_progress'}
              className="lime-gradient inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold text-[#0A0A0A] shadow-sm hover:brightness-95 disabled:opacity-55 cursor-pointer"
            >
              {starting || job?.status === 'in_progress' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4" aria-hidden="true" />
              )}
              {starting
                ? 'Launching agent...'
                : job?.status === 'in_progress'
                ? 'Research in progress...'
                : 'Run Deep Research'}
            </button>
          </div>
        </form>

        {!job && (
          <div className="space-y-2 border-t border-[#E6E8E0] pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4E5248]">
              Suggested topics for {year + 1} planning
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTER_TOPICS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleStart(s)}
                  className="rounded-full border border-[#E6E8E0] bg-[#F7F8F4] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer text-left"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {job && (
        <section
          aria-live="polite"
          className="rounded-[24px] border border-[#E6E8E0] bg-white p-6 lg:p-7 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6E8E0] pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#365314]">
                {job.status === 'in_progress' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4D7C0F]" aria-hidden="true" />
                    Researching live across web sources...
                  </>
                ) : job.status === 'completed' ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#4D7C0F]" aria-hidden="true" />
                    Research complete
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Status: {job.status}
                  </>
                )}
              </span>
              <h2 className="mt-1 text-lg font-bold text-[#0A0A0A]">{job.topic}</h2>
            </div>

            {job.status === 'completed' && job.reportMarkdown && (
              <button
                type="button"
                disabled={saving || savedChunks !== null}
                onClick={handleSaveToMemory}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-2 text-xs font-semibold text-[#C8F169] hover:bg-[#232521] disabled:opacity-60 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {savedChunks !== null
                  ? `Saved (${savedChunks} memory chunks)`
                  : 'Save to RAG memory'}
              </button>
            )}
          </div>

          {job.thoughts.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[#E6E8E0] bg-[#F7F8F4] p-4">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#4E5248]">
                Live Research Steps
              </p>
              <ul className="space-y-1.5 text-xs text-[#353831]">
                {job.thoughts.map((t, i) => (
                  <li key={i} className="leading-relaxed">
                    • {t}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {job.searchQueries.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {job.searchQueries.map((q) => (
                <span
                  key={q}
                  className="rounded-full border border-[#E6E8E0] bg-[#F7F8F4] px-2.5 py-1 text-[11px] text-[#4E5248]"
                >
                  {q}
                </span>
              ))}
            </div>
          )}

          {job.reportMarkdown && (
            <article className="prose prose-sm max-w-none whitespace-pre-wrap text-[14px] leading-relaxed text-[#0A0A0A]">
              {job.reportMarkdown}
            </article>
          )}

          {job.sources.length > 0 && (
            <div className="space-y-2 border-t border-[#E6E8E0] pt-4">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#4E5248]">
                Cited Sources ({job.sources.length})
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {job.sources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] px-3 py-2 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A]"
                  >
                    <span className="truncate">{src.title}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#4E5248]" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
