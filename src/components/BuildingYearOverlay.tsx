import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Sparkles } from 'lucide-react';

interface BuildingYearOverlayProps {
  active: boolean;
  year: number;
}

const STEPS = [
  'Reading verified timeline events & financial records',
  'Scanning scribbles, notes, voice transcripts & receipts',
  'Retrieving semantic vector chunks from pgvector memory',
  'Blending Wants, Assets & Acquisitions into your 4-pillar plan',
  'Synthesizing turning points, gaps & Q1–Q4 milestones',
];

export const BuildingYearOverlay: React.FC<BuildingYearOverlayProps> = ({ active, year }) => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!active) {
      setStepIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setStepIdx((prev) => Math.min(STEPS.length - 1, prev + 1));
    }, 2400);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!active) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#0A0A0A]/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-[460px] bg-white border border-[#E6E8E0] rounded-3xl p-7 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl lime-gradient flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-[#0A0A0A]" />
          </div>
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#5C6056]">
              Building your year · {year}
            </p>
            <h2 className="text-[20px] font-bold text-[#0A0A0A]">
              Reading your sources live...
            </h2>
          </div>
        </div>

        <div className="space-y-2.5">
          {STEPS.map((label, idx) => {
            const done = idx < stepIdx;
            const current = idx === stepIdx;
            return (
              <div
                key={label}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] ${
                  current
                    ? 'lime-nav-active font-semibold text-[#0A0A0A]'
                    : done
                    ? 'text-[#4D7C0F]'
                    : 'text-[#8D9286]'
                }`}
              >
                {done ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : current ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                ) : (
                  <span className="w-4 h-4 rounded-full border border-[#D3D8C8] shrink-0" />
                )}
                <span>{label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
