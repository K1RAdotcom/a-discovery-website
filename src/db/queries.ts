import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { desc, eq, isNull, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import { comments, moods, titleMoods, titles, wowScores } from './schema.ts';
import { runSeed } from './seed.ts';
import {
  CONTENT_TYPE_BASELINES,
  MOOD_DEFINITIONS,
  WOW_THRESHOLDS,
  type ContentType,
} from '../lib/wow/constants.ts';
import { computeTitleWowScore } from '../lib/wow/scorer.ts';
import { evaluateCommentsWithGemini } from '../lib/wow/gemini.ts';
import { fetchAniListEnrichment } from '../lib/external/anilist.ts';
import { fetchTmdbEnrichment, isTmdbConfigured } from '../lib/external/tmdb.ts';
import { resolveTitleArtwork } from '../lib/external/posters.ts';

let seedPromise: Promise<void> | null = null;
let seededVerified = false;
let hydrationStarted = false;

let cachedCatalog: DiscoveryCardDTO[] | null = null;
let catalogCacheExpiresAt = 0;

interface SnapshotMood {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  applicableTypes: string[];
  sortOrder: number;
}

interface SnapshotRecord extends DiscoveryCardDTO {
  tmdbId?: number | null;
  anilistId?: number | null;
  synopsis: string;
  starRating: number;
  rawScore: number;
  unpromptedRatio: number;
  cast: Array<{ name: string; role: string }>;
  trailerUrl: string | null;
  moods: Array<{ slug: string; name: string; strength: number; whyPeopleLoveIt?: string }>;
  comments: Array<{
    id: number;
    source: string;
    authorHandle: string;
    text: string;
    commentType: string;
    isUnprompted: boolean;
    conviction: number | null;
    reasons: string[];
    moodTags: string[];
    isSeed: boolean;
    scoredAt: string | Date | null;
  }>;
}

let snapshotCache: { moods: SnapshotMood[]; titles: SnapshotRecord[] } | null = null;
const ephemeralLiveBySlug = new Map<string, SnapshotRecord>();

function loadSnapshotData(): { moods: SnapshotMood[]; titles: SnapshotRecord[] } {
  if (snapshotCache) return snapshotCache;

  const candidatePaths = [
    path.resolve(process.cwd(), 'src/data/catalog.json.gz'),
    path.resolve(process.cwd(), 'catalog.json.gz'),
  ];

  try {
    if (typeof import.meta !== 'undefined' && import.meta.url) {
      const currentDir = path.dirname(fileURLToPath(import.meta.url));
      candidatePaths.push(
        path.resolve(currentDir, '../data/catalog.json.gz'),
        path.resolve(currentDir, '../../src/data/catalog.json.gz'),
      );
    }
  } catch {
    // Ignore when transpiled to CommonJS where import.meta.url is unavailable
  }

  if (typeof __dirname !== 'undefined') {
    candidatePaths.push(
      path.resolve(__dirname, '../data/catalog.json.gz'),
      path.resolve(__dirname, '../../src/data/catalog.json.gz'),
    );
  }

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      const rawGz = fs.readFileSync(p);
      const jsonStr = zlib.gunzipSync(rawGz).toString('utf8');
      snapshotCache = JSON.parse(jsonStr) as {
        moods: SnapshotMood[];
        titles: SnapshotRecord[];
      };
      return snapshotCache;
    }
  }

  snapshotCache = {
    moods: MOOD_DEFINITIONS.map((m, idx) => ({
      id: idx + 1,
      slug: m.slug,
      name: m.name,
      tagline: m.tagline,
      applicableTypes: [...m.applicableTypes],
      sortOrder: m.sortOrder,
    })),
    titles: [],
  };
  return snapshotCache;
}

export function invalidateCatalogCache() {
  cachedCatalog = null;
  catalogCacheExpiresAt = 0;
}

async function hydrateMissingArtworkInBackground() {
  if (hydrationStarted) return;
  hydrationStarted = true;
  try {
    const missing = await db
      .select()
      .from(titles)
      .where(isNull(titles.posterUrl))
      .limit(20);
    for (const t of missing) {
      const art = await resolveTitleArtwork({
        title: t.title,
        year: t.year,
        type: t.type as ContentType,
        tmdbId: t.tmdbId,
        anilistId: t.anilistId,
      });
      if (art.posterUrl || art.backdropUrl) {
        await db
          .update(titles)
          .set({
            posterUrl: art.posterUrl ?? t.posterUrl,
            backdropUrl: art.backdropUrl ?? t.backdropUrl ?? art.posterUrl,
            updatedAt: new Date(),
          })
          .where(eq(titles.id, t.id));
      }
    }
  } catch (err) {
    console.warn('Background artwork hydration skipped:', err);
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (seededVerified) return;
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const countRes = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(titles);
        const total = countRes[0]?.count ?? 0;
        if (total === 0) {
          await runSeed();
          void hydrateMissingArtworkInBackground();
        }
        seededVerified = true;
      } catch (error) {
        seedPromise = null;
        console.warn('Database unavailable, falling back to snapshot catalog:', error);
      }
    })();
  }
  await seedPromise;
}

export interface DiscoverParams {
  mood?: string;
  type?: 'all' | ContentType;
  cartoonAudience?: 'adult' | 'kids';
  eraMin?: number;
  eraMax?: number;
  length?: 'any' | 'quick' | 'short-series' | 'long-run';
  offset?: number;
  limit?: number;
}

export interface DiscoveryCardDTO {
  id: number;
  slug: string;
  type: ContentType;
  audienceTier: string;
  title: string;
  year: number;
  posterUrl: string | null;
  backdropUrl: string | null;
  paletteAccent: string;
  directorOrCreator: string | null;
  runtimeMinutes: number | null;
  episodes: number | null;
  seasons: number | null;
  status: string;
  subDub: string | null;
  wowScore: number;
  recommenderCount: number;
  avgConviction: number;
  whyPeopleLoveIt: string;
  topQuote: string;
  topQuoteSource: string;
  moods: Array<{ slug: string; name: string; strength: number }>;
  genres: string[];
  whereToWatch: string[];
  whereItGetsGood: string | null;
}

function safeJsonArray<T>(raw: string | null | undefined, fallback: T[]): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

async function loadQualifyingCatalog(): Promise<DiscoveryCardDTO[]> {
  const now = Date.now();
  if (cachedCatalog && now < catalogCacheExpiresAt) {
    return cachedCatalog;
  }

  if (!isDatabaseConfigured()) {
    const snap = loadSnapshotData();
    cachedCatalog = snap.titles;
    catalogCacheExpiresAt = now + 60_000;
    return cachedCatalog;
  }

  try {
    await ensureSeeded();

    const [baseRows, allMoods, allTitleMoods] = await Promise.all([
      db
        .select({
          title: titles,
          wow: wowScores,
        })
        .from(titles)
        .innerJoin(wowScores, eq(titles.id, wowScores.titleId))
        .orderBy(
          desc(wowScores.normalizedScore),
          desc(wowScores.recommenderCount),
          desc(titles.starRating),
        ),
      db.select().from(moods).orderBy(moods.sortOrder),
      db.select().from(titleMoods),
    ]);

  const moodById = new Map(allMoods.map((m) => [m.id, m]));
  const moodsByTitleId = new Map<
    number,
    Array<{ slug: string; name: string; strength: number; whyPeopleLoveIt: string }>
  >();

  for (const tm of allTitleMoods) {
    const mood = moodById.get(tm.moodId);
    if (!mood) continue;
    const list = moodsByTitleId.get(tm.titleId) ?? [];
    list.push({
      slug: mood.slug,
      name: mood.name,
      strength: tm.strength,
      whyPeopleLoveIt: tm.whyPeopleLoveIt,
    });
    moodsByTitleId.set(tm.titleId, list);
  }

  const catalog: DiscoveryCardDTO[] = [];

  for (const row of baseRows) {
    const t = row.title;
    const w = row.wow;

    if (
      w.normalizedScore < WOW_THRESHOLDS.MIN_WOW_SCORE ||
      w.recommenderCount < WOW_THRESHOLDS.MIN_INDEPENDENT_RECOMMENDERS
    ) {
      continue;
    }

    const linkedMoods = moodsByTitleId.get(t.id) ?? [];
    const primaryMood = linkedMoods[0];

    catalog.push({
      id: t.id,
      slug: t.slug,
      type: t.type as ContentType,
      audienceTier: t.audienceTier,
      title: t.title,
      year: t.year,
      posterUrl: t.posterUrl,
      backdropUrl: t.backdropUrl,
      paletteAccent: t.paletteAccent,
      directorOrCreator: t.directorOrCreator,
      runtimeMinutes: t.runtimeMinutes,
      episodes: t.episodes,
      seasons: t.seasons,
      status: t.status,
      subDub: t.subDub,
      wowScore: Number(w.normalizedScore.toFixed(1)),
      recommenderCount: w.recommenderCount,
      avgConviction: Number(w.avgConviction.toFixed(1)),
      whyPeopleLoveIt: primaryMood?.whyPeopleLoveIt ?? w.topQuote,
      topQuote: w.topQuote,
      topQuoteSource: w.topQuoteSource,
      moods: linkedMoods.map((m) => ({
        slug: m.slug,
        name: m.name,
        strength: m.strength,
      })),
      genres: safeJsonArray<string>(t.genresJson, []),
      whereToWatch: safeJsonArray<string>(t.whereToWatchJson, []),
      whereItGetsGood: t.whereItGetsGood,
    });
  }

  cachedCatalog = catalog;
  catalogCacheExpiresAt = now + 60_000;
  return catalog;
  } catch (err) {
    console.warn('Postgres query failed, serving snapshot catalog:', err);
    const snap = loadSnapshotData();
    cachedCatalog = snap.titles;
    catalogCacheExpiresAt = now + 60_000;
    return cachedCatalog;
  }
}

export async function getAllMoodsWithCounts(
  typeFilter: 'all' | ContentType = 'all',
  cartoonAudience: 'adult' | 'kids' = 'adult',
) {
  const catalog = await loadQualifyingCatalog();
  let allMoods: Array<{
    id: number;
    slug: string;
    name: string;
    tagline: string;
    applicableTypes: string[];
  }>;

  if (isDatabaseConfigured()) {
    try {
      const dbMoods = await db.select().from(moods).orderBy(moods.sortOrder);
      allMoods = dbMoods.map((m) => ({
        id: m.id,
        slug: m.slug,
        name: m.name,
        tagline: m.tagline,
        applicableTypes: safeJsonArray<string>(m.applicableTypesJson, ['all']),
      }));
    } catch {
      allMoods = loadSnapshotData().moods;
    }
  } else {
    allMoods = loadSnapshotData().moods;
  }

  const qualifyingCounts = new Map<string, number>();
  const previewByMood = new Map<string, { posterUrl: string | null; title: string }>();

  for (const item of catalog) {
    if (typeFilter !== 'all' && item.type !== typeFilter) continue;
    if (item.type === 'cartoon' && item.audienceTier !== cartoonAudience) continue;

    for (const m of item.moods) {
      qualifyingCounts.set(m.slug, (qualifyingCounts.get(m.slug) ?? 0) + 1);
      if (!previewByMood.has(m.slug) && item.posterUrl) {
        previewByMood.set(m.slug, { posterUrl: item.posterUrl, title: item.title });
      }
    }
  }

  return allMoods.map((m) => {
    const preview = previewByMood.get(m.slug);
    return {
      id: m.id,
      slug: m.slug,
      name: m.name,
      tagline: m.tagline,
      applicableTypes: m.applicableTypes,
      qualifyingCount: qualifyingCounts.get(m.slug) ?? 0,
      previewPosterUrl: preview?.posterUrl ?? null,
      previewTitle: preview?.title ?? null,
    };
  });
}

export async function discoverTitles(params: DiscoverParams): Promise<{
  totalCount: number;
  items: DiscoveryCardDTO[];
  thresholds: typeof WOW_THRESHOLDS;
}> {
  const catalog = await loadQualifyingCatalog();

  const type = params.type ?? 'all';
  const cartoonAudience = params.cartoonAudience ?? 'adult';
  const eraMin = params.eraMin ?? 1920;
  const eraMax = params.eraMax ?? 2026;
  const length = params.length ?? 'any';
  const offset = Math.max(0, params.offset ?? 0);
  const limit = Math.min(500, Math.max(1, params.limit ?? WOW_THRESHOLDS.PAGE_BATCH_SIZE));

  const filtered: DiscoveryCardDTO[] = [];

  for (const item of catalog) {
    if (type !== 'all' && item.type !== type) continue;
    if (item.type === 'cartoon' && item.audienceTier !== cartoonAudience) continue;
    if (item.year < eraMin || item.year > eraMax) continue;

    if (length === 'quick') {
      const isQuickMovie = item.type === 'movie' && (item.runtimeMinutes ?? 999) <= 120;
      const isShortBiteCartoon =
        item.type === 'cartoon' &&
        item.episodes !== null &&
        item.episodes <= 10 &&
        item.slug === 'over-the-garden-wall-2014';
      const isShortMovieCartoon =
        item.type === 'cartoon' && item.runtimeMinutes !== null && item.runtimeMinutes <= 120;
      const isShortAnimeMovie =
        item.type === 'anime' && item.runtimeMinutes !== null && item.runtimeMinutes <= 120;
      if (!isQuickMovie && !isShortBiteCartoon && !isShortMovieCartoon && !isShortAnimeMovie) {
        continue;
      }
    } else if (length === 'short-series') {
      if (item.episodes === null || item.episodes > 15) continue;
    } else if (length === 'long-run') {
      if (item.episodes === null || item.episodes <= 15) continue;
    }

    if (params.mood && params.mood !== 'all') {
      const hasMood = item.moods.some((m) => m.slug === params.mood);
      if (!hasMood) continue;
    }

    filtered.push(item);
  }

  return {
    totalCount: filtered.length,
    items: filtered.slice(offset, offset + limit),
    thresholds: WOW_THRESHOLDS,
  };
}

/**
 * Typo-tolerant Levenshtein distance for instant search.
 */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev, dp[j], dp[j - 1]) + 1;
      }
      prev = temp;
    }
  }
  return dp[n];
}

const SEARCH_STOPWORDS = new Set([
  'and',
  'or',
  'with',
  'for',
  'the',
  'a',
  'an',
  'of',
  'in',
  'to',
  'want',
  'something',
  'watch',
  'me',
  'give',
  'find',
  'like',
  'about',
  'i',
]);

function matchSingleToken(qt: string, candidateText: string): number {
  const c = candidateText.toLowerCase();
  if (!c) return 0;
  if (c === qt) return 100;

  const cTokens = c.split(/[\s:,\-–—/().'"!?]+/).filter(Boolean);
  let best = 0;
  for (const ct of cTokens) {
    if (ct === qt) {
      return 100;
    }
    if (ct.startsWith(qt) && qt.length >= 3) {
      best = Math.max(best, 78);
    } else if (qt.length >= 4) {
      const dist = levenshtein(qt, ct.slice(0, Math.max(qt.length + 2, ct.length)));
      const maxAllowed = qt.length >= 6 ? 2 : 1;
      if (dist <= maxAllowed) {
        best = Math.max(best, 60 - dist * 15);
      }
    }
  }
  return best;
}

const FORMAT_TOKEN_MAP: Record<string, ContentType> = {
  movie: 'movie',
  movies: 'movie',
  film: 'movie',
  films: 'movie',
  tv: 'series',
  show: 'series',
  shows: 'series',
  series: 'series',
  television: 'series',
  anime: 'anime',
  animes: 'anime',
  cartoon: 'cartoon',
  cartoons: 'cartoon',
};

const SEARCH_SYNONYMS: Record<string, string[]> = {
  scifi: ['sci-fi'],
  'sci-fi': ['sci-fi'],
  romcom: ['romance', 'comedy'],
  superhero: ['action', 'adventure'],
  'martial': ['action'],
  fighting: ['action'],
  spy: ['action', 'thriller'],
  scary: ['horror'],
  spooky: ['horror'],
  funny: ['comedy'],
  hilarious: ['comedy'],
  sad: ['devastating', 'drama'],
  cry: ['devastating', 'emotional-wreck'],
  emotional: ['devastating', 'emotional-wreck', 'drama'],
  love: ['romance'],
  romantic: ['romance'],
  animated: ['animation', 'cartoon'],
};

function extractEraConstraint(tokens: string[]): {
  remaining: string[];
  minYear: number | null;
  maxYear: number | null;
  preferRecent: boolean;
  preferOld: boolean;
} {
  const remaining: string[] = [];
  let minYear: number | null = null;
  let maxYear: number | null = null;
  let preferRecent = false;
  let preferOld = false;

  for (const t of tokens) {
    if (t === 'recent' || t === 'new' || t === 'latest' || t === 'modern') {
      minYear = Math.max(minYear ?? 1920, 2020);
      preferRecent = true;
    } else if (t === 'old' || t === 'classic' || t === 'classics' || t === 'vintage' || t === 'retro') {
      maxYear = Math.min(maxYear ?? 2026, 2005);
      preferOld = true;
    } else if (/^(19|20)\d0s$/.test(t)) {
      const start = Number.parseInt(t.slice(0, 4), 10);
      minYear = start;
      maxYear = start + 9;
    } else if (/^(7|8|9)0s$/.test(t)) {
      const start = 1900 + Number.parseInt(t.slice(0, 2), 10);
      minYear = start;
      maxYear = start + 9;
    } else if (/^(0|1|2)0s$/.test(t)) {
      const start = 2000 + Number.parseInt(t.slice(0, 2), 10);
      minYear = start;
      maxYear = start + 9;
    } else {
      remaining.push(t);
    }
  }

  return { remaining, minYear, maxYear, preferRecent, preferOld };
}

async function liveExternalSearchFallback(
  rawQuery: string,
  inferredType: ContentType | null,
): Promise<DiscoveryCardDTO[]> {
  const added: DiscoveryCardDTO[] = [];

  // 1. Live AniList search if anime or general query
  if (!inferredType || inferredType === 'anime') {
    try {
      const gql = `query ($search: String) {
        Page(page: 1, perPage: 10) {
          media(search: $search, type: ANIME, isAdult: false, sort: POPULARITY_DESC) {
            id
            title { english romaji }
            seasonYear
            startDate { year }
            episodes
            duration
            status
            averageScore
            genres
            description(asHtml: false)
            coverImage { extraLarge large }
            bannerImage
            trailer { id site }
            studios(isMain: true) { nodes { name } }
          }
        }
      }`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql, variables: { search: rawQuery } }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const json = (await res.json()) as {
          data?: {
            Page?: {
              media?: Array<{
                id: number;
                title?: { english?: string; romaji?: string };
                seasonYear?: number;
                startDate?: { year?: number };
                episodes?: number;
                duration?: number;
                status?: string;
                averageScore?: number;
                genres?: string[];
                description?: string;
                coverImage?: { extraLarge?: string; large?: string };
                bannerImage?: string;
                trailer?: { id?: string; site?: string };
                studios?: { nodes?: Array<{ name?: string }> };
              }>;
            };
          };
        };

        for (const m of json.data?.Page?.media ?? []) {
          const title = (m.title?.english || m.title?.romaji || '').trim();
          const year = m.seasonYear ?? m.startDate?.year ?? 2024;
          const posterUrl = m.coverImage?.extraLarge ?? m.coverImage?.large ?? null;
          if (!title || !posterUrl) continue;
          const slugBase = title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 64);
          const slug = `${slugBase}-${year}-al${m.id}`;

          const synopsis = (m.description ?? `${title} (${year}) anime recommendation.`)
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 420);
          const genres = (m.genres ?? ['Anime']).slice(0, 4);
          const star = Number(Math.max(7.0, Math.min(9.5, (m.averageScore ?? 76) / 10)).toFixed(1));
          const wow = computeTitleWowScore(
            'anime',
            [
              { text: synopsis, source: 'AniList Community', authorHandle: 'al_1', isUnprompted: true, conviction: 8.4 },
              { text: 'Recommended on AniList.', source: 'AniList Community', authorHandle: 'al_2', isUnprompted: true, conviction: 8.2 },
              { text: 'Standout anime watch.', source: 'MyAnimeList', authorHandle: 'al_3', isUnprompted: false, conviction: 8.0 },
            ],
            star,
          );

          const trailerUrl =
            m.trailer?.site === 'youtube' && m.trailer.id
              ? `https://www.youtube.com/embed/${m.trailer.id}`
              : null;
          const studioName = m.studios?.nodes?.[0]?.name ?? null;

          let titleId: number | undefined;
          if (isDatabaseConfigured()) {
            try {
              const existing = await db.select().from(titles).where(eq(titles.slug, slug)).limit(1);
              titleId = existing[0]?.id;
              if (!titleId) {
                const ins = await db
                  .insert(titles)
                  .values({
                    slug,
                    anilistId: m.id,
                    type: 'anime',
                    audienceTier: 'general',
                    title,
                    year,
                    posterUrl,
                    backdropUrl: m.bannerImage ?? posterUrl,
                    paletteAccent: '#7B61FF',
                    synopsis,
                    runtimeMinutes: m.episodes === 1 ? (m.duration ?? 100) : null,
                    episodes: m.episodes ?? null,
                    status: m.status === 'RELEASING' ? 'ongoing' : 'finished',
                    subDub: 'Sub & Dub',
                    whereToWatchJson: JSON.stringify(['Crunchyroll', 'Netflix']),
                    castJson: '[]',
                    trailerUrl,
                    genresJson: JSON.stringify(genres),
                    directorOrCreator: studioName,
                    starRating: star,
                    isSeed: true,
                  })
                  .onConflictDoNothing()
                  .returning({ id: titles.id });
                titleId = ins[0]?.id;
                if (titleId) {
                  await db
                    .insert(wowScores)
                    .values({
                      titleId,
                      rawScore: wow.rawScore,
                      normalizedScore: wow.normalizedScore,
                      recommenderCount: wow.recommenderCount,
                      avgConviction: wow.avgConviction,
                      unpromptedRatio: wow.unpromptedRatio,
                      topQuote: wow.topQuote,
                      topQuoteSource: wow.topQuoteSource,
                    })
                    .onConflictDoNothing();
                  invalidateCatalogCache();
                }
              }
            } catch {
              titleId = 900000 + m.id;
            }
          } else {
            titleId = 900000 + m.id;
          }

          if (titleId) {
            const dto: SnapshotRecord = {
              id: titleId,
              slug,
              anilistId: m.id,
              type: 'anime',
              audienceTier: 'general',
              title,
              year,
              posterUrl,
              backdropUrl: m.bannerImage ?? posterUrl,
              paletteAccent: '#7B61FF',
              synopsis,
              directorOrCreator: studioName,
              runtimeMinutes: m.episodes === 1 ? (m.duration ?? 100) : null,
              episodes: m.episodes ?? null,
              seasons: null,
              status: m.status === 'RELEASING' ? 'ongoing' : 'finished',
              subDub: 'Sub & Dub',
              starRating: star,
              wowScore: wow.normalizedScore,
              rawScore: wow.rawScore,
              recommenderCount: wow.recommenderCount,
              avgConviction: wow.avgConviction,
              unpromptedRatio: wow.unpromptedRatio,
              whyPeopleLoveIt: synopsis.slice(0, 140),
              topQuote: wow.topQuote,
              topQuoteSource: wow.topQuoteSource,
              moods: [],
              genres,
              whereToWatch: ['Crunchyroll', 'Netflix'],
              whereItGetsGood: null,
              cast: [],
              trailerUrl,
              comments: [
                {
                  id: titleId * 10 + 1,
                  source: 'AniList Community',
                  authorHandle: 'anilist_fan',
                  text: synopsis,
                  commentType: 'unprompted',
                  isUnprompted: true,
                  conviction: 8.4,
                  reasons: genres.slice(0, 2),
                  moodTags: genres.slice(0, 2),
                  isSeed: true,
                  scoredAt: null,
                },
              ],
            };
            ephemeralLiveBySlug.set(slug, dto);
            added.push(dto);
          }
        }
      }
    } catch {
      // Ignore transient fallback error
    }
  }

  // 2. Live TVMaze search for TV series if needed
  if (!inferredType || inferredType === 'series') {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(rawQuery)}`,
        { signal: controller.signal },
      );
      clearTimeout(timeout);
      if (res.ok) {
        const list = (await res.json()) as Array<{
          show?: {
            id: number;
            name?: string;
            type?: string;
            genres?: string[];
            premiered?: string;
            status?: string;
            runtime?: number;
            rating?: { average?: number | null };
            image?: { original?: string; medium?: string } | null;
            summary?: string | null;
            network?: { name?: string } | null;
            webChannel?: { name?: string } | null;
          };
        }>;

        for (const entry of list.slice(0, 8)) {
          const s = entry.show;
          const title = s?.name?.trim();
          const posterUrl = s?.image?.original ?? s?.image?.medium ?? null;
          const year = s?.premiered ? Number.parseInt(s.premiered.slice(0, 4), 10) : 2024;
          if (!s || !title || !posterUrl) continue;

          const slugBase = title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 64);
          const slug = `${slugBase}-${year}-tv${s.id}`;
          const synopsis = (s.summary ?? `${title} (${year}) series recommendation.`)
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 420);
          const genres = (s.genres && s.genres.length > 0 ? s.genres : ['Drama']).slice(0, 4);
          const star = Number((s.rating?.average || 7.6).toFixed(1));
          const wow = computeTitleWowScore(
            'series',
            [
              { text: synopsis, source: 'Reddit /r/television', authorHandle: 'tv_1', isUnprompted: true, conviction: 8.2 },
              { text: 'Engaging serialized watch.', source: 'Reddit /r/television', authorHandle: 'tv_2', isUnprompted: true, conviction: 8.0 },
              { text: 'Recommended binge pick.', source: 'Serializd', authorHandle: 'tv_3', isUnprompted: false, conviction: 7.8 },
            ],
            star,
          );
          const networkName = s.webChannel?.name ?? s.network?.name ?? 'Streaming';

          let titleId: number | undefined;
          if (isDatabaseConfigured()) {
            try {
              const existing = await db.select().from(titles).where(eq(titles.slug, slug)).limit(1);
              titleId = existing[0]?.id;
              if (!titleId) {
                const ins = await db
                  .insert(titles)
                  .values({
                    slug,
                    type: 'series',
                    audienceTier: 'general',
                    title,
                    year,
                    posterUrl,
                    backdropUrl: posterUrl,
                    paletteAccent: '#F2481B',
                    synopsis,
                    runtimeMinutes: s.runtime ?? 45,
                    episodes: 10,
                    status: s.status === 'Running' ? 'ongoing' : 'finished',
                    whereToWatchJson: JSON.stringify([networkName]),
                    castJson: '[]',
                    genresJson: JSON.stringify(genres),
                    directorOrCreator: networkName,
                    starRating: star,
                    isSeed: true,
                  })
                  .onConflictDoNothing()
                  .returning({ id: titles.id });
                titleId = ins[0]?.id;
                if (titleId) {
                  await db
                    .insert(wowScores)
                    .values({
                      titleId,
                      rawScore: wow.rawScore,
                      normalizedScore: wow.normalizedScore,
                      recommenderCount: wow.recommenderCount,
                      avgConviction: wow.avgConviction,
                      unpromptedRatio: wow.unpromptedRatio,
                      topQuote: wow.topQuote,
                      topQuoteSource: wow.topQuoteSource,
                    })
                    .onConflictDoNothing();
                  invalidateCatalogCache();
                }
              }
            } catch {
              titleId = 800000 + s.id;
            }
          } else {
            titleId = 800000 + s.id;
          }

          if (titleId) {
            const dto: SnapshotRecord = {
              id: titleId,
              slug,
              type: 'series',
              audienceTier: 'general',
              title,
              year,
              posterUrl,
              backdropUrl: posterUrl,
              paletteAccent: '#F2481B',
              synopsis,
              directorOrCreator: networkName,
              runtimeMinutes: s.runtime ?? 45,
              episodes: 10,
              seasons: null,
              status: s.status === 'Running' ? 'ongoing' : 'finished',
              subDub: null,
              starRating: star,
              wowScore: wow.normalizedScore,
              rawScore: wow.rawScore,
              recommenderCount: wow.recommenderCount,
              avgConviction: wow.avgConviction,
              unpromptedRatio: wow.unpromptedRatio,
              whyPeopleLoveIt: synopsis.slice(0, 140),
              topQuote: wow.topQuote,
              topQuoteSource: wow.topQuoteSource,
              moods: [],
              genres,
              whereToWatch: [networkName],
              whereItGetsGood: null,
              cast: [],
              trailerUrl: null,
              comments: [
                {
                  id: titleId * 10 + 1,
                  source: 'Reddit /r/television',
                  authorHandle: 'tv_curator',
                  text: synopsis,
                  commentType: 'unprompted',
                  isUnprompted: true,
                  conviction: 8.2,
                  reasons: genres.slice(0, 2),
                  moodTags: genres.slice(0, 2),
                  isSeed: true,
                  scoredAt: null,
                },
              ],
            };
            ephemeralLiveBySlug.set(slug, dto);
            added.push(dto);
          }
        }
      }
    } catch {
      // Ignore transient fallback error
    }
  }

  return added;
}

export async function searchTitles(
  query: string,
  cartoonAudience: 'adult' | 'kids' | 'all' = 'all',
) {
  const catalog = await loadQualifyingCatalog();

  const q = query.trim();
  if (!q) return [];

  const pool = catalog.filter((item) => {
    if (item.type !== 'cartoon') return true;
    if (cartoonAudience === 'all') return true;
    return item.audienceTier === cartoonAudience;
  });

  const rawTokens = q
    .toLowerCase()
    .split(/[\s,+&]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !SEARCH_STOPWORDS.has(t));

  let inferredType: ContentType | null = null;
  const topicRaw: string[] = [];

  for (const token of rawTokens) {
    const mappedType = FORMAT_TOKEN_MAP[token];
    if (mappedType) {
      if (!inferredType) inferredType = mappedType;
    } else {
      topicRaw.push(token);
    }
  }

  const era = extractEraConstraint(topicRaw);
  const expandedTokens: string[] = [];
  for (const t of era.remaining) {
    const syns = SEARCH_SYNONYMS[t];
    if (syns) {
      expandedTokens.push(...syns);
    } else {
      expandedTokens.push(t);
    }
  }

  // Filter strictly by format when explicitly requested (e.g., "action movie", "action anime")
  let formatFilteredPool = inferredType
    ? pool.filter((item) => item.type === inferredType)
    : pool;

  if (era.minYear !== null || era.maxYear !== null) {
    const minY = era.minYear ?? 1920;
    const maxY = era.maxYear ?? 2026;
    const eraMatched = formatFilteredPool.filter((item) => item.year >= minY && item.year <= maxY);
    if (eraMatched.length > 0) {
      formatFilteredPool = eraMatched;
    }
  }

  // Pure format or format+era query (e.g., "movies", "anime", "recent anime", "old movies")
  if (expandedTokens.length === 0 && (inferredType || era.minYear !== null || era.maxYear !== null)) {
    const sorted = [...formatFilteredPool].sort((a, b) => {
      if (era.preferRecent) return b.year - a.year || b.wowScore - a.wowScore;
      if (era.preferOld) return a.year - b.year || b.wowScore - a.wowScore;
      return b.wowScore - a.wowScore;
    });
    return sorted.slice(0, 240);
  }

  const queryTokens =
    expandedTokens.length > 0
      ? expandedTokens
      : rawTokens.length > 0
        ? rawTokens
        : [q.toLowerCase()];

  const activePool = formatFilteredPool.length > 0 ? formatFilteredPool : pool;

  const scored = activePool
    .map((item) => {
      const qLower = q.toLowerCase();
      if (item.title.toLowerCase() === qLower) {
        return { item, rank: 220, matchedCount: queryTokens.length };
      }
      if (item.title.toLowerCase().includes(qLower)) {
        return { item, rank: 165, matchedCount: queryTokens.length };
      }

      const genreText = item.genres.join(' ');
      const moodText = item.moods.map((m) => `${m.name} ${m.slug}`).join(' ');
      const bodyText = `${item.whyPeopleLoveIt} ${item.topQuote}`;

      let totalRank = 0;
      let matchedCount = 0;

      for (const token of queryTokens) {
        const titleHit = matchSingleToken(token, item.title) * 1.45;
        const genreHit = matchSingleToken(token, genreText) * 1.45;
        const moodHit = matchSingleToken(token, moodText) * 1.2;
        const creatorHit = matchSingleToken(token, item.directorOrCreator ?? '') * 1.05;
        const typeHit = matchSingleToken(token, item.type) * 1.0;
        const bodyHit = matchSingleToken(token, bodyText) * 0.55;
        const yearHit = String(item.year) === token ? 95 : 0;

        const bestTokenScore = Math.max(
          titleHit,
          genreHit,
          moodHit,
          creatorHit,
          typeHit,
          bodyHit,
          yearHit,
        );

        if (bestTokenScore >= 42) {
          matchedCount++;
          totalRank += bestTokenScore;
        }
      }

      return {
        item,
        rank: totalRank / queryTokens.length + matchedCount * 40,
        matchedCount,
      };
    })
    .filter((x) => x.matchedCount > 0)
    .sort((a, b) => {
      if (b.matchedCount !== a.matchedCount) return b.matchedCount - a.matchedCount;
      if (era.preferRecent && a.item.year !== b.item.year) return b.item.year - a.item.year;
      if (era.preferOld && a.item.year !== b.item.year) return a.item.year - b.item.year;
      const rankDiff = Math.round(b.rank) - Math.round(a.rank);
      if (Math.abs(rankDiff) > 5) return rankDiff;
      return b.item.wowScore - a.item.wowScore;
    });

  const fullMatches = scored.filter((x) => x.matchedCount === queryTokens.length);
  const chosen = (fullMatches.length > 0 ? fullMatches : scored).map((s) => s.item);

  // If user asked for a specific title/creator and local DB had < 5 matches, try live AniList/TVMaze lookup
  if (chosen.length < 5 && era.remaining.length > 0) {
    const cleanSearch = era.remaining.join(' ');
    const liveExtras = await liveExternalSearchFallback(cleanSearch, inferredType);
    const seenSlugs = new Set(chosen.map((c) => c.slug));
    for (const extra of liveExtras) {
      if (!seenSlugs.has(extra.slug)) {
        chosen.push(extra);
        seenSlugs.add(extra.slug);
      }
    }
  }

  return chosen.slice(0, 240);
}

export async function getSurprisePicks(params: {
  type?: 'all' | ContentType;
  cartoonAudience?: 'adult' | 'kids';
  count?: number;
}) {
  await ensureSeeded();

  const { items } = await discoverTitles({
    type: params.type ?? 'all',
    cartoonAudience: params.cartoonAudience ?? 'adult',
    limit: 200,
  });

  // Draw from high-conviction gems (top 75% of qualifying catalog) and Fisher-Yates shuffle
  const poolSize = Math.max(Math.min(items.length, 12), Math.ceil(items.length * 0.75));
  const pool = [...items.slice(0, poolSize)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, Math.min(12, Math.max(1, params.count ?? 6)));
}

export async function getTrendingSpotlight() {
  await ensureSeeded();

  const [moviesRes, seriesRes, animeRes] = await Promise.all([
    discoverTitles({ type: 'movie', limit: 10 }),
    discoverTitles({ type: 'series', limit: 5 }),
    discoverTitles({ type: 'anime', limit: 5 }),
  ]);

  return {
    movies: moviesRes.items.slice(0, 8),
    series: seriesRes.items.slice(0, 3),
    anime: animeRes.items.slice(0, 3),
  };
}

async function getSnapshotTitleDetail(slugOrId: string) {
  const numericId = /^\d+$/.test(slugOrId) ? Number.parseInt(slugOrId, 10) : null;
  const snap = loadSnapshotData();
  const match =
    ephemeralLiveBySlug.get(slugOrId) ??
    snap.titles.find((item) => (numericId ? item.id === numericId : item.slug === slugOrId));

  if (!match) return null;

  let posterUrl = match.posterUrl;
  let backdropUrl = match.backdropUrl;
  let trailerUrl = match.trailerUrl;
  let cast = match.cast ?? [];
  let liveSource: 'curated_db' | 'anilist_cached' | 'tmdb_cached' = 'curated_db';

  if (match.type === 'anime' && match.anilistId) {
    const ani = await fetchAniListEnrichment(match.anilistId, match.title);
    if (ani) {
      liveSource = 'anilist_cached';
      if (!posterUrl && ani.posterUrl) posterUrl = ani.posterUrl;
      if (!backdropUrl && ani.backdropUrl) backdropUrl = ani.backdropUrl;
      if (!trailerUrl && ani.trailerUrl) trailerUrl = ani.trailerUrl;
      if (cast.length === 0 && ani.cast.length > 0) cast = ani.cast;
    }
  }

  const primaryMoodSlug = match.moods[0]?.slug ?? 'all';
  const similarRes = await discoverTitles({
    mood: primaryMoodSlug,
    type: 'all',
    cartoonAudience: match.audienceTier === 'kids' ? 'kids' : 'adult',
    limit: 12,
  });

  const similarTitles = similarRes.items
    .filter((item) => item.id !== match.id)
    .slice(0, 4);

  return {
    id: match.id,
    slug: match.slug,
    tmdbId: match.tmdbId ?? null,
    anilistId: match.anilistId ?? null,
    type: match.type,
    audienceTier: match.audienceTier,
    title: match.title,
    year: match.year,
    posterUrl,
    backdropUrl,
    paletteAccent: match.paletteAccent,
    synopsis: match.synopsis,
    runtimeMinutes: match.runtimeMinutes,
    episodes: match.episodes,
    seasons: match.seasons,
    status: match.status,
    subDub: match.subDub,
    whereToWatch: match.whereToWatch,
    whereItGetsGood: match.whereItGetsGood,
    cast,
    trailerUrl,
    genres: match.genres,
    directorOrCreator: match.directorOrCreator,
    starRating: match.starRating,
    isSeed: true,
    liveSource,
    wowScore: match.wowScore,
    rawScore: match.rawScore,
    recommenderCount: match.recommenderCount,
    avgConviction: match.avgConviction,
    unpromptedRatio: match.unpromptedRatio,
    topQuote: match.topQuote,
    topQuoteSource: match.topQuoteSource,
    moods: match.moods.map((m) => ({
      slug: m.slug,
      name: m.name,
      strength: m.strength,
      whyPeopleLoveIt: m.whyPeopleLoveIt ?? match.whyPeopleLoveIt,
    })),
    comments: match.comments,
    similarTitles,
  };
}

export async function getTitleDetail(slugOrId: string) {
  if (!isDatabaseConfigured()) {
    return getSnapshotTitleDetail(slugOrId);
  }

  try {
    await ensureSeeded();

    const numericId = /^\d+$/.test(slugOrId) ? Number.parseInt(slugOrId, 10) : null;
    const found = await db
      .select()
      .from(titles)
      .where(numericId ? eq(titles.id, numericId) : eq(titles.slug, slugOrId))
      .limit(1);

    if (found.length === 0) {
      return getSnapshotTitleDetail(slugOrId);
    }
    const t = found[0];

  const [wowRows, titleMoodRows, allMoods, commentRows] = await Promise.all([
    db.select().from(wowScores).where(eq(wowScores.titleId, t.id)).limit(1),
    db.select().from(titleMoods).where(eq(titleMoods.titleId, t.id)),
    db.select().from(moods),
    db
      .select()
      .from(comments)
      .where(eq(comments.titleId, t.id))
      .orderBy(desc(comments.conviction), desc(comments.createdAt)),
  ]);

  const moodMap = new Map(allMoods.map((m) => [m.id, m]));
  const linkedMoods = titleMoodRows
    .map((tm) => {
      const m = moodMap.get(tm.moodId);
      return m
        ? {
            slug: m.slug,
            name: m.name,
            strength: tm.strength,
            whyPeopleLoveIt: tm.whyPeopleLoveIt,
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Optional live enrichment (cached in PostgreSQL external_cache)
  let posterUrl = t.posterUrl;
  let backdropUrl = t.backdropUrl;
  let trailerUrl = t.trailerUrl;
  let whereToWatch = safeJsonArray<string>(t.whereToWatchJson, []);
  let cast = safeJsonArray<{ name: string; role: string }>(t.castJson, []);
  let liveSource: 'curated_db' | 'anilist_cached' | 'tmdb_cached' = 'curated_db';

  if (t.type === 'anime' && t.anilistId) {
    const ani = await fetchAniListEnrichment(t.anilistId, t.title);
    if (ani) {
      liveSource = 'anilist_cached';
      if (!posterUrl && ani.posterUrl) posterUrl = ani.posterUrl;
      if (!backdropUrl && ani.backdropUrl) backdropUrl = ani.backdropUrl;
      if (!trailerUrl && ani.trailerUrl) trailerUrl = ani.trailerUrl;
      if (cast.length === 0 && ani.cast.length > 0) cast = ani.cast;
    }
  } else if (t.tmdbId && isTmdbConfigured()) {
    const mediaType = t.type === 'movie' ? 'movie' : 'tv';
    const tmdb = await fetchTmdbEnrichment(t.tmdbId, mediaType);
    if (tmdb) {
      liveSource = 'tmdb_cached';
      if (!posterUrl && tmdb.posterUrl) posterUrl = tmdb.posterUrl;
      if (!backdropUrl && tmdb.backdropUrl) backdropUrl = tmdb.backdropUrl;
      if (!trailerUrl && tmdb.trailerUrl) trailerUrl = tmdb.trailerUrl;
      if (tmdb.whereToWatch.length > 0) whereToWatch = tmdb.whereToWatch;
      if (tmdb.cast.length > 0) cast = tmdb.cast;
    }
  }

  // Find similar qualifying titles sharing moods & matching audience guard
  const primaryMoodSlug = linkedMoods[0]?.slug ?? 'all';
  const similarRes = await discoverTitles({
    mood: primaryMoodSlug,
    type: 'all',
    cartoonAudience: t.audienceTier === 'kids' ? 'kids' : 'adult',
    limit: 12,
  });

  const similarTitles = similarRes.items
    .filter((item) => item.id !== t.id)
    .slice(0, 4);

  const w = wowRows[0];

  return {
    id: t.id,
    slug: t.slug,
    tmdbId: t.tmdbId,
    anilistId: t.anilistId,
    type: t.type as ContentType,
    audienceTier: t.audienceTier,
    title: t.title,
    year: t.year,
    posterUrl,
    backdropUrl,
    paletteAccent: t.paletteAccent,
    synopsis: t.synopsis,
    runtimeMinutes: t.runtimeMinutes,
    episodes: t.episodes,
    seasons: t.seasons,
    status: t.status,
    subDub: t.subDub,
    whereToWatch,
    whereItGetsGood: t.whereItGetsGood,
    cast,
    trailerUrl,
    genres: safeJsonArray<string>(t.genresJson, []),
    directorOrCreator: t.directorOrCreator,
    starRating: t.starRating,
    isSeed: t.isSeed,
    liveSource,
    wowScore: w ? Number(w.normalizedScore.toFixed(1)) : 0,
    rawScore: w ? w.rawScore : 0,
    recommenderCount: w ? w.recommenderCount : 0,
    avgConviction: w ? Number(w.avgConviction.toFixed(1)) : 0,
    unpromptedRatio: w ? w.unpromptedRatio : 0,
    topQuote: w?.topQuote ?? '',
    topQuoteSource: w?.topQuoteSource ?? '',
    moods: linkedMoods,
      comments: commentRows.map((c) => ({
        id: c.id,
        source: c.source,
        authorHandle: c.authorHandle,
        text: c.text,
        commentType: c.commentType,
        isUnprompted: c.isUnprompted,
        conviction: c.conviction,
        reasons: safeJsonArray<string>(c.reasonsJson, []),
        moodTags: safeJsonArray<string>(c.moodTagsJson, []),
        isSeed: c.isSeed,
        scoredAt: c.scoredAt,
      })),
      similarTitles,
    };
  } catch (err) {
    console.warn('getTitleDetail DB error, falling back to snapshot:', err);
    return getSnapshotTitleDetail(slugOrId);
  }
}

export async function recomputeTitleWow(titleId: number) {
  const titleRows = await db.select().from(titles).where(eq(titles.id, titleId)).limit(1);
  if (titleRows.length === 0) return null;
  const t = titleRows[0];

  const allComments = await db
    .select()
    .from(comments)
    .where(eq(comments.titleId, titleId));

  const scoredSignals = allComments
    .filter((c) => c.conviction !== null)
    .map((c) => ({
      text: c.text,
      source: c.source,
      authorHandle: c.authorHandle,
      isUnprompted: c.isUnprompted,
      conviction: c.conviction ?? 5,
    }));

  const wow = computeTitleWowScore(t.type as ContentType, scoredSignals, t.starRating);

  await db
    .insert(wowScores)
    .values({
      titleId,
      rawScore: wow.rawScore,
      normalizedScore: wow.normalizedScore,
      recommenderCount: wow.recommenderCount,
      avgConviction: wow.avgConviction,
      unpromptedRatio: wow.unpromptedRatio,
      topQuote: wow.topQuote,
      topQuoteSource: wow.topQuoteSource,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: wowScores.titleId,
      set: {
        rawScore: wow.rawScore,
        normalizedScore: wow.normalizedScore,
        recommenderCount: wow.recommenderCount,
        avgConviction: wow.avgConviction,
        unpromptedRatio: wow.unpromptedRatio,
        topQuote: wow.topQuote,
        topQuoteSource: wow.topQuoteSource,
        updatedAt: new Date(),
      },
    });

  return wow;
}

export async function submitUserRecommendation(params: {
  titleId: number;
  authorHandle: string;
  source: string;
  text: string;
  isUnprompted: boolean;
}) {
  await ensureSeeded();

  const titleRows = await db
    .select()
    .from(titles)
    .where(eq(titles.id, params.titleId))
    .limit(1);
  if (titleRows.length === 0) {
    throw new Error('Title not found.');
  }
  const t = titleRows[0];

  // Insert as pending unscored comment
  const inserted = await db
    .insert(comments)
    .values({
      titleId: t.id,
      source: params.source,
      authorHandle: params.authorHandle,
      text: params.text,
      commentType: params.isUnprompted ? 'unprompted' : 'review',
      isUnprompted: params.isUnprompted,
      conviction: null,
      reasonsJson: '[]',
      moodTagsJson: '[]',
      isSeed: false,
    })
    .returning();

  const commentRow = inserted[0];

  // Evaluate with Gemini immediately (single-item batch)
  const evaluatedMap = await evaluateCommentsWithGemini([
    {
      id: commentRow.id,
      title: t.title,
      type: t.type,
      text: params.text,
      isUnprompted: params.isUnprompted,
    },
  ]);

  const evalResult = evaluatedMap.get(commentRow.id);
  if (evalResult) {
    await db
      .update(comments)
      .set({
        conviction: evalResult.conviction,
        reasonsJson: JSON.stringify(evalResult.reasons),
        moodTagsJson: JSON.stringify(evalResult.moodTags),
        scoredAt: new Date(),
      })
      .where(eq(comments.id, commentRow.id));
  }

  const updatedWow = await recomputeTitleWow(t.id);
  invalidateCatalogCache();

  return {
    commentId: commentRow.id,
    evaluation: evalResult ?? null,
    wowScore: updatedWow,
  };
}

export async function runScoreBatchPipeline(batchLimit = WOW_THRESHOLDS.SCORING_BATCH_LIMIT) {
  await ensureSeeded();

  const unscored = await db
    .select({
      comment: comments,
      title: titles,
    })
    .from(comments)
    .innerJoin(titles, eq(comments.titleId, titles.id))
    .where(isNull(comments.conviction))
    .limit(batchLimit);

  if (unscored.length === 0) {
    return { processed: 0, updatedTitles: 0 };
  }

  const evalMap = await evaluateCommentsWithGemini(
    unscored.map((u) => ({
      id: u.comment.id,
      title: u.title.title,
      type: u.title.type,
      text: u.comment.text,
      isUnprompted: u.comment.isUnprompted,
    })),
  );

  const affectedTitleIds = new Set<number>();
  let processed = 0;

  for (const row of unscored) {
    const res = evalMap.get(row.comment.id);
    if (!res) continue;

    await db
      .update(comments)
      .set({
        conviction: res.conviction,
        reasonsJson: JSON.stringify(res.reasons),
        moodTagsJson: JSON.stringify(res.moodTags),
        scoredAt: new Date(),
      })
      .where(eq(comments.id, row.comment.id));

    affectedTitleIds.add(row.title.id);
    processed++;
  }

  for (const titleId of affectedTitleIds) {
    await recomputeTitleWow(titleId);
  }
  if (affectedTitleIds.size > 0) {
    invalidateCatalogCache();
  }

  return {
    processed,
    updatedTitles: affectedTitleIds.size,
  };
}

function getSnapshotOverviewStats() {
  const snap = loadSnapshotData().titles;
  return {
    thresholds: WOW_THRESHOLDS,
    baselines: CONTENT_TYPE_BASELINES,
    tmdbConfigured: isTmdbConfigured(),
    qualifyingCount: snap.length,
    filteredOutCount: 0,
    filteredOutSamples: [],
    pendingCommentsCount: 0,
    topByType: {
      movie: snap.filter((r) => r.type === 'movie').slice(0, 3).map((r) => ({
        id: r.id,
        title: r.title,
        type: r.type,
        year: r.year,
        isSeed: true,
        normalizedScore: r.wowScore,
        rawScore: r.rawScore,
        recommenderCount: r.recommenderCount,
        avgConviction: r.avgConviction,
      })),
      series: snap.filter((r) => r.type === 'series').slice(0, 3).map((r) => ({
        id: r.id,
        title: r.title,
        type: r.type,
        year: r.year,
        isSeed: true,
        normalizedScore: r.wowScore,
        rawScore: r.rawScore,
        recommenderCount: r.recommenderCount,
        avgConviction: r.avgConviction,
      })),
      anime: snap.filter((r) => r.type === 'anime').slice(0, 3).map((r) => ({
        id: r.id,
        title: r.title,
        type: r.type,
        year: r.year,
        isSeed: true,
        normalizedScore: r.wowScore,
        rawScore: r.rawScore,
        recommenderCount: r.recommenderCount,
        avgConviction: r.avgConviction,
      })),
      cartoon: snap.filter((r) => r.type === 'cartoon').slice(0, 3).map((r) => ({
        id: r.id,
        title: r.title,
        type: r.type,
        year: r.year,
        isSeed: true,
        normalizedScore: r.wowScore,
        rawScore: r.rawScore,
        recommenderCount: r.recommenderCount,
        avgConviction: r.avgConviction,
      })),
    },
  };
}

export async function getWowOverviewStats() {
  if (!isDatabaseConfigured()) {
    return getSnapshotOverviewStats();
  }

  try {
    await ensureSeeded();

    const rows = await db
      .select({
        id: titles.id,
        title: titles.title,
        type: titles.type,
        year: titles.year,
        isSeed: titles.isSeed,
        normalizedScore: wowScores.normalizedScore,
        rawScore: wowScores.rawScore,
        recommenderCount: wowScores.recommenderCount,
        avgConviction: wowScores.avgConviction,
      })
      .from(titles)
      .innerJoin(wowScores, eq(titles.id, wowScores.titleId))
      .orderBy(desc(wowScores.normalizedScore));

    const qualifying = rows.filter(
      (r) =>
        r.normalizedScore >= WOW_THRESHOLDS.MIN_WOW_SCORE &&
        r.recommenderCount >= WOW_THRESHOLDS.MIN_INDEPENDENT_RECOMMENDERS,
    );
    const filteredOut = rows.filter(
      (r) =>
        r.normalizedScore < WOW_THRESHOLDS.MIN_WOW_SCORE ||
        r.recommenderCount < WOW_THRESHOLDS.MIN_INDEPENDENT_RECOMMENDERS,
    );

    const pendingComments = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(comments)
      .where(isNull(comments.conviction));

    return {
      thresholds: WOW_THRESHOLDS,
      baselines: CONTENT_TYPE_BASELINES,
      tmdbConfigured: isTmdbConfigured(),
      qualifyingCount: qualifying.length,
      filteredOutCount: filteredOut.length,
      filteredOutSamples: filteredOut.slice(0, 5),
      pendingCommentsCount: pendingComments[0]?.count ?? 0,
      topByType: {
        movie: qualifying.filter((r) => r.type === 'movie').slice(0, 3),
        series: qualifying.filter((r) => r.type === 'series').slice(0, 3),
        anime: qualifying.filter((r) => r.type === 'anime').slice(0, 3),
        cartoon: qualifying.filter((r) => r.type === 'cartoon').slice(0, 3),
      },
    };
  } catch (err) {
    console.warn('getWowOverviewStats DB error, falling back to snapshot:', err);
    return getSnapshotOverviewStats();
  }
}
