import { useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, User } from 'lucide-react';
import { ReviewMode } from '../types/review';

interface OnboardingModeSplitProps {
  initialMode: ReviewMode | null;
  initialYear: number;
  initialOwnerLabel: string;
  onBack: () => void;
  onConfirm: (mode: ReviewMode, year: number, ownerLabel: string) => void;
}

export default function OnboardingModeSplit({
  initialMode,
  initialYear,
  initialOwnerLabel,
  onBack,
  onConfirm,
}: OnboardingModeSplitProps) {
  const [selectedMode, setSelectedMode] = useState<ReviewMode>(initialMode ?? 'individual');
  const [year, setYear] = useState<number>(initialYear || 2026);
  const [ownerLabel, setOwnerLabel] = useState<string>(initialOwnerLabel);

  return (
    <div className="min-h-screen bg-[#0C0C0E] text-[#ECEAE4] flex flex-col">
      <header className="border-b border-white/[0.08]">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between px-6 py-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs text-[#A5A29B] hover:text-[#F5F3EE] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to overview
          </button>
          <span className="font-serif text-lg text-[#F5F3EE]">Annals</span>
          <span className="font-mono text-xs text-[#8E8B84] tabular-nums">STEP 01 / 02</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1000px] flex-1 px-6 py-12 lg:py-16">
        <div className="max-w-2xl">
          <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-3">
            Mode Calibration
          </p>
          <h1 className="font-serif text-3xl lg:text-5xl font-medium text-[#F5F3EE]" style={{ textWrap: 'balance' }}>
            Whose year are we reviewing?
          </h1>
          <p className="mt-4 text-sm lg:text-base text-[#A5A29B] leading-relaxed">
            This choice forks your timeline lanes, source connectors, insight taxonomy, and final deliverable.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Individual Option */}
          <button
            type="button"
            onClick={() => setSelectedMode('individual')}
            className={`text-left rounded-lg border p-7 transition-colors cursor-pointer flex flex-col justify-between ${
              selectedMode === 'individual'
                ? 'border-[#E59A46] bg-[#171614]'
                : 'border-white/[0.1] bg-[#131316] hover:border-white/[0.22]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-5">
                <User className={`h-5 w-5 ${selectedMode === 'individual' ? 'text-[#E59A46]' : 'text-[#A5A29B]'}`} />
                <span className="font-mono text-xs text-[#8E8B84]">
                  {selectedMode === 'individual' ? 'Selected' : 'Select mode'}
                </span>
              </div>

              <h2 className="font-serif text-2xl text-[#F5F3EE]">My year</h2>
              <p className="mt-2 text-sm text-[#A5A29B] leading-relaxed">
                Personal &amp; independent work retrospective. Connects financial reality, calendar load, public persona, health activity, and private journal notes.
              </p>

              <div className="mt-6 pt-5 border-t border-white/[0.08] space-y-2 text-xs text-[#C7C3BA]">
                <p>
                  <span className="text-[#8E8B84]">Lanes:</span> Money · Work · Public · Life · Self
                </p>
                <p>
                  <span className="text-[#8E8B84]">Sources:</span> Statements, Gmail, Drive, Calendar, LinkedIn, Instagram, Photos, Activity, Journal
                </p>
                <p>
                  <span className="text-[#8E8B84]">Export:</span> Film-Reel Shareable Story (private nodes stripped)
                </p>
              </div>
            </div>
          </button>

          {/* Team Option */}
          <button
            type="button"
            onClick={() => setSelectedMode('team')}
            className={`text-left rounded-lg border p-7 transition-colors cursor-pointer flex flex-col justify-between ${
              selectedMode === 'team'
                ? 'border-[#E59A46] bg-[#171614]'
                : 'border-white/[0.1] bg-[#131316] hover:border-white/[0.22]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-5">
                <Building2 className={`h-5 w-5 ${selectedMode === 'team' ? 'text-[#E59A46]' : 'text-[#A5A29B]'}`} />
                <span className="font-mono text-xs text-[#8E8B84]">
                  {selectedMode === 'team' ? 'Selected' : 'Select mode'}
                </span>
              </div>

              <h2 className="font-serif text-2xl text-[#F5F3EE]">My team&apos;s year</h2>
              <p className="mt-2 text-sm text-[#A5A29B] leading-relaxed">
                Operational &amp; leadership review. Traces how strategy bets affected engineering delivery, customer escalations, team retention, and ARR.
              </p>

              <div className="mt-6 pt-5 border-t border-white/[0.08] space-y-2 text-xs text-[#C7C3BA]">
                <p>
                  <span className="text-[#8E8B84]">Lanes:</span> Revenue · Delivery · People · Customers · Decisions
                </p>
                <p>
                  <span className="text-[#8E8B84]">Sources:</span> Invoices, Project Logs, Retros, Team Calendar, Drive, Support Tickets, Memos
                </p>
                <p>
                  <span className="text-[#8E8B84]">Export:</span> Board-Ready Executive Report &amp; Operating Plan
                </p>
              </div>
            </div>
          </button>
        </div>

        {/* Optional Label & Review Year */}
        <div className="mt-8 rounded-lg border border-white/[0.09] bg-[#131316] p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
          <div className="md:col-span-7">
            <label className="block text-xs text-[#A5A29B] mb-2">
              {selectedMode === 'individual' ? 'Archive title or your name (optional)' : 'Team or company name (optional)'}
            </label>
            <input
              type="text"
              value={ownerLabel}
              onChange={(e) => setOwnerLabel(e.target.value)}
              placeholder={selectedMode === 'individual' ? 'e.g. Maya Lin — Studio Practice' : 'e.g. Northstar Product & Ops'}
              className="w-full rounded-md border border-white/[0.12] bg-[#0C0C0E] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#66635E] focus:border-[#E59A46] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs text-[#A5A29B] mb-2">Review year</label>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full rounded-md border border-white/[0.12] bg-[#0C0C0E] px-3 py-2.5 font-mono text-sm tabular-nums text-[#F5F3EE] focus:border-[#E59A46] focus:outline-none"
            >
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
              <option value={2024}>2024</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="button"
              onClick={() => onConfirm(selectedMode, year, ownerLabel.trim())}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#E59A46] px-5 py-2.5 text-sm font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] transition-colors whitespace-nowrap cursor-pointer"
            >
              Continue to sources
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
