import { GoogleGenAI } from '@google/genai';

export const GEMINI_MODEL_ID = 'gemini-4-hydrogen';
export const GEMINI_HELIUM_MODEL_ID = 'gemini-helium';
export const GEMINI_FLASH_LITE_MODEL_ID = 'gemini-3.5-flash-lite';
export const GEMINI_NEON_MODEL_ID = 'gemini-4-neon';
export const GEMINI_CARBON_MODEL_ID = 'gemini-4-carbon';
export const DEEP_RESEARCH_AGENT_ID = 'deep-research-preview-04-2026';
export const GEMINI_TRANSCRIBE_MODEL_ID = 'gemini-3.5-transcribe';
export const GEMINI_EMBEDDING_MODEL_ID = 'gemini-embedding-2';
export const EMBEDDING_DIM = 768;

export type StandardChatModelId =
  | 'gemini-4-carbon'
  | 'gemini-4-neon'
  | 'gemini-4-hydrogen'
  | 'gemini-helium'
  | 'gemini-3.5-flash-lite';

let _cachedAi: GoogleGenAI | null = null;
let _cachedAudioAi: GoogleGenAI | null = null;

function requireApiKey(): string {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return apiKey;
}

export function getAiClient(): GoogleGenAI {
  if (!_cachedAi) {
    _cachedAi = new GoogleGenAI({
      apiKey: requireApiKey(),
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _cachedAi;
}

/**
 * Dedicated module-scope v1beta client for gemini-3.5-transcribe and audio APIs.
 * SDK >= 3.0 defaults to v1 where transcribe returns HTTP 404.
 */
export function getAudioAiClient(): GoogleGenAI {
  if (!_cachedAudioAi) {
    _cachedAudioAi = new GoogleGenAI({
      apiKey: requireApiKey(),
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _cachedAudioAi;
}

export function parseJsonOutput<T>(rawText: string | undefined): T {
  if (!rawText) {
    throw new Error('AI returned an empty structured response.');
  }
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(cleaned) as T;
}

/**
 * Exponential-backoff retry helper for transient Gemini API failures (429 / 5xx).
 * Propagates permanent errors (400 / 403 / missing key) immediately without masking.
 */
export async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        /\b(429|500|502|503|504|ETIMEDOUT|ECONNRESET|temporarily|rate limit|overloaded)\b/i.test(msg);
      if (!isTransient || attempt === maxAttempts) {
        break;
      }
      const delayMs = 450 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

/**
 * Generate a 768-dimension vector embedding using gemini-embedding-2.
 */
export async function embedText(text: string): Promise<number[]> {
  const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 6000);
  if (!cleaned) {
    throw new Error('Cannot embed empty text content.');
  }
  const ai = getAiClient();
  const result = await withGeminiRetry(() =>
    ai.models.embedContent({
      model: GEMINI_EMBEDDING_MODEL_ID,
      contents: [cleaned],
      config: { outputDimensionality: EMBEDDING_DIM },
    })
  );
  const values = result.embeddings?.[0]?.values;
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIM) {
    throw new Error(`Unexpected embedding vector dimension (expected ${EMBEDDING_DIM}, got ${values?.length ?? 0}).`);
  }
  return values;
}
