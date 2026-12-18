import { fetchAniListEnrichment } from './anilist.ts';
import { fetchTmdbEnrichment, isTmdbConfigured } from './tmdb.ts';
import type { ContentType } from '../wow/constants.ts';

export interface ResolvedArtwork {
  posterUrl: string | null;
  backdropUrl: string | null;
}

async function fetchTvMazeArtwork(title: string): Promise<ResolvedArtwork> {
  try {
    const clean = title.replace(/\s*\(Season \d+\)/i, '').trim();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(clean)}`,
      { signal: controller.signal },
    );
    clearTimeout(timeout);
    if (!res.ok) return { posterUrl: null, backdropUrl: null };
    const data = (await res.json()) as {
      image?: { original?: string; medium?: string };
    };
    const poster = data.image?.original ?? data.image?.medium ?? null;
    return { posterUrl: poster, backdropUrl: null };
  } catch {
    return { posterUrl: null, backdropUrl: null };
  }
}

async function fetchImdbSuggestionPoster(
  title: string,
  year: number,
  type: ContentType,
): Promise<ResolvedArtwork> {
  try {
    const normalized = title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim()
      .replace(/\s+/g, '_');
    const firstChar = normalized[0] || 'a';
    const url = `https://v3.sg.media-imdb.com/suggestion/${firstChar}/${encodeURIComponent(
      normalized,
    )}.json`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return { posterUrl: null, backdropUrl: null };

    const json = (await res.json()) as {
      d?: Array<{
        l?: string;
        y?: number;
        q?: string;
        qid?: string;
        i?: { imageUrl?: string; width?: number; height?: number };
      }>;
    };

    const candidates = json.d ?? [];
    const wantTv = type === 'series' || type === 'cartoon' || type === 'anime';
    const match =
      candidates.find(
        (c) =>
          c.i?.imageUrl &&
          c.y &&
          Math.abs(c.y - year) <= 1 &&
          (wantTv ? c.qid !== 'videoGame' : c.qid === 'movie' || c.q === 'feature'),
      ) ??
      candidates.find((c) => c.i?.imageUrl && c.y && Math.abs(c.y - year) <= 2) ??
      candidates.find((c) => c.i?.imageUrl);

    if (!match?.i?.imageUrl) return { posterUrl: null, backdropUrl: null };

    // Request crisp 600px wide theatrical poster from Amazon/IMDb CDN
    const sized = match.i.imageUrl.replace(/\._V1_\.jpg$/i, '._V1_UX600_.jpg');
    return { posterUrl: sized, backdropUrl: null };
  } catch {
    return { posterUrl: null, backdropUrl: null };
  }
}

export async function resolveTitleArtwork(params: {
  title: string;
  year: number;
  type: ContentType;
  tmdbId?: number | null;
  anilistId?: number | null;
}): Promise<ResolvedArtwork> {
  const { title, year, type, tmdbId, anilistId } = params;

  // 1. Anime: AniList GraphQL returns both extraLarge cover poster & wide banner backdrop
  if (type === 'anime') {
    const ani = await fetchAniListEnrichment(anilistId, title);
    if (ani?.posterUrl) {
      return {
        posterUrl: ani.posterUrl,
        backdropUrl: ani.backdropUrl ?? ani.posterUrl,
      };
    }
  }

  // 2. TMDB (when TMDB_API_KEY is configured)
  if (tmdbId && isTmdbConfigured()) {
    const tmdb = await fetchTmdbEnrichment(tmdbId, type === 'movie' ? 'movie' : 'tv');
    if (tmdb?.posterUrl) {
      return {
        posterUrl: tmdb.posterUrl,
        backdropUrl: tmdb.backdropUrl ?? tmdb.posterUrl,
      };
    }
  }

  // 3. Series & episodic cartoons: TVMaze official posters
  if (type === 'series' || type === 'cartoon') {
    const tvm = await fetchTvMazeArtwork(title);
    if (tvm.posterUrl) {
      return tvm;
    }
  }

  // 4. Theatrical movies & animated films fallback: IMDb public suggestion index
  return fetchImdbSuggestionPoster(title, year, type);
}
