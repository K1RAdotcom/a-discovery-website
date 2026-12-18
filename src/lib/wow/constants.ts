export type ContentType = 'movie' | 'series' | 'anime' | 'cartoon';
export type AudienceTier = 'general' | 'adult' | 'kids';

/**
 * Single source of truth for WOW discovery quality thresholds and normalization.
 * Any title falling below MIN_WOW_SCORE or MIN_INDEPENDENT_RECOMMENDERS is hidden
 * from mood discovery results so listings are never padded with weak picks.
 */
export const WOW_THRESHOLDS = {
  MIN_WOW_SCORE: 58.0,
  MIN_INDEPENDENT_RECOMMENDERS: 3,
  TOP_PICKS_COUNT: 4,
  PAGE_BATCH_SIZE: 24,
  SCORING_BATCH_LIMIT: 10,
} as const;

/**
 * Per-content-type normalization baselines.
 * Prevents high-volume fandoms (e.g., seasonal anime) from drowning out films
 * or limited animated series when browsing "All" content types.
 */
export const CONTENT_TYPE_BASELINES: Record<ContentType, { p95Raw: number; label: string }> = {
  movie: { p95Raw: 26.5, label: 'Movies' },
  series: { p95Raw: 27.5, label: 'Series' },
  anime: { p95Raw: 30.0, label: 'Anime' },
  cartoon: { p95Raw: 25.0, label: 'Cartoons' },
};

export const MOOD_DEFINITIONS = [
  {
    slug: 'slow-burn',
    name: 'Slow Burn',
    tagline: 'Patient craft that builds until the final frame detonates.',
    applicableTypes: ['all'],
    sortOrder: 1,
  },
  {
    slug: 'mind-bending',
    name: 'Mind-Bending',
    tagline: 'Puzzles, shifting realities, and stories that rewrite themselves.',
    applicableTypes: ['all'],
    sortOrder: 2,
  },
  {
    slug: 'devastating',
    name: 'Devastating',
    tagline: 'Stories that stay with you for weeks after the credits roll.',
    applicableTypes: ['all'],
    sortOrder: 3,
  },
  {
    slug: 'comfort',
    name: 'Comfort',
    tagline: 'Warm light, gentle company, and worlds you want to live inside.',
    applicableTypes: ['all'],
    sortOrder: 4,
  },
  {
    slug: 'visually-insane',
    name: 'Visually Insane',
    tagline: 'Every frame looks hand-painted or captured from another planet.',
    applicableTypes: ['all'],
    sortOrder: 5,
  },
  {
    slug: 'binge-worthy',
    name: 'Binge-Worthy',
    tagline: 'Impossible to stop at one episode at 1 a.m.',
    applicableTypes: ['all'],
    sortOrder: 6,
  },
  {
    slug: 'edge-of-seat',
    name: 'Edge-of-Seat',
    tagline: 'Relentless momentum, razor tension, zero wasted breath.',
    applicableTypes: ['all'],
    sortOrder: 7,
  },
  {
    slug: 'feel-good',
    name: 'Feel-Good',
    tagline: 'Earned joy, quiet triumph, and deeply human warmth.',
    applicableTypes: ['all'],
    sortOrder: 8,
  },
  {
    slug: 'dark-and-twisted',
    name: 'Dark & Twisted',
    tagline: 'Unsettling portraits of obsession, secrets, and moral shadows.',
    applicableTypes: ['all'],
    sortOrder: 9,
  },
  {
    slug: 'emotional-wreck',
    name: 'Emotional Wreck',
    tagline: 'Anime that shatters your composure and rebuilds your soul.',
    applicableTypes: ['anime'],
    sortOrder: 10,
  },
  {
    slug: 'satirical-bite',
    name: 'Satirical Bite',
    tagline: 'Razor-sharp wit aimed straight at power, class, and absurdity.',
    applicableTypes: ['movie', 'series', 'cartoon'],
    sortOrder: 11,
  },
  {
    slug: 'midnight-comedy',
    name: 'Midnight Comedy',
    tagline: 'Unapologetically weird, razor-smart laughs after dark.',
    applicableTypes: ['series', 'cartoon'],
    sortOrder: 12,
  },
] as const;

export const ALLOWED_MOOD_SLUGS = MOOD_DEFINITIONS.map((m) => m.slug);
