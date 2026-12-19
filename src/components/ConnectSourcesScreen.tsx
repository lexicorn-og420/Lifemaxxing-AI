import { ChangeEvent, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  FileUp,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  computeLaneCoverage,
  estimateRecordsFromText,
  getLanesForMode,
  getSampleDossier,
  LANE_META,
  parseIcsSummary,
  SOURCE_DEFINITIONS,
} from '../data/sources';
import {
  ConnectedSourceState,
  ConsentScope,
  LaneName,
  ReviewMode,
  SourceDefinition,
} from '../types/review';

interface ConnectSourcesScreenProps {
  mode: ReviewMode;
  year: number;
  ownerLabel: string;
  connectedSources: ConnectedSourceState[];
  isAnalyzing: boolean;
  analysisError: string | null;
  hasExistingAnalysis: boolean;
  onBackToOnboarding: () => void;
  onOpenExistingWorkspace: () => void;
  onUpdateSources: (sources: ConnectedSourceState[]) => void;
  onRunAnalysis: () => void;
}

export default function ConnectSourcesScreen({
  mode,
  year,
  ownerLabel,
  connectedSources,
  isAnalyzing,
  analysisError,
  hasExistingAnalysis,
  onBackToOnboarding,
  onOpenExistingWorkspace,
  onUpdateSources,
  onRunAnalysis,
}: ConnectSourcesScreenProps) {
  const [expandedPasteId, setExpandedPasteId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState<string>('');
  const [draftScope, setDraftScope] = useState<ConsentScope>('full_content');

  const lanes = useMemo(() => getLanesForMode(mode), [mode]);
  const modeSources = useMemo(
    () => SOURCE_DEFINITIONS.filter((s) => s.mode === mode),
    [mode]
  );

  const sourceMap = useMemo(() => {
    const map = new Map<string, ConnectedSourceState>();
    for (const s of connectedSources) {
      map.set(s.sourceId, s);
    }
    return map;
  }, [connectedSources]);

  const coverage = useMemo(
    () => computeLaneCoverage(mode, connectedSources),
    [mode, connectedSources]
  );

  const activeConsentedCount = useMemo(
    () => connectedSources.filter((s) => s.consented && s.rawContent.trim().length > 0).length,
    [connectedSources]
  );

  const upsertSource = (
    def: SourceDefinition,
    rawContent: string,
    opts?: { fileName?: string; consentScope?: ConsentScope; consented?: boolean }
  ) => {
    const existing = sourceMap.get(def.id);
    const nextItem: ConnectedSourceState = {
      sourceId: def.id,
      name: def.name,
      lane: def.lane,
      consented: opts?.consented ?? existing?.consented ?? true,
      consentScope: opts?.consentScope ?? existing?.consentScope ?? 'full_content',
      rawContent,
      fileName: opts?.fileName ?? existing?.fileName,
      recordCount: estimateRecordsFromText(rawContent),
      updatedAt: new Date().toISOString(),
    };

    const nextList = connectedSources.filter((s) => s.sourceId !== def.id);
    if (rawContent.trim().length > 0) {
      nextList.push(nextItem);
    }
    onUpdateSources(nextList);
  };

  const toggleConsent = (def: SourceDefinition) => {
    const existing = sourceMap.get(def.id);
    if (!existing) return;
    const nextList = connectedSources.map((s) =>
      s.sourceId === def.id ? { ...s, consented: !s.consented } : s
    );
    onUpdateSources(nextList);
  };

  const updateScope = (def: SourceDefinition, scope: ConsentScope) => {
    const existing = sourceMap.get(def.id);
    if (!existing) return;
    const nextList = connectedSources.map((s) =>
      s.sourceId === def.id ? { ...s, consentScope: scope } : s
    );
    onUpdateSources(nextList);
  };

  const disconnectSource = (sourceId: string) => {
    onUpdateSources(connectedSources.filter((s) => s.sourceId !== sourceId));
    if (expandedPasteId === sourceId) {
      setExpandedPasteId(null);
      setDraftText('');
    }
  };

  const handleOpenPaste = (def: SourceDefinition) => {
    if (expandedPasteId === def.id) {
      setExpandedPasteId(null);
      return;
    }
    const existing = sourceMap.get(def.id);
    setDraftText(existing?.rawContent ?? '');
    setDraftScope(existing?.consentScope ?? 'full_content');
    setExpandedPasteId(def.id);
  };

  const handleSavePaste = (def: SourceDefinition) => {
    upsertSource(def, draftText, { consentScope: draftScope, consented: true });
    setExpandedPasteId(null);
  };

  const handleFileUpload = async (def: SourceDefinition, e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    // Special local metadata extraction for image files (Photos source)
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length > 0) {
      const lines = imageFiles.map((f) => {
        const d = new Date(f.lastModified);
        const isoDate = Number.isNaN(d.getTime()) ? `${year}-06-15` : d.toISOString().slice(0, 10);
        return `${isoDate} | Photo: ${f.name} (${Math.round(f.size / 1024)} KB)`;
      });
      const existingText = sourceMap.get(def.id)?.rawContent ?? '';
      const combined = [existingText, ...lines].filter(Boolean).join('\n');
      upsertSource(def, combined, {
        fileName: `${imageFiles.length} image file(s)`,
        consented: true,
        consentScope: 'metadata_only',
      });
      e.target.value = '';
      return;
    }

    const file = files[0];
    const text = await file.text();
    const processed = file.name.toLowerCase().endsWith('.ics') ? parseIcsSummary(text) : text;
    upsertSource(def, processed, {
      fileName: file.name,
      consented: true,
      consentScope: 'full_content',
    });
    e.target.value = '';
  };

  const handleLoadSampleDossier = () => {
    onUpdateSources(getSampleDossier(mode));
    setExpandedPasteId(null);
  };

  return (
    <div className="min-h-screen bg-[#0C0C0E] text-[#ECEAE4]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0C0C0E]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-6 px-6 py-4">
          <div className="flex items-center gap-5 min-w-0">
            <button
              type="button"
              onClick={onBackToOnboarding}
              className="inline-flex items-center gap-1.5 text-xs text-[#A5A29B] hover:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Mode
            </button>
            <span className="font-serif text-lg text-[#F5F3EE] whitespace-nowrap shrink-0">Annals</span>
            <span className="hidden sm:inline text-xs text-[#8E8B84] truncate">
              {mode === 'individual' ? 'Individual Review' : 'Team Season Review'} · {year}
              {ownerLabel ? ` · ${ownerLabel}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {hasExistingAnalysis && (
              <button
                type="button"
                onClick={onOpenExistingWorkspace}
                className="rounded-md border border-white/[0.14] px-3.5 py-2 text-xs font-medium text-[#ECEAE4] hover:border-[#E59A46]/60 whitespace-nowrap cursor-pointer"
              >
                Open existing timeline
              </button>
            )}
            <button
              type="button"
              disabled={activeConsentedCount === 0 || isAnalyzing}
              onClick={onRunAnalysis}
              className="inline-flex items-center gap-2 rounded-md bg-[#E59A46] px-4 py-2 text-xs font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Analyzing year...
                </>
              ) : (
                <>
                  Analyze {year}
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-6 py-10">
        {/* Intro + Sample Dossier Banner */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-white/[0.08]">
          <div className="max-w-2xl">
            <p className="text-xs tracking-[0.14em] uppercase text-[#E59A46] mb-2">
              Source Web &amp; Consent
            </p>
            <h1 className="font-serif text-3xl lg:text-4xl font-medium text-[#F5F3EE]" style={{ textWrap: 'balance' }}>
              Connect what happened across your {mode === 'individual' ? 'year' : 'organization'}.
            </h1>
            <p className="mt-3 text-sm text-[#A5A29B] leading-relaxed">
              Upload CSV, ICS, text exports, or paste highlights into any layer below. Every source is governed by an explicit consent toggle and scope choice. Missing lanes stay honestly marked as weak.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleLoadSampleDossier}
              className="inline-flex items-center gap-2 rounded-md border border-[#E59A46]/50 bg-[#171512] px-4 py-2.5 text-xs font-medium text-[#E59A46] hover:bg-[#211C16] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load sample {year} {mode} dossier
            </button>
          </div>
        </div>

        {analysisError && (
          <div className="mt-6 rounded-md border border-rose-500/40 bg-rose-950/30 p-4 flex items-start gap-3 text-sm text-rose-200">
            <AlertCircle className="h-4 w-4 text-rose-400 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">Analysis could not complete</p>
              <p className="text-xs text-rose-300/90 mt-1">{analysisError}</p>
            </div>
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT: Connector Cards Grouped by Lane */}
          <div className="lg:col-span-8 space-y-10">
            {lanes.map((lane: LaneName) => {
              const laneMeta = LANE_META[lane];
              const defs = modeSources.filter((d) => d.lane === lane);

              return (
                <section key={lane} aria-label={`${lane} sources`}>
                  <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-white/[0.08] mb-4">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: laneMeta.color }}
                        aria-hidden="true"
                      />
                      <h2 className="font-serif text-xl text-[#F5F3EE]">{lane}</h2>
                    </div>
                    <p className="text-xs text-[#8E8B84] hidden sm:block">{laneMeta.description}</p>
                  </div>

                  <div className="space-y-4">
                    {defs.map((def) => {
                      const state = sourceMap.get(def.id);
                      const hasData = Boolean(state && state.rawContent.trim().length > 0);
                      const isConsented = Boolean(state?.consented);
                      const isPasteOpen = expandedPasteId === def.id;

                      return (
                        <div
                          key={def.id}
                          className={`rounded-lg border p-5 transition-colors ${
                            hasData && isConsented
                              ? 'border-white/[0.18] bg-[#16161B]'
                              : 'border-white/[0.08] bg-[#121216]'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#8E8B84] mb-1">
                                <span>
                                  {def.connectionKind === 'google_suite_staged'
                                    ? 'Google Workspace · Export/Paste active (OAuth staged)'
                                    : def.connectionKind === 'connector_staged'
                                    ? 'Connector · Export/Paste active (Direct sync staged)'
                                    : 'Direct File & Text Ingestion'}
                                </span>
                                {def.privacyDefaultPrivate && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 text-[#A5A29B]">
                                      <Lock className="h-3 w-3" /> Private by default
                                    </span>
                                  </>
                                )}
                              </div>

                              <h3 className="text-base font-semibold text-[#F5F3EE]">{def.name}</h3>
                              <p className="text-xs text-[#A5A29B] mt-0.5">{def.subtitle}</p>
                              <p className="text-xs text-[#7E7B74] mt-2 leading-relaxed">
                                Scope: {def.scopeDescription}
                              </p>
                            </div>

                            {/* Consent Toggle & Disconnect */}
                            <div className="flex items-center gap-3 shrink-0">
                              {hasData && (
                                <button
                                  type="button"
                                  onClick={() => toggleConsent(def)}
                                  className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                                    isConsented
                                      ? 'border-[#E59A46]/60 bg-[#E59A46]/15 text-[#E59A46]'
                                      : 'border-white/[0.14] bg-transparent text-[#8E8B84]'
                                  }`}
                                >
                                  {isConsented ? 'Consent: Allowed' : 'Consent: Paused'}
                                </button>
                              )}

                              {hasData && (
                                <button
                                  type="button"
                                  onClick={() => disconnectSource(def.id)}
                                  title="Disconnect and clear source data"
                                  aria-label={`Disconnect ${def.name}`}
                                  className="p-2 rounded-md border border-white/[0.1] text-[#8E8B84] hover:text-rose-400 hover:border-rose-400/40 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Connected Summary Row */}
                          {hasData && state && (
                            <div className="mt-4 pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3 text-xs">
                              <div className="flex flex-wrap items-center gap-2 text-[#C7C3BA]">
                                <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                                <span className="font-mono tabular-nums">
                                  {state.recordCount} lines/records
                                </span>
                                {state.fileName && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#8E8B84]">{state.fileName}</span>
                                  </>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <span className="text-[#8E8B84]">Scope:</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateScope(
                                      def,
                                      state.consentScope === 'metadata_only' ? 'full_content' : 'metadata_only'
                                    )
                                  }
                                  className="font-mono text-[11px] text-[#E59A46] hover:underline cursor-pointer"
                                >
                                  {state.consentScope === 'metadata_only'
                                    ? 'Dates & metadata only'
                                    : 'Full excerpts allowed'}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Action Buttons: Upload / Paste */}
                          <div className="mt-4 flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-2 rounded-md border border-white/[0.14] bg-[#1A1A20] px-3.5 py-2 text-xs font-medium text-[#ECEAE4] hover:border-white/[0.28] transition-colors cursor-pointer whitespace-nowrap">
                              <FileUp className="h-3.5 w-3.5 text-[#E59A46]" />
                              Upload file
                              <input
                                type="file"
                                accept={def.acceptedFormats}
                                multiple={def.id === 'ind_photos'}
                                onChange={(e) => handleFileUpload(def, e)}
                                className="hidden"
                              />
                            </label>

                            <button
                              type="button"
                              onClick={() => handleOpenPaste(def)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-transparent px-3.5 py-2 text-xs font-medium text-[#B6B2A9] hover:text-[#F5F3EE] hover:border-white/[0.24] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {isPasteOpen ? 'Close editor' : hasData ? 'View / edit pasted data' : 'Paste notes or rows'}
                            </button>
                          </div>

                          {/* Inline Paste Drawer */}
                          {isPasteOpen && (
                            <div className="mt-4 pt-4 border-t border-white/[0.08]">
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <label className="text-xs text-[#A5A29B]">
                                  Paste dated rows, quotes, or summary notes:
                                </label>
                                <div className="flex items-center gap-2 text-xs">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDraftScope((s) =>
                                        s === 'metadata_only' ? 'full_content' : 'metadata_only'
                                      )
                                    }
                                    className="text-[#E59A46] hover:underline cursor-pointer"
                                  >
                                    Scope: {draftScope === 'metadata_only' ? 'Dates & titles only' : 'Full text'}
                                  </button>
                                </div>
                              </div>
                              <textarea
                                rows={5}
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value)}
                                placeholder={def.pastePlaceholder}
                                className="w-full rounded-md border border-white/[0.14] bg-[#0C0C0E] p-3 font-mono text-xs leading-relaxed text-[#F5F3EE] placeholder:text-[#57544F] focus:border-[#E59A46] focus:outline-none"
                              />
                              <div className="mt-3 flex items-center justify-end gap-3">
                                <button
                                  type="button"
                                  onClick={() => setExpandedPasteId(null)}
                                  className="px-3 py-1.5 text-xs text-[#A5A29B] hover:text-[#F5F3EE] cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSavePaste(def)}
                                  className="rounded-md bg-[#E59A46] px-4 py-1.5 text-xs font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] cursor-pointer"
                                >
                                  Save with consent
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* RIGHT: Live Evidence-Coverage Meter */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24">
            <div className="rounded-lg border border-white/[0.12] bg-[#141418] p-6">
              <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-white/[0.08]">
                <div>
                  <p className="text-xs tracking-[0.12em] uppercase text-[#A5A29B]">
                    Live Evidence Coverage
                  </p>
                  <p className="font-serif text-2xl text-[#F5F3EE] mt-1">
                    {coverage.overallScore}% mapped
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#E59A46]">
                  {activeConsentedCount} active
                </span>
              </div>

              {/* Per-Lane Meter */}
              <div className="mt-5 space-y-4">
                {coverage.lanes.map((item) => {
                  const meta = LANE_META[item.lane];
                  const widthPct =
                    item.status === 'strong' ? '100%' : item.status === 'partial' ? '50%' : '8%';
                  const label =
                    item.status === 'strong'
                      ? 'Strong'
                      : item.status === 'partial'
                      ? 'Partial'
                      : 'Missing';

                  return (
                    <div key={item.lane}>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[#ECEAE4]">{item.lane}</span>
                        <span
                          className={`font-mono ${
                            item.status === 'strong'
                              ? 'text-[#4ADE80]'
                              : item.status === 'partial'
                              ? 'text-[#E59A46]'
                              : 'text-[#8E8B84]'
                          }`}
                        >
                          {label}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: widthPct,
                            backgroundColor: item.status === 'missing' ? '#3F3F46' : meta.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Public vs Private Unlock Status */}
              <div className="mt-6 pt-5 border-t border-white/[0.08] text-xs">
                <p className="font-medium text-[#F5F3EE] mb-1">
                  Public-vs-Private Gap Check
                </p>
                <p className="text-[#A5A29B] leading-relaxed">
                  {coverage.hasPublicAndPrivate
                    ? 'Active: both public posts and private sources are connected. Annals will compare your outward narrative against private data.'
                    : 'Waiting: connect both a Public source (LinkedIn/Instagram/Announcements) and a private source (Journal/Statements/Tickets) to unlock.'}
                </p>
              </div>

              {/* Honest Gap Admissions */}
              <div className="mt-6 pt-5 border-t border-white/[0.08]">
                <p className="text-xs font-medium text-[#F5F3EE] mb-2">
                  Honest Gap Statement
                </p>
                {coverage.honestGapWarnings.length === 0 ? (
                  <p className="text-xs text-[#4ADE80] leading-relaxed">
                    All five lanes have strong evidence. Cross-source chains can be verified across the full year.
                  </p>
                ) : (
                  <ul className="space-y-2 text-xs text-[#A5A29B] leading-relaxed">
                    {coverage.honestGapWarnings.map((warn) => (
                      <li key={warn}>· {warn}</li>
                    ))}
                  </ul>
                )}
              </div>

              <button
                type="button"
                disabled={activeConsentedCount === 0 || isAnalyzing}
                onClick={onRunAnalysis}
                className="mt-7 w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#E59A46] px-5 py-3 text-sm font-semibold text-[#0C0C0E] hover:bg-[#EEAC5E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Digging across {activeConsentedCount} sources...
                  </>
                ) : (
                  <>
                    Build {year} Year Map
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              {isAnalyzing && (
                <p className="mt-3 text-center font-mono text-[11px] text-[#A5A29B]">
                  Cross-linking chains, turning points &amp; blind spots...
                </p>
              )}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
