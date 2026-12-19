import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2, Sparkles, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { AskMessage, YearReviewAnalysis } from '../types/review';

interface AskAnythingViewProps {
  year: number;
  analysis: YearReviewAnalysis | null;
  messages: AskMessage[];
  pendingQuestion?: string | null;
  onConsumePendingQuestion?: () => void;
  onAddMessages: (msgs: AskMessage[]) => void;
  onClearMessages: () => void;
}

type PersonaId = 'life_analyst' | 'financial_coach' | 'career_strategist' | 'honest_critic';
type ChatModelId =
  | 'gemini-4-carbon'
  | 'gemini-4-neon'
  | 'gemini-helium'
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-hydrogen';

const PERSONAS: Array<{ id: PersonaId; label: string; hint: string }> = [
  { id: 'life_analyst', label: 'Life Analyst', hint: 'Balanced diary synthesis' },
  { id: 'financial_coach', label: 'Finance Analyst', hint: 'Runway & spending habits' },
  { id: 'career_strategist', label: 'Career Strategist', hint: 'Leverage & commitments' },
  { id: 'honest_critic', label: 'Honest Critic', hint: 'Blind spots & gaps' },
];

const CHAT_MODELS: Array<{ id: ChatModelId; label: string }> = [
  { id: 'gemini-helium', label: 'Gemini Helium (General)' },
  { id: 'gemini-3.5-flash-lite', label: 'Flash Lite (Fast)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Complex)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Deep Reasoning)' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Synthesis)' },
];

const SUGGESTIONS = [
  'Why did my energy dip this year?',
  'Am I saving consistently enough?',
  'What should I focus on next quarter?',
  'Where did my public posts clash with reality?',
];

export const AskAnythingView: React.FC<AskAnythingViewProps> = ({
  year,
  analysis,
  messages,
  pendingQuestion,
  onConsumePendingQuestion,
  onAddMessages,
  onClearMessages,
}) => {
  const [input, setInput] = useState('');
  const [persona, setPersona] = useState<PersonaId>('life_analyst');
  const [model, setModel] = useState<ChatModelId>('gemini-helium');
  const [asking, setAsking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, asking]);

  const sendQuestion = async (raw: string) => {
    const q = raw.trim();
    if (!q || asking) return;
    setAsking(true);
    setError(null);
    setInput('');

    const userMsg: AskMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
      timestamp: new Date().toISOString(),
    };
    onAddMessages([userMsg]);

    try {
      const res = await authFetch('/api/ask', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'individual',
          year,
          question: q,
          model,
          persona,
          timelineContext: analysis
            ? {
                headline: analysis.summary.headline,
                nodes: analysis.nodes.slice(0, 40).map((n) => ({
                  id: n.id,
                  date: n.date,
                  lane: n.lane,
                  title: n.title,
                  quote: n.exactQuote,
                })),
                insights: analysis.insights.slice(0, 12).map((i) => ({
                  id: i.id,
                  title: i.title,
                  claim: i.claim,
                })),
              }
            : {},
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = (await res.json()) as {
        answer?: string;
        confidence?: 'strong' | 'weak' | 'guess';
        evidenceGapWarning?: string;
        citations?: AskMessage['citations'];
        followUpQuestions?: string[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not answer your question.');

      onAddMessages([
        {
          id: `a-${Date.now() + 1}`,
          role: 'analyst',
          text: data.answer || 'No grounded answer could be generated.',
          confidence: data.confidence,
          evidenceGapWarning: data.evidenceGapWarning,
          citations: data.citations || [],
          followUpQuestions: data.followUpQuestions || [],
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Question failed.');
    } finally {
      setAsking(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    setError(null);
    try {
      await authFetch(`/api/ask/history?mode=individual&year=${year}`, {
        method: 'DELETE',
      });
    } catch {
      // still clear local UI state
    } finally {
      onClearMessages();
      setClearing(false);
    }
  };

  useEffect(() => {
    if (pendingQuestion && pendingQuestion.trim()) {
      sendQuestion(pendingQuestion);
      onConsumePendingQuestion?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuestion]);

  return (
    <div className="max-w-[840px] mx-auto flex flex-col min-h-[calc(100vh-140px)] gap-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#0A0A0A]">
            Ask anything about your life.
          </h1>
          <p className="text-[13.5px] text-[#4E5248]">
            Multi-turn analyst grounded in your pgvector memory — notes, voice transcripts, documents, receipts, Google Suite, and timeline events.
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            disabled={clearing}
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#E6E8E0] bg-white text-[12px] font-semibold text-[#4E5248] hover:text-[#0A0A0A] cursor-pointer shrink-0 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> New chat
          </button>
        )}
      </div>

      {/* Role & Model Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E8E0] bg-white p-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Analyst role">
          {PERSONAS.map((p) => {
            const active = persona === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                title={p.hint}
                onClick={() => setPersona(p.id)}
                className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0A0A0A] text-[#C8F169]'
                    : 'bg-[#F7F8F4] text-[#4E5248] hover:text-[#0A0A0A]'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="chat-model-select" className="text-[11px] font-semibold text-[#4E5248]">
            Model
          </label>
          <select
            id="chat-model-select"
            value={model}
            onChange={(e) => setModel(e.target.value as ChatModelId)}
            className="rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] px-2.5 py-1.5 text-[12px] font-semibold text-[#0A0A0A] focus:outline-none focus:ring-2 focus:ring-[#85C21F]"
          >
            {CHAT_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => sendQuestion(s)}
              className="px-3.5 py-2 rounded-full bg-white border border-[#E6E8E0] hover:border-[#0A0A0A] text-[12.5px] font-semibold text-[#0A0A0A] cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div
        role="log"
        aria-live="polite"
        aria-label="Conversation history"
        className="flex-1 space-y-4 overflow-y-auto"
      >
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[#0A0A0A] text-white px-4 py-3 text-[13.5px]">
                {m.text}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex justify-start">
              <div className="max-w-[92%] bg-white border border-[#E6E8E0] rounded-2xl rounded-tl-sm p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#4E5248]">
                  <span className="w-5 h-5 rounded-full lime-gradient flex items-center justify-center">
                    <Sparkles className="w-3 h-3 text-[#0A0A0A]" aria-hidden="true" />
                  </span>
                  <span>Lifemaxxing Analyst</span>
                  {m.confidence && (
                    <span className="px-2 py-0.5 rounded-full bg-[#ECFCCB] text-[#365314] font-semibold">
                      {m.confidence} confidence
                    </span>
                  )}
                </div>

                <p className="text-[14px] text-[#0A0A0A] leading-relaxed whitespace-pre-line">
                  {m.text}
                </p>

                {m.evidenceGapWarning && (
                  <p className="text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    {m.evidenceGapWarning}
                  </p>
                )}

                {m.citations && m.citations.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-[#E6E8E0]">
                    <p className="text-[10.5px] font-mono uppercase tracking-wider text-[#4E5248]">
                      Evidence Cited
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {m.citations.slice(0, 6).map((c, idx) => (
                        <div
                          key={`${c.nodeId}-${idx}`}
                          className="rounded-xl bg-[#F7F8F4] border border-[#E6E8E0] px-3 py-2 text-[11.5px]"
                        >
                          <p className="font-semibold text-[#0A0A0A] truncate">{c.nodeTitle}</p>
                          <p className="text-[#4E5248] font-mono text-[10.5px]">
                            {c.date} · {c.relevance}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {m.followUpQuestions && m.followUpQuestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {m.followUpQuestions.slice(0, 3).map((fq) => (
                      <button
                        key={fq}
                        type="button"
                        onClick={() => sendQuestion(fq)}
                        className="px-3 py-1 rounded-full bg-[#F1F3ED] hover:bg-[#E5F4BF] text-[11.5px] font-semibold text-[#0A0A0A] cursor-pointer"
                      >
                        {fq}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {asking && (
          <div className="flex items-center gap-2 text-[13px] text-[#4E5248] px-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#4D7C0F]" aria-hidden="true" />
            Searching RAG memory &amp; drafting cited answer...
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-[12.5px] text-red-800"
          >
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="sticky bottom-20 lg:bottom-4 bg-white border border-[#E6E8E0] rounded-full px-4 py-2.5 flex items-center gap-3 shadow-sm focus-within:ring-2 focus-within:ring-[#85C21F]"
      >
        <input
          type="text"
          aria-label="Ask a question about your life and indexed memories"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about Money, Work, Public, Life, or Self..."
          className="flex-1 bg-transparent text-[14px] text-[#0A0A0A] focus:outline-none"
        />
        <button
          type="submit"
          disabled={asking || !input.trim()}
          aria-label="Send question"
          className="w-9 h-9 rounded-full bg-[#0A0A0A] text-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
};
