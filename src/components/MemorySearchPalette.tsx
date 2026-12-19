import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2, Search, Sparkles, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { MemorySearchHit } from '../types/review';

interface MemorySearchPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  year: number;
  onAskQuestion: (query: string) => void;
}

export const MemorySearchPalette: React.FC<MemorySearchPaletteProps> = ({
  isOpen,
  onClose,
  year,
  onAskQuestion,
}) => {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<MemorySearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setSearched(true);
    try {
      const res = await authFetch('/api/rag/search', {
        method: 'POST',
        body: JSON.stringify({ query: query.trim(), year, limit: 8 }),
      });
      if (res.ok) {
        const data = (await res.json()) as { hits?: MemorySearchHit[] };
        setHits(data.hits || []);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A0A0A]/45 backdrop-blur-xs flex items-start justify-center pt-[12vh] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] bg-white border border-[#E6E8E0] rounded-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSearch} className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E6E8E0]">
          <Search className="w-4 h-4 text-[#5C6056] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes, scribbles, voice transcripts, calls, receipts..."
            className="flex-1 bg-transparent text-[14px] text-[#0A0A0A] placeholder:text-[#7E8377] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-3 py-1 rounded-full lime-gradient text-[#0A0A0A] text-[12px] font-bold disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#5C6056] hover:text-[#0A0A0A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </form>

        <div className="max-h-[55vh] overflow-y-auto p-3 space-y-2">
          {!searched && (
            <div className="p-5 text-center space-y-2">
              <p className="text-[13px] font-semibold text-[#0A0A0A]">
                Semantic pgvector search across all your memories
              </p>
              <p className="text-[12px] text-[#5C6056]">
                Try &ldquo;sleep and burnout&rdquo;, &ldquo;studio lease&rdquo;, or &ldquo;biggest client win&rdquo;.
              </p>
            </div>
          )}

          {searched && !loading && hits.length === 0 && (
            <div className="p-5 text-center space-y-2">
              <p className="text-[13px] text-[#5C6056]">
                No indexed vector matches yet for &ldquo;{query}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAskQuestion(query);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0A0A0A] text-white text-[12px] font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Ask Gemini anyway
              </button>
            </div>
          )}

          {hits.map((h) => (
            <div
              key={h.id}
              className="rounded-2xl bg-[#F7F8F4] border border-[#E6E8E0] p-3.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#5C6056]">
                <span className="truncate font-semibold text-[#0A0A0A]">
                  {h.sourceLabel} · {h.sourceType.replace('_', ' ')}
                </span>
                <span className="shrink-0 tabular-nums">
                  {h.eventDate} · {Math.round(h.similarity * 100)}% match
                </span>
              </div>
              <p className="text-[12.5px] text-[#353831] leading-relaxed line-clamp-3">
                {h.content}
              </p>
            </div>
          ))}
        </div>

        {query.trim() && (
          <div className="border-t border-[#E6E8E0] px-4 py-2.5 flex items-center justify-between bg-[#FAFBF8]">
            <span className="text-[11px] font-mono text-[#5C6056]">
              Private entries stay strictly scoped to your account
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onAskQuestion(query.trim());
              }}
              className="inline-flex items-center gap-1 text-[12px] font-bold text-[#0A0A0A] hover:underline cursor-pointer"
            >
              Ask AI with this query <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
