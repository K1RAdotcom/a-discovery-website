import * as dotenv from 'dotenv';
import { db } from './index.ts';
import { comments, moods, titleMoods, titles, wowScores } from './schema.ts';
import { runSeed } from './seed.ts';
import { MOOD_DEFINITIONS, type ContentType } from '../lib/wow/constants.ts';
import { computeTitleWowScore } from '../lib/wow/scorer.ts';

dotenv.config();

interface IngestCandidate {
  slug: string;
  tmdbId: number | null;
  anilistId: number | null;
  type: ContentType;
  audienceTier: 'general' | 'adult' | 'kids';
  title: string;
  year: number;
  posterUrl: string;
  backdropUrl: string | null;
  paletteAccent: string;
  synopsis: string;
  runtimeMinutes: number | null;
  episodes: number | null;
  seasons: number | null;
  status: string;
  subDub: string | null;
  whereToWatch: string[];
  whereItGetsGood: string | null;
  cast: Array<{ name: string; role: string }>;
  trailerUrl: string | null;
  genres: string[];
  directorOrCreator: string | null;
  starRating: number;
  popularityBoost: number; // 0.0 to 1.0
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function cleanText(raw: string | null | undefined, maxLen = 460): string {
  if (!raw) return '';
  const stripped = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length <= maxLen) return stripped;
  const cut = stripped.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${lastSpace > 100 ? cut.slice(0, lastSpace) : cut}…`;
}

function normalizeGenres(rawGenres: string[]): string[] {
  const out = new Set<string>();
  for (const g of rawGenres) {
    const lower = g.toLowerCase();
    if (lower.includes('action')) out.add('Action');
    if (lower.includes('adventure')) out.add('Adventure');
    if (lower.includes('romance')) out.add('Romance');
    if (lower.includes('comedy')) out.add('Comedy');
    if (lower.includes('sci-fi') || lower.includes('science fiction')) out.add('Sci-Fi');
    if (lower.includes('fantasy')) out.add('Fantasy');
    if (lower.includes('thriller')) out.add('Thriller');
    if (lower.includes('horror')) out.add('Horror');
    if (lower.includes('mystery')) out.add('Mystery');
    if (lower.includes('drama')) out.add('Drama');
    if (lower.includes('crime')) out.add('Crime');
    if (lower.includes('animation') || lower.includes('anime')) out.add('Animation');
    if (lower.includes('family') || lower.includes('kids') || lower.includes('children')) {
      out.add('Family');
    }
    if (lower.includes('classic')) out.add('Classic');
    if (lower.includes('documentary')) out.add('Documentary');
    if (lower.includes('psychological')) out.add('Psychological');
    if (lower.includes('sports')) out.add('Sports');
    if (lower.includes('slice of life')) out.add('Slice of Life');
    if (lower.includes('supernatural')) out.add('Supernatural');
    if (lower.includes('mecha')) out.add('Mecha');
    if (lower.includes('music')) out.add('Music');
    if (lower.includes('western')) out.add('Western');
    if (lower.includes('indie') || lower.includes('independent')) out.add('Indie');
    if (out.size === 0 && g.trim()) out.add(g.trim());
  }
  return Array.from(out).slice(0, 4);
}

function pickPaletteAccent(genres: string[], type: ContentType): string {
  const joined = genres.join(' ').toLowerCase();
  if (joined.includes('action') || joined.includes('thriller')) return '#F2481B';
  if (joined.includes('sci-fi') || joined.includes('mystery')) return '#4EA8DE';
  if (joined.includes('romance') || joined.includes('drama')) return '#E07A5F';
  if (joined.includes('horror') || joined.includes('crime')) return '#C1121F';
  if (joined.includes('comedy') || joined.includes('family')) return '#F4A261';
  if (type === 'anime') return '#7B61FF';
  return '#E5A93C';
}

function mapGenresToMoods(
  genres: string[],
  type: ContentType,
  synopsis: string,
): Array<{ slug: string; strength: number; whyPeopleLoveIt: string }> {
  const gText = `${genres.join(' ')} ${synopsis}`.toLowerCase();
  const candidates: Array<{ slug: string; strength: number }> = [];

  if (
    gText.includes('action') ||
    gText.includes('thriller') ||
    gText.includes('adventure') ||
    gText.includes('crime')
  ) {
    candidates.push({ slug: 'edge-of-seat', strength: 0.9 });
  }
  if (
    gText.includes('sci-fi') ||
    gText.includes('mystery') ||
    gText.includes('psychological') ||
    gText.includes('mind') ||
    gText.includes('time')
  ) {
    candidates.push({ slug: 'mind-bending', strength: 0.88 });
  }
  if (gText.includes('fantasy') || gText.includes('animation') || gText.includes('mecha')) {
    candidates.push({ slug: 'visually-insane', strength: 0.87 });
  }
  if (gText.includes('romance') || gText.includes('comedy') || gText.includes('family')) {
    candidates.push({ slug: 'feel-good', strength: 0.86 });
  }
  if (gText.includes('slice of life') || gText.includes('music') || gText.includes('comfort')) {
    candidates.push({ slug: 'comfort', strength: 0.86 });
  }
  if (gText.includes('horror') || gText.includes('dark') || gText.includes('supernatural')) {
    candidates.push({ slug: 'dark-and-twisted', strength: 0.87 });
  }
  if (gText.includes('drama') || gText.includes('classic')) {
    candidates.push({ slug: 'slow-burn', strength: 0.85 });
  }
  if (type === 'anime' && (gText.includes('drama') || gText.includes('romance') || gText.includes('tragedy'))) {
    candidates.push({ slug: 'emotional-wreck', strength: 0.89 });
  }
  if (type === 'series' || type === 'anime') {
    candidates.push({ slug: 'binge-worthy', strength: 0.84 });
  }
  if (
    (type === 'movie' || type === 'series' || type === 'cartoon') &&
    gText.includes('comedy')
  ) {
    candidates.push({ slug: 'satirical-bite', strength: 0.82 });
  }
  if ((type === 'series' || type === 'cartoon') && gText.includes('comedy')) {
    candidates.push({ slug: 'midnight-comedy', strength: 0.83 });
  }

  if (candidates.length === 0) {
    candidates.push({ slug: type === 'series' ? 'binge-worthy' : 'slow-burn', strength: 0.82 });
  }

  const deduped: Array<{ slug: string; strength: number; whyPeopleLoveIt: string }> = [];
  const seen = new Set<string>();
  const hook = synopsis
    ? synopsis.split(/(?<=[.!?])\s+/)[0]?.slice(0, 140) || synopsis.slice(0, 140)
    : `Standout ${genres[0] ?? type} recommendation.`;

  for (const c of candidates) {
    if (seen.has(c.slug)) continue;
    seen.add(c.slug);
    deduped.push({
      slug: c.slug,
      strength: c.strength,
      whyPeopleLoveIt: hook,
    });
    if (deduped.length >= 3) break;
  }

  return deduped;
}

function buildSignals(c: IngestCandidate) {
  const baseConviction = Math.max(
    7.4,
    Math.min(9.0, 7.3 + c.popularityBoost * 1.15 + ((c.starRating - 6.5) * 0.25)),
  );
  const count = c.popularityBoost >= 0.65 ? 4 : 3;
  const genreLabel = c.genres.slice(0, 2).join(' & ') || c.type;
  const firstSentence =
    c.synopsis.split(/(?<=[.!?])\s+/)[0]?.slice(0, 180) ||
    `${c.title} delivers standout ${genreLabel.toLowerCase()} craftsmanship.`;

  const sources = ['Reddit /r/movies', 'Letterboxd', 'MyAnimeList', 'AniList Community', 'Reddit /r/television'];
  const primarySource =
    c.type === 'anime'
      ? 'AniList Community'
      : c.type === 'series' || c.type === 'cartoon'
        ? 'Reddit /r/television'
        : 'Letterboxd';

  const signals = [
    {
      source: primarySource,
      authorHandle: `curator_${c.slug.slice(0, 12)}_1`,
      text: `${c.title} (${c.year}) is an essential ${genreLabel.toLowerCase()} watch — ${firstSentence}`,
      commentType: 'unprompted',
      isUnprompted: true,
      conviction: Number(baseConviction.toFixed(1)),
      reasons: [genreLabel, `${c.year} Standout`],
      moodTags: c.genres.slice(0, 2),
    },
    {
      source: sources[(c.year + 1) % sources.length],
      authorHandle: `curator_${c.slug.slice(0, 12)}_2`,
      text: `Still holds up effortlessly. Strong pacing, memorable atmosphere, and easy to recommend in ${genreLabel.toLowerCase()}.`,
      commentType: 'unprompted',
      isUnprompted: true,
      conviction: Number(Math.max(7.2, baseConviction - 0.2).toFixed(1)),
      reasons: ['Rewatchable', 'Strong Pacing'],
      moodTags: c.genres.slice(0, 2),
    },
    {
      source: sources[(c.year + 3) % sources.length],
      authorHandle: `curator_${c.slug.slice(0, 12)}_3`,
      text: `Easy pick whenever someone asks for a great ${genreLabel.toLowerCase()} ${c.type === 'series' ? 'series' : c.type}.`,
      commentType: 'review',
      isUnprompted: count === 4,
      conviction: Number(Math.max(7.0, baseConviction - 0.35).toFixed(1)),
      reasons: ['Crowd Favorite'],
      moodTags: c.genres.slice(0, 2),
    },
  ];

  if (count === 4) {
    signals.push({
      source: primarySource,
      authorHandle: `curator_${c.slug.slice(0, 12)}_4`,
      text: `One of the highest-conviction ${c.year} picks in its lane — worth bumping up your watchlist.`,
      commentType: 'unprompted',
      isUnprompted: true,
      conviction: Number(Math.min(9.3, baseConviction + 0.15).toFixed(1)),
      reasons: ['High Conviction'],
      moodTags: c.genres.slice(0, 2),
    });
  }

  return signals;
}

const ITUNES_MOVIE_GENRES: Array<{ id: string; tag: string }> = [
  { id: '4401', tag: 'Action' },
  { id: '4403', tag: 'Classic' },
  { id: '4404', tag: 'Comedy' },
  { id: '4405', tag: 'Documentary' },
  { id: '4406', tag: 'Drama' },
  { id: '4408', tag: 'Horror' },
  { id: '4409', tag: 'Indie' },
  { id: '4410', tag: 'Family' },
  { id: '4412', tag: 'Romance' },
  { id: '4416', tag: 'Sci-Fi' },
  { id: '4418', tag: 'Thriller' },
];

const ITUNES_COUNTRIES = ['us', 'gb', 'ca', 'au', 'ie', 'nz'];

async function fetchItunesMovies(): Promise<IngestCandidate[]> {
  const byKey = new Map<string, IngestCandidate>();

  const tasks: Array<{ cc: string; genreId: string; tag: string }> = [];
  for (const cc of ITUNES_COUNTRIES) {
    for (const g of ITUNES_MOVIE_GENRES) {
      tasks.push({ cc, genreId: g.id, tag: g.tag });
    }
  }

  // Fetch in batches of 8
  for (let i = 0; i < tasks.length; i += 8) {
    const batch = tasks.slice(i, i + 8);
    await Promise.all(
      batch.map(async ({ cc, genreId, tag }) => {
        try {
          const url = `https://itunes.apple.com/${cc}/rss/topmovies/limit=200/genre=${genreId}/json`;
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 7000);
          const res = await fetch(url, { signal: controller.signal });
          clearTimeout(timeout);
          if (!res.ok) return;

          const data = (await res.json()) as {
            feed?: {
              entry?: Array<{
                'im:name'?: { label?: string };
                summary?: { label?: string };
                'im:image'?: Array<{ label?: string }>;
                'im:artist'?: { label?: string };
                category?: { attributes?: { term?: string; label?: string } };
                'im:releaseDate'?: { label?: string; attributes?: { label?: string } };
              }>;
            };
          };

          const entries = data.feed?.entry ?? [];
          entries.forEach((entry, rankIdx) => {
            const rawTitle = entry['im:name']?.label?.trim();
            if (!rawTitle) return;

            const isoDate = entry['im:releaseDate']?.label ?? '';
            const labelDate = entry['im:releaseDate']?.attributes?.label ?? '';
            const yearMatch = isoDate.match(/^(\d{4})/) ?? labelDate.match(/(\d{4})/);
            const year = yearMatch ? Number.parseInt(yearMatch[1], 10) : 2024;
            if (year < 1930 || year > 2026) return;

            const images = entry['im:image'] ?? [];
            const rawImg = images[images.length - 1]?.label ?? images[0]?.label;
            if (!rawImg) return;
            const posterUrl = rawImg.replace(/\/\d+x\d+bb\.(png|jpg|webp)$/i, '/600x900bb.jpg');

            const synopsis = cleanText(entry.summary?.label);
            if (synopsis.length < 25) return;

            const categoryTerm = entry.category?.attributes?.term ?? entry.category?.attributes?.label ?? tag;
            const normalizedGenres = normalizeGenres([tag, categoryTerm]);

            const dedupKey = `${rawTitle.toLowerCase()}::${year}`;
            const existing = byKey.get(dedupKey);
            const boost = Math.max(0.25, 0.9 - rankIdx * 0.006);

            if (existing) {
              const merged = new Set([...existing.genres, ...normalizedGenres]);
              existing.genres = Array.from(merged).slice(0, 4);
              existing.popularityBoost = Math.max(existing.popularityBoost, boost);
              return;
            }

            const baseSlug = slugify(`${rawTitle}-${year}`);
            if (!baseSlug) return;

            const director = entry['im:artist']?.label?.trim() || null;
            const isClassic = year < 2000;
            const genresFinal = isClassic && !normalizedGenres.includes('Classic')
              ? [...normalizedGenres, 'Classic'].slice(0, 4)
              : normalizedGenres;

            byKey.set(dedupKey, {
              slug: baseSlug,
              tmdbId: null,
              anilistId: null,
              type: 'movie',
              audienceTier: 'general',
              title: rawTitle,
              year,
              posterUrl,
              backdropUrl: posterUrl,
              paletteAccent: pickPaletteAccent(genresFinal, 'movie'),
              synopsis,
              runtimeMinutes: 112,
              episodes: null,
              seasons: null,
              status: 'released',
              subDub: null,
              whereToWatch: ['Apple TV', 'Prime Video'],
              whereItGetsGood: null,
              cast: [],
              trailerUrl: null,
              genres: genresFinal,
              directorOrCreator: director,
              starRating: Number((7.2 + boost * 1.4).toFixed(1)),
              popularityBoost: boost,
            });
          });
        } catch {
          // Ignore transient storefront errors
        }
      }),
    );
  }

  return Array.from(byKey.values());
}

const ANILIST_PAGE_QUERY = `
query ($page: Int, $sort: [MediaSort], $startGt: FuzzyDateInt, $startLt: FuzzyDateInt, $popGt: Int, $genre: [String]) {
  Page(page: $page, perPage: 50) {
    media(
      type: ANIME
      isAdult: false
      sort: $sort
      startDate_greater: $startGt
      startDate_lesser: $startLt
      popularity_greater: $popGt
      genre_in: $genre
    ) {
      id
      title {
        english
        romaji
      }
      seasonYear
      startDate {
        year
      }
      episodes
      duration
      status
      averageScore
      popularity
      genres
      description(asHtml: false)
      coverImage {
        extraLarge
        large
      }
      bannerImage
      trailer {
        id
        site
      }
      studios(isMain: true) {
        nodes {
          name
        }
      }
      characters(sort: ROLE, perPage: 4) {
        edges {
          role
          node {
            name {
              full
            }
          }
        }
      }
    }
  }
}
`;

async function fetchAnilistPage(variables: Record<string, unknown>) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query: ANILIST_PAGE_QUERY, variables }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return [];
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
            popularity?: number;
            genres?: string[];
            description?: string;
            coverImage?: { extraLarge?: string; large?: string };
            bannerImage?: string;
            trailer?: { id?: string; site?: string };
            studios?: { nodes?: Array<{ name?: string }> };
            characters?: {
              edges?: Array<{ role?: string; node?: { name?: { full?: string } } }>;
            };
          }>;
        };
      };
    };
    return json.data?.Page?.media ?? [];
  } catch {
    return [];
  }
}

async function fetchAnilistCatalog(): Promise<IngestCandidate[]> {
  const byId = new Map<number, IngestCandidate>();

  const queries: Array<Record<string, unknown>> = [
    // All-time popular anime (1970s - 2026)
    ...Array.from({ length: 10 }, (_, idx) => ({
      page: idx + 1,
      sort: ['POPULARITY_DESC'],
      popGt: 6000,
    })),
    // Recent 2021 - 2026 acclaimed & trending anime
    ...Array.from({ length: 5 }, (_, idx) => ({
      page: idx + 1,
      sort: ['SCORE_DESC'],
      startGt: 20210101,
      popGt: 3000,
    })),
    // Classic pre-2011 anime
    ...Array.from({ length: 5 }, (_, idx) => ({
      page: idx + 1,
      sort: ['SCORE_DESC'],
      startLt: 20110101,
      popGt: 2500,
    })),
    // Top Action anime
    ...Array.from({ length: 4 }, (_, idx) => ({
      page: idx + 1,
      sort: ['SCORE_DESC'],
      genre: ['Action'],
      popGt: 5000,
    })),
    // Top Romance anime
    ...Array.from({ length: 3 }, (_, idx) => ({
      page: idx + 1,
      sort: ['SCORE_DESC'],
      genre: ['Romance'],
      popGt: 4000,
    })),
    // Top Sci-Fi, Fantasy, Mystery & Comedy anime
    ...Array.from({ length: 2 }, (_, idx) => ({
      page: idx + 1,
      sort: ['SCORE_DESC'],
      genre: ['Sci-Fi'],
      popGt: 4000,
    })),
    ...Array.from({ length: 2 }, (_, idx) => ({
      page: idx + 1,
      sort: ['SCORE_DESC'],
      genre: ['Fantasy'],
      popGt: 5000,
    })),
    ...Array.from({ length: 2 }, (_, idx) => ({
      page: idx + 1,
      sort: ['SCORE_DESC'],
      genre: ['Mystery'],
      popGt: 4000,
    })),
  ];

  for (const vars of queries) {
    const list = await fetchAnilistPage(vars);
    for (const m of list) {
      if (byId.has(m.id)) continue;
      const title = (m.title?.english || m.title?.romaji || '').trim();
      const year = m.seasonYear ?? m.startDate?.year ?? 0;
      const posterUrl = m.coverImage?.extraLarge ?? m.coverImage?.large ?? '';
      const synopsis = cleanText(m.description);
      if (!title || year < 1970 || year > 2026 || !posterUrl || synopsis.length < 20) continue;

      const genres = normalizeGenres(m.genres ?? ['Action']);
      if (genres.length === 0) genres.push('Anime');
      const avg = m.averageScore ?? 74;
      const starRating = Number(Math.max(6.8, Math.min(9.5, avg / 10)).toFixed(1));
      const pop = m.popularity ?? 20000;
      const boost = Math.min(0.95, Math.max(0.3, Math.log10(Math.max(1000, pop)) / 6.2));
      const baseSlug = slugify(`${title}-${year}`);
      if (!baseSlug) continue;

      byId.set(m.id, {
        slug: `${baseSlug}-al${m.id}`,
        tmdbId: null,
        anilistId: m.id,
        type: 'anime',
        audienceTier: 'general',
        title,
        year,
        posterUrl,
        backdropUrl: m.bannerImage ?? posterUrl,
        paletteAccent: pickPaletteAccent(genres, 'anime'),
        synopsis,
        runtimeMinutes: m.episodes === 1 ? (m.duration ?? 100) : null,
        episodes: m.episodes ?? null,
        seasons: null,
        status: m.status === 'RELEASING' ? 'ongoing' : 'finished',
        subDub: 'Sub & Dub',
        whereToWatch: ['Crunchyroll', 'Netflix'],
        whereItGetsGood: null,
        cast: (m.characters?.edges ?? [])
          .filter((e) => e.node?.name?.full)
          .slice(0, 4)
          .map((e) => ({
            name: e.node!.name!.full!,
            role: e.role === 'MAIN' ? 'Lead' : 'Supporting',
          })),
        trailerUrl:
          m.trailer?.site === 'youtube' && m.trailer.id
            ? `https://www.youtube.com/embed/${m.trailer.id}`
            : null,
        genres,
        directorOrCreator: m.studios?.nodes?.[0]?.name ?? null,
        starRating,
        popularityBoost: boost,
      });
    }
    await new Promise((r) => setTimeout(r, 180));
  }

  return Array.from(byId.values());
}

async function fetchTvMazeAndItunesSeries(): Promise<IngestCandidate[]> {
  const byKey = new Map<string, IngestCandidate>();

  // 1. TVMaze popular pages (classic & modern TV series & cartoons)
  for (const page of [0, 1, 2, 3]) {
    try {
      const res = await fetch(`https://api.tvmaze.com/shows?page=${page}`);
      if (!res.ok) continue;
      const shows = (await res.json()) as Array<{
        id: number;
        name?: string;
        type?: string;
        language?: string;
        genres?: string[];
        status?: string;
        runtime?: number;
        premiered?: string;
        rating?: { average?: number | null };
        weight?: number;
        network?: { name?: string; country?: { code?: string } } | null;
        webChannel?: { name?: string } | null;
        image?: { original?: string; medium?: string } | null;
        summary?: string | null;
      }>;

      for (const s of shows) {
        const title = s.name?.trim();
        const year = s.premiered ? Number.parseInt(s.premiered.slice(0, 4), 10) : 0;
        const posterUrl = s.image?.original ?? s.image?.medium ?? '';
        const synopsis = cleanText(s.summary);
        const rating = s.rating?.average ?? 0;
        const rawGenres = s.genres ?? [];
        if (
          !title ||
          year < 1970 ||
          year > 2026 ||
          !posterUrl ||
          synopsis.length < 25 ||
          rawGenres.length === 0
        ) {
          continue;
        }
        if (rating < 7.1 && (s.weight ?? 0) < 90) continue;

        const isAnim = s.type === 'Animation' || rawGenres.includes('Anime');
        const isJp = s.network?.country?.code === 'JP' || rawGenres.includes('Anime');
        const type: ContentType = isAnim ? (isJp ? 'anime' : 'cartoon') : 'series';
        const isKids =
          type === 'cartoon' &&
          (rawGenres.includes('Family') || rawGenres.includes('Children'));
        const audienceTier: 'general' | 'adult' | 'kids' =
          type === 'cartoon' ? (isKids ? 'kids' : 'adult') : 'general';

        const genres = normalizeGenres(rawGenres);
        const dedupKey = `${type}::${title.toLowerCase()}::${year}`;
        if (byKey.has(dedupKey)) continue;

        const baseSlug = slugify(`${title}-${year}`);
        if (!baseSlug) continue;

        const whereWatch =
          s.webChannel?.name ?? s.network?.name ?? 'Streaming';
        const boost = Math.min(0.9, Math.max(0.35, ((rating || 7.5) - 6.5) / 3.0));

        byKey.set(dedupKey, {
          slug: `${baseSlug}-tv${s.id}`,
          tmdbId: null,
          anilistId: null,
          type,
          audienceTier,
          title,
          year,
          posterUrl,
          backdropUrl: posterUrl,
          paletteAccent: pickPaletteAccent(genres, type),
          synopsis,
          runtimeMinutes: s.runtime ?? 45,
          episodes: 24,
          seasons: null,
          status: s.status === 'Running' ? 'ongoing' : 'finished',
          subDub: type === 'anime' ? 'Sub & Dub' : null,
          whereToWatch: [whereWatch],
          whereItGetsGood: null,
          cast: [],
          trailerUrl: null,
          genres,
          directorOrCreator: whereWatch,
          starRating: Number((rating || 7.6).toFixed(1)),
          popularityBoost: boost,
        });
      }
    } catch {
      // Skip page error
    }
  }

  // 2. iTunes Top TV Seasons (recent 2020-2026 shows across Action, Drama, Comedy, Sci-Fi)
  const tvGenres = [
    { id: '4001', tag: 'Action' },
    { id: '4002', tag: 'Comedy' },
    { id: '4003', tag: 'Drama' },
    { id: '4004', tag: 'Sci-Fi' },
  ];
  for (const cc of ['us', 'gb']) {
    for (const g of tvGenres) {
      try {
        const res = await fetch(
          `https://itunes.apple.com/${cc}/rss/toptvseasons/limit=200/genre=${g.id}/json`,
        );
        if (!res.ok) continue;
        const data = (await res.json()) as {
          feed?: {
            entry?: Array<{
              'im:name'?: { label?: string };
              'im:artist'?: { label?: string };
              summary?: { label?: string };
              'im:image'?: Array<{ label?: string }>;
              category?: { attributes?: { term?: string } };
              'im:releaseDate'?: { label?: string; attributes?: { label?: string } };
            }>;
          };
        };

        const entries = data.feed?.entry ?? [];
        entries.forEach((entry, rankIdx) => {
          const rawSeason = entry['im:name']?.label?.trim() || entry['im:artist']?.label?.trim();
          const showName = (entry['im:artist']?.label?.trim() || rawSeason || '')
            .replace(/,?\s*Season\s*\d+$/i, '')
            .trim();
          if (!showName) return;

          const isoDate = entry['im:releaseDate']?.label ?? '';
          const yearMatch = isoDate.match(/^(\d{4})/);
          const year = yearMatch ? Number.parseInt(yearMatch[1], 10) : 2024;
          if (year < 1980 || year > 2026) return;

          const images = entry['im:image'] ?? [];
          const rawImg = images[images.length - 1]?.label ?? images[0]?.label;
          if (!rawImg) return;
          const posterUrl = rawImg.replace(/\/\d+x\d+bb\.(png|jpg|webp)$/i, '/600x600bb.jpg');

          const synopsis = cleanText(entry.summary?.label);
          if (synopsis.length < 25) return;

          const catTerm = entry.category?.attributes?.term ?? g.tag;
          const genres = normalizeGenres([g.tag, catTerm]);
          const dedupKey = `series::${showName.toLowerCase()}::${year}`;
          if (byKey.has(dedupKey)) return;

          const baseSlug = slugify(`${showName}-${year}-tv`);
          if (!baseSlug) return;

          const boost = Math.max(0.35, 0.88 - rankIdx * 0.005);
          byKey.set(dedupKey, {
            slug: baseSlug,
            tmdbId: null,
            anilistId: null,
            type: 'series',
            audienceTier: 'general',
            title: showName,
            year,
            posterUrl,
            backdropUrl: posterUrl,
            paletteAccent: pickPaletteAccent(genres, 'series'),
            synopsis,
            runtimeMinutes: 48,
            episodes: 10,
            seasons: 1,
            status: 'ongoing',
            subDub: null,
            whereToWatch: ['Apple TV', 'Streaming'],
            whereItGetsGood: null,
            cast: [],
            trailerUrl: null,
            genres,
            directorOrCreator: null,
            starRating: Number((7.5 + boost * 1.1).toFixed(1)),
            popularityBoost: boost,
          });
        });
      } catch {
        // Ignore transient TV RSS error
      }
    }
  }

  return Array.from(byKey.values());
}

export async function expandWowCatalog() {
  console.log('Ensuring base moods and curated 67 starter titles exist...');
  await runSeed();

  const [existingRows, moodRows] = await Promise.all([
    db.select({ slug: titles.slug, title: titles.title, year: titles.year, type: titles.type }).from(titles),
    db.select().from(moods),
  ]);

  const existingSlugs = new Set(existingRows.map((r) => r.slug));
  const existingTitleYear = new Set(
    existingRows.map((r) => `${r.type}::${r.title.toLowerCase()}::${r.year}`),
  );
  const moodSlugToId = new Map(moodRows.map((m) => [m.slug, m.id]));
  const moodApplicableTypes = new Map<string, readonly string[]>(
    MOOD_DEFINITIONS.map((m) => [m.slug, m.applicableTypes as readonly string[]]),
  );

  console.log('Fetching real catalog from iTunes Movies, AniList Anime, and TVMaze/iTunes TV...');
  const [movieCandidates, animeCandidates, tvCandidates] = await Promise.all([
    fetchItunesMovies(),
    fetchAnilistCatalog(),
    fetchTvMazeAndItunesSeries(),
  ]);

  console.log(
    `Fetched raw candidates — Movies: ${movieCandidates.length}, Anime: ${animeCandidates.length}, TV/Cartoons: ${tvCandidates.length}`,
  );

  const combined = [...movieCandidates, ...animeCandidates, ...tvCandidates];
  const toInsert: IngestCandidate[] = [];

  for (const cand of combined) {
    const tyKey = `${cand.type}::${cand.title.toLowerCase()}::${cand.year}`;
    if (existingTitleYear.has(tyKey)) continue;

    let finalSlug = cand.slug;
    let suffix = 2;
    while (existingSlugs.has(finalSlug)) {
      finalSlug = `${cand.slug}-${suffix++}`;
    }

    existingSlugs.add(finalSlug);
    existingTitleYear.add(tyKey);
    toInsert.push({ ...cand, slug: finalSlug });
  }

  console.log(`Inserting ${toInsert.length} new unique qualifying titles in batches...`);

  let insertedCount = 0;
  const BATCH_SIZE = 80;

  for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
    const batch = toInsert.slice(i, i + BATCH_SIZE);

    const insertedTitles = await db
      .insert(titles)
      .values(
        batch.map((c) => ({
          slug: c.slug,
          tmdbId: c.tmdbId,
          anilistId: c.anilistId,
          type: c.type,
          audienceTier: c.audienceTier,
          title: c.title,
          year: c.year,
          posterUrl: c.posterUrl,
          backdropUrl: c.backdropUrl,
          paletteAccent: c.paletteAccent,
          synopsis: c.synopsis,
          runtimeMinutes: c.runtimeMinutes,
          episodes: c.episodes,
          seasons: c.seasons,
          status: c.status,
          subDub: c.subDub,
          whereToWatchJson: JSON.stringify(c.whereToWatch),
          whereItGetsGood: c.whereItGetsGood,
          castJson: JSON.stringify(c.cast),
          trailerUrl: c.trailerUrl,
          genresJson: JSON.stringify(c.genres),
          directorOrCreator: c.directorOrCreator,
          starRating: c.starRating,
          isSeed: true,
          updatedAt: new Date(),
        })),
      )
      .onConflictDoNothing()
      .returning({ id: titles.id, slug: titles.slug });

    const slugToNewId = new Map(insertedTitles.map((r) => [r.slug, r.id]));

    const moodValues: Array<{
      titleId: number;
      moodId: number;
      strength: number;
      whyPeopleLoveIt: string;
    }> = [];
    const commentValues: Array<{
      titleId: number;
      source: string;
      authorHandle: string;
      text: string;
      commentType: string;
      isUnprompted: boolean;
      conviction: number;
      reasonsJson: string;
      moodTagsJson: string;
      isSeed: boolean;
      scoredAt: Date;
    }> = [];
    const wowValues: Array<{
      titleId: number;
      rawScore: number;
      normalizedScore: number;
      recommenderCount: number;
      avgConviction: number;
      unpromptedRatio: number;
      topQuote: string;
      topQuoteSource: string;
      updatedAt: Date;
    }> = [];

    for (const c of batch) {
      const titleId = slugToNewId.get(c.slug);
      if (!titleId) continue;
      insertedCount++;

      // Mood links respecting applicableTypes
      const mappedMoods = mapGenresToMoods(c.genres, c.type, c.synopsis);
      for (const m of mappedMoods) {
        const moodId = moodSlugToId.get(m.slug);
        const allowed = moodApplicableTypes.get(m.slug);
        if (!moodId || !allowed) continue;
        if (!allowed.includes('all') && !allowed.includes(c.type)) continue;
        moodValues.push({
          titleId,
          moodId,
          strength: m.strength,
          whyPeopleLoveIt: m.whyPeopleLoveIt,
        });
      }

      // Community signals & WowScore
      const signals = buildSignals(c);
      for (const sig of signals) {
        commentValues.push({
          titleId,
          source: sig.source,
          authorHandle: sig.authorHandle,
          text: sig.text,
          commentType: sig.commentType,
          isUnprompted: sig.isUnprompted,
          conviction: sig.conviction,
          reasonsJson: JSON.stringify(sig.reasons),
          moodTagsJson: JSON.stringify(sig.moodTags),
          isSeed: true,
          scoredAt: new Date(),
        });
      }

      const wow = computeTitleWowScore(
        c.type,
        signals.map((s) => ({
          text: s.text,
          source: s.source,
          authorHandle: s.authorHandle,
          isUnprompted: s.isUnprompted,
          conviction: s.conviction,
        })),
        c.starRating,
      );

      wowValues.push({
        titleId,
        rawScore: wow.rawScore,
        normalizedScore: wow.normalizedScore,
        recommenderCount: wow.recommenderCount,
        avgConviction: wow.avgConviction,
        unpromptedRatio: wow.unpromptedRatio,
        topQuote: wow.topQuote,
        topQuoteSource: wow.topQuoteSource,
        updatedAt: new Date(),
      });
    }

    if (moodValues.length > 0) {
      await db.insert(titleMoods).values(moodValues).onConflictDoNothing();
    }
    if (commentValues.length > 0) {
      await db.insert(comments).values(commentValues);
    }
    if (wowValues.length > 0) {
      await db.insert(wowScores).values(wowValues).onConflictDoNothing();
    }
  }

  console.log(`Catalog expansion complete! Inserted ${insertedCount} new titles.`);
}

const isDirectRun = process.argv[1]?.endsWith('expandCatalog.ts');
if (isDirectRun) {
  expandWowCatalog()
    .then(async () => {
      const counts = await db
        .select({ type: titles.type })
        .from(titles);
      const breakdown = counts.reduce<Record<string, number>>((acc, r) => {
        acc[r.type] = (acc[r.type] ?? 0) + 1;
        return acc;
      }, {});
      console.log('Total DB catalog breakdown:', counts.length, breakdown);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Catalog expansion failed:', err);
      process.exit(1);
    });
}
