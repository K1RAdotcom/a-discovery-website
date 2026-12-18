import { CONTENT_TYPE_BASELINES, WOW_THRESHOLDS, type ContentType } from './constants.ts';

export interface CommentSignal {
  text: string;
  source: string;
  authorHandle: string;
  isUnprompted: boolean;
  conviction: number; // 0 - 10
}

export interface ComputedWowResult {
  rawScore: number;
  normalizedScore: number;
  recommenderCount: number;
  avgConviction: number;
  unpromptedRatio: number;
  topQuote: string;
  topQuoteSource: string;
  qualifies: boolean;
}

/**
 * Computes WOW score from independent recommender signals.
 *
 * Formula:
 *   rawScore = avgConviction * sqrt(independentRecommenders) * (1 + unpromptedRatio * 0.65)
 *              + (starRating * 0.15)
 *
 * Star ratings act strictly as a minor tiebreaker (max ~1.5 pts vs ~30+ raw pts).
 * Scores are normalized per content type so anime volume never drowns out movies or cartoons.
 */
export function computeTitleWowScore(
  type: ContentType,
  comments: CommentSignal[],
  starRating: number,
): ComputedWowResult {
  if (comments.length === 0) {
    return {
      rawScore: 0,
      normalizedScore: 0,
      recommenderCount: 0,
      avgConviction: 0,
      unpromptedRatio: 0,
      topQuote: '',
      topQuoteSource: '',
      qualifies: false,
    };
  }

  // Deduplicate independent recommenders by author+source
  const uniqueRecommenders = new Set(
    comments.map((c) => `${c.source.toLowerCase()}::${c.authorHandle.toLowerCase()}`),
  );
  const recommenderCount = uniqueRecommenders.size;

  const avgConviction =
    comments.reduce((acc, c) => acc + Math.max(0, Math.min(10, c.conviction)), 0) /
    comments.length;

  const unpromptedCount = comments.filter((c) => c.isUnprompted).length;
  const unpromptedRatio = unpromptedCount / comments.length;

  // Star rating is a tiny tiebreaker only
  const tiebreaker = Math.max(0, Math.min(10, starRating)) * 0.15;

  const rawScore =
    avgConviction * Math.sqrt(recommenderCount) * (1 + unpromptedRatio * 0.65) + tiebreaker;

  const baseline = CONTENT_TYPE_BASELINES[type]?.p95Raw ?? 27.0;
  const normalizedScore = Number(
    Math.max(0, Math.min(99.4, (rawScore / baseline) * 92)).toFixed(1),
  );

  // Pick highest-conviction quote (preferring unprompted, concise quotes)
  const rankedComments = [...comments].sort((a, b) => {
    const scoreA = a.conviction + (a.isUnprompted ? 1.2 : 0);
    const scoreB = b.conviction + (b.isUnprompted ? 1.2 : 0);
    return scoreB - scoreA;
  });

  const best = rankedComments[0];
  const qualifies =
    normalizedScore >= WOW_THRESHOLDS.MIN_WOW_SCORE &&
    recommenderCount >= WOW_THRESHOLDS.MIN_INDEPENDENT_RECOMMENDERS;

  return {
    rawScore: Number(rawScore.toFixed(2)),
    normalizedScore,
    recommenderCount,
    avgConviction: Number(avgConviction.toFixed(2)),
    unpromptedRatio: Number(unpromptedRatio.toFixed(2)),
    topQuote: best.text,
    topQuoteSource: best.source,
    qualifies,
  };
}
