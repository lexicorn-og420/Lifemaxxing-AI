import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  financialTransactions,
  importedFiles,
  memoryChunks,
  normalizedEvents,
  reviewAnalyses,
  socialConnections,
  socialSyncLogs,
  userGoalProfiles,
  users,
  weeklyCheckins,
} from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  aiEndpointLimiter,
  apiGeneralLimiter,
  complianceEndpointLimiter,
  uploadEndpointLimiter,
} from './src/middleware/rateLimit.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { runWithRlsContext } from './src/db/rlsContext.ts';
import {
  buildRobotsTxt,
  buildSitemapXml,
  injectRouteSeoIntoHtml,
  resolveBaseUrl,
} from './src/lib/serverSeo.ts';
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  completeUserRegistration,
  getOrCreateUser,
  updateUserPreferences,
  writeAuditLog,
} from './src/services/userService.ts';
import {
  backfillEventsToRag,
  clearUserMemoryChunks,
  getRagStats,
  searchMemoryChunks,
  tryIndexMemoryChunks,
} from './src/services/ragService.ts';
import {
  ingestMultimodalItem,
  isMultimodalSourceType,
} from './src/services/multimodalIngestService.ts';
import {
  FINANCIAL_CATEGORIES,
  computeFinancialIntelligence,
} from './src/services/financialService.ts';
import {
  processUploadedBuffer,
  type ImportCategory,
} from './src/services/uploadService.ts';
import { assessUserCoverage } from './src/services/coverageService.ts';
import {
  SOCIAL_ADAPTERS,
  STAGED_PLATFORM_CATALOG,
  syncGoogleWorkspaceData,
  upsertConnectedSocialAccount,
} from './src/services/socialAdapters.ts';
import {
  clearAllLinkedInData,
  deleteLinkedInFileAndEvents,
  generateLinkedInAnalysis,
  getLinkedInSummary,
  processLinkedInImport,
} from './src/services/linkedinImportService.ts';
import {
  clearSocialPlatformData,
  generateSocialPlatformAnalysis,
  getSocialHubOverview,
  getSocialPlatformSummary,
  isNonLinkedInSocialPlatform,
  isSocialExportPlatform,
  processSocialPlatformImport,
} from './src/services/socialImportService.ts';
import {
  createPhotosPickerSession,
  disconnectGoogleService,
  getGoogleSuiteStatus,
  getPhotosPickerSession,
  importGooglePhotosTakeout,
  ingestPhotosPickerSession,
  isGoogleServiceKey,
  syncGoogleCalendar,
  syncGoogleDrive,
  syncGoogleTasks,
  syncGmailMetadata,
} from './src/services/googleSuiteService.ts';
import {
  OAUTH_STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  renderOAuthCallbackHtml,
} from './src/services/oauthHelpers.ts';
import {
  GEMINI_CARBON_MODEL_ID,
  GEMINI_FLASH_LITE_MODEL_ID,
  GEMINI_HELIUM_MODEL_ID,
  GEMINI_MODEL_ID,
  GEMINI_NEON_MODEL_ID,
  getAiClient,
  parseJsonOutput,
  withGeminiRetry,
} from './src/services/geminiClient.ts';
import {
  analyzeOfficeDocument,
  isSupportedDocFile,
} from './src/services/docAnalysisService.ts';
import {
  pollDeepResearch,
  saveResearchToMemory,
  startDeepResearch,
} from './src/services/deepResearchService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT']) || 3000;
const app = express();

// Trust Nginx reverse proxy for Secure; SameSite=None cookies
app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));
app.use(cookieParser());
app.use('/api', apiGeneralLimiter);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 10 },
});

function handleApiError(res: express.Response, err: unknown) {
  const rawMessage = err instanceof Error ? err.message : 'Unexpected server error';
  const explicitStatus =
    err && typeof err === 'object' && 'statusCode' in err && typeof (err as { statusCode?: unknown }).statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : null;
  const statusMatch = rawMessage.match(/\b(400|401|403|404|429|500|503)\b/);
  const status = explicitStatus || (statusMatch ? Number(statusMatch[1]) : 500);

  if (rawMessage.includes('GEMINI_API_KEY')) {
    return res.status(503).json({
      error: 'Gemini API key is not configured in Settings > Secrets.',
      code: 'API_KEY_MISSING',
    });
  }
  if (explicitStatus === 401 || explicitStatus === 403) {
    return res.status(explicitStatus).json({
      error: rawMessage,
      code: explicitStatus === 401 ? 'GOOGLE_TOKEN_EXPIRED' : 'GOOGLE_PERMISSION_DENIED',
    });
  }
  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return res.status(403).json({
      error: 'The configured Gemini API key was rejected. Check Settings > Secrets.',
      code: 'API_KEY_INVALID',
    });
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return res.status(429).json({
      error: 'AI rate limit reached. Wait briefly and try again.',
      code: 'RATE_LIMITED',
    });
  }
  console.error('API Error:', err);
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    error: rawMessage,
  });
}

async function resolveDbUser(req: AuthRequest) {
  const decoded = req.user!;
  return getOrCreateUser({
    uid: decoded.uid,
    email: decoded.email || `${decoded.uid}@user.local`,
    displayName: typeof decoded.name === 'string' ? decoded.name : undefined,
    photoUrl: typeof decoded.picture === 'string' ? decoded.picture : undefined,
  });
}

async function requireRegisteredDbUser(req: AuthRequest, res: express.Response) {
  const user = await resolveDbUser(req);
  if (user.registrationStatus !== 'active') {
    res.status(403).json({
      error: 'Please complete your Google registration and accept the Privacy Policy & DPDP Act 2023 notice first.',
      code: 'REGISTRATION_REQUIRED',
    });
    return null;
  }
  return user;
}

function getIsoWeekNumber(date: Date): number {
  const temp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  return Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function computeCheckinStreak(rows: Array<{ year: number; weekNumber: number }>): number {
  if (rows.length === 0) return 0;
  const keys = new Set(rows.map((r) => `${r.year}-W${r.weekNumber}`));
  const sorted = [...rows].sort((a, b) => (b.year - a.year) || (b.weekNumber - a.weekNumber));
  let streak = 1;
  let curYear = sorted[0].year;
  let curWeek = sorted[0].weekNumber;
  while (streak < 104) {
    curWeek -= 1;
    if (curWeek < 1) {
      curYear -= 1;
      curWeek = 52;
    }
    if (!keys.has(`${curYear}-W${curWeek}`)) break;
    streak++;
  }
  return streak;
}

// ---------- Health ----------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasKey: Boolean(process.env['GEMINI_API_KEY']?.trim()),
    oauthConfigured: {
      instagram: SOCIAL_ADAPTERS.instagram.isConfigured(),
      linkedin: SOCIAL_ADAPTERS.linkedin.isConfigured(),
    },
  });
});

// ---------- Auth Profile, Mandatory Registration & Preferences ----------
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    res.json({ user, currentPolicyVersion: CURRENT_PRIVACY_POLICY_VERSION });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/auth/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const acceptedPrivacy = Boolean(req.body?.acceptedPrivacy);
    const acceptedTerms = Boolean(req.body?.acceptedTerms);
    if (!acceptedPrivacy || !acceptedTerms) {
      return res.status(400).json({
        error: 'You must accept the Privacy Policy, Terms of Service, and DPDP Act 2023 processing notice to register.',
      });
    }
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : undefined;
    const ownerLabel = typeof req.body?.ownerLabel === 'string' ? req.body.ownerLabel.trim() : undefined;
    const updated = await completeUserRegistration({
      userId: user.id,
      displayName: displayName || user.displayName || undefined,
      ownerLabel: ownerLabel || user.ownerLabel || undefined,
      policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
    });
    await writeAuditLog({
      userId: user.id,
      action: 'google_registration_completed',
      resourceType: 'users',
      resourceId: String(user.id),
      details: { policyVersion: CURRENT_PRIVACY_POLICY_VERSION, email: user.email },
    });
    res.json({ user: updated });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const { activeMode, activeYear, ownerLabel } = req.body ?? {};
    const updated = await updateUserPreferences(user.id, {
      activeMode: activeMode === 'team' ? 'team' : activeMode === 'individual' ? 'individual' : undefined,
      activeYear: typeof activeYear === 'number' && activeYear >= 2020 && activeYear <= 2030 ? activeYear : undefined,
      ownerLabel: typeof ownerLabel === 'string' ? ownerLabel.slice(0, 120) : undefined,
    });
    res.json({ user: updated });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Universal Upload Engine ----------
app.post('/api/uploads', requireAuth, uploadEndpointLimiter, upload.array('files', 10), async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'Please select at least one file to upload.' });
    }

    const mode = req.body?.mode === 'team' ? 'team' : 'individual';
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const rawCat = String(req.body?.category || 'financial');
    const category: ImportCategory = ['financial', 'social', 'professional', 'personal'].includes(rawCat)
      ? (rawCat as ImportCategory)
      : 'financial';
    const lane = String(req.body?.lane || (category === 'financial' ? (mode === 'team' ? 'Revenue' : 'Money') : category === 'social' ? (mode === 'team' ? 'Decisions' : 'Public') : category === 'professional' ? (mode === 'team' ? 'Delivery' : 'Work') : (mode === 'team' ? 'People' : 'Self')));
    const sourcePlatform = String(req.body?.sourcePlatform || `upload_${category}`).slice(0, 64);
    const privacyClassification: 'private' | 'public' =
      req.body?.privacyClassification === 'public' ? 'public' : 'private';

    const results = [];
    for (const file of files) {
      const r = await processUploadedBuffer(file.originalname, file.mimetype, file.buffer, {
        userId: user.id,
        mode,
        year,
        category,
        lane,
        sourcePlatform,
        privacyClassification,
      });
      results.push(r);
    }

    await writeAuditLog({
      userId: user.id,
      action: 'upload_batch',
      resourceType: 'imported_files',
      details: { count: files.length, category, lane, sourcePlatform },
    });

    res.json({ results });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/uploads/paste', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const { text, title, mode, year, category, lane, sourcePlatform, privacyClassification } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Pasted text cannot be empty.' });
    }
    const safeCat: ImportCategory = ['financial', 'social', 'professional', 'personal'].includes(category)
      ? category
      : 'personal';
    const safeMode: 'individual' | 'team' = mode === 'team' ? 'team' : 'individual';
    const fileName = `${String(title || `${safeCat}_paste`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.txt`;
    const result = await processUploadedBuffer(
      fileName,
      'text/plain',
      Buffer.from(text, 'utf8'),
      {
        userId: user.id,
        mode: safeMode,
        year: Number(year) || user.activeYear || 2026,
        category: safeCat,
        lane: String(lane || (safeMode === 'team' ? 'People' : 'Self')),
        sourcePlatform: String(sourcePlatform || `paste_${safeCat}`).slice(0, 64),
        privacyClassification: privacyClassification === 'public' ? 'public' : 'private',
      }
    );
    res.json({ result });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/uploads', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db
      .select({
        id: importedFiles.id,
        category: importedFiles.category,
        lane: importedFiles.lane,
        sourcePlatform: importedFiles.sourcePlatform,
        fileName: importedFiles.fileName,
        mimeType: importedFiles.mimeType,
        fileSizeBytes: importedFiles.fileSizeBytes,
        parentArchiveName: importedFiles.parentArchiveName,
        status: importedFiles.status,
        recordCount: importedFiles.recordCount,
        dateRangeStart: importedFiles.dateRangeStart,
        dateRangeEnd: importedFiles.dateRangeEnd,
        privacyClassification: importedFiles.privacyClassification,
        errorMessage: importedFiles.errorMessage,
        previewExcerpt: importedFiles.previewExcerpt,
        extractedSummary: importedFiles.extractedSummary,
        canRetry: importedFiles.rawPayloadBase64,
        createdAt: importedFiles.createdAt,
        processedAt: importedFiles.processedAt,
      })
      .from(importedFiles)
      .where(eq(importedFiles.userId, user.id))
      .orderBy(desc(importedFiles.createdAt));

    res.json({
      files: rows.map((r) => ({ ...r, canRetry: Boolean(r.canRetry) })),
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/uploads/:fileId/retry', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const fileId = Number(req.params['fileId']);
    const [row] = await db
      .select()
      .from(importedFiles)
      .where(and(eq(importedFiles.id, fileId), eq(importedFiles.userId, user.id)));

    if (!row) return res.status(404).json({ error: 'Import record not found.' });
    if (!row.rawPayloadBase64) {
      return res.status(400).json({ error: 'File payload was too large to retain for auto-retry; please re-upload.' });
    }

    const buffer = Buffer.from(row.rawPayloadBase64, 'base64');
    if (row.sourcePlatform === 'linkedin') {
      const result = await processLinkedInImport({
        userId: user.id,
        mode: user.activeMode === 'team' ? 'team' : 'individual',
        year: user.activeYear || 2026,
        fileName: row.fileName,
        mimeType: row.mimeType,
        buffer,
        forceRetryFileId: row.id,
      });
      return res.json({ result });
    }
    if (isNonLinkedInSocialPlatform(row.sourcePlatform)) {
      const result = await processSocialPlatformImport({
        userId: user.id,
        platform: row.sourcePlatform,
        mode: user.activeMode === 'team' ? 'team' : 'individual',
        year: user.activeYear || 2026,
        fileName: row.fileName,
        mimeType: row.mimeType,
        buffer,
        forceRetryFileId: row.id,
      });
      return res.json({ result });
    }
    const result = await processUploadedBuffer(
      row.fileName,
      row.mimeType,
      buffer,
      {
        userId: user.id,
        mode: user.activeMode === 'team' ? 'team' : 'individual',
        year: user.activeYear || 2026,
        category: row.category as ImportCategory,
        lane: row.lane,
        sourcePlatform: row.sourcePlatform,
        privacyClassification: row.privacyClassification === 'public' ? 'public' : 'private',
      },
      row.id
    );
    res.json({ result });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.delete('/api/uploads/:fileId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const fileId = Number(req.params['fileId']);
    await deleteLinkedInFileAndEvents(user.id, fileId);
    await writeAuditLog({
      userId: user.id,
      action: 'delete_import',
      resourceType: 'imported_files',
      resourceId: String(fileId),
    });
    res.json({ ok: true });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Dedicated Import LinkedIn History Endpoints (No Sign-in / No Scraping) ----------
const linkedinUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 10 },
});

app.post('/api/linkedin/import', requireAuth, uploadEndpointLimiter, linkedinUpload.array('files', 10), async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'Please select a LinkedIn ZIP, CSV, JSON, HTML, or PDF file to import.' });
    }
    const mode: 'individual' | 'team' = req.body?.mode === 'team' ? 'team' : 'individual';
    const year = Number(req.body?.year) || user.activeYear || 2026;

    const outcomes = [];
    for (const file of files) {
      const outcome = await processLinkedInImport({
        userId: user.id,
        mode,
        year,
        fileName: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
      });
      outcomes.push(outcome);
    }

    await writeAuditLog({
      userId: user.id,
      action: 'linkedin_import',
      resourceType: 'imported_files',
      details: { count: files.length, fileNames: files.map((f) => f.originalname) },
    });

    const summary = await getLinkedInSummary(user.id);
    res.json({ outcomes, summary });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/linkedin/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const summary = await getLinkedInSummary(user.id);
    res.json(summary);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/linkedin/analyze', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const analysis = await generateLinkedInAnalysis(user.id, year);
    res.json({ analysis });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.delete('/api/linkedin/data', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    await clearAllLinkedInData(user.id);
    await writeAuditLog({
      userId: user.id,
      action: 'linkedin_clear_all',
      resourceType: 'normalized_events',
    });
    res.json({ ok: true });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Unified Social Import History Endpoints (LinkedIn + Instagram Mandatory; FB/YT/Threads/X Optional) ----------
app.get('/api/social-imports/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const overview = await getSocialHubOverview(user.id);
    res.json(overview);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/social-imports/:platform/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const platform = String(req.params['platform'] || '');
    if (!isSocialExportPlatform(platform)) {
      return res.status(400).json({ error: 'Unsupported social export platform.' });
    }
    if (platform === 'linkedin') {
      const summary = await getLinkedInSummary(user.id);
      return res.json(summary);
    }
    const summary = await getSocialPlatformSummary(user.id, platform);
    res.json(summary);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post(
  '/api/social-imports/:platform/import',
  requireAuth,
  uploadEndpointLimiter,
  linkedinUpload.array('files', 10),
  async (req: AuthRequest, res) => {
    try {
      const user = await resolveDbUser(req);
      const platform = String(req.params['platform'] || '');
      if (!isSocialExportPlatform(platform)) {
        return res.status(400).json({ error: 'Unsupported social export platform.' });
      }
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files || files.length === 0) {
        return res.status(400).json({ error: 'Please select at least one export file to import.' });
      }
      const mode: 'individual' | 'team' = req.body?.mode === 'team' ? 'team' : 'individual';
      const year = Number(req.body?.year) || user.activeYear || 2026;

      if (platform === 'linkedin') {
        const outcomes = [];
        for (const file of files) {
          outcomes.push(
            await processLinkedInImport({
              userId: user.id,
              mode,
              year,
              fileName: file.originalname,
              mimeType: file.mimetype,
              buffer: file.buffer,
            })
          );
        }
        await writeAuditLog({
          userId: user.id,
          action: 'social_import_linkedin',
          resourceType: 'imported_files',
          details: { count: files.length },
        });
        const [summary, overview] = await Promise.all([
          getLinkedInSummary(user.id),
          getSocialHubOverview(user.id),
        ]);
        return res.json({ outcomes, summary, overview });
      }

      const outcomes = [];
      for (const file of files) {
        outcomes.push(
          await processSocialPlatformImport({
            userId: user.id,
            platform,
            mode,
            year,
            fileName: file.originalname,
            mimeType: file.mimetype,
            buffer: file.buffer,
          })
        );
      }
      await writeAuditLog({
        userId: user.id,
        action: `social_import_${platform}`,
        resourceType: 'imported_files',
        details: { count: files.length },
      });
      const [summary, overview] = await Promise.all([
        getSocialPlatformSummary(user.id, platform),
        getSocialHubOverview(user.id),
      ]);
      res.json({ outcomes, summary, overview });
    } catch (err) {
      handleApiError(res, err);
    }
  }
);

app.post('/api/social-imports/:platform/analyze', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const platform = String(req.params['platform'] || '');
    if (!isSocialExportPlatform(platform)) {
      return res.status(400).json({ error: 'Unsupported social export platform.' });
    }
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const analysis =
      platform === 'linkedin'
        ? await generateLinkedInAnalysis(user.id, year)
        : await generateSocialPlatformAnalysis(user.id, platform, year);
    res.json({ analysis });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.delete('/api/social-imports/:platform/data', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const platform = String(req.params['platform'] || '');
    if (!isSocialExportPlatform(platform)) {
      return res.status(400).json({ error: 'Unsupported social export platform.' });
    }
    await clearSocialPlatformData(user.id, platform);
    await writeAuditLog({
      userId: user.id,
      action: `social_clear_${platform}`,
      resourceType: 'normalized_events',
    });
    const overview = await getSocialHubOverview(user.id);
    res.json({ ok: true, overview });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Financial Processing & Transaction Review ----------
app.get('/api/transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db
      .select()
      .from(financialTransactions)
      .where(eq(financialTransactions.userId, user.id))
      .orderBy(desc(financialTransactions.txDate), desc(financialTransactions.id));

    const summary = computeFinancialIntelligence(rows);
    res.json({ transactions: rows, summary, categories: FINANCIAL_CATEGORIES });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.patch('/api/transactions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const txId = Number(req.params['id']);
    const { category, isTransfer, privacyClassification, userConfirmed } = req.body ?? {};

    const [existing] = await db
      .select()
      .from(financialTransactions)
      .where(and(eq(financialTransactions.id, txId), eq(financialTransactions.userId, user.id)));
    if (!existing) return res.status(404).json({ error: 'Transaction not found.' });

    const nextCategory =
      typeof category === 'string' && FINANCIAL_CATEGORIES.includes(category as (typeof FINANCIAL_CATEGORIES)[number])
        ? category
        : existing.category;
    const nextIsTransfer =
      typeof isTransfer === 'boolean' ? isTransfer : nextCategory === 'Transfers' ? true : existing.isTransfer;
    const nextPrivacy =
      privacyClassification === 'public' || privacyClassification === 'private'
        ? privacyClassification
        : existing.privacyClassification;

    const [updated] = await db
      .update(financialTransactions)
      .set({
        category: nextCategory,
        isTransfer: nextIsTransfer,
        privacyClassification: nextPrivacy,
        needsReview: false,
        userConfirmed: typeof userConfirmed === 'boolean' ? userConfirmed : true,
      })
      .where(and(eq(financialTransactions.id, txId), eq(financialTransactions.userId, user.id)))
      .returning();

    // Reflect user confirmation in normalized_events
    await db
      .update(normalizedEvents)
      .set({
        confidence: 'user_confirmed',
        verificationStatus: 'user_confirmed',
        privacyClassification: nextPrivacy,
        description: `${nextCategory} · ${Number(updated.amount) >= 0 ? '+' : ''}${Number(updated.amount).toFixed(2)} ${updated.currency}${nextIsTransfer ? ' (Transfer excluded from totals)' : ''}`,
      })
      .where(
        and(
          eq(normalizedEvents.userId, user.id),
          eq(normalizedEvents.sourceRecordId, existing.dedupKey.slice(0, 40))
        )
      );

    res.json({ transaction: updated });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Normalized Events ----------
app.get('/api/events', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db
      .select()
      .from(normalizedEvents)
      .where(eq(normalizedEvents.userId, user.id))
      .orderBy(desc(normalizedEvents.eventDate));
    res.json({ events: rows });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Live Data Coverage & Intelligent Collection Assistant ----------
app.get('/api/coverage', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const mode = req.query['mode'] === 'team' ? 'team' : req.query['mode'] === 'individual' ? 'individual' : (user.activeMode === 'team' ? 'team' : 'individual');
    const year = Number(req.query['year']) || user.activeYear || 2026;
    const coverage = await assessUserCoverage(user.id, mode, year);
    res.json(coverage);
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Social Connections Manager & OAuth Gateway ----------
app.get('/api/connections', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const connections = await db
      .select()
      .from(socialConnections)
      .where(eq(socialConnections.userId, user.id))
      .orderBy(desc(socialConnections.updatedAt));

    const logs = await db
      .select()
      .from(socialSyncLogs)
      .where(eq(socialSyncLogs.userId, user.id))
      .orderBy(desc(socialSyncLogs.startedAt))
      .limit(20);

    res.json({
      connections,
      syncLogs: logs,
      oauthConfigured: {
        instagram: SOCIAL_ADAPTERS.instagram.isConfigured(),
        linkedin: SOCIAL_ADAPTERS.linkedin.isConfigured(),
        google_workspace: true,
      },
      stagedPlatforms: STAGED_PLATFORM_CATALOG,
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/oauth/:platform/url', requireAuth, async (req: AuthRequest, res) => {
  try {
    const platform = req.params['platform'];
    if (platform !== 'instagram' && platform !== 'linkedin') {
      return res.status(400).json({ error: `OAuth not supported for platform: ${platform}` });
    }
    const adapter = SOCIAL_ADAPTERS[platform];
    if (!adapter.isConfigured()) {
      const envPrefix = platform === 'instagram' ? 'INSTAGRAM' : 'LINKEDIN';
      return res.status(400).json({
        error: `${platform} OAuth credentials (${envPrefix}_CLIENT_ID / ${envPrefix}_CLIENT_SECRET) are not configured in Settings > Secrets yet. You can upload a ${platform} export file right now.`,
        code: 'OAUTH_NOT_CONFIGURED',
      });
    }

    const user = await resolveDbUser(req);
    const { state, nonce } = createOAuthState({
      platform,
      firebaseUid: user.uid,
      userId: user.id,
    });

    res.cookie(OAUTH_STATE_COOKIE_NAME, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: `/auth/callback/${platform}`,
      maxAge: 10 * 60 * 1000,
    });

    res.json({ url: adapter.initiateAuthorization(state) });
  } catch (err) {
    handleApiError(res, err);
  }
});

for (const platform of ['instagram', 'linkedin'] as const) {
  app.get([`/auth/callback/${platform}`, `/auth/callback/${platform}/`], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const nonce = req.cookies?.[OAUTH_STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(OAUTH_STATE_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: `/auth/callback/${platform}`,
    });

    const pending = consumeOAuthState(state, nonce, platform);
    if (error || !code || !pending) {
      return res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            success: false,
            platform,
            errorMessage: error || 'Invalid or expired authorization state.',
          })
        );
    }

    try {
      const adapter = SOCIAL_ADAPTERS[platform];
      const tokenPayload = await adapter.handleCallback(code);
      const profile = await adapter.retrieveAccountProfile(tokenPayload.accessToken);
      const conn = await upsertConnectedSocialAccount({
        userId: pending.userId,
        platform,
        profile,
        accessToken: tokenPayload.accessToken,
        refreshToken: tokenPayload.refreshToken,
        expiresInSeconds: tokenPayload.expiresInSeconds,
        grantedPermissions: tokenPayload.grantedPermissions,
      });

      // Trigger immediate initial historical backfill
      await adapter.synchronizeUpdates(conn.id, pending.userId, 'individual');
      await writeAuditLog({
        userId: pending.userId,
        action: 'oauth_connected',
        resourceType: 'social_connections',
        resourceId: String(conn.id),
        details: { platform, accountName: profile.displayName },
      });

      res.type('html').send(renderOAuthCallbackHtml({ success: true, platform }));
    } catch (err) {
      console.error(`${platform} OAuth callback error:`, err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            success: false,
            platform,
            errorMessage: err instanceof Error ? err.message : 'Token exchange failed.',
          })
        );
    }
  });
}

app.post('/api/connections/:id/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const id = Number(req.params['id']);
    const [conn] = await db
      .select()
      .from(socialConnections)
      .where(and(eq(socialConnections.id, id), eq(socialConnections.userId, user.id)));
    if (!conn) return res.status(404).json({ error: 'Connection not found.' });

    if (conn.platform === 'instagram' || conn.platform === 'linkedin') {
      const mode = user.activeMode === 'team' ? 'team' : 'individual';
      const syncRes = await SOCIAL_ADAPTERS[conn.platform].synchronizeUpdates(conn.id, user.id, mode);
      return res.json(syncRes);
    }

    return res.status(400).json({
      error: 'Use the Sync Google Workspace action (requires active Google session token).',
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/connections/:id/disconnect', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const id = Number(req.params['id']);
    const [conn] = await db
      .select()
      .from(socialConnections)
      .where(and(eq(socialConnections.id, id), eq(socialConnections.userId, user.id)));
    if (!conn) return res.status(404).json({ error: 'Connection not found.' });

    if (conn.platform === 'instagram' || conn.platform === 'linkedin') {
      await SOCIAL_ADAPTERS[conn.platform].revokeAuthorization(conn.id);
    } else {
      await db
        .update(socialConnections)
        .set({ status: 'disconnected', updatedAt: new Date() })
        .where(eq(socialConnections.id, conn.id));
    }

    await writeAuditLog({
      userId: user.id,
      action: 'disconnect_source',
      resourceType: 'social_connections',
      resourceId: String(conn.id),
      details: { platform: conn.platform },
    });

    res.json({ ok: true });
  } catch (err) {
    handleApiError(res, err);
  }
});

function extractGoogleAccessToken(req: express.Request): string {
  const bodyToken =
    req.body && typeof req.body === 'object' && typeof (req.body as { googleAccessToken?: unknown }).googleAccessToken === 'string'
      ? (req.body as { googleAccessToken: string }).googleAccessToken.trim()
      : '';
  if (bodyToken) return bodyToken;

  const safeHeaderToken = req.header('X-Workspace-Access-Token')?.trim();
  if (safeHeaderToken) return safeHeaderToken;

  // Fallback for local/legacy callers; cloud edge proxies may strip X-Google-* headers
  const legacyHeaderToken = req.header('X-Google-Access-Token')?.trim();
  return legacyHeaderToken || '';
}

function googleServiceLabel(service: string): string {
  const labels: Record<string, string> = {
    drive: 'Google Drive',
    tasks: 'Google Tasks',
    calendar: 'Google Calendar',
    photos: 'Google Photos',
    gmail: 'Gmail',
  };
  return labels[service] || service;
}

// Live Google Workspace Sync using client-provided short-lived token (body or safe header)
app.post('/api/google-workspace/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const googleToken = extractGoogleAccessToken(req);
    if (!googleToken) {
      return res.status(401).json({
        error: 'Google Workspace access token missing. Please reconnect with Google to authorize Calendar, Gmail, and Drive.',
        code: 'WORKSPACE_TOKEN_MISSING',
      });
    }
    const mode = req.body?.mode === 'team' ? 'team' : 'individual';
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const syncRes = await syncGoogleWorkspaceData({
      userId: user.id,
      email: user.email,
      googleAccessToken: googleToken,
      year,
      mode,
    });
    res.json(syncRes);
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Per-Service Google Suite Endpoints (Drive, Tasks, Calendar, Photos Picker + Takeout, Gmail) ----------
const takeoutUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
});

app.get('/api/google/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const year = Number(req.query['year']) || user.activeYear || 2026;
    const status = await getGoogleSuiteStatus(user.id, year);
    res.json(status);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/google/:service/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const service = String(req.params['service'] || '');
    if (!isGoogleServiceKey(service) || service === 'photos') {
      return res.status(400).json({ error: 'Invalid Google service sync target.' });
    }
    const accessToken = extractGoogleAccessToken(req);
    if (!accessToken) {
      return res.status(401).json({
        error: `Please authorize ${googleServiceLabel(service)} first to grant temporary read-only access.`,
        code: 'GOOGLE_TOKEN_MISSING',
      });
    }
    const year = Number(req.body?.year) || user.activeYear || 2026;

    let result;
    if (service === 'drive') {
      result = await syncGoogleDrive({ userId: user.id, accessToken, year, accountEmail: user.email });
    } else if (service === 'tasks') {
      result = await syncGoogleTasks({ userId: user.id, accessToken, year, accountEmail: user.email });
    } else if (service === 'calendar') {
      result = await syncGoogleCalendar({ userId: user.id, accessToken, year, accountEmail: user.email });
    } else {
      result = await syncGmailMetadata({ userId: user.id, accessToken, year, accountEmail: user.email });
    }

    await writeAuditLog({
      userId: user.id,
      action: `google_sync_${service}`,
      resourceType: 'normalized_events',
      details: { year, fetched: result.fetched },
    });

    const suite = await getGoogleSuiteStatus(user.id, year);
    res.json({ result, suite });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/google/photos/picker/session', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveDbUser(req);
    const accessToken = extractGoogleAccessToken(req);
    if (!accessToken) {
      return res.status(401).json({
        error: 'Please authorize Google Photos first to open the Photos Picker.',
        code: 'GOOGLE_TOKEN_MISSING',
      });
    }
    const session = await createPhotosPickerSession(accessToken);
    res.json({ session });
  } catch (err) {
    handleApiError(res, err);
  }
});

// Proxy-safe POST status polling route (avoids stripped X-Google-* headers on GET)
app.post('/api/google/photos/picker/session/:sessionId/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveDbUser(req);
    const accessToken = extractGoogleAccessToken(req);
    if (!accessToken) {
      return res.status(401).json({ error: 'Google Photos authorization expired.', code: 'GOOGLE_TOKEN_MISSING' });
    }
    const session = await getPhotosPickerSession(accessToken, String(req.params['sessionId']));
    res.json({ session });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/google/photos/picker/session/:sessionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveDbUser(req);
    const accessToken = extractGoogleAccessToken(req);
    if (!accessToken) {
      return res.status(401).json({ error: 'Google Photos authorization expired.', code: 'GOOGLE_TOKEN_MISSING' });
    }
    const session = await getPhotosPickerSession(accessToken, String(req.params['sessionId']));
    res.json({ session });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/google/photos/picker/session/:sessionId/ingest', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const accessToken = extractGoogleAccessToken(req);
    if (!accessToken) {
      return res.status(401).json({ error: 'Google Photos authorization expired.', code: 'GOOGLE_TOKEN_MISSING' });
    }
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const result = await ingestPhotosPickerSession({
      userId: user.id,
      accessToken,
      sessionId: String(req.params['sessionId']),
      year,
      accountEmail: user.email,
    });
    const suite = await getGoogleSuiteStatus(user.id, year);
    res.json({ result, suite });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/google/photos/takeout', requireAuth, uploadEndpointLimiter, takeoutUpload.single('file'), async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'Please select a Google Takeout Photos ZIP or JSON file.' });
    }
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const result = await importGooglePhotosTakeout({
      userId: user.id,
      year,
      fileName: file.originalname,
      buffer: file.buffer,
    });
    const suite = await getGoogleSuiteStatus(user.id, year);
    res.json({ result, suite });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/google/:service/disconnect', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const service = String(req.params['service'] || '');
    if (!isGoogleServiceKey(service)) {
      return res.status(400).json({ error: 'Invalid Google service key.' });
    }
    const removeRecords = Boolean(req.body?.removeRecords);
    const year = Number(req.body?.year) || user.activeYear || 2026;
    await disconnectGoogleService(user.id, service, removeRecords);
    await writeAuditLog({
      userId: user.id,
      action: `google_disconnect_${service}`,
      resourceType: 'social_connections',
      details: { removeRecords },
    });
    const suite = await getGoogleSuiteStatus(user.id, year);
    res.json({ ok: true, suite });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Saved Review Analyses & AI Synthesis Engine ----------
app.get('/api/reviews', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const mode = req.query['mode'] === 'team' ? 'team' : 'individual';
    const year = Number(req.query['year']) || user.activeYear || 2026;
    const [row] = await db
      .select()
      .from(reviewAnalyses)
      .where(
        and(
          eq(reviewAnalyses.userId, user.id),
          eq(reviewAnalyses.mode, mode),
          eq(reviewAnalyses.year, year)
        )
      );
    res.json({ review: row ?? null });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/analyze-year', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const { mode, year, ownerLabel } = req.body ?? {};
    const safeMode: 'individual' | 'team' = mode === 'team' ? 'team' : 'individual';
    const safeYear = Number(year) || user.activeYear || 2026;

    // Fetch real normalized events, transactions, coverage, goal profile, and check-ins from PostgreSQL
    const [events, txRows, coverage, goalRows, checkinRows] = await Promise.all([
      db
        .select()
        .from(normalizedEvents)
        .where(eq(normalizedEvents.userId, user.id))
        .orderBy(desc(normalizedEvents.eventDate)),
      db
        .select()
        .from(financialTransactions)
        .where(eq(financialTransactions.userId, user.id)),
      assessUserCoverage(user.id, safeMode, safeYear),
      db
        .select()
        .from(userGoalProfiles)
        .where(and(eq(userGoalProfiles.userId, user.id), eq(userGoalProfiles.year, safeYear)))
        .limit(1),
      db
        .select()
        .from(weeklyCheckins)
        .where(and(eq(weeklyCheckins.userId, user.id), eq(weeklyCheckins.year, safeYear)))
        .orderBy(desc(weeklyCheckins.checkinDate))
        .limit(16),
    ]);

    const yearEvents = events.filter((e) => e.eventDate.startsWith(`${safeYear}-`)).slice(0, 140);
    if (yearEvents.length === 0 && checkinRows.length === 0) {
      return res.status(400).json({
        error: `No ${safeYear} records found yet. Connect Google services, upload notes/scribbles/voice memos/receipts, or log a weekly check-in first.`,
      });
    }

    const finSummary = computeFinancialIntelligence(txRows.filter((t) => t.txDate.startsWith(`${safeYear}-`)));
    const validLanes =
      safeMode === 'individual'
        ? ['Money', 'Work', 'Public', 'Life', 'Self']
        : ['Revenue', 'Delivery', 'People', 'Customers', 'Decisions'];

    const missingLanes = coverage.lanes.filter((l) => l.status === 'MISSING').map((l) => l.lane);
    const weakLanes = coverage.lanes.filter((l) => l.status === 'PARTIAL').map((l) => l.lane);
    const goalProfile = goalRows[0] ?? null;

    // Pull semantically relevant RAG memory chunks spanning all uploaded sources
    let ragContextChunks: Awaited<ReturnType<typeof searchMemoryChunks>> = [];
    try {
      ragContextChunks = await searchMemoryChunks({
        userId: user.id,
        query: `turning points, lessons, goals, energy, finances, key decisions, ${safeYear}`,
        year: safeYear,
        limit: 12,
      });
    } catch {
      ragContextChunks = [];
    }

    const ai = getAiClient();
    const systemInstruction = `You are Lifemaxxing AI, an honest Year-in-Review Analyst.
Mode: ${safeMode === 'individual' ? 'Individual Year Review' : 'Team / Organizational Season Review'}.
Year: ${safeYear}. Subject: ${ownerLabel || user.displayName || user.email}.

NON-NEGOTIABLE RULES:
1. Cite specific evidence from the provided database records: sourcePlatform + eventDate + exact evidenceQuote/evidenceRef.
2. Never invent events, numbers, moods, or motives. If evidence is thin, admit it plainly.
3. Label confidence on every claim: "strong" / "weak" / "guess".
4. Build cross-source chains (decision -> consequence -> cost -> mood -> next_decision) naming real sources.
5. Public vs private: if both public social records and private records exist, create a "public_private_gap" insight contrasting both sides respectfully.
6. Coverage honesty: missing lanes are [${missingLanes.join(', ') || 'none'}]; weak lanes are [${weakLanes.join(', ') || 'none'}].
7. Flag up to 7 turning points and 2-5 pattern bands. Grade all 12 months in "monthGrades".
8. Preserve privacy flags: events with privacyClassification "private" MUST yield private: true.
9. Next-Year Plan milestones must trace to exact insight IDs. Realistic over ambitious.`;

    const schema = {
      type: 'object',
      properties: {
        summary: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            narrative: { type: 'string' },
            dominantArc: { type: 'string' },
            coverageHonestyNote: { type: 'string' },
            directorNote: { type: 'string' },
          },
          required: ['headline', 'narrative', 'dominantArc', 'coverageHonestyNote', 'directorNote'],
        },
        monthGrades: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              month: { type: 'integer' },
              grade: { type: 'string', enum: ['warm', 'neutral', 'drain'] },
              caption: { type: 'string' },
            },
            required: ['month', 'grade', 'caption'],
          },
        },
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              date: { type: 'string' },
              month: { type: 'integer' },
              week: { type: 'integer' },
              lane: { type: 'string', enum: validLanes },
              title: { type: 'string' },
              whatHappened: { type: 'string' },
              sourceName: { type: 'string' },
              sourceId: { type: 'string' },
              exactQuote: { type: 'string' },
              confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
              impact: { type: 'integer' },
              isTurningPoint: { type: 'boolean' },
              turningPointRank: { type: 'integer' },
              ledToIds: { type: 'array', items: { type: 'string' } },
              causedByIds: { type: 'array', items: { type: 'string' } },
              causalNote: { type: 'string' },
              private: { type: 'boolean' },
            },
            required: ['id', 'date', 'month', 'week', 'lane', 'title', 'whatHappened', 'sourceName', 'sourceId', 'exactQuote', 'confidence', 'impact', 'isTurningPoint', 'ledToIds', 'causedByIds', 'private'],
          },
        },
        chains: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              title: { type: 'string' },
              narrative: { type: 'string' },
              confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
              links: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    stepType: { type: 'string', enum: ['decision', 'consequence', 'cost', 'mood', 'next_decision'] },
                    nodeId: { type: 'string' },
                    sourceName: { type: 'string' },
                    lane: { type: 'string', enum: validLanes },
                    date: { type: 'string' },
                    summary: { type: 'string' },
                  },
                  required: ['stepType', 'nodeId', 'sourceName', 'lane', 'date', 'summary'],
                },
              },
            },
            required: ['id', 'title', 'narrative', 'confidence', 'links'],
          },
        },
        patternBands: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              startDate: { type: 'string' },
              endDate: { type: 'string' },
              startMonth: { type: 'integer' },
              endMonth: { type: 'integer' },
              zoneType: { type: 'string', enum: ['building', 'drain', 'drift', 'surge', 'reset'] },
              lane: { type: 'string' },
              description: { type: 'string' },
              evidenceNodeIds: { type: 'array', items: { type: 'string' } },
              confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
            },
            required: ['id', 'label', 'startDate', 'endDate', 'startMonth', 'endMonth', 'zoneType', 'lane', 'description', 'evidenceNodeIds', 'confidence'],
          },
        },
        insights: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              category: { type: 'string', enum: ['pattern', 'turning_point', 'blind_spot', 'public_private_gap'] },
              title: { type: 'string' },
              claim: { type: 'string' },
              nuance: { type: 'string' },
              confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
              evidenceGapNote: { type: 'string' },
              evidenceSummary: { type: 'string' },
              evidenceNodeIds: { type: 'array', items: { type: 'string' } },
              publicClaim: { type: 'string' },
              privateReality: { type: 'string' },
            },
            required: ['id', 'category', 'title', 'claim', 'nuance', 'confidence', 'evidenceSummary', 'evidenceNodeIds'],
          },
        },
        nextYearPlan: {
          type: 'object',
          properties: {
            thesis: { type: 'string' },
            quarterlyMilestones: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  quarter: { type: 'string', enum: ['Q1', 'Q2', 'Q3', 'Q4'] },
                  theme: { type: 'string' },
                  focus: { type: 'string' },
                  goalLabel: { type: 'string' },
                  milestones: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        action: { type: 'string' },
                        targetMetric: { type: 'string' },
                        linkedInsightId: { type: 'string' },
                        linkedInsightTitle: { type: 'string' },
                        lane: { type: 'string', enum: validLanes },
                        originTag: { type: 'string', enum: ['From History', 'Wants', 'Uses Asset', 'Acquires'] },
                        pillarNote: { type: 'string' },
                      },
                      required: ['id', 'action', 'targetMetric', 'linkedInsightId', 'linkedInsightTitle', 'lane', 'originTag'],
                    },
                  },
                },
                required: ['quarter', 'theme', 'focus', 'milestones'],
              },
            },
            weeklyRhythm: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  day: { type: 'string', enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
                  block: { type: 'string' },
                  lane: { type: 'string', enum: validLanes },
                  intensity: { type: 'integer' },
                },
                required: ['day', 'block', 'lane', 'intensity'],
              },
            },
            habitSystems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  cadence: { type: 'string' },
                  lane: { type: 'string', enum: validLanes },
                  trigger: { type: 'string' },
                  why: { type: 'string' },
                },
                required: ['id', 'title', 'cadence', 'lane', 'trigger', 'why'],
              },
            },
          },
          required: ['thesis', 'quarterlyMilestones'],
        },
        ...(safeMode === 'team'
          ? {
              boardReport: {
                type: 'object',
                properties: {
                  executiveSummary: { type: 'string' },
                  wins: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        title: { type: 'string' },
                        detail: { type: 'string' },
                        metric: { type: 'string' },
                        linkedNodeIds: { type: 'array', items: { type: 'string' } },
                      },
                      required: ['title', 'detail', 'metric', 'linkedNodeIds'],
                    },
                  },
                  misses: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        title: { type: 'string' },
                        rootCause: { type: 'string' },
                        linkedNodeIds: { type: 'array', items: { type: 'string' } },
                      },
                      required: ['title', 'rootCause', 'linkedNodeIds'],
                    },
                  },
                  structuralRisks: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        risk: { type: 'string' },
                        severity: { type: 'string', enum: ['high', 'medium', 'low'] },
                        mitigation: { type: 'string' },
                      },
                      required: ['risk', 'severity', 'mitigation'],
                    },
                  },
                  capitalAndTimeAllocation: { type: 'string' },
                  boardRecommendations: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        action: { type: 'string' },
                        owner: { type: 'string' },
                        horizon: { type: 'string' },
                        linkedInsightId: { type: 'string' },
                      },
                      required: ['action', 'owner', 'horizon', 'linkedInsightId'],
                    },
                  },
                },
                required: ['executiveSummary', 'wins', 'misses', 'structuralRisks', 'capitalAndTimeAllocation', 'boardRecommendations'],
              },
            }
          : {}),
      },
      required: ['summary', 'monthGrades', 'nodes', 'chains', 'patternBands', 'insights', 'nextYearPlan', ...(safeMode === 'team' ? ['boardReport'] : [])],
    };

    const compactEvents = yearEvents.map((e) => ({
      date: e.eventDate,
      lane: e.category,
      source: e.sourcePlatform,
      origin: e.originType,
      title: e.title,
      desc: e.description,
      evidenceRef: e.evidenceRef,
      quote: e.evidenceQuote,
      privacy: e.privacyClassification,
    }));

    const googleSuite = await getGoogleSuiteStatus(user.id, safeYear);
    const googleSummary = googleSuite.services.map((s) => ({
      service: s.name,
      status: s.status,
      recordsInYear: s.yearRecords,
      dateSpan: s.dateRangeStart ? `${s.dateRangeStart}..${s.dateRangeEnd}` : null,
    }));

    const interaction = await withGeminiRetry(() =>
      ai.interactions.create({
        model: GEMINI_MODEL_ID,
        system_instruction: `${systemInstruction}
10. Connected Google Services status: ${JSON.stringify(googleSummary)}. Explicitly mention which Google services were synced and which were not connected in coverageHonestyNote.
11. Four-Pillar Next-Year Planning: Build nextYearPlan around ALL FOUR pillars together: (a) What Happened (events & RAG memory), (b) What the User Wants, (c) What the User Already Has (assets), and (d) What the User Can Realistically Acquire. Tag every milestone with originTag ("From History" | "Wants" | "Uses Asset" | "Acquires") and include practical weeklyRhythm (7 days) + 3-5 habitSystems.`,
        input: `Financial Intelligence Summary:\n${JSON.stringify(finSummary)}\n\nGoogle Suite Coverage:\n${JSON.stringify(googleSummary)}\n\nUser Four-Pillar Goal Profile (Wants / Assets / Acquisitions / Constraints):\n${JSON.stringify(goalProfile || { note: 'No goal profile saved yet — infer conservatively from history and mention adding Goals Profile.' })}\n\nWeekly Check-ins (${checkinRows.length}):\n${JSON.stringify(checkinRows.slice(0, 8).map((c) => ({ date: c.checkinDate, week: c.weekNumber, energy: c.energyScore, wins: c.winsNote, blocker: c.blockerNote, focus: c.focusNote })))}\n\nRAG Semantic Memory Excerpts (${ragContextChunks.length}):\n${JSON.stringify(ragContextChunks.map((c) => ({ source: c.sourceLabel, type: c.sourceType, date: c.eventDate, lane: c.lane, excerpt: c.content.slice(0, 320) })))}\n\nNormalized Verified Events (${compactEvents.length} rows):\n${JSON.stringify(compactEvents)}`,
        generation_config: { thinking_level: 'medium' },
        store: false,
        response_format: { type: 'text', mime_type: 'application/json', schema },
      })
    );

    const parsed = parseJsonOutput<Record<string, unknown>>(interaction.output_text);
    const analysis = {
      year: safeYear,
      mode: safeMode,
      ownerLabel: ownerLabel || user.ownerLabel || user.displayName || user.email,
      analyzedAt: new Date().toISOString(),
      ...parsed,
    };

    await db
      .insert(reviewAnalyses)
      .values({
        userId: user.id,
        mode: safeMode,
        year: safeYear,
        ownerLabel: String(analysis.ownerLabel),
        analysisJson: analysis,
        askHistoryJson: [],
        revisionCount: 0,
      })
      .onConflictDoUpdate({
        target: [reviewAnalyses.userId, reviewAnalyses.mode, reviewAnalyses.year],
        set: {
          ownerLabel: String(analysis.ownerLabel),
          analysisJson: analysis,
          updatedAt: new Date(),
        },
      });

    res.json(analysis);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/ask', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const { mode, question, timelineContext, history, model, persona } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Question cannot be empty.' });
    }
    const safeYear = Number(req.body?.year) || user.activeYear || 2026;
    const allowedModels = new Set([
      GEMINI_MODEL_ID,
      GEMINI_HELIUM_MODEL_ID,
      GEMINI_FLASH_LITE_MODEL_ID,
      GEMINI_NEON_MODEL_ID,
      GEMINI_CARBON_MODEL_ID,
    ]);
    const selectedModel = typeof model === 'string' && allowedModels.has(model) ? model : GEMINI_HELIUM_MODEL_ID;
    const thinkingLevel =
      selectedModel === GEMINI_FLASH_LITE_MODEL_ID
        ? 'minimal'
        : selectedModel === GEMINI_CARBON_MODEL_ID || selectedModel === GEMINI_NEON_MODEL_ID
        ? 'medium'
        : 'low';

    const PERSONA_PROMPTS: Record<string, string> = {
      life_analyst:
        'You are Lifemaxxing AI, an honest, warm, evidence-first personal year-in-review analyst.',
      financial_coach:
        'You are a pragmatic personal finance analyst grounded strictly in the user’s uploaded statements, receipts, and diary context. Never recommend regulated investment products; focus on patterns, runway, and spending habits.',
      career_strategist:
        'You are a candid career and execution strategist evaluating deep work, commitments, turning points, and leverage using the user’s own records.',
      honest_critic:
        'You are a rigorous, respectful skeptic looking for blind spots, public-vs-private contradictions, and unverified assumptions in the user’s records.',
    };
    const safePersona = typeof persona === 'string' && persona in PERSONA_PROMPTS ? persona : 'life_analyst';

    let ragHits: Awaited<ReturnType<typeof searchMemoryChunks>> = [];
    try {
      ragHits = await searchMemoryChunks({
        userId: user.id,
        query: question.trim(),
        year: safeYear,
        limit: 8,
      });
    } catch {
      ragHits = [];
    }

    const ai = getAiClient();
    const schema = {
      type: 'object',
      properties: {
        answer: { type: 'string' },
        confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
        evidenceGapWarning: { type: 'string' },
        citations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              nodeId: { type: 'string' },
              nodeTitle: { type: 'string' },
              date: { type: 'string' },
              relevance: { type: 'string' },
            },
            required: ['nodeId', 'nodeTitle', 'date', 'relevance'],
          },
        },
        followUpQuestions: { type: 'array', items: { type: 'string' } },
      },
      required: ['answer', 'confidence', 'citations', 'followUpQuestions'],
    };

    const interaction = await withGeminiRetry(() =>
      ai.interactions.create({
        model: selectedModel,
        system_instruction: `${PERSONA_PROMPTS[safePersona]} Answer over the user's private ${mode || 'individual'} year review AND unified pgvector RAG memory (scribbles, notes, voice transcripts, call recordings, receipts, documents, screenshots, Google Suite, social exports, check-ins). Cite real source names, dates, or node IDs. Never invent facts. State gaps honestly.`,
        input: `RAG Memory Matches (${ragHits.length}):\n${JSON.stringify(ragHits.map((h) => ({ id: `rag-${h.id}`, source: h.sourceLabel, type: h.sourceType, date: h.eventDate, lane: h.lane, similarity: h.similarity, excerpt: h.content.slice(0, 420) })))}\n\nTimeline Context:\n${JSON.stringify(timelineContext || {})}\n\nHistory:\n${JSON.stringify((Array.isArray(history) ? history : []).slice(-8))}\n\nQuestion: ${question.trim()}`,
        generation_config: { thinking_level: thinkingLevel },
        store: false,
        response_format: { type: 'text', mime_type: 'application/json', schema },
      })
    );
    const parsedAnswer = parseJsonOutput<Record<string, unknown>>(interaction.output_text);

    // Persist user Q&A transcript scoped to authenticated registered user
    try {
      const safeMode = mode === 'team' ? 'team' : 'individual';
      const [existing] = await db
        .select({ askHistoryJson: reviewAnalyses.askHistoryJson })
        .from(reviewAnalyses)
        .where(
          and(
            eq(reviewAnalyses.userId, user.id),
            eq(reviewAnalyses.mode, safeMode),
            eq(reviewAnalyses.year, safeYear)
          )
        );
      if (existing) {
        const prev = Array.isArray(existing.askHistoryJson) ? existing.askHistoryJson : [];
        const next = [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', text: question.trim(), timestamp: new Date().toISOString() },
          {
            id: `a-${Date.now() + 1}`,
            role: 'analyst',
            text: String(parsedAnswer.answer || ''),
            confidence: parsedAnswer.confidence,
            evidenceGapWarning: parsedAnswer.evidenceGapWarning,
            citations: parsedAnswer.citations,
            followUpQuestions: parsedAnswer.followUpQuestions,
            timestamp: new Date().toISOString(),
          },
        ].slice(-40);
        await db
          .update(reviewAnalyses)
          .set({ askHistoryJson: next, updatedAt: new Date() })
          .where(
            and(
              eq(reviewAnalyses.userId, user.id),
              eq(reviewAnalyses.mode, safeMode),
              eq(reviewAnalyses.year, safeYear)
            )
          );
      }
    } catch {
      // non-fatal persistence fallback
    }

    res.json({ ...parsedAnswer, modelUsed: selectedModel, personaUsed: safePersona });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.delete('/api/ask/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const safeYear = Number(req.query['year']) || user.activeYear || 2026;
    const safeMode = req.query['mode'] === 'team' ? 'team' : 'individual';
    await db
      .update(reviewAnalyses)
      .set({ askHistoryJson: [], updatedAt: new Date() })
      .where(
        and(
          eq(reviewAnalyses.userId, user.id),
          eq(reviewAnalyses.mode, safeMode),
          eq(reviewAnalyses.year, safeYear)
        )
      );
    res.json({ cleared: true });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post(
  '/api/docs/analyze',
  requireAuth,
  aiEndpointLimiter,
  upload.single('file'),
  async (req: AuthRequest, res) => {
    try {
      const user = await requireRegisteredDbUser(req, res);
      if (!user) return;
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'Please attach a PDF, DOCX, XLSX, PPTX, CSV, TXT, or MD file.' });
      }
      if (!isSupportedDocFile(file.originalname)) {
        return res.status(400).json({
          error: 'Unsupported file format. Upload a .pdf, .docx, .xlsx, .pptx, .csv, .txt, or .md file.',
        });
      }
      const year = Number(req.body?.year) || user.activeYear || 2026;
      const laneRaw = typeof req.body?.lane === 'string' ? req.body.lane : '';
      const laneOverride = ['Money', 'Work', 'Public', 'Life', 'Self'].includes(laneRaw)
        ? (laneRaw as 'Money' | 'Work' | 'Public' | 'Life' | 'Self')
        : undefined;
      const privacy = req.body?.privacy === 'public' ? 'public' : 'private';
      const indexToMemory = req.body?.indexToMemory !== 'false';
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : undefined;

      const result = await analyzeOfficeDocument({
        userId: user.id,
        year,
        fileName: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
        question,
        laneOverride,
        privacyClassification: privacy,
        indexToMemory,
      });

      await writeAuditLog({
        userId: user.id,
        action: 'document_analyzed_helium',
        resourceType: 'imported_files',
        resourceId: result.fileName,
        details: { documentType: result.documentType, chunksIndexed: result.chunksIndexed, modelUsed: result.modelUsed },
      });

      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  }
);

// ---------- Deep Research Agent (deep-research-preview-04-2026) ----------
app.post('/api/research/start', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
    if (!topic || topic.length < 6) {
      return res.status(400).json({ error: 'Please enter a specific research topic (at least 6 characters).' });
    }
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const focusContext = typeof req.body?.focusContext === 'string' ? req.body.focusContext : undefined;
    const started = await startDeepResearch({ userId: user.id, topic, year, focusContext });
    await writeAuditLog({
      userId: user.id,
      action: 'deep_research_started',
      resourceType: 'research',
      resourceId: started.interactionId,
      details: { topic: topic.slice(0, 120) },
    });
    res.status(202).json(started);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.get('/api/research/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const interactionId = String(req.params['id'] || '').trim();
    if (!interactionId) {
      return res.status(400).json({ error: 'Research interaction ID is required.' });
    }
    const status = await pollDeepResearch({ userId: user.id, interactionId });
    if (!status) {
      return res.status(404).json({ error: 'Research job not found for your account.' });
    }
    res.json(status);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/research/save', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
    const reportMarkdown = typeof req.body?.reportMarkdown === 'string' ? req.body.reportMarkdown.trim() : '';
    if (!topic || !reportMarkdown) {
      return res.status(400).json({ error: 'Topic and research report content are required.' });
    }
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const laneRaw = typeof req.body?.lane === 'string' ? req.body.lane : 'Work';
    const lane = ['Money', 'Work', 'Public', 'Life', 'Self'].includes(laneRaw)
      ? (laneRaw as 'Money' | 'Work' | 'Public' | 'Life' | 'Self')
      : 'Work';
    const saved = await saveResearchToMemory({ userId: user.id, year, topic, reportMarkdown, lane });
    res.json(saved);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/challenge', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const { mode, year, insight, challengeText, allNodes, patternBands } = req.body ?? {};
    if (!insight || typeof challengeText !== 'string' || !challengeText.trim()) {
      return res.status(400).json({ error: 'Insight and challenge text are required.' });
    }
    const safeYear = Number(year) || user.activeYear || 2026;
    const safeMode = mode === 'team' ? 'team' : 'individual';
    const ai = getAiClient();
    const schema = {
      type: 'object',
      properties: {
        stance: { type: 'string', enum: ['conceded', 'partially_revised', 'defended'] },
        responseExplanation: { type: 'string' },
        updatedInsight: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            claim: { type: 'string' },
            nuance: { type: 'string' },
            confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
            evidenceSummary: { type: 'string' },
            evidenceNodeIds: { type: 'array', items: { type: 'string' } },
          },
          required: ['title', 'claim', 'nuance', 'confidence', 'evidenceSummary', 'evidenceNodeIds'],
        },
        revisionNote: { type: 'string' },
        bandAdjustment: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['none', 'rename', 'adjust_dates', 'remove'] },
            bandId: { type: 'string' },
            newLabel: { type: 'string' },
            newStartDate: { type: 'string' },
            newEndDate: { type: 'string' },
            newDescription: { type: 'string' },
          },
          required: ['action'],
        },
      },
      required: ['stance', 'responseExplanation', 'updatedInsight', 'revisionNote', 'bandAdjustment'],
    };

    const interaction = await withGeminiRetry(() =>
      ai.interactions.create({
        model: GEMINI_MODEL_ID,
        system_instruction: `You are Lifemaxxing AI in Challenge Mode (${safeMode}). Re-examine cited evidence honestly. Concede if wrong, defend with citations if right. Never flatter.`,
        input: `Insight: ${JSON.stringify(insight)}\nChallenge: "${challengeText.trim()}"\nBands: ${JSON.stringify(patternBands || [])}\nNodes: ${JSON.stringify(allNodes || [])}`,
        generation_config: { thinking_level: 'medium' },
        store: false,
        response_format: { type: 'text', mime_type: 'application/json', schema },
      })
    );
    const parsed = parseJsonOutput<Record<string, unknown>>(interaction.output_text);

    // Persist challenged insight & incremented revisionCount in PostgreSQL so edits survive reload
    try {
      const [existing] = await db
        .select()
        .from(reviewAnalyses)
        .where(
          and(
            eq(reviewAnalyses.userId, user.id),
            eq(reviewAnalyses.mode, safeMode),
            eq(reviewAnalyses.year, safeYear)
          )
        )
        .limit(1);

      if (existing && existing.analysisJson && typeof existing.analysisJson === 'object') {
        const analysis = existing.analysisJson as Record<string, unknown>;
        const targetId = String((insight as { id?: string }).id || '');
        const existingInsights = Array.isArray(analysis.insights)
          ? (analysis.insights as Array<Record<string, unknown>>)
          : [];
        const exchange = {
          id: `ch-${Date.now()}`,
          timestamp: new Date().toISOString(),
          userChallenge: challengeText.trim(),
          stance: parsed.stance,
          analystResponse: parsed.responseExplanation,
          revisionNote: parsed.revisionNote,
        };
        const updatedInsights = existingInsights.map((item) =>
          String(item.id || '') === targetId
            ? {
                ...item,
                ...(parsed.updatedInsight as Record<string, unknown>),
                revisionNote: parsed.revisionNote,
                challengeHistory: [
                  ...(Array.isArray(item.challengeHistory) ? item.challengeHistory : []),
                  exchange,
                ],
              }
            : item
        );

        let updatedBands = Array.isArray(analysis.patternBands)
          ? (analysis.patternBands as Array<Record<string, unknown>>)
          : [];
        const adj = parsed.bandAdjustment as Record<string, string> | undefined;
        if (adj && adj.action !== 'none' && adj.bandId) {
          if (adj.action === 'remove') {
            updatedBands = updatedBands.filter((b) => String(b.id) !== adj.bandId);
          } else if (adj.action === 'rename' && adj.newLabel) {
            updatedBands = updatedBands.map((b) =>
              String(b.id) === adj.bandId
                ? { ...b, label: adj.newLabel, description: adj.newDescription || b.description }
                : b
            );
          } else if (adj.action === 'adjust_dates') {
            updatedBands = updatedBands.map((b) =>
              String(b.id) === adj.bandId
                ? {
                    ...b,
                    startDate: adj.newStartDate || b.startDate,
                    endDate: adj.newEndDate || b.endDate,
                    description: adj.newDescription || b.description,
                  }
                : b
            );
          }
        }

        await db
          .update(reviewAnalyses)
          .set({
            analysisJson: { ...analysis, insights: updatedInsights, patternBands: updatedBands },
            revisionCount: (existing.revisionCount || 0) + 1,
            updatedAt: new Date(),
          })
          .where(eq(reviewAnalyses.id, existing.id));
      }
    } catch {
      // non-fatal persistence fallback
    }

    res.json(parsed);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/regenerate-plan', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const { mode, insights, patternBands, nodes, revisionCount, year } = req.body ?? {};
    const safeYear = Number(year) || user.activeYear || 2026;
    const validLanes =
      mode === 'team'
        ? ['Revenue', 'Delivery', 'People', 'Customers', 'Decisions']
        : ['Money', 'Work', 'Public', 'Life', 'Self'];

    const [goalRows] = await Promise.all([
      db
        .select()
        .from(userGoalProfiles)
        .where(and(eq(userGoalProfiles.userId, user.id), eq(userGoalProfiles.year, safeYear)))
        .limit(1),
    ]);
    const goalProfile = goalRows[0] ?? null;

    const ai = getAiClient();
    const schema = {
      type: 'object',
      properties: {
        nextYearPlan: {
          type: 'object',
          properties: {
            thesis: { type: 'string' },
            quarterlyMilestones: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  quarter: { type: 'string', enum: ['Q1', 'Q2', 'Q3', 'Q4'] },
                  theme: { type: 'string' },
                  focus: { type: 'string' },
                  goalLabel: { type: 'string' },
                  milestones: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        action: { type: 'string' },
                        targetMetric: { type: 'string' },
                        linkedInsightId: { type: 'string' },
                        linkedInsightTitle: { type: 'string' },
                        lane: { type: 'string', enum: validLanes },
                        originTag: { type: 'string', enum: ['From History', 'Wants', 'Uses Asset', 'Acquires'] },
                        pillarNote: { type: 'string' },
                      },
                      required: ['id', 'action', 'targetMetric', 'linkedInsightId', 'linkedInsightTitle', 'lane', 'originTag'],
                    },
                  },
                },
                required: ['quarter', 'theme', 'focus', 'milestones'],
              },
            },
            weeklyRhythm: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  day: { type: 'string', enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
                  block: { type: 'string' },
                  lane: { type: 'string', enum: validLanes },
                  intensity: { type: 'integer' },
                },
                required: ['day', 'block', 'lane', 'intensity'],
              },
            },
            habitSystems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  cadence: { type: 'string' },
                  lane: { type: 'string', enum: validLanes },
                  trigger: { type: 'string' },
                  why: { type: 'string' },
                },
                required: ['id', 'title', 'cadence', 'lane', 'trigger', 'why'],
              },
            },
          },
          required: ['thesis', 'quarterlyMilestones'],
        },
      },
      required: ['nextYearPlan'],
    };

    const interaction = await withGeminiRetry(() =>
      ai.interactions.create({
        model: GEMINI_MODEL_ID,
        system_instruction: `Regenerate a realistic Next-Year Plan around ALL FOUR pillars: (1) What Happened (revised insights/turning points), (2) What the User Wants, (3) What the User Has (assets), and (4) What the User Can Acquire. Tag every milestone with originTag ("From History" | "Wants" | "Uses Asset" | "Acquires"). Include weeklyRhythm (Mon-Sun) and habitSystems.`,
        input: `Mode: ${mode}\nGoal Profile:\n${JSON.stringify(goalProfile || {})}\nBands: ${JSON.stringify(patternBands || [])}\nInsights: ${JSON.stringify(insights || [])}\nTurningPoints: ${JSON.stringify((nodes || []).filter((n: Record<string, unknown>) => n.isTurningPoint))}`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: { type: 'text', mime_type: 'application/json', schema },
      })
    );

    const parsed = parseJsonOutput<{ nextYearPlan: Record<string, unknown> }>(interaction.output_text);
    const nextPlan = { ...parsed.nextYearPlan, generatedFromRevisionCount: Number(revisionCount) || 0 };

    // Persist updated plan into review_analyses if present
    const safeMode = mode === 'team' ? 'team' : 'individual';
    const [existing] = await db
      .select()
      .from(reviewAnalyses)
      .where(and(eq(reviewAnalyses.userId, user.id), eq(reviewAnalyses.mode, safeMode), eq(reviewAnalyses.year, safeYear)))
      .limit(1);
    if (existing && existing.analysisJson && typeof existing.analysisJson === 'object') {
      const merged = { ...(existing.analysisJson as Record<string, unknown>), nextYearPlan: nextPlan };
      await db
        .update(reviewAnalyses)
        .set({ analysisJson: merged, revisionCount: Number(revisionCount) || existing.revisionCount + 1, updatedAt: new Date() })
        .where(eq(reviewAnalyses.id, existing.id));
    }

    res.json({ nextYearPlan: nextPlan });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Multimodal Extract-and-Discard Ingestion ----------
const multimodalUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
});

app.post(
  '/api/ingest/multimodal',
  requireAuth,
  uploadEndpointLimiter,
  multimodalUpload.single('file'),
  async (req: AuthRequest, res) => {
    try {
      const user = await requireRegisteredDbUser(req, res);
      if (!user) return;
      const sourceTypeRaw = String(req.body?.sourceType || 'note').trim();
      if (!isMultimodalSourceType(sourceTypeRaw)) {
        return res.status(400).json({ error: 'Invalid multimodal source type.' });
      }
      const pastedText = typeof req.body?.pastedText === 'string' ? req.body.pastedText.trim() : '';
      const file = req.file;
      if (!file && !pastedText) {
        return res.status(400).json({ error: 'Please attach a file (image, audio, PDF) or paste text.' });
      }
      const year = Number(req.body?.year) || user.activeYear || 2026;
      const laneRaw = typeof req.body?.lane === 'string' ? req.body.lane : '';
      const laneOverride = ['Money', 'Work', 'Public', 'Life', 'Self'].includes(laneRaw)
        ? (laneRaw as 'Money' | 'Work' | 'Public' | 'Life' | 'Self')
        : undefined;
      const privacy = req.body?.privacy === 'public' ? 'public' : 'private';

      const result = await ingestMultimodalItem({
        userId: user.id,
        year,
        sourceType: sourceTypeRaw,
        fileName: file?.originalname,
        mimeType: file?.mimetype,
        buffer: file?.buffer,
        pastedText,
        label: typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 120) : undefined,
        eventDateOverride: typeof req.body?.eventDate === 'string' ? req.body.eventDate.trim() : undefined,
        laneOverride,
        privacyClassification: privacy,
      });

      await writeAuditLog({
        userId: user.id,
        action: `multimodal_ingest_${sourceTypeRaw}`,
        resourceType: 'memory_chunks',
        resourceId: String(result.fileId),
        details: { chunksIndexed: result.chunksIndexed, rawMediaDiscarded: true },
      });

      res.status(201).json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  }
);

// ---------- pgvector RAG Search, Stats, Backfill & Wipe ----------
app.get('/api/rag/stats', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const stats = await getRagStats(user.id);
    res.json(stats);
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/rag/search', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      return res.json({ hits: [] });
    }
    const year = req.body?.year ? Number(req.body.year) : undefined;
    const lane = typeof req.body?.lane === 'string' ? req.body.lane : undefined;
    const limit = Number(req.body?.limit) || 8;
    const hits = await searchMemoryChunks({
      userId: user.id,
      query,
      year,
      lane,
      limit,
    });
    res.json({ hits });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/rag/backfill', requireAuth, aiEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const out = await backfillEventsToRag(user.id, year, 40);
    const stats = await getRagStats(user.id);
    res.json({ ...out, stats });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.delete('/api/rag/clear', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const out = await clearUserMemoryChunks(user.id);
    await writeAuditLog({
      userId: user.id,
      action: 'rag_memory_cleared',
      resourceType: 'memory_chunks',
      details: out,
    });
    res.json(out);
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Four-Pillar Goal Profile (Wants / Assets / Acquisitions) ----------
app.get('/api/goals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const year = Number(req.query['year']) || user.activeYear || 2026;
    const [row] = await db
      .select()
      .from(userGoalProfiles)
      .where(and(eq(userGoalProfiles.userId, user.id), eq(userGoalProfiles.year, year)))
      .limit(1);
    res.json({
      profile: row
        ? {
            year: row.year,
            wants: Array.isArray(row.wantsJson) ? row.wantsJson : [],
            assets: Array.isArray(row.assetsJson) ? row.assetsJson : [],
            acquisitions: Array.isArray(row.acquisitionsJson) ? row.acquisitionsJson : [],
            constraintsText: row.constraintsText || '',
            planningHorizon: row.planningHorizon || '12 months',
            updatedAt: row.updatedAt.toISOString(),
          }
        : {
            year,
            wants: [],
            assets: [],
            acquisitions: [],
            constraintsText: '',
            planningHorizon: '12 months',
          },
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.put('/api/goals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const year = Number(req.body?.year) || user.activeYear || 2026;
    const sanitizeItems = (arr: unknown) =>
      Array.isArray(arr)
        ? arr
            .slice(0, 25)
            .filter((x) => x && typeof x === 'object' && typeof (x as { title?: unknown }).title === 'string' && (x as { title: string }).title.trim())
            .map((x, idx) => {
              const item = x as { id?: unknown; title: string; lane?: unknown; detail?: unknown; priority?: unknown };
              const lane = ['Money', 'Work', 'Public', 'Life', 'Self'].includes(String(item.lane))
                ? String(item.lane)
                : 'Work';
              const priority = ['high', 'medium', 'low'].includes(String(item.priority))
                ? String(item.priority)
                : 'medium';
              return {
                id: typeof item.id === 'string' && item.id ? item.id.slice(0, 40) : `g-${Date.now()}-${idx}`,
                title: item.title.trim().slice(0, 140),
                lane,
                detail: typeof item.detail === 'string' ? item.detail.trim().slice(0, 320) : '',
                priority,
              };
            })
        : [];

    const wants = sanitizeItems(req.body?.wants);
    const assets = sanitizeItems(req.body?.assets);
    const acquisitions = sanitizeItems(req.body?.acquisitions);
    const constraintsText = typeof req.body?.constraintsText === 'string' ? req.body.constraintsText.trim().slice(0, 1000) : '';
    const planningHorizon = typeof req.body?.planningHorizon === 'string' ? req.body.planningHorizon.trim().slice(0, 40) : '12 months';

    const [saved] = await db
      .insert(userGoalProfiles)
      .values({
        userId: user.id,
        year,
        wantsJson: wants,
        assetsJson: assets,
        acquisitionsJson: acquisitions,
        constraintsText,
        planningHorizon,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userGoalProfiles.userId, userGoalProfiles.year],
        set: {
          wantsJson: wants,
          assetsJson: assets,
          acquisitionsJson: acquisitions,
          constraintsText,
          planningHorizon,
          updatedAt: new Date(),
        },
      })
      .returning();

    // Index goal profile snapshot into RAG so Ask Anything & Planning stay unified
    const summaryText = [
      wants.length ? `What I Want (${year}): ${wants.map((w) => `${w.title} [${w.lane}]`).join('; ')}` : '',
      assets.length ? `What I Have: ${assets.map((a) => `${a.title} [${a.lane}]`).join('; ')}` : '',
      acquisitions.length ? `What I Can Acquire: ${acquisitions.map((a) => `${a.title} [${a.lane}]`).join('; ')}` : '',
      constraintsText ? `Constraints: ${constraintsText}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (summaryText) {
      await tryIndexMemoryChunks({
        userId: user.id,
        sourceTable: 'user_goal_profiles',
        sourceId: String(saved.id),
        sourceType: 'note',
        sourceLabel: `${year} Goals, Assets & Acquisitions Profile`,
        eventDate: new Date().toISOString().slice(0, 10),
        lane: 'Self',
        privacyClassification: 'private',
        text: summaryText,
        metadata: { year },
      });
    }

    res.json({
      profile: {
        year: saved.year,
        wants,
        assets,
        acquisitions,
        constraintsText,
        planningHorizon,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Weekly Check-Ins & Real Streak ----------
app.get('/api/checkins', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const year = Number(req.query['year']) || user.activeYear || 2026;
    const rows = await db
      .select()
      .from(weeklyCheckins)
      .where(and(eq(weeklyCheckins.userId, user.id), eq(weeklyCheckins.year, year)))
      .orderBy(desc(weeklyCheckins.weekNumber));

    const allRows = await db
      .select({ year: weeklyCheckins.year, weekNumber: weeklyCheckins.weekNumber })
      .from(weeklyCheckins)
      .where(eq(weeklyCheckins.userId, user.id));

    res.json({
      checkins: rows.map((r) => ({
        ...r,
        completedFocusItems: Array.isArray(r.completedFocusItems) ? r.completedFocusItems : [],
        createdAt: r.createdAt.toISOString(),
      })),
      streakWeeks: computeCheckinStreak(allRows),
      currentWeek: getIsoWeekNumber(new Date()),
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

app.post('/api/checkins', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const now = new Date();
    const year = Number(req.body?.year) || user.activeYear || now.getUTCFullYear();
    const weekNumber = Math.min(53, Math.max(1, Number(req.body?.weekNumber) || getIsoWeekNumber(now)));
    const energyScore = Math.min(5, Math.max(1, Number(req.body?.energyScore) || 3));
    const focusNote = typeof req.body?.focusNote === 'string' ? req.body.focusNote.trim().slice(0, 600) : null;
    const winsNote = typeof req.body?.winsNote === 'string' ? req.body.winsNote.trim().slice(0, 600) : null;
    const blockerNote = typeof req.body?.blockerNote === 'string' ? req.body.blockerNote.trim().slice(0, 600) : null;
    const completedFocusItems = Array.isArray(req.body?.completedFocusItems)
      ? req.body.completedFocusItems.filter((x: unknown): x is string => typeof x === 'string').slice(0, 10)
      : [];
    const checkinDate = now.toISOString().slice(0, 10);

    const [saved] = await db
      .insert(weeklyCheckins)
      .values({
        userId: user.id,
        year,
        weekNumber,
        checkinDate,
        energyScore,
        focusNote,
        winsNote,
        blockerNote,
        completedFocusItems,
      })
      .onConflictDoUpdate({
        target: [weeklyCheckins.userId, weeklyCheckins.year, weeklyCheckins.weekNumber],
        set: {
          energyScore,
          focusNote,
          winsNote,
          blockerNote,
          completedFocusItems,
          checkinDate,
        },
      })
      .returning();

    const text = [
      `Weekly Check-in · Week ${weekNumber}, ${year} (${checkinDate}). Energy: ${energyScore}/5.`,
      winsNote ? `Wins: ${winsNote}` : '',
      focusNote ? `Focus: ${focusNote}` : '',
      blockerNote ? `Blocker: ${blockerNote}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    await tryIndexMemoryChunks({
      userId: user.id,
      sourceTable: 'weekly_checkins',
      sourceId: String(saved.id),
      sourceType: 'checkin',
      sourceLabel: `Week ${weekNumber} Check-in`,
      eventDate: checkinDate,
      lane: 'Self',
      privacyClassification: 'private',
      text,
      metadata: { weekNumber, energyScore },
    });

    const allRows = await db
      .select({ year: weeklyCheckins.year, weekNumber: weeklyCheckins.weekNumber })
      .from(weeklyCheckins)
      .where(eq(weeklyCheckins.userId, user.id));

    res.status(201).json({
      checkin: { ...saved, createdAt: saved.createdAt.toISOString() },
      streakWeeks: computeCheckinStreak(allRows),
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- White Diary Home Dashboard Summary ----------
app.get('/api/dashboard/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const year = Number(req.query['year']) || user.activeYear || 2026;
    const [events, coverage, ragStats, checkins, goalRows] = await Promise.all([
      db.select().from(normalizedEvents).where(eq(normalizedEvents.userId, user.id)),
      assessUserCoverage(user.id, 'individual', year),
      getRagStats(user.id),
      db
        .select({ year: weeklyCheckins.year, weekNumber: weeklyCheckins.weekNumber, energyScore: weeklyCheckins.energyScore, checkinDate: weeklyCheckins.checkinDate, winsNote: weeklyCheckins.winsNote, focusNote: weeklyCheckins.focusNote })
        .from(weeklyCheckins)
        .where(eq(weeklyCheckins.userId, user.id))
        .orderBy(desc(weeklyCheckins.checkinDate)),
      db
        .select()
        .from(userGoalProfiles)
        .where(and(eq(userGoalProfiles.userId, user.id), eq(userGoalProfiles.year, year)))
        .limit(1),
    ]);

    const yearEvents = events.filter((e) => e.eventDate.startsWith(`${year}-`));
    const lanes = ['Money', 'Work', 'Public', 'Life', 'Self'] as const;
    const rings = lanes.map((lane) => {
      const count = yearEvents.filter((e) => e.category === lane).length;
      const cov = coverage.lanes.find((l) => l.lane === lane);
      const basePct = cov?.status === 'STRONG' ? 80 : cov?.status === 'PARTIAL' ? 48 : count > 0 ? 32 : 0;
      const bonus = Math.min(20, Math.round(Math.log2(count + 1) * 4));
      return {
        lane,
        score: count === 0 ? 0 : Math.min(98, basePct + bonus),
        count,
        status: cov?.status || (count > 0 ? 'PARTIAL' : 'MISSING'),
      };
    });
    const overallScore = rings.some((r) => r.count > 0)
      ? Math.round(rings.reduce((s, r) => s + r.score, 0) / rings.length)
      : 0;
    const goalProfile = goalRows[0];
    const hasGoals = Boolean(
      goalProfile &&
        ((Array.isArray(goalProfile.wantsJson) && goalProfile.wantsJson.length > 0) ||
          (Array.isArray(goalProfile.assetsJson) && goalProfile.assetsJson.length > 0) ||
          (Array.isArray(goalProfile.acquisitionsJson) && goalProfile.acquisitionsJson.length > 0))
    );

    const coveragePercent = Math.round(
      ((coverage.overallStrengthSummary.strong * 1 + coverage.overallStrengthSummary.partial * 0.5) /
        Math.max(1, coverage.lanes.length)) *
        100
    );

    res.json({
      year,
      overallScore,
      rings,
      coveragePercent,
      coverageLabel: coveragePercent >= 70 ? 'Good' : coveragePercent >= 40 ? 'Building' : 'Thin',
      totalYearEvents: yearEvents.length,
      ragTotalChunks: ragStats.totalChunks,
      streakWeeks: computeCheckinStreak(checkins),
      currentWeek: getIsoWeekNumber(new Date()),
      latestCheckin: checkins[0] ?? null,
      hasGoals,
      recentEvents: yearEvents.slice(0, 6).map((e) => ({
        id: e.id,
        title: e.title,
        lane: e.category,
        eventDate: e.eventDate,
        sourcePlatform: e.sourcePlatform,
        privacyClassification: e.privacyClassification,
      })),
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

// Toggle event privacy classification in DB + RAG memory chunks
app.patch('/api/events/:id/privacy', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const id = Number(req.params['id']);
    const nextPrivacy = req.body?.privacyClassification === 'public' ? 'public' : 'private';
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid event ID.' });
    }
    const [updated] = await db
      .update(normalizedEvents)
      .set({ privacyClassification: nextPrivacy })
      .where(and(eq(normalizedEvents.id, id), eq(normalizedEvents.userId, user.id)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Event not found.' });

    await db
      .update(memoryChunks)
      .set({ privacyClassification: nextPrivacy })
      .where(
        and(
          eq(memoryChunks.userId, user.id),
          eq(memoryChunks.sourceTable, 'normalized_events'),
          eq(memoryChunks.sourceId, String(id))
        )
      );

    res.json({ event: updated });
  } catch (err) {
    handleApiError(res, err);
  }
});

// Complete DPDP data portability JSON export (no vector floats bloat)
app.get('/api/export/json', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await requireRegisteredDbUser(req, res);
    if (!user) return;
    const [events, goals, checkins, analyses, files] = await Promise.all([
      db.select().from(normalizedEvents).where(eq(normalizedEvents.userId, user.id)),
      db.select().from(userGoalProfiles).where(eq(userGoalProfiles.userId, user.id)),
      db.select().from(weeklyCheckins).where(eq(weeklyCheckins.userId, user.id)),
      db.select().from(reviewAnalyses).where(eq(reviewAnalyses.userId, user.id)),
      db
        .select({
          id: importedFiles.id,
          fileName: importedFiles.fileName,
          sourcePlatform: importedFiles.sourcePlatform,
          lane: importedFiles.lane,
          dateRangeStart: importedFiles.dateRangeStart,
          dateRangeEnd: importedFiles.dateRangeEnd,
          privacyClassification: importedFiles.privacyClassification,
          createdAt: importedFiles.createdAt,
        })
        .from(importedFiles)
        .where(eq(importedFiles.userId, user.id)),
    ]);

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lifemaxxing-export-${user.activeYear}.json"`);
    res.json({
      exportedAt: new Date().toISOString(),
      policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
      account: {
        email: user.email,
        displayName: user.displayName,
        registeredAt: user.registeredAt,
        termsAcceptedAt: user.termsAcceptedAt,
      },
      importedFiles: files,
      goalProfiles: goals,
      weeklyCheckins: checkins,
      events,
      reviews: analyses.map((a) => ({
        year: a.year,
        mode: a.mode,
        ownerLabel: a.ownerLabel,
        analysisJson: a.analysisJson,
        askHistoryJson: a.askHistoryJson,
      })),
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

// Strict DB-level redacted export query (never exposes private rows)
app.get('/api/export/redacted', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const publicEvents = await db
      .select({
        eventUid: normalizedEvents.eventUid,
        eventDate: normalizedEvents.eventDate,
        category: normalizedEvents.category,
        title: normalizedEvents.title,
        description: normalizedEvents.description,
        sourcePlatform: normalizedEvents.sourcePlatform,
        evidenceRef: normalizedEvents.evidenceRef,
      })
      .from(normalizedEvents)
      .where(
        and(
          eq(normalizedEvents.userId, user.id),
          eq(normalizedEvents.privacyClassification, 'public')
        )
      )
      .orderBy(desc(normalizedEvents.eventDate));

    res.json({ publicEvents });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- DPDP Act Compliance, Erasure & Grievance Endpoints ----------
app.post('/api/compliance/request', complianceEndpointLimiter, async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 200) : '';
    const requestType = typeof req.body?.requestType === 'string' ? req.body.requestType : 'erasure';
    const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 2000) : '';
    const validTypes = ['erasure', 'access_export', 'correction', 'grievance'];
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!validTypes.includes(requestType)) {
      return res.status(400).json({ error: 'Invalid compliance request type.' });
    }

    const ticketId = `DPDP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    // If the caller holds a valid Firebase Bearer token, persist durably inside their RLS-scoped audit_logs
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length).trim());
        await runWithRlsContext({ firebaseUid: decoded.uid }, async () => {
          const user = await getOrCreateUser({
            uid: decoded.uid,
            email: decoded.email || email,
            displayName: typeof decoded.name === 'string' ? decoded.name : undefined,
          });
          await writeAuditLog({
            userId: user.id,
            action: `dpdp_${requestType}`,
            resourceType: 'compliance_request',
            resourceId: ticketId,
            details: { email, requestType, details, submittedAt: new Date().toISOString() },
          });
        });
      } catch {
        // Proceed with logged ticket confirmation even if token expired
      }
    } else {
      console.info(
        JSON.stringify({
          event: 'dpdp_compliance_request',
          ticketId,
          requestType,
          emailMasked: email.replace(/(^.).*(@.*$)/, '$1***$2'),
          submittedAt: new Date().toISOString(),
        })
      );
    }

    res.status(201).json({
      ticketId,
      message:
        requestType === 'erasure'
          ? 'Your DPDP Section 12 erasure request is registered. It will be fulfilled within 30 calendar days.'
          : 'Your DPDP compliance request is registered. Our Grievance Officer will respond within 24 hours (resolution within 15 days).',
    });
  } catch (err) {
    handleApiError(res, err);
  }
});

// Self-service immediate account & data erasure (DPDP Act 2023 Section 12)
app.delete('/api/account', requireAuth, complianceEndpointLimiter, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    await db.delete(users).where(eq(users.id, user.id));
    res.json({ deleted: true, message: 'All account data permanently erased from Cloud SQL PostgreSQL.' });
  } catch (err) {
    handleApiError(res, err);
  }
});

// ---------- Search Engine Indexing: Dynamic Sitemap & Robots ----------
app.get('/sitemap.xml', (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(buildSitemapXml(baseUrl));
});

app.get('/robots.txt', (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(buildRobotsTxt(baseUrl));
});

// Guarantee /api/* errors (including Multer size limits) always return JSON, never HTML pages
app.use('/api', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error:
          'File exceeds the 20 MB upload limit. For large ZIP exports (1 GB+), upload the .zip directly so media files are stripped locally in your browser first.',
      });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  const message = err instanceof Error ? err.message : 'Unexpected API error.';
  return res.status(500).json({ error: message });
});

// Mount Vite middleware in dev or static dist in production
async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.get(/.*/, async (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        const injected = injectRouteSeoIntoHtml(template, req.path, resolveBaseUrl(req));
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(injected);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath, { index: false }));
      app.get(/.*/, (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        const indexPath = path.join(distPath, 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const injected = injectRouteSeoIntoHtml(template, req.path, resolveBaseUrl(req));
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(injected);
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lifemaxxing AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
