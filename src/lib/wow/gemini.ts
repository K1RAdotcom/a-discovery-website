import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ALLOWED_MOOD_SLUGS } from './constants.ts';

export interface EvaluatedComment {
  conviction: number;
  reasons: string[];
  moodTags: string[];
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Scores a batch of viewer recommendation comments for conviction (0-10),
 * extracts concise reasons people love it, and tags matching WOW moods.
 * Strong unprompted conviction ("watch this blind", "ruined me", "hidden gem")
 * scores 8.5-10; lukewarm praise ("pretty good", "decent background watch") scores 3-5.5.
 */
export async function evaluateCommentsWithGemini(
  items: Array<{ id: number; title: string; type: string; text: string; isUnprompted: boolean }>,
): Promise<Map<number, EvaluatedComment>> {
  if (items.length === 0) return new Map();

  const ai = getGeminiClient();

  const promptPayload = items.map((item) => ({
    id: item.id,
    title: item.title,
    type: item.type,
    isUnprompted: item.isUnprompted,
    comment: item.text,
  }));

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Evaluate each viewer recommendation comment below.
Allowed moodTags slugs: ${ALLOWED_MOOD_SLUGS.join(', ')}.

Scoring rubric for conviction (0.0 to 10.0):
- 9.0–10.0: Extraordinary urgency ("go in blind", "changed how I watch cinema", "think about it daily", "masterpiece").
- 7.5–8.9: Strong passionate recommendation with specific craft praise.
- 5.5–7.4: Solid positive recommendation, mild urgency.
- 0.0–5.4: Lukewarm, ambivalent, "okay for background", or lukewarm praise.

Extract 2–3 short noun-phrase reasons (max 5 words each) and 1–3 matching moodTags from the allowed list.

Comments to score:
${JSON.stringify(promptPayload)}`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.INTEGER },
            conviction: { type: Type.NUMBER },
            reasons: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            moodTags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['id', 'conviction', 'reasons', 'moodTags'],
        },
      },
    },
  });

  const rawText = (response.text ?? '[]').trim();
  const parsed = JSON.parse(rawText) as Array<{
    id: number;
    conviction: number;
    reasons: string[];
    moodTags: string[];
  }>;

  const validMoodSet = new Set<string>(ALLOWED_MOOD_SLUGS);
  const resultMap = new Map<number, EvaluatedComment>();

  for (const row of parsed) {
    resultMap.set(row.id, {
      conviction: Number(Math.max(0, Math.min(10, row.conviction)).toFixed(1)),
      reasons: (row.reasons ?? []).slice(0, 3),
      moodTags: (row.moodTags ?? []).filter((slug) => validMoodSet.has(slug)).slice(0, 3),
    });
  }

  return resultMap;
}
