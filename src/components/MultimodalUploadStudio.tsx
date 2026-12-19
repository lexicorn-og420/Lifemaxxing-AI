import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileAudio,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  PenTool,
  PhoneCall,
  Receipt,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';

export type MultimodalType =
  | 'scribble'
  | 'note'
  | 'voice_note'
  | 'call_recording'
  | 'invoice'
  | 'receipt'
  | 'screenshot'
  | 'office_doc';

interface MultimodalUploadStudioProps {
  isOpen: boolean;
  onClose: () => void;
  year: number;
  initialType?: MultimodalType;
  onOpenStructuredUpload: () => void;
  onIngested: () => void;
}

const SOURCE_CARDS: Array<{
  id: MultimodalType;
  label: string;
  desc: string;
  accept: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultLane: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
}> = [
  { id: 'scribble', label: 'Scribble / Sketch', desc: 'Handwritten pages, whiteboard snaps', accept: 'image/*,.pdf', icon: PenTool, defaultLane: 'Self' },
  { id: 'note', label: 'Note / Journal', desc: 'Typed reflection, retro, paste text', accept: '.txt,.md,image/*,.pdf', icon: FileText, defaultLane: 'Self' },
  { id: 'voice_note', label: 'Voice Note', desc: 'Audio memo transcribed in memory', accept: 'audio/*,.mp3,.m4a,.wav,.webm,.ogg', icon: FileAudio, defaultLane: 'Self' },
  { id: 'call_recording', label: 'Call Recording', desc: 'Meetings or calls → speaker transcript', accept: 'audio/*,.mp3,.m4a,.wav,.webm,.ogg', icon: PhoneCall, defaultLane: 'Work' },
  { id: 'invoice', label: 'Invoice', desc: 'Vendor or client invoice OCR + ledger', accept: 'image/*,.pdf', icon: Receipt, defaultLane: 'Money' },
  { id: 'receipt', label: 'Receipt', desc: 'Bill photo → expense & memory chunk', accept: 'image/*,.pdf', icon: Receipt, defaultLane: 'Money' },
  { id: 'screenshot', label: 'Screenshot', desc: 'Chat, analytics, or proof screenshot', accept: 'image/*', icon: ImageIcon, defaultLane: 'Work' },
  { id: 'office_doc', label: 'Analyze Doc (AI)', desc: 'PDF, DOCX, XLSX, PPTX Q&A & extract', accept: '.pdf,.docx,.xlsx,.xls,.pptx,.csv,.txt,.md', icon: FileSearch, defaultLane: 'Work' },
];

export const MultimodalUploadStudio: React.FC<MultimodalUploadStudioProps> = ({
  isOpen,
  onClose,
  year,
  initialType = 'note',
  onOpenStructuredUpload,
  onIngested,
}) => {
  const [sourceType, setSourceType] = useState<MultimodalType>(initialType);
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [lane, setLane] = useState<'Money' | 'Work' | 'Public' | 'Life' | 'Self'>('Self');
  const [privacy, setPrivacy] = useState<'private' | 'public'>('private');
  const [eventDate, setEventDate] = useState('');
  const [stage, setStage] = useState<'idle' | 'uploading' | 'extracting' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    title: string;
    summary: string;
    lane: string;
    eventDate?: string;
    chunksIndexed: number;
    transactionCreated?: boolean;
    keyPoints?: string[];
    structuredItems?: Array<{ label: string; value: string }>;
    answer?: string;
    suggestedNextStep?: string;
    modelUsed?: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isDocMode = sourceType === 'office_doc';
  const activeCard = SOURCE_CARDS.find((c) => c.id === sourceType) || SOURCE_CARDS[1];

  const handleSelectType = (next: MultimodalType) => {
    setSourceType(next);
    const meta = SOURCE_CARDS.find((c) => c.id === next);
    if (meta) setLane(meta.defaultLane);
    setFile(null);
    setResult(null);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDocMode && !file) {
      setError('Attach a PDF, DOCX, XLSX, PPTX, CSV, TXT, or MD file to analyze.');
      return;
    }
    if (!file && !pastedText.trim()) {
      setError('Attach a file or paste text before adding to memory.');
      return;
    }
    setStage('uploading');
    setError(null);
    setResult(null);

    try {
      const form = new FormData();
      form.append('year', String(year));
      form.append('lane', lane);
      form.append('privacy', privacy);

      setStage('extracting');
      if (isDocMode && file) {
        form.append('file', file);
        if (pastedText.trim()) form.append('question', pastedText.trim());
        form.append('indexToMemory', 'true');

        const res = await authFetch('/api/docs/analyze', {
          method: 'POST',
          body: form,
        });
        const data = (await res.json()) as {
          error?: string;
          title?: string;
          summary?: string;
          lane?: string;
          keyPoints?: string[];
          structuredItems?: Array<{ label: string; value: string }>;
          answer?: string;
          suggestedNextStep?: string;
          chunksIndexed?: number;
          modelUsed?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not analyze document.');

        setResult({
          title: data.title || file.name,
          summary: data.summary || '',
          lane: data.lane || lane,
          chunksIndexed: data.chunksIndexed || 0,
          keyPoints: data.keyPoints || [],
          structuredItems: data.structuredItems || [],
          answer: data.answer,
          suggestedNextStep: data.suggestedNextStep,
          modelUsed: data.modelUsed,
        });
      } else {
        form.append('sourceType', sourceType);
        if (label.trim()) form.append('label', label.trim());
        if (eventDate.trim()) form.append('eventDate', eventDate.trim());
        if (pastedText.trim()) form.append('pastedText', pastedText.trim());
        if (file) form.append('file', file);

        const res = await authFetch('/api/ingest/multimodal', {
          method: 'POST',
          body: form,
        });
        const data = (await res.json()) as {
          error?: string;
          title?: string;
          summary?: string;
          lane?: string;
          eventDate?: string;
          chunksIndexed?: number;
          transactionCreated?: boolean;
        };
        if (!res.ok) throw new Error(data.error || 'Could not process this item.');

        setResult({
          title: data.title || 'Entry saved',
          summary: data.summary || '',
          lane: data.lane || lane,
          eventDate: data.eventDate || '',
          chunksIndexed: data.chunksIndexed || 1,
          transactionCreated: data.transactionCreated,
        });
      }

      setStage('done');
      setFile(null);
      setPastedText('');
      setLabel('');
      onIngested();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Multimodal ingestion failed.');
      setStage('idle');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="multimodal-studio-title"
      className="fixed inset-0 z-50 bg-[#0A0A0A]/45 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[820px] max-h-[92vh] overflow-y-auto bg-white border border-[#E6E8E0] rounded-3xl p-6 sm:p-7 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#4E5248]">
              Upload / Paste Studio · Extract &amp; Discard Raw Media
            </p>
            <h2
              id="multimodal-studio-title"
              className="text-[22px] font-bold tracking-tight text-[#0A0A0A]"
            >
              {isDocMode ? 'Analyze PDF, Word, Excel, or PowerPoint' : 'Add a memory to your unified RAG index'}
            </h2>
            <p className="text-[13px] text-[#4E5248] mt-0.5">
              Raw files &amp; audio are processed strictly in memory and discarded — only extracted text, structured findings, and vectors are kept.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload studio"
            className="p-2 rounded-full border border-[#E6E8E0] text-[#4E5248] hover:text-[#0A0A0A] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Source Type Picker */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Memory source type">
          {SOURCE_CARDS.map((card) => {
            const Icon = card.icon;
            const active = sourceType === card.id;
            return (
              <button
                key={card.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectType(card.id)}
                className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'lime-nav-active border-[#85C21F] text-[#0A0A0A]'
                    : 'bg-[#F7F8F4] border-[#E6E8E0] text-[#4E5248] hover:border-[#0A0A0A]/40'
                }`}
              >
                <Icon className="w-4 h-4 mb-1.5 text-[#0A0A0A]" aria-hidden="true" />
                <p className="text-[12.5px] font-bold text-[#0A0A0A]">{card.label}</p>
                <p className="text-[10.5px] text-[#4E5248] leading-snug mt-0.5">{card.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenStructuredUpload();
            }}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#365314] hover:underline cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            Bulk bank statements or social ZIP archive? Open Structured Upload →
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Accessible File Dropzone */}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full rounded-2xl border border-dashed border-[#BFC5B5] bg-[#F7F8F4] hover:border-[#0A0A0A] p-5 text-center cursor-pointer transition-colors"
          >
            <input
              ref={fileRef}
              type="file"
              aria-label={`Upload ${activeCard.label} file`}
              accept={activeCard.accept}
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            <Upload className="w-5 h-5 mx-auto text-[#0A0A0A] mb-1.5" aria-hidden="true" />
            {file ? (
              <p className="text-[13px] font-semibold text-[#0A0A0A]">
                {file.name}{' '}
                <span className="font-mono text-[11px] text-[#4E5248]">
                  ({(file.size / 1024).toFixed(0)} KB · ready)
                </span>
              </p>
            ) : (
              <p className="text-[13px] text-[#4E5248]">
                Click to attach a <strong className="text-[#0A0A0A]">{activeCard.label}</strong> file ({activeCard.accept})
              </p>
            )}
          </button>

          <div>
            <label htmlFor="mm-text-input" className="block text-[12px] font-semibold text-[#0A0A0A] mb-1">
              {isDocMode
                ? 'Question to answer from this file (optional)'
                : 'Paste text, context, or journal note (optional when uploading a file)'}
            </label>
            <textarea
              id="mm-text-input"
              rows={3}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder={
                isDocMode
                  ? 'e.g. What are the key expenses, risks, or action items in this deck/sheet?'
                  : `Paste your ${activeCard.label.toLowerCase()} text, meeting takeaway, or quick diary line...`
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13.5px] text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {!isDocMode && (
              <div>
                <label htmlFor="mm-label-input" className="block text-[11.5px] font-semibold text-[#0A0A0A] mb-1">
                  Title / Label
                </label>
                <input
                  id="mm-label-input"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Client call notes"
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px]"
                />
              </div>
            )}
            <div>
              <label htmlFor="mm-lane-select" className="block text-[11.5px] font-semibold text-[#0A0A0A] mb-1">
                Life Area
              </label>
              <select
                id="mm-lane-select"
                value={lane}
                onChange={(e) => setLane(e.target.value as typeof lane)}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px]"
              >
                {(['Money', 'Work', 'Public', 'Life', 'Self'] as const).map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            {!isDocMode && (
              <div>
                <label htmlFor="mm-date-input" className="block text-[11.5px] font-semibold text-[#0A0A0A] mb-1">
                  Date (optional)
                </label>
                <input
                  id="mm-date-input"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E8E0] bg-[#F7F8F4] text-[13px]"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label htmlFor="mm-private-toggle" className="inline-flex items-center gap-2 text-[12.5px] text-[#4E5248] cursor-pointer">
              <input
                id="mm-private-toggle"
                type="checkbox"
                checked={privacy === 'private'}
                onChange={(e) => setPrivacy(e.target.checked ? 'private' : 'public')}
                className="accent-[#0A0A0A]"
              />
              Keep private (excluded from shareable Wrapped story)
            </label>
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-[12.5px] text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="rounded-2xl lime-nav-active border border-[#85C21F] p-4 space-y-2.5">
              <p className="text-[13px] font-bold text-[#0A0A0A] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#4D7C0F]" aria-hidden="true" />
                {isDocMode
                  ? `Analyzed with ${result.modelUsed || 'gemini-helium'} · ${result.chunksIndexed} memory chunks indexed`
                  : `Indexed into RAG Memory (${result.chunksIndexed} chunk${result.chunksIndexed === 1 ? '' : 's'})${result.transactionCreated ? ' · Expense logged' : ''}`}
              </p>
              <p className="text-[12.5px] font-semibold text-[#0A0A0A]">
                {result.title} · {result.lane}{result.eventDate ? ` · ${result.eventDate}` : ''}
              </p>
              <p className="text-[12px] text-[#353831] leading-relaxed">{result.summary}</p>
              {result.answer && (
                <div className="rounded-xl bg-white/90 border border-[#DCE1D3] p-3 text-[12px] text-[#0A0A0A] leading-relaxed">
                  <span className="font-bold">Answer: </span>
                  {result.answer}
                </div>
              )}
              {result.keyPoints && result.keyPoints.length > 0 && (
                <ul className="list-disc pl-5 text-[12px] text-[#353831] space-y-0.5">
                  {result.keyPoints.slice(0, 6).map((kp, i) => (
                    <li key={i}>{kp}</li>
                  ))}
                </ul>
              )}
              {result.structuredItems && result.structuredItems.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                  {result.structuredItems.slice(0, 6).map((item, i) => (
                    <div key={i} className="rounded-lg bg-white/85 px-2.5 py-1.5 text-[11.5px] border border-[#DCE1D3]">
                      <span className="font-semibold text-[#0A0A0A]">{item.label}: </span>
                      <span className="text-[#4E5248]">{item.value}</span>
                    </div>
                  ))}
                </div>
              )}
              {result.suggestedNextStep && (
                <p className="text-[11.5px] font-semibold text-[#365314]">
                  Next step: {result.suggestedNextStep}
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E6E8E0]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-[#E6E8E0] text-[12.5px] font-semibold text-[#4E5248] hover:text-[#0A0A0A] cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={stage === 'uploading' || stage === 'extracting'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full lime-gradient text-[#0A0A0A] text-[13px] font-bold hover:brightness-95 disabled:opacity-60 cursor-pointer"
            >
              {stage === 'uploading' || stage === 'extracting' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  {isDocMode
                    ? 'Analyzing document...'
                    : sourceType === 'voice_note' || sourceType === 'call_recording'
                    ? 'Transcribing & indexing...'
                    : 'Extracting & embedding...'}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  {isDocMode ? 'Analyze & Index File' : 'Extract & Index Memory'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
