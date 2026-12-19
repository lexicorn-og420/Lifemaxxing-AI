import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { GoalItem, UserGoalProfile } from '../types/review';

interface GoalsProfileViewProps {
  year: number;
  onBuildPlan: () => void;
  onSaved?: () => void;
}

const LANES: Array<'Money' | 'Work' | 'Public' | 'Life' | 'Self'> = [
  'Money',
  'Work',
  'Public',
  'Life',
  'Self',
];

export const GoalsProfileView: React.FC<GoalsProfileViewProps> = ({
  year,
  onBuildPlan,
  onSaved,
}) => {
  const [profile, setProfile] = useState<UserGoalProfile>({
    year,
    wants: [],
    assets: [],
    acquisitions: [],
    constraintsText: '',
    planningHorizon: '12 months',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState({
    wants: { title: '', lane: 'Work' as GoalItem['lane'], detail: '' },
    assets: { title: '', lane: 'Money' as GoalItem['lane'], detail: '' },
    acquisitions: { title: '', lane: 'Self' as GoalItem['lane'], detail: '' },
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/goals?year=${year}`);
      if (res.ok) {
        const data = (await res.json()) as { profile: UserGoalProfile };
        setProfile(data.profile);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    load();
  }, [load]);

  const addItem = (bucket: 'wants' | 'assets' | 'acquisitions') => {
    const d = drafts[bucket];
    if (!d.title.trim()) return;
    const newItem: GoalItem = {
      id: `${bucket}-${Date.now()}`,
      title: d.title.trim(),
      lane: d.lane,
      detail: d.detail.trim(),
      priority: 'high',
    };
    setProfile((prev) => ({ ...prev, [bucket]: [...prev[bucket], newItem] }));
    setDrafts((prev) => ({ ...prev, [bucket]: { ...prev[bucket], title: '', detail: '' } }));
    setNotice(null);
  };

  const removeItem = (bucket: 'wants' | 'assets' | 'acquisitions', id: string) => {
    setProfile((prev) => ({ ...prev, [bucket]: prev[bucket].filter((i) => i.id !== id) }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/goals', {
        method: 'PUT',
        body: JSON.stringify({ ...profile, year }),
      });
      const data = (await res.json()) as { profile?: UserGoalProfile; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save goals profile.');
      if (data.profile) setProfile(data.profile);
      setNotice('Saved & indexed into RAG memory. Your next-year plan will use all 4 pillars.');
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const sections: Array<{
    key: 'wants' | 'assets' | 'acquisitions';
    step: string;
    title: string;
    subtitle: string;
    placeholder: string;
  }> = [
    {
      key: 'wants',
      step: 'Pillar 1',
      title: 'What I Want',
      subtitle: 'Target outcomes, milestones, income goals, health goals, or life shifts.',
      placeholder: 'e.g. Build a 6-month liquid cash reserve',
    },
    {
      key: 'assets',
      step: 'Pillar 2',
      title: 'What I Have',
      subtitle: 'Current skills, cash buffer, audience, relationships, routines, time, and tools.',
      placeholder: 'e.g. 2 loyal retainer clients & 10 hrs/week free mornings',
    },
    {
      key: 'acquisitions',
      step: 'Pillar 3',
      title: 'What I Can Acquire',
      subtitle: 'Reachable skills, partnerships, equipment, habits, or budget reallocations.',
      placeholder: 'e.g. Hire part-time ops assistant or learn SQL analytics',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#5C6056]">
            Four-Pillar Planning Input · {year + 1} Roadmap
          </p>
          <h1 className="text-[28px] font-bold tracking-tight text-[#0A0A0A]">
            Goals, Assets &amp; Acquisitions
          </h1>
          <p className="text-[14px] text-[#5C6056] mt-0.5 max-w-[680px]">
            Your Next-Year Plan combines <strong>what happened</strong> in your diary with these three pillars so every quarterly milestone stays realistic and actionable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-[#E6E8E0] bg-white text-[13px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Profile
          </button>
          <button
            type="button"
            onClick={async () => {
              await handleSave();
              onBuildPlan();
            }}
            disabled={saving || loading}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full lime-gradient text-[#0A0A0A] text-[13px] font-bold hover:brightness-95 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" /> Build {year + 1} Plan <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl lime-nav-active border border-[#85C21F] px-4 py-3 text-[13px] font-semibold text-[#0A0A0A]">
          <CheckCircle2 className="w-4 h-4 text-[#4D7C0F]" /> {notice}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-[13px] text-red-800">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-[13px] text-[#5C6056]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your goals profile...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {sections.map((sec) => (
              <div
                key={sec.key}
                className="bg-white border border-[#E6E8E0] rounded-3xl p-5 flex flex-col gap-4"
              >
                <div>
                  <span className="text-[10.5px] font-mono uppercase tracking-wider text-[#5C6056]">
                    {sec.step}
                  </span>
                  <h2 className="text-[18px] font-bold text-[#0A0A0A] mt-0.5">{sec.title}</h2>
                  <p className="text-[12.5px] text-[#5C6056] mt-0.5">{sec.subtitle}</p>
                </div>

                <div className="space-y-2 flex-1">
                  {profile[sec.key].length === 0 ? (
                    <p className="text-[12px] text-[#7E8377] bg-[#F7F8F4] border border-dashed border-[#D3D8C8] rounded-xl p-3">
                      Nothing added yet. Add 2–4 concrete items below.
                    </p>
                  ) : (
                    profile[sec.key].map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl bg-[#F7F8F4] border border-[#E6E8E0] p-3 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[#0A0A0A]">{item.title}</p>
                          <p className="text-[11px] font-mono text-[#5C6056]">
                            {item.lane}
                            {item.detail ? ` · ${item.detail}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(sec.key, item.id)}
                          className="p-1 text-[#7E8377] hover:text-red-700 cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="pt-3 border-t border-[#E6E8E0] space-y-2">
                  <input
                    type="text"
                    value={drafts[sec.key].title}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [sec.key]: { ...prev[sec.key], title: e.target.value },
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addItem(sec.key);
                      }
                    }}
                    placeholder={sec.placeholder}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px] focus:outline-none focus:border-[#0A0A0A]"
                  />
                  <div className="flex items-center gap-2">
                    <select
                      value={drafts[sec.key].lane}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [sec.key]: {
                            ...prev[sec.key],
                            lane: e.target.value as GoalItem['lane'],
                          },
                        }))
                      }
                      className="px-2.5 py-2 rounded-xl border border-[#E6E8E0] bg-white text-[12px]"
                    >
                      {LANES.map((l) => (
                        <option key={l} value={l}>{l}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={drafts[sec.key].detail}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [sec.key]: { ...prev[sec.key], detail: e.target.value },
                        }))
                      }
                      placeholder="Metric or note (opt.)"
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-[#E6E8E0] bg-white text-[12px]"
                    />
                    <button
                      type="button"
                      onClick={() => addItem(sec.key)}
                      className="p-2 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#232521] cursor-pointer"
                      aria-label={`Add to ${sec.title}`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-[#E6E8E0] rounded-3xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-[12.5px] font-bold text-[#0A0A0A] mb-1">
                Non-negotiable constraints &amp; trade-offs
              </label>
              <textarea
                rows={2}
                value={profile.constraintsText}
                onChange={(e) =>
                  setProfile((prev) => ({ ...prev, constraintsText: e.target.value }))
                }
                placeholder="e.g. Never sacrifice 7h sleep; no relocation; max 40 focused work hours/week."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
            <div>
              <label className="block text-[12.5px] font-bold text-[#0A0A0A] mb-1">
                Planning horizon
              </label>
              <select
                value={profile.planningHorizon}
                onChange={(e) =>
                  setProfile((prev) => ({ ...prev, planningHorizon: e.target.value }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px]"
              >
                <option value="12 months">12 months (Q1–Q4)</option>
                <option value="6 months">6 months focused sprint</option>
                <option value="90 days">90-day reset</option>
              </select>
              <p className="text-[11px] text-[#5C6056] mt-2">
                Pillar 4 (<strong>What Happened</strong>) is pulled automatically from your verified timeline &amp; RAG memory.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
