import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { WeeklyCheckinRecord } from '../types/review';

interface WeeklyCheckinModalProps {
  isOpen: boolean;
  onClose: () => void;
  year: number;
  onSaved: (streakWeeks: number) => void;
}

export const WeeklyCheckinModal: React.FC<WeeklyCheckinModalProps> = ({
  isOpen,
  onClose,
  year,
  onSaved,
}) => {
  const [checkins, setCheckins] = useState<WeeklyCheckinRecord[]>([]);
  const [streakWeeks, setStreakWeeks] = useState(0);
  const [currentWeek, setCurrentWeek] = useState(1);
  const [energyScore, setEnergyScore] = useState(4);
  const [winsNote, setWinsNote] = useState('');
  const [focusNote, setFocusNote] = useState('');
  const [blockerNote, setBlockerNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isOpen) return;
    try {
      const res = await authFetch(`/api/checkins?year=${year}`);
      if (res.ok) {
        const data = (await res.json()) as {
          checkins: WeeklyCheckinRecord[];
          streakWeeks: number;
          currentWeek: number;
        };
        setCheckins(data.checkins || []);
        setStreakWeeks(data.streakWeeks || 0);
        setCurrentWeek(data.currentWeek || 1);
      }
    } catch {
      // handled gracefully
    }
  }, [isOpen, year]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/checkins', {
        method: 'POST',
        body: JSON.stringify({
          year,
          weekNumber: currentWeek,
          energyScore,
          winsNote,
          focusNote,
          blockerNote,
        }),
      });
      const data = (await res.json()) as { streakWeeks?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save check-in.');
      const nextStreak = data.streakWeeks ?? streakWeeks + 1;
      setStreakWeeks(nextStreak);
      setNotice('Check-in logged and indexed into your RAG memory!');
      setWinsNote('');
      setFocusNote('');
      setBlockerNote('');
      onSaved(nextStreak);
      load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-checkin-title"
      className="fixed inset-0 z-50 bg-[#0A0A0A]/45 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[560px] max-h-[90vh] overflow-y-auto bg-white border border-[#E6E8E0] rounded-3xl p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#4E5248]">
              <Flame className="w-3.5 h-3.5 text-[#4D7C0F]" aria-hidden="true" />
              Week {currentWeek} · {streakWeeks}w streak
            </div>
            <h2
              id="weekly-checkin-title"
              className="text-[22px] font-bold tracking-tight text-[#0A0A0A]"
            >
              Weekly Check-in
            </h2>
            <p className="text-[13px] text-[#4E5248]">
              Two minutes to capture energy, wins, and blockers — embedded directly into your diary.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close weekly check-in"
            className="p-2 rounded-full border border-[#E6E8E0] text-[#4E5248] hover:text-[#0A0A0A] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="checkin-energy-range"
              className="text-[12.5px] font-semibold text-[#0A0A0A] flex justify-between"
            >
              <span>Energy &amp; focus this week</span>
              <span className="font-mono tabular-nums">{energyScore} / 5</span>
            </label>
            <input
              id="checkin-energy-range"
              type="range"
              min={1}
              max={5}
              value={energyScore}
              onChange={(e) => setEnergyScore(Number(e.target.value))}
              className="w-full accent-[#0A0A0A]"
            />
          </div>

          <div>
            <label htmlFor="checkin-wins" className="block text-[12px] font-semibold text-[#0A0A0A] mb-1">
              Key wins
            </label>
            <textarea
              id="checkin-wins"
              rows={2}
              value={winsNote}
              onChange={(e) => setWinsNote(e.target.value)}
              placeholder="What moved forward or felt meaningful?"
              className="w-full px-3.5 py-2 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px]"
            />
          </div>

          <div>
            <label htmlFor="checkin-blocker" className="block text-[12px] font-semibold text-[#0A0A0A] mb-1">
              Blocker or energy drain
            </label>
            <textarea
              id="checkin-blocker"
              rows={2}
              value={blockerNote}
              onChange={(e) => setBlockerNote(e.target.value)}
              placeholder="What drained you or slowed execution?"
              className="w-full px-3.5 py-2 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px]"
            />
          </div>

          <div>
            <label htmlFor="checkin-focus" className="block text-[12px] font-semibold text-[#0A0A0A] mb-1">
              Next week&apos;s top focus
            </label>
            <input
              id="checkin-focus"
              type="text"
              value={focusNote}
              onChange={(e) => setFocusNote(e.target.value)}
              placeholder="One honest bet for next week"
              className="w-full px-3.5 py-2 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px]"
            />
          </div>

          {notice && (
            <div className="flex items-center gap-2 rounded-xl lime-nav-active border border-[#85C21F] px-3.5 py-2.5 text-[12.5px] font-semibold text-[#0A0A0A]">
              <CheckCircle2 className="w-4 h-4 text-[#4D7C0F]" /> {notice}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6E8E0]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-[#E6E8E0] text-[12.5px] font-semibold text-[#5C6056] cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full lime-gradient text-[#0A0A0A] text-[13px] font-bold disabled:opacity-60 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Log Week {currentWeek}
            </button>
          </div>
        </form>

        {checkins.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-[#E6E8E0]">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#5C6056]">
              Recent Check-ins
            </p>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {checkins.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl bg-[#F7F8F4] border border-[#E6E8E0] px-3 py-2 text-[12px]"
                >
                  <div className="flex justify-between font-semibold text-[#0A0A0A]">
                    <span>Week {c.weekNumber} · {c.checkinDate}</span>
                    <span className="font-mono tabular-nums">{c.energyScore}/5</span>
                  </div>
                  {c.winsNote && <p className="text-[#5C6056] truncate mt-0.5">{c.winsNote}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
