import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_ID = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function handleGeminiError(res: express.Response, err: unknown) {
  const rawMessage = err instanceof Error ? err.message : 'Unexpected analysis error';
  const statusMatch = rawMessage.match(/\b(400|401|403|404|429|500|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 500;

  if (rawMessage.includes('GEMINI_API_KEY')) {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      code: 'API_KEY_MISSING',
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
      error: 'Gemini API rate or quota limit reached. Wait briefly and try again.',
      code: 'RATE_LIMITED',
    });
  }
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    error: rawMessage,
    code: 'GEMINI_ERROR',
  });
}

function parseJsonOutput<T>(rawText: string | undefined): T {
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(cleaned) as T;
}

const app = express();
app.use(express.json({ limit: '4mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY?.trim()) });
});

app.post('/api/analyze-year', async (req, res) => {
  try {
    const { mode, year, ownerLabel, sources, missingLanes, weakLanes } = req.body ?? {};
    if (mode !== 'individual' && mode !== 'team') {
      return res.status(400).json({ error: 'Invalid review mode. Must be "individual" or "team".' });
    }
    if (!Array.isArray(sources) || sources.length === 0) {
      return res.status(400).json({ error: 'At least one consented source with data is required.' });
    }

    const sanitizedSources = sources
      .filter((s) => s && s.consented && typeof s.rawContent === 'string' && s.rawContent.trim().length > 0)
      .map((s) => ({
        sourceId: String(s.sourceId).slice(0, 64),
        name: String(s.name).slice(0, 120),
        lane: String(s.lane).slice(0, 40),
        consentScope: s.consentScope === 'metadata_only' ? 'metadata_only' : 'full_content',
        content: String(s.rawContent).slice(0, 28000),
      }));

    if (sanitizedSources.length === 0) {
      return res.status(400).json({ error: 'No consented source data found.' });
    }

    const validLanes =
      mode === 'individual'
        ? ['Money', 'Work', 'Public', 'Life', 'Self']
        : ['Revenue', 'Delivery', 'People', 'Customers', 'Decisions'];

    const missingList = Array.isArray(missingLanes) ? missingLanes.map(String) : [];
    const weakList = Array.isArray(weakLanes) ? weakLanes.map(String) : [];

    const ai = getAiClient();

    const systemInstruction = `You are Annals, an honest Year-in-Review Analyst. You turn a person's or team's year into insight-rich reflection.

Mode: ${mode === 'individual' ? 'Individual Year Review (Film Strip Archive)' : 'Team / Enterprise Season Review (Board & Ops Archive)'}.
Review Year: ${Number(year) || 2026}.
Subject: ${typeof ownerLabel === 'string' && ownerLabel.trim() ? ownerLabel.trim() : mode === 'individual' ? 'Individual Subject' : 'Team Organization'}.

NON-NEGOTIABLE ANALYST RULES:
1. Every insight and node MUST cite specific evidence: source + date + exact quote/row from the consented inputs.
2. If evidence is thin, say so plainly. Never invent events, numbers, moods, or motives.
3. Label confidence on every claim: "strong" / "weak" / "guess".
4. Build cross-source chains: decision -> consequence -> cost -> mood -> next_decision. Explicitly name the sources in each link! Populate the "chains" array AND wire "ledToIds" / "causedByIds" on timeline nodes.
5. Public vs private: when LinkedIn/Instagram/Public data and private sources (Journal, Money, Gmail, Tickets, Retrospectives) both exist, surface the gap between what was claimed publicly and what the private data shows — respectfully, with evidence on both sides, in a "public_private_gap" insight.
6. State your coverage: which sources you read, which lanes are missing (${missingList.length ? missingList.join(', ') : 'none'}) or thin (${weakList.length ? weakList.join(', ') : 'none'}), and what you cannot judge.
7. Flag 5 to 7 Turning Points (isTurningPoint: true, turningPointRank 1..7) and 3 to 5 Pattern Bands across the Jan–Dec rail.
8. Grade all 12 months in "monthGrades" (1..12) as "warm" (peak/building), "neutral", or "drain" (desaturated/high friction) with a sharp 5-8 word film-frame caption.
9. Next-year plan: generated ONLY from findings. Every milestone traces to an exact insight ID. Realistic over ambitious.
10. Private items: mark deeply personal journal thoughts, sensitive health/emotional confessions, or internal personnel/compensation details as private: true. Public posts and general milestones default to private: false.
11. ${mode === 'team' ? 'Because mode is "team", populate the "boardReport" object thoroughly for an executive board meeting.' : 'Because mode is "individual", provide a crisp "directorNote" in summary; boardReport is omitted.'}`;

    const schema = {
      type: 'object',
      properties: {
        summary: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Sharp 6-12 word editorial title summarizing what actually happened.' },
            narrative: { type: 'string', description: '2 concise paragraphs summarizing the year arc with zero hype.' },
            dominantArc: { type: 'string', description: '1-sentence causal spine of the year.' },
            coverageHonestyNote: { type: 'string', description: 'Explicit statement of which sources were read, which lanes are weak/missing, and what cannot be judged.' },
            directorNote: { type: 'string', description: '1-2 sentence director commentary reflection in an understated editorial voice.' },
          },
          required: ['headline', 'narrative', 'dominantArc', 'coverageHonestyNote', 'directorNote'],
        },
        monthGrades: {
          type: 'array',
          description: 'Exactly 12 items for months 1..12 grading tone and captioning each film frame.',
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
          description: '14 to 24 chronological event nodes across Jan-Dec.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              date: { type: 'string', description: 'YYYY-MM-DD' },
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
            required: [
              'id',
              'date',
              'month',
              'week',
              'lane',
              'title',
              'whatHappened',
              'sourceName',
              'sourceId',
              'exactQuote',
              'confidence',
              'impact',
              'isTurningPoint',
              'ledToIds',
              'causedByIds',
              'private',
            ],
          },
        },
        chains: {
          type: 'array',
          description: '2 to 4 cross-source causal chains showing decision -> consequence -> cost -> mood -> next_decision.',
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
                      },
                      required: ['id', 'action', 'targetMetric', 'linkedInsightId', 'linkedInsightTitle', 'lane'],
                    },
                  },
                },
                required: ['quarter', 'theme', 'focus', 'milestones'],
              },
            },
          },
          required: ['thesis', 'quarterlyMilestones'],
        },
        ...(mode === 'team'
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
                required: [
                  'executiveSummary',
                  'wins',
                  'misses',
                  'structuralRisks',
                  'capitalAndTimeAllocation',
                  'boardRecommendations',
                ],
              },
            }
          : {}),
      },
      required: ['summary', 'monthGrades', 'nodes', 'chains', 'patternBands', 'insights', 'nextYearPlan', ...(mode === 'team' ? ['boardReport'] : [])],
    };

    const promptInput = `Analyze the following consented ${mode} sources for ${year || 2026}. Respect each source's consentScope.\n\n${sanitizedSources
      .map(
        (s) =>
          `=== SOURCE: ${s.name} (sourceId: ${s.sourceId}, lane: ${s.lane}, scope: ${s.consentScope}) ===\n${s.content}\n`
      )
      .join('\n')}`;

    const interaction = await ai.interactions.create({
      model: MODEL_ID,
      system_instruction: systemInstruction,
      input: promptInput,
      generation_config: { thinking_level: 'medium' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    });

    const parsed = parseJsonOutput<Record<string, unknown>>(interaction.output_text);
    res.json({
      year: Number(year) || 2026,
      mode,
      ownerLabel: ownerLabel || (mode === 'individual' ? 'Personal Archive' : 'Team Operations'),
      analyzedAt: new Date().toISOString(),
      ...parsed,
    });
  } catch (err) {
    handleGeminiError(res, err);
  }
});

app.post('/api/ask', async (req, res) => {
  try {
    const { mode, question, timelineContext, history } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Question cannot be empty.' });
    }

    const ai = getAiClient();
    const nodes = Array.isArray(timelineContext?.nodes) ? timelineContext.nodes : [];
    const insights = Array.isArray(timelineContext?.insights) ? timelineContext.insights : [];
    const patternBands = Array.isArray(timelineContext?.patternBands) ? timelineContext.patternBands : [];
    const chains = Array.isArray(timelineContext?.chains) ? timelineContext.chains : [];
    const coverageNote = String(timelineContext?.coverageHonestyNote ?? '');

    const compactNodes = nodes.map((n: Record<string, unknown>) => ({
      id: n.id,
      date: n.date,
      lane: n.lane,
      title: n.title,
      whatHappened: n.whatHappened,
      sourceName: n.sourceName,
      exactQuote: n.exactQuote,
      confidence: n.confidence,
      ledToIds: n.ledToIds,
      causedByIds: n.causedByIds,
    }));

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
        followUpQuestions: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['answer', 'confidence', 'citations', 'followUpQuestions'],
    };

    const priorChat = Array.isArray(history)
      ? history
          .slice(-6)
          .map((m: Record<string, unknown>) => `${m.role === 'user' ? 'User' : 'Analyst'}: ${String(m.text ?? '')}`)
          .join('\n')
      : '';

    const interaction = await ai.interactions.create({
      model: MODEL_ID,
      system_instruction: `You are Annals, answering a question over a ${mode || 'individual'} year-in-review archive.
Rules:
- Cite real node IDs from the provided timeline nodes inside "citations".
- Never invent events, numbers, moods, or motives.
- If the question touches missing or thin lanes, admit it plainly in "evidenceGapWarning".
- Highlight cross-source links when relevant.`,
      input: `Coverage Note: ${coverageNote}\n\nChains: ${JSON.stringify(chains)}\n\nPattern Bands: ${JSON.stringify(
        patternBands
      )}\n\nInsights: ${JSON.stringify(
        insights.map((i: Record<string, unknown>) => ({ id: i.id, title: i.title, claim: i.claim, revisionNote: i.revisionNote }))
      )}\n\nTimeline Nodes:\n${JSON.stringify(compactNodes)}\n\n${priorChat ? `Recent Conversation:\n${priorChat}\n\n` : ''}User Question: ${question.trim()}`,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    });

    const parsed = parseJsonOutput<Record<string, unknown>>(interaction.output_text);
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err);
  }
});

app.post('/api/challenge', async (req, res) => {
  try {
    const { mode, insight, challengeText, allNodes, patternBands } = req.body ?? {};
    if (!insight || typeof challengeText !== 'string' || !challengeText.trim()) {
      return res.status(400).json({ error: 'Insight and challenge argument are required.' });
    }

    const ai = getAiClient();
    const nodes = Array.isArray(allNodes) ? allNodes : [];
    const bands = Array.isArray(patternBands) ? patternBands : [];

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

    const interaction = await ai.interactions.create({
      model: MODEL_ID,
      system_instruction: `You are Annals in Challenge Mode (${mode || 'individual'}).
When the user disputes a conclusion, re-examine the cited evidence:
- Concede if they are right, partially revise if nuance changes, or defend with exact citations if not.
- Restate the revised conclusion clearly. Never get defensive, never flatter.
- If the user's pushback changes how a period should be characterized, propose a bandAdjustment.`,
      input: `Original Insight:\n${JSON.stringify(insight)}\n\nUser's Challenge:\n"${challengeText.trim()}"\n\nPattern Bands:\n${JSON.stringify(
        bands
      )}\n\nAll Timeline Evidence Nodes:\n${JSON.stringify(
        nodes.map((n: Record<string, unknown>) => ({
          id: n.id,
          date: n.date,
          lane: n.lane,
          title: n.title,
          whatHappened: n.whatHappened,
          exactQuote: n.exactQuote,
          confidence: n.confidence,
        }))
      )}`,
      generation_config: { thinking_level: 'medium' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    });

    const parsed = parseJsonOutput<Record<string, unknown>>(interaction.output_text);
    res.json(parsed);
  } catch (err) {
    handleGeminiError(res, err);
  }
});

app.post('/api/regenerate-plan', async (req, res) => {
  try {
    const { mode, insights, patternBands, nodes, revisionCount } = req.body ?? {};
    if (!Array.isArray(insights) || insights.length === 0) {
      return res.status(400).json({ error: 'Insights are required to regenerate the plan.' });
    }

    const validLanes =
      mode === 'team'
        ? ['Revenue', 'Delivery', 'People', 'Customers', 'Decisions']
        : ['Money', 'Work', 'Public', 'Life', 'Self'];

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
                      },
                      required: ['id', 'action', 'targetMetric', 'linkedInsightId', 'linkedInsightTitle', 'lane'],
                    },
                  },
                },
                required: ['quarter', 'theme', 'focus', 'milestones'],
              },
            },
          },
          required: ['thesis', 'quarterlyMilestones'],
        },
      },
      required: ['nextYearPlan'],
    };

    const interaction = await ai.interactions.create({
      model: MODEL_ID,
      system_instruction: `You are Annals regenerating a realistic Next-Year Plan from updated, user-challenged insights.
Every single milestone MUST trace to an exact linkedInsightId and linkedInsightTitle from the provided insights array. Realistic over ambitious.`,
      input: `Mode: ${mode}\nPattern Bands: ${JSON.stringify(patternBands || [])}\nUpdated Insights:\n${JSON.stringify(
        insights
      )}\nKey Turning Points:\n${JSON.stringify(
        (Array.isArray(nodes) ? nodes : []).filter((n: Record<string, unknown>) => n.isTurningPoint)
      )}`,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    });

    const parsed = parseJsonOutput<{ nextYearPlan: Record<string, unknown> }>(interaction.output_text);
    res.json({
      nextYearPlan: {
        ...parsed.nextYearPlan,
        generatedFromRevisionCount: Number(revisionCount) || 0,
      },
    });
  } catch (err) {
    handleGeminiError(res, err);
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*path}', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Annals server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
