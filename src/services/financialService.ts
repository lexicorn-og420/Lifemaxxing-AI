import { sha256Hex } from './crypto.ts';

export const FINANCIAL_CATEGORIES = [
  'Income',
  'Business expenses',
  'Personal expenses',
  'Transfers',
  'Investments',
  'Loans and EMIs',
  'Subscriptions',
  'Utilities',
  'Shopping',
  'Travel',
  'Food',
  'Healthcare',
  'Other',
] as const;

export type FinancialCategory = (typeof FINANCIAL_CATEGORIES)[number];

export interface RawParsedTransaction {
  txDate: string; // YYYY-MM-DD
  description: string;
  debit?: number | null;
  credit?: number | null;
  amount: number; // signed (+credit / -debit)
  currency?: string;
  accountMasked?: string | null;
  txReference?: string | null;
  balance?: number | null;
  sourceLocationRef: string;
  suggestedCategory?: string;
}

export interface ClassifiedTransaction extends RawParsedTransaction {
  category: FinancialCategory;
  isTransfer: boolean;
  needsReview: boolean;
  confidence: number;
  dedupKey: string;
}

export function normalizeDate(input: string, fallbackYear = 2026): string {
  const s = (input || '').trim();
  if (!s) return `${fallbackYear}-01-01`;

  // Already YYYY-MM-DD
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const a = Number(dmy[1]);
    const b = Number(dmy[2]);
    // Assume DD/MM if first > 12 or standard INR/international format
    const day = a > 12 ? a : b > 12 ? b : a;
    const month = a > 12 ? b : b > 12 ? a : b;
    return `${yr}-${String(Math.min(12, Math.max(1, month))).padStart(2, '0')}-${String(
      Math.min(31, Math.max(1, day))
    ).padStart(2, '0')}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return `${fallbackYear}-01-01`;
}

export function parseNumericAmount(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/,/g, '')
    .replace(/[₹$€£\s]/g, '')
    .replace(/cr$/i, '')
    .replace(/dr$/i, '');
  if (!cleaned || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function maskAccountId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^a-zA-Z0-9]/g, '');
  if (digits.length <= 4) return digits || null;
  return `••••${digits.slice(-4)}`;
}

export function buildTransactionDedupKey(tx: {
  txDate: string;
  amount: number;
  description: string;
  txReference?: string | null;
}): string {
  const ref = (tx.txReference || '').trim().toLowerCase();
  if (ref && ref.length >= 5) {
    return sha256Hex(`ref:${ref}:${tx.txDate}:${tx.amount.toFixed(2)}`);
  }
  const normDesc = tx.description
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 40);
  return sha256Hex(`sig:${tx.txDate}:${tx.amount.toFixed(2)}:${normDesc}`);
}

export function classifyTransaction(tx: RawParsedTransaction): ClassifiedTransaction {
  const desc = tx.description.toLowerCase();
  const isCredit = tx.amount > 0;
  let category: FinancialCategory = 'Other';
  let isTransfer = false;
  let confidence = 0.65;

  const matches = (re: RegExp) => re.test(desc);

  // 1. Detect transfers FIRST (avoid double-counting own-account transfers)
  if (
    matches(/\b(self transfer|own account|internal transfer|neft.*self|imps.*self|to savings|from savings|cc bill payment|credit card payment|card payment|razorpayx transfer|sweep)\b/) ||
    matches(/\btransfer (to|from) (own|self|savings|checking|hdfc|icici|sbi|axis|kotak)\b/)
  ) {
    category = 'Transfers';
    isTransfer = true;
    confidence = 0.88;
  } else if (matches(/\b(mutual fund|zerodha|groww|upstox|sip|cams|kfintech|ppf|nps|epf|etf|stock|equity|fd booking|fixed deposit|vanguard|fidelity|coin)\b/)) {
    category = 'Investments';
    confidence = 0.92;
  } else if (matches(/\b(emi|loan|mortgage|home loan|car loan|bajaj finserv|interest charged|repayment|lending)\b/)) {
    category = 'Loans and EMIs';
    confidence = 0.9;
  } else if (matches(/\b(salary|payroll|retainer|client payment|invoice paid|dividend|interest credit|stipend|consulting fee|stripe payout|freelance)\b/) && isCredit) {
    category = 'Income';
    confidence = 0.92;
  } else if (matches(/\b(refund|cashback|reversal)\b/) && isCredit) {
    category = 'Transfers';
    isTransfer = true;
    confidence = 0.72;
  } else if (matches(/\b(netflix|spotify|notion|figma|openai|chatgpt|claude|icloud|adobe|aws|gcp|vercel|github|slack|linear|zoom|subscription|membership|saas)\b/)) {
    category = matches(/\b(aws|gcp|vercel|github|slack|linear|figma|notion|openai|adobe|zoom|saas)\b/)
      ? 'Business expenses'
      : 'Subscriptions';
    confidence = 0.86;
  } else if (matches(/\b(electricity|water bill|gas bill|broadband|wifi|airtel|jio|vodafone|verizon|comcast|phone bill|recharge|rent|lease|maintenance|society)\b/)) {
    category = 'Utilities';
    confidence = 0.85;
  } else if (matches(/\b(swiggy|zomato|uber eats|doordash|starbucks|cafe|coffee|restaurant|dining|blinkit|zepto|instamart|grocery|whole foods|trader joe)\b/)) {
    category = 'Food';
    confidence = 0.89;
  } else if (matches(/\b(uber|ola|lyft|rapido|indigo|air india|delta|united|airbnb|hotel|makemytrip|flight|irctc|metro|fuel|petrol|diesel|parking|toll)\b/)) {
    category = 'Travel';
    confidence = 0.86;
  } else if (matches(/\b(hospital|pharmacy|apollo|1mg|doctor|clinic|dental|medical|diagnostic|health|insurance|therapy|gym|cult\.fit)\b/)) {
    category = 'Healthcare';
    confidence = 0.87;
  } else if (matches(/\b(amazon|flipkart|myntra|apple store|ikea|zara|uniqlo|nike|shopping|retail|target|walmart)\b/)) {
    category = 'Shopping';
    confidence = 0.82;
  } else if (matches(/\b(contractor|agency|payroll|office|coworking|wework|marketing|meta ads|google ads|hosting|domain|legal|accounting|gst|tax)\b/) && !isCredit) {
    category = 'Business expenses';
    confidence = 0.82;
  } else if (
    tx.suggestedCategory &&
    FINANCIAL_CATEGORIES.includes(tx.suggestedCategory as FinancialCategory)
  ) {
    category = tx.suggestedCategory as FinancialCategory;
    if (category === 'Transfers') isTransfer = true;
    confidence = 0.72;
  } else if (isCredit) {
    // Do NOT automatically assume every credit is income — mark for user review!
    category = 'Other';
    confidence = 0.45;
  } else {
    category = 'Other';
    confidence = 0.48;
  }

  const needsReview = confidence < 0.75 || category === 'Other';

  return {
    ...tx,
    currency: tx.currency || 'INR',
    accountMasked: maskAccountId(tx.accountMasked),
    category,
    isTransfer,
    needsReview,
    confidence,
    dedupKey: buildTransactionDedupKey(tx),
  };
}

export interface FinancialIntelligenceSummary {
  totals: {
    income: number;
    expenses: number;
    investments: number;
    transfersExcluded: number;
    netSavings: number;
    transactionCount: number;
    duplicateCount: number;
    needsReviewCount: number;
    currency: string;
  };
  monthly: {
    month: string; // YYYY-MM
    income: number;
    expenses: number;
    net: number;
  }[];
  byCategory: {
    category: string;
    total: number;
    count: number;
  }[];
  recurring: {
    description: string;
    occurrences: number;
    avgAmount: number;
    category: string;
  }[];
  unusualSpikes: {
    txDate: string;
    description: string;
    amount: number;
    category: string;
    sourceFilename: string;
    sourceLocationRef: string;
  }[];
}

export function computeFinancialIntelligence(
  rows: {
    txDate: string;
    description: string;
    amount: string | number;
    currency: string;
    category: string;
    isTransfer: boolean;
    isDuplicate: boolean;
    needsReview: boolean;
    sourceFilename: string;
    sourceLocationRef: string;
  }[]
): FinancialIntelligenceSummary {
  let income = 0;
  let expenses = 0;
  let investments = 0;
  let transfersExcluded = 0;
  let duplicateCount = 0;
  let needsReviewCount = 0;
  const currency = rows[0]?.currency || 'INR';

  const monthlyMap = new Map<string, { income: number; expenses: number }>();
  const categoryMap = new Map<string, { total: number; count: number }>();
  const merchantMap = new Map<string, { count: number; total: number; category: string; label: string }>();
  const expenseAmounts: { tx: (typeof rows)[number]; abs: number }[] = [];

  for (const row of rows) {
    if (row.isDuplicate) {
      duplicateCount++;
      continue;
    }
    if (row.needsReview) needsReviewCount++;

    const amt = Number(row.amount);
    if (!Number.isFinite(amt)) continue;
    const monthKey = row.txDate.slice(0, 7);
    const mEntry = monthlyMap.get(monthKey) ?? { income: 0, expenses: 0 };

    if (row.isTransfer || row.category === 'Transfers') {
      transfersExcluded += Math.abs(amt);
      continue;
    }

    if (row.category === 'Investments') {
      investments += Math.abs(amt);
    } else if (amt > 0 && row.category === 'Income') {
      income += amt;
      mEntry.income += amt;
    } else if (amt < 0) {
      const abs = Math.abs(amt);
      expenses += abs;
      mEntry.expenses += abs;
      expenseAmounts.push({ tx: row, abs });

      const catEntry = categoryMap.get(row.category) ?? { total: 0, count: 0 };
      catEntry.total += abs;
      catEntry.count += 1;
      categoryMap.set(row.category, catEntry);

      const merchantKey = row.description.toLowerCase().replace(/[^a-z\s]/g, '').trim().slice(0, 22);
      if (merchantKey.length >= 3) {
        const rec = merchantMap.get(merchantKey) ?? {
          count: 0,
          total: 0,
          category: row.category,
          label: row.description.slice(0, 36),
        };
        rec.count += 1;
        rec.total += abs;
        merchantMap.set(merchantKey, rec);
      }
    }

    monthlyMap.set(monthKey, mEntry);
  }

  const avgExpense =
    expenseAmounts.length > 0
      ? expenseAmounts.reduce((s, x) => s + x.abs, 0) / expenseAmounts.length
      : 0;
  const unusualThreshold = Math.max(avgExpense * 2.5, 5000);

  const unusualSpikes = expenseAmounts
    .filter((x) => x.abs >= unusualThreshold)
    .sort((a, b) => b.abs - a.abs)
    .slice(0, 8)
    .map((x) => ({
      txDate: x.tx.txDate,
      description: x.tx.description,
      amount: Number(x.abs.toFixed(2)),
      category: x.tx.category,
      sourceFilename: x.tx.sourceFilename,
      sourceLocationRef: x.tx.sourceLocationRef,
    }));

  const recurring = Array.from(merchantMap.values())
    .filter((m) => m.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map((m) => ({
      description: m.label,
      occurrences: m.count,
      avgAmount: Number((m.total / m.count).toFixed(2)),
      category: m.category,
    }));

  const monthly = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      income: Number(v.income.toFixed(2)),
      expenses: Number(v.expenses.toFixed(2)),
      net: Number((v.income - v.expenses).toFixed(2)),
    }));

  const byCategory = Array.from(categoryMap.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .map(([category, v]) => ({
      category,
      total: Number(v.total.toFixed(2)),
      count: v.count,
    }));

  return {
    totals: {
      income: Number(income.toFixed(2)),
      expenses: Number(expenses.toFixed(2)),
      investments: Number(investments.toFixed(2)),
      transfersExcluded: Number(transfersExcluded.toFixed(2)),
      netSavings: Number((income - expenses).toFixed(2)),
      transactionCount: rows.length - duplicateCount,
      duplicateCount,
      needsReviewCount,
      currency,
    },
    monthly,
    byCategory,
    recurring,
    unusualSpikes,
  };
}
