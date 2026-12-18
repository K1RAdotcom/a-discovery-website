import { eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { externalCache } from '../../db/schema.ts';

export interface TmdbEnrichment {
  tmdbId: number;
  posterUrl: string | null;
  backdropUrl: string | null;
  trailerUrl: string | null;
  whereToWatch: string[];
  cast: Array<{ name: string; role: string }>;
  similar: Array<{ tmdbId: number; title: string; year: number | null }>;
}

export function isTmdbConfigured(): boolean {
  const key = process.env.TMDB_API_KEY;
  return Boolean(key && key.trim().length > 8 && key !== 'MY_TMDB_API_KEY');
}

export async function fetchTmdbEnrichment(
  tmdbId: number | null | undefined,
  mediaType: 'movie' | 'tv',
): Promise<TmdbEnrichment | null> {
  if (!tmdbId || !isTmdbConfigured()) return null;

  const cacheKey = `tmdb:${mediaType}:${tmdbId}`;

  try {
    if (isDatabaseConfigured()) {
      try {
        const cached = await db
          .select()
          .from(externalCache)
          .where(eq(externalCache.cacheKey, cacheKey))
          .limit(1);

        if (cached.length > 0 && cached[0].expiresAt > new Date()) {
          return JSON.parse(cached[0].payloadJson) as TmdbEnrichment;
        }
      } catch {
        // Proceed without DB cache
      }
    }

    const apiKey = process.env.TMDB_API_KEY!;
    const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${encodeURIComponent(
      apiKey,
    )}&append_to_response=videos,credits,watch/providers,similar`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) return null;

    const data = (await response.json()) as {
      poster_path?: string;
      backdrop_path?: string;
      videos?: { results?: Array<{ site?: string; type?: string; key?: string }> };
      credits?: { cast?: Array<{ name?: string; character?: string }> };
      'watch/providers'?: {
        results?: {
          US?: { flatrate?: Array<{ provider_name?: string }> };
        };
      };
      similar?: {
        results?: Array<{
          id: number;
          title?: string;
          name?: string;
          release_date?: string;
          first_air_date?: string;
        }>;
      };
    };

    const trailer = (data.videos?.results ?? []).find(
      (v) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'),
    );

    const providers = (data['watch/providers']?.results?.US?.flatrate ?? [])
      .map((p) => p.provider_name)
      .filter((name): name is string => Boolean(name))
      .slice(0, 4);

    const enrichment: TmdbEnrichment = {
      tmdbId,
      posterUrl: data.poster_path ? `https://image.tmdb.org/t/p/w780${data.poster_path}` : null,
      backdropUrl: data.backdrop_path
        ? `https://image.tmdb.org/t/p/w1280${data.backdrop_path}`
        : null,
      trailerUrl: trailer?.key ? `https://www.youtube.com/embed/${trailer.key}` : null,
      whereToWatch: providers,
      cast: (data.credits?.cast ?? [])
        .filter((c) => c.name)
        .slice(0, 6)
        .map((c) => ({
          name: c.name!,
          role: c.character ?? 'Cast',
        })),
      similar: (data.similar?.results ?? []).slice(0, 4).map((s) => {
        const rawDate = s.release_date ?? s.first_air_date ?? '';
        const year = rawDate ? Number.parseInt(rawDate.slice(0, 4), 10) : null;
        return {
          tmdbId: s.id,
          title: s.title ?? s.name ?? 'Untitled',
          year: Number.isNaN(year) ? null : year,
        };
      }),
    };

    if (isDatabaseConfigured()) {
      try {
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await db
          .insert(externalCache)
          .values({
            cacheKey,
            provider: 'tmdb',
            payloadJson: JSON.stringify(enrichment),
            expiresAt,
          })
          .onConflictDoUpdate({
            target: externalCache.cacheKey,
            set: {
              payloadJson: JSON.stringify(enrichment),
              expiresAt,
              updatedAt: new Date(),
            },
          });
      } catch {
        // Proceed without DB cache
      }
    }

    return enrichment;
  } catch (error) {
    console.warn('TMDB enrichment skipped or unavailable:', error);
    return null;
  }
}
