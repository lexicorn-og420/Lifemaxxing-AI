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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div
        role="dialog"
        aria-label="Ask Anything over your year"
        className="flex h-full w-full max-w-lg flex-col border-l border-white/[0.12] bg-[#111114] text-[#ECEAE4]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="h-4 w-4 text-[#E59A46]" />
            <h2 className="font-serif text-lg text-[#F5F3EE]">Ask anything about your year</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask Anything"
            className="p-1.5 rounded border border-white/[0.1] text-[#A5A29B] hover:text-[#F5F3EE] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Message History */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {messages.length === 0 && (
            <div className="space-y-4">
              <p className="text-sm text-[#A5A29B] leading-relaxed">
                Ask a direct question. Every answer cites specific timeline nodes — click any citation to jump the timeline straight to that event.
              </p>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-[#8E8B84]">
                  Suggested questions
                </p>
                {starterPrompts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onAsk(q)}
                    className="w-full text-left rounded-md border border-white/[0.1] bg-[#16161B] px-3.5 py-2.5 text-xs text-[#ECEAE4] hover:border-[#E59A46]/60 transition-colors cursor-pointer"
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
                  ? 'ml-8 rounded-lg border border-[#E59A46]/30 bg-[#1B1813] p-4'
                  : 'rounded-lg border border-white/[0.09] bg-[#151519] p-4 space-y-3'
              }
            >
              {msg.role === 'user' ? (
                <p className="text-sm text-[#F5F3EE]">{msg.text}</p>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#8E8B84]">
                    <span>Annals Analyst</span>
                    {msg.confidence && (
                      <span
                        className={
                          msg.confidence === 'strong'
                            ? 'text-[#4ADE80]'
                            : msg.confidence === 'weak'
                            ? 'text-[#E59A46]'
                            : 'text-[#A5A29B]'
                        }
                      >
                        {msg.confidence} evidence
                      </span>
                    )}
                  </div>

                  <p className="text-sm leading-relaxed text-[#ECEAE4] whitespace-pre-line">
                    {msg.text}
                  </p>

                  {msg.evidenceGapWarning && (
                    <p className="rounded border border-[#E59A46]/30 bg-[#E59A46]/[0.06] px-3 py-2 text-xs text-[#E59A46]">
                      Gap note: {msg.evidenceGapWarning}
                    </p>
                  )}

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="pt-2 border-t border-white/[0.07] space-y-1.5">
                      <p className="text-[11px] uppercase tracking-wider text-[#8E8B84]">
                        Cited timeline nodes
                      </p>
                      {msg.citations.map((c, idx) => (
                        <button
                          key={`${c.nodeId}-${idx}`}
                          type="button"
                          onClick={() => onJumpToCitation(c.nodeId)}
                          className="w-full text-left rounded border border-white/[0.08] bg-[#0E0E11] px-3 py-2 hover:border-[#E59A46]/60 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#E59A46]">
                            <span>{c.date}</span>
                            <span className="inline-flex items-center gap-1">
                              Jump to node <ArrowRight className="h-3 w-3" />
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[#F5F3EE] mt-0.5">
                            {c.nodeTitle}
                          </p>
                          <p className="text-[11px] text-[#8E8B84] mt-0.5">{c.relevance}</p>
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
                          className="text-left rounded border border-white/[0.1] px-2.5 py-1 text-[11px] text-[#A5A29B] hover:text-[#E59A46] hover:border-[#E59A46]/50 cursor-pointer"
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
            <div className="flex items-center gap-2 text-xs text-[#A5A29B]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E59A46]" />
              Cross-checking timeline nodes...
            </div>
          )}

          {error && (
            <p className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {error}
            </p>
          )}
        </div>

        {/* Input Form */}
        <form onSubmit={handleSubmit} className="border-t border-white/[0.08] p-4 bg-[#0E0E11]">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about a month, decision, or pattern..."
              className="flex-1 rounded-md border border-white/[0.12] bg-[#16161B] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#66635E] focus:border-[#E59A46] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              aria-label="Send question"
              className="rounded-md bg-[#E59A46] p-2.5 text-[#0C0C0E] hover:bg-[#EEAC5E] disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
