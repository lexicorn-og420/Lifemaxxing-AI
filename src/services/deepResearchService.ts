import { DEEP_RESEARCH_AGENT_ID, getAiClient, withGeminiRetry } from './geminiClient.ts';
import { indexMemoryChunks } from './ragService.ts';

interface OwnedResearchJob {
  userId: number;
  topic: string;
  year: number;
  createdAt: number;
}

// Per-user ownership map preventing cross-user polling of Deep Research interaction IDs
const ownedJobs = new Map<string, OwnedResearchJob>();

function pruneStaleJobs() {
  const cutoff = Date.now() - 1000 * 60 * 60 * 6; // 6 hours
  for (const [id, meta] of ownedJobs.entries()) {
    if (meta.createdAt < cutoff) ownedJobs.delete(id);
  }
}

export interface ResearchStatusResult {
  interactionId: string;
  status: 'in_progress' | 'completed' | 'failed' | 'unknown';
  topic: string;
  thoughts: string[];
  reportMarkdown: string;
  searchQueries: string[];
  sources: Array<{ title: string; url: string }>;
  error?: string;
}

export async function startDeepResearch(params: {
  userId: number;
  topic: string;
  year: number;
  focusContext?: string;
}): Promise<{ interactionId: string; status: string; topic: string }> {
  pruneStaleJobs();
  const ai = getAiClient();
  const topic = params.topic.trim().slice(0, 600);
  const contextLine = params.focusContext?.trim()
    ? `\n\nPersonal planning context (${params.year}):\n${params.focusContext.trim().slice(0, 1200)}`
    : '';

  const prompt = `${topic}${contextLine}

Format the report clearly with:
1. Executive Summary
2. Key Evidence & Verified Data Points (cite URLs inline)
3. Trade-offs, Risks, and Counter-arguments
4. Practical Next Steps for ${params.year + 1}`;

  const interaction = await withGeminiRetry(() =>
    ai.interactions.create({
      agent: DEEP_RESEARCH_AGENT_ID,
      input: prompt,
      agent_config: {
        type: 'deep-research',
        thinking_summaries: 'auto',
      },
      background: true,
    })
  );

  if (!interaction?.id) {
    throw new Error('Deep Research agent did not return an interaction ID.');
  }

  ownedJobs.set(interaction.id, {
    userId: params.userId,
    topic,
    year: params.year,
    createdAt: Date.now(),
  });

  return {
    interactionId: interaction.id,
    status: String(interaction.status || 'in_progress'),
    topic,
  };
}

export async function pollDeepResearch(params: {
  userId: number;
  interactionId: string;
}): Promise<ResearchStatusResult | null> {
  const job = ownedJobs.get(params.interactionId);
  if (!job || job.userId !== params.userId) {
    return null;
  }

  const ai = getAiClient();
  const interaction = await withGeminiRetry(() => ai.interactions.get(params.interactionId));
  const rawStatus = String(interaction.status || 'in_progress');

  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  const thoughts: string[] = [];
  const searchQueries: string[] = [];
  const sourcesMap = new Map<string, { title: string; url: string }>();
  let fullOutput = '';

  for (const rawStep of steps) {
    const step = rawStep as {
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
      summary?: Array<{ type?: string; text?: string }>;
      arguments?: { query?: string; queries?: string[] };
      result?: unknown;
    };

    if (step.type === 'thought' && Array.isArray(step.summary)) {
      const thoughtText = step.summary
        .filter((c) => c?.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text as string)
        .join('')
        .trim();
      if (thoughtText) thoughts.push(thoughtText);
    }

    if (step.type === 'google_search_call' && step.arguments) {
      if (typeof step.arguments.query === 'string' && step.arguments.query.trim()) {
        searchQueries.push(step.arguments.query.trim());
      } else if (Array.isArray(step.arguments.queries)) {
        for (const q of step.arguments.queries) {
          if (typeof q === 'string' && q.trim()) searchQueries.push(q.trim());
        }
      }
    }

    if (step.type === 'google_search_result' && Array.isArray(step.result)) {
      for (const item of step.result) {
        const entry = item as { title?: string; url?: string; uri?: string };
        const url = entry.url || entry.uri;
        if (url && typeof url === 'string' && /^https?:\/\//i.test(url)) {
          sourcesMap.set(url, {
            title: (entry.title || url).slice(0, 120),
            url,
          });
        }
      }
    }

    // Combine ALL model_output text parts chronologically (never rely on trailing output_text alone)
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const part of step.content) {
        if (part?.type === 'text' && typeof part.text === 'string') {
          fullOutput += part.text;
        }
      }
    }
  }

  const normalizedStatus: ResearchStatusResult['status'] =
    rawStatus === 'completed'
      ? 'completed'
      : rawStatus === 'failed'
      ? 'failed'
      : rawStatus === 'in_progress'
      ? 'in_progress'
      : 'unknown';

  const errorMessage =
    normalizedStatus === 'failed'
      ? String((interaction as { error?: unknown }).error || 'Deep research task failed.')
      : undefined;

  return {
    interactionId: params.interactionId,
    status: normalizedStatus,
    topic: job.topic,
    thoughts: thoughts.slice(-10),
    reportMarkdown: fullOutput.trim(),
    searchQueries: Array.from(new Set(searchQueries)).slice(0, 16),
    sources: Array.from(sourcesMap.values()).slice(0, 20),
    error: errorMessage,
  };
}

export async function saveResearchToMemory(params: {
  userId: number;
  year: number;
  topic: string;
  reportMarkdown: string;
  lane: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
}): Promise<{ indexed: number }> {
  const today = new Date().toISOString().slice(0, 10);
  const eventDate = today.startsWith(`${params.year}-`) ? today : `${params.year}-06-15`;
  return indexMemoryChunks({
    userId: params.userId,
    sourceTable: 'deep_research_reports',
    sourceId: `dr:${Date.now()}`,
    sourceType: 'note',
    sourceLabel: `Research: ${params.topic.slice(0, 60)}`,
    eventDate,
    lane: params.lane,
    privacyClassification: 'private',
    text: `Deep Research Topic: ${params.topic}\n\n${params.reportMarkdown.slice(0, 8000)}`,
    metadata: { agent: DEEP_RESEARCH_AGENT_ID, topic: params.topic },
  });
}
