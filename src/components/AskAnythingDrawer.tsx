import { FormEvent, useState } from 'react';
import { ArrowRight, Loader2, MessageSquare, Send, X } from 'lucide-react';
import { AskMessage, ReviewMode } from '../types/review';

interface AskAnythingDrawerProps {
  isOpen: boolean;
  mode: ReviewMode;
  messages: AskMessage[];
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
  onAsk: (question: string) => void;
  onJumpToCitation: (nodeId: string) => void;
}

export default function AskAnythingDrawer({
  isOpen,
  mode,
  messages,
  isLoading,
  error,
  onClose,
  onAsk,
  onJumpToCitation,
}: AskAnythingDrawerProps) {
  const [input, setInput] = useState('');

  if (!isOpen) return null;

  const starterPrompts =
    mode === 'individual'
      ? [
          'Which months drained me most, and why?',
          'Where did my public narrative diverge from private reality?',
          'What financial commitment caused the biggest ripple effect?',
        ]
      : [
          'What caused the Q3 delivery slowdown and churn?',
          'Which decision created the biggest downstream cost?',
          'Where are our blind spots based on missing sources?',
        ];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    onAsk(input.trim());
    setInput('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#111113]/35 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-label="Ask Anything over your year"
        className="flex h-full w-full max-w-lg flex-col border-l border-[#E5E3DC] bg-[#FAF9F6] text-[#111113] shadow-2xl"
      >
        <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-[#E5E3DC]">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="h-4 w-4 text-[#5B6BE1]" />
            <h2 className="text-[17px] font-bold text-[#111113]">Ask anything about your year</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask Anything"
            className="p-1.5 rounded-lg border border-[#E5E3DC] text-[#57554E] hover:text-[#111113] hover:bg-[#F3F1EB] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {messages.length === 0 && (
            <div className="space-y-4">
              <p className="text-sm text-[#57554E] leading-relaxed">
                Ask a direct question. Every answer cites specific timeline nodes — click any citation to jump the timeline straight to that event.
              </p>
              <div className="space-y-2">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
                  Suggested questions
                </p>
                {starterPrompts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onAsk(q)}
                    className="w-full text-left rounded-xl border border-[#E5E3DC] bg-white px-4 py-3 text-xs font-medium text-[#111113] hover:border-[#111113] transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={
                msg.role === 'user'
                  ? 'ml-8 rounded-2xl bg-[#111113] text-white p-4'
                  : 'rounded-2xl border border-[#E5E3DC] bg-white p-4 space-y-3'
              }
            >
              {msg.role === 'user' ? (
                <p className="text-sm">{msg.text}</p>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#57554E]">
                    <span className="font-semibold text-[#5B6BE1]">Lifemaxxing AI</span>
                    {msg.confidence && (
                      <span
                        className={
                          msg.confidence === 'strong'
                            ? 'text-[#217045]'
                            : msg.confidence === 'weak'
                            ? 'text-[#B45309]'
                            : 'text-[#57554E]'
                        }
                      >
                        {msg.confidence} evidence
                      </span>
                    )}
                  </div>

                  <p className="text-sm leading-relaxed text-[#111113] whitespace-pre-line">
                    {msg.text}
                  </p>

                  {msg.evidenceGapWarning && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Gap note: {msg.evidenceGapWarning}
                    </p>
                  )}

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="pt-2 border-t border-[#E5E3DC] space-y-1.5">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
                        Cited timeline nodes
                      </p>
                      {msg.citations.map((c, idx) => (
                        <button
                          key={`${c.nodeId}-${idx}`}
                          type="button"
                          onClick={() => onJumpToCitation(c.nodeId)}
                          className="w-full text-left rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] px-3 py-2 hover:border-[#111113] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#5B6BE1]">
                            <span>{c.date}</span>
                            <span className="inline-flex items-center gap-1">
                              Jump to node <ArrowRight className="h-3 w-3" />
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-[#111113] mt-0.5">{c.nodeTitle}</p>
                          <p className="text-[11px] text-[#57554E] mt-0.5">{c.relevance}</p>
                        </button>
                      ))}
                    </div>
                  )}

                  {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {msg.followUpQuestions.map((fq) => (
                        <button
                          key={fq}
                          type="button"
                          onClick={() => onAsk(fq)}
                          className="text-left rounded-lg border border-[#E5E3DC] bg-[#FAF9F6] px-2.5 py-1 text-[11px] text-[#57554E] hover:text-[#111113] hover:border-[#111113] cursor-pointer"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-[#57554E]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#5B6BE1]" />
              Cross-checking timeline nodes...
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="border-t border-[#E5E3DC] p-4 bg-white">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about a month, decision, or pattern..."
              className="flex-1 rounded-xl border border-[#E5E3DC] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#111113] placeholder:text-[#57554E] focus:border-[#111113] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              aria-label="Send question"
              className="rounded-xl bg-[#111113] p-2.5 text-white hover:bg-[#27272A] disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
