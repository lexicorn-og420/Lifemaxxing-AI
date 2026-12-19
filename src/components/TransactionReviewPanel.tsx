import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  Repeat,
  ShieldAlert,
  TrendingUp,
  Unlock,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';

interface FinancialTx {
  id: number;
  txDate: string;
  description: string;
  amount: string;
  currency: string;
  accountMasked: string | null;
  category: string;
  isTransfer: boolean;
  isDuplicate: boolean;
  needsReview: boolean;
  userConfirmed: boolean;
  confidence: string;
  sourceFilename: string;
  sourceLocationRef: string;
  privacyClassification: string;
}

interface FinancialSummary {
  totalTransactions: number;
  duplicateCount: number;
  transferCount: number;
  reviewQueueCount: number;
  monthlyTotals: { month: string; income: number; expense: number; net: number }[];
  categoryBreakdown: { category: string; total: number; count: number }[];
  recurringPayments: { description: string; averageAmount: number; occurrences: number }[];
  unusualSpikes: { id: number; date: string; description: string; amount: number; reason: string }[];
}

interface TransactionReviewPanelProps {
  onOpenUpload: () => void;
  refreshSignal?: number;
}

export const TransactionReviewPanel: React.FC<TransactionReviewPanelProps> = ({
  onOpenUpload,
  refreshSignal = 0,
}) => {
  const [transactions, setTransactions] = useState<FinancialTx[]>([]);
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'review' | 'transfers'>('all');
  const [savingId, setSavingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/transactions');
      const data = (await res.json()) as {
        error?: string;
        transactions?: FinancialTx[];
        summary?: FinancialSummary;
        categories?: string[];
      };
      if (!res.ok) throw new Error(data.error || 'Could not load transactions.');
      setTransactions(data.transactions || []);
      setSummary(data.summary || null);
      setCategories(data.categories || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load financial data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const updateTx = async (
    txId: number,
    patch: { category?: string; isTransfer?: boolean; privacyClassification?: 'private' | 'public'; userConfirmed?: boolean }
  ) => {
    setSavingId(txId);
    try {
      const res = await authFetch(`/api/transactions/${txId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Update failed.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update transaction.');
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-20 flex items-center justify-center gap-2 text-[#57554E] text-[14px]">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading imported financial ledger...
      </div>
    );
  }

  if (transactions.length === 0) {
    return (
      <div className="bg-white border border-[#E5E3DC] rounded-2xl p-10 text-center max-w-2xl mx-auto my-8">
        <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-[#2F9E62]/10 border border-[#2F9E62]/20 flex items-center justify-center">
          <Upload className="w-5 h-5 text-[#2F9E62]" />
        </div>
        <p className="text-[11px] font-mono uppercase tracking-wider text-[#217045] mb-1">
          Imported Files Only · Zero Bank Logins
        </p>
        <h3 className="text-[20px] font-bold text-[#111113]">No financial statements imported yet</h3>
        <p className="text-[14px] text-[#57554E] mt-2 leading-relaxed">
          Upload bank statements, credit card ledgers, UPI histories, CAS statements, invoices, or receipt photos (PDF, CSV, XLSX, ZIP, JPG, PNG). Lifemaxxing never asks for banking credentials, OTPs, or Account Aggregators.
        </p>
        <button
          type="button"
          onClick={onOpenUpload}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111113] text-white text-[13px] font-medium hover:bg-[#27272A] transition-colors"
        >
          <Upload className="w-4 h-4" /> Upload financial files
        </button>
      </div>
    );
  }

  const visibleRows = transactions.filter((t) => {
    if (filterMode === 'review') return t.needsReview;
    if (filterMode === 'transfers') return t.isTransfer;
    return true;
  });

  const maxMonthlyVal = Math.max(
    1,
    ...(summary?.monthlyTotals.flatMap((m) => [m.income, m.expense]) || [1])
  );

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#217045]">
            Financial Intelligence · Imported Files Only
          </p>
          <h2 className="text-[22px] font-bold text-[#111113] tracking-tight">
            Cashflow &amp; Transaction Review Queue
          </h2>
        </div>
        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#111113] text-white text-[13px] font-medium hover:bg-[#27272A] transition-colors"
        >
          <Upload className="w-3.5 h-3.5" /> Add statements
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[13px] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Key metrics */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">Unique transactions</p>
            <p className="text-[24px] font-bold text-[#111113] tabular-nums mt-1">{summary.totalTransactions}</p>
            <p className="text-[12px] text-[#57554E] mt-0.5">{summary.duplicateCount} duplicates excluded</p>
          </div>
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">Needs review</p>
            <p className="text-[24px] font-bold text-[#B45309] tabular-nums mt-1">{summary.reviewQueueCount}</p>
            <p className="text-[12px] text-[#57554E] mt-0.5">Uncertain classifications</p>
          </div>
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">Transfers excluded</p>
            <p className="text-[24px] font-bold text-[#1D4ED8] tabular-nums mt-1">{summary.transferCount}</p>
            <p className="text-[12px] text-[#57554E] mt-0.5">Not double-counted as income</p>
          </div>
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E]">Recurring detected</p>
            <p className="text-[24px] font-bold text-[#111113] tabular-nums mt-1">{summary.recurringPayments.length}</p>
            <p className="text-[12px] text-[#57554E] mt-0.5">{summary.unusualSpikes.length} unusual spike(s)</p>
          </div>
        </div>
      )}

      {/* Monthly bars + category breakdown */}
      {summary && (summary.monthlyTotals.length > 0 || summary.categoryBreakdown.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white border border-[#E5E3DC] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[14px] font-semibold text-[#111113] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#2F9E62]" /> Monthly income vs expenses
              </h3>
              <span className="text-[11px] font-mono text-[#57554E]">Transfers excluded</span>
            </div>
            <div className="flex items-end gap-3 h-44 pt-4">
              {summary.monthlyTotals.map((m) => (
                <div key={m.month} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                  <div className="w-full flex items-end justify-center gap-1 h-32">
                    <div
                      className="w-1/2 max-w-[18px] bg-[#2F9E62] rounded-t"
                      style={{ height: `${Math.max(4, (m.income / maxMonthlyVal) * 100)}%` }}
                      title={`Income: ${m.income.toFixed(0)}`}
                    />
                    <div
                      className="w-1/2 max-w-[18px] bg-[#111113]/80 rounded-t"
                      style={{ height: `${Math.max(4, (m.expense / maxMonthlyVal) * 100)}%` }}
                      title={`Expense: ${m.expense.toFixed(0)}`}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-[#57554E] truncate">{m.month.slice(5)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E5E3DC] rounded-2xl p-5 space-y-3">
            <h3 className="text-[14px] font-semibold text-[#111113]">Top categories</h3>
            <div className="space-y-2.5">
              {summary.categoryBreakdown.slice(0, 6).map((c) => (
                <div key={c.category} className="flex items-center justify-between text-[13px]">
                  <span className="text-[#111113] truncate">{c.category}</span>
                  <span className="font-mono text-[#57554E] tabular-nums shrink-0">
                    {c.total.toLocaleString(undefined, { maximumFractionDigits: 0 })} ({c.count})
                  </span>
                </div>
              ))}
            </div>
            {summary.recurringPayments.length > 0 && (
              <div className="pt-3 border-t border-[#E5E3DC]">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#57554E] mb-2 flex items-center gap-1.5">
                  <Repeat className="w-3 h-3" /> Recurring
                </p>
                {summary.recurringPayments.slice(0, 3).map((r, i) => (
                  <p key={i} className="text-[12px] text-[#57554E] truncate">
                    {r.description} · {r.occurrences}× (~{r.averageAmount.toFixed(0)})
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unusual spikes */}
      {summary && summary.unusualSpikes.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-1.5">
          <p className="text-[12px] font-semibold text-amber-900 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" /> Unusual transaction spikes detected
          </p>
          {summary.unusualSpikes.slice(0, 3).map((s) => (
            <p key={s.id} className="text-[12px] text-amber-900/80">
              <span className="font-mono">{s.date}</span> · {s.description} ({s.amount.toFixed(2)}) — {s.reason}
            </p>
          ))}
        </div>
      )}

      {/* Transaction Review Queue table */}
      <div className="bg-white border border-[#E5E3DC] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E3DC] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-[#F3F1EB] p-1 rounded-lg">
            {[
              { id: 'all', label: `All (${transactions.length})` },
              { id: 'review', label: `Needs review (${transactions.filter((t) => t.needsReview).length})` },
              { id: 'transfers', label: `Transfers (${transactions.filter((t) => t.isTransfer).length})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id as 'all' | 'review' | 'transfers')}
                className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors ${
                  filterMode === f.id ? 'bg-white text-[#111113] shadow-sm' : 'text-[#57554E] hover:text-[#111113]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-[#57554E]">
            Every row preserves source filename &amp; location ref
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF9F6] border-b border-[#E5E3DC] text-[11px] font-mono uppercase tracking-wider text-[#57554E]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Description &amp; Evidence</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E3DC] text-[13px]">
              {visibleRows.slice(0, 80).map((tx) => {
                const amt = Number(tx.amount);
                return (
                  <tr
                    key={tx.id}
                    className={`${tx.isDuplicate ? 'opacity-50' : ''} ${tx.needsReview ? 'bg-amber-50/40' : 'hover:bg-[#FAF9F6]'}`}
                  >
                    <td className="px-4 py-3 font-mono text-[12px] text-[#57554E] whitespace-nowrap">
                      {tx.txDate}
                    </td>
                    <td className="px-4 py-3 min-w-[220px]">
                      <p className="font-medium text-[#111113]">{tx.description}</p>
                      <p className="text-[11px] font-mono text-[#57554E] mt-0.5">
                        {tx.sourceLocationRef}
                        {tx.isDuplicate ? ' · Duplicate skipped from totals' : ''}
                      </p>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                        amt >= 0 ? 'text-[#217045]' : 'text-[#111113]'
                      }`}
                    >
                      {amt >= 0 ? '+' : ''}
                      {amt.toFixed(2)} {tx.currency}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={tx.category}
                        disabled={savingId === tx.id}
                        onChange={(e) => updateTx(tx.id, { category: e.target.value })}
                        className="px-2.5 py-1.5 text-[12px] rounded-lg border border-[#E5E3DC] bg-white text-[#111113] focus:outline-none focus:border-[#111113]"
                      >
                        {(categories.length > 0 ? categories : [tx.category]).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateTx(tx.id, { isTransfer: !tx.isTransfer })}
                          disabled={savingId === tx.id}
                          title="Toggle inter-account transfer exclusion"
                          className={`p-1.5 rounded-lg border text-[11px] transition-colors ${
                            tx.isTransfer
                              ? 'bg-blue-50 border-blue-200 text-blue-700'
                              : 'border-[#E5E3DC] text-[#57554E] hover:bg-[#F3F1EB]'
                          }`}
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateTx(tx.id, {
                              privacyClassification: tx.privacyClassification === 'private' ? 'public' : 'private',
                            })
                          }
                          disabled={savingId === tx.id}
                          title="Toggle privacy classification"
                          className="p-1.5 rounded-lg border border-[#E5E3DC] text-[#57554E] hover:bg-[#F3F1EB]"
                        >
                          {tx.privacyClassification === 'private' ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateTx(tx.id, { userConfirmed: true })}
                          disabled={savingId === tx.id}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                            tx.userConfirmed
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-[#111113] border-[#111113] text-white hover:bg-[#27272A]'
                          }`}
                        >
                          {tx.userConfirmed ? <CheckCircle2 className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                          {tx.userConfirmed ? 'Confirmed' : 'Confirm'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
