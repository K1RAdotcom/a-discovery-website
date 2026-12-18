import { eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { externalCache } from '../../db/schema.ts';

export interface AniListEnrichment {
  anilistId: number;
  posterUrl: string | null;
  backdropUrl: string | null;
  episodes: number | null;
  status: 'ongoing' | 'finished' | 'released';
  trailerUrl: string | null;
  synopsis: string | null;
  cast: Array<{ name: string; role: string }>;
  similar: Array<{ title: string; year: number | null; anilistId: number }>;
}

const ANILIST_QUERY = `
query ($id: Int, $search: String) {
  Media(id: $id, search: $search, type: ANIME) {
    id
    title {
      english
      romaji
    }
    description(asHtml: false)
    episodes
    status
    seasonYear
    coverImage {
      extraLarge
      large
    }
    bannerImage
    trailer {
      id
      site
    }
    characters(sort: ROLE, perPage: 6) {
      edges {
        role
        node {
          name {
            full
          }
        }
      }
    }
    recommendations(sort: RATING_DESC, perPage: 4) {
      nodes {
        mediaRecommendation {
          id
          seasonYear
          title {
            english
            romaji
          }
        }
      }
    }
  }
}
`;

export async function fetchAniListEnrichment(
  anilistId?: number | null,
  searchTitle?: string,
): Promise<AniListEnrichment | null> {
  if (!anilistId && !searchTitle) return null;

  const cacheKey = anilistId
    ? `anilist:id:${anilistId}`
    : `anilist:search:${searchTitle?.toLowerCase().trim()}`;

  try {
    if (isDatabaseConfigured()) {
      try {
        const cached = await db
          .select()
          .from(externalCache)
          .where(eq(externalCache.cacheKey, cacheKey))
          .limit(1);

        if (cached.length > 0 && cached[0].expiresAt > new Date()) {
          return JSON.parse(cached[0].payloadJson) as AniListEnrichment;
        }
      } catch {
        // Proceed without DB cache
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const response = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query: ANILIST_QUERY,
        variables: anilistId ? { id: anilistId } : { search: searchTitle },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) return null;
    const json = (await response.json()) as {
      data?: {
        Media?: {
          id: number;
          description?: string;
          episodes?: number;
          status?: string;
          coverImage?: { extraLarge?: string; large?: string };
          bannerImage?: string;
          trailer?: { id?: string; site?: string };
          characters?: {
            edges?: Array<{ role?: string; node?: { name?: { full?: string } } }>;
          };
          recommendations?: {
            nodes?: Array<{
              mediaRecommendation?: {
                id: number;
                seasonYear?: number;
                title?: { english?: string; romaji?: string };
              };
            }>;
          };
        };
      };
    };

    const media = json.data?.Media;
    if (!media) return null;

    const statusMap: Record<string, 'ongoing' | 'finished' | 'released'> = {
      RELEASING: 'ongoing',
      FINISHED: 'finished',
    };

    const enrichment: AniListEnrichment = {
      anilistId: media.id,
      posterUrl: media.coverImage?.extraLarge ?? media.coverImage?.large ?? null,
      backdropUrl: media.bannerImage ?? null,
      episodes: media.episodes ?? null,
      status: statusMap[media.status ?? ''] ?? 'finished',
      trailerUrl:
        media.trailer?.site === 'youtube' && media.trailer.id
          ? `https://www.youtube.com/embed/${media.trailer.id}`
          : null,
      synopsis: media.description
        ? media.description.replace(/<[^>]+>/g, '').trim()
        : null,
      cast: (media.characters?.edges ?? [])
        .filter((e) => e.node?.name?.full)
        .slice(0, 5)
        .map((e) => ({
          name: e.node!.name!.full!,
          role: e.role === 'MAIN' ? 'Lead' : 'Supporting',
        })),
      similar: (media.recommendations?.nodes ?? [])
        .filter((n) => n.mediaRecommendation)
        .slice(0, 4)
        .map((n) => ({
          anilistId: n.mediaRecommendation!.id,
          title:
            n.mediaRecommendation!.title?.english ??
            n.mediaRecommendation!.title?.romaji ??
            'Unknown',
          year: n.mediaRecommendation!.seasonYear ?? null,
        })),
    };

    if (isDatabaseConfigured()) {
      try {
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await db
          .insert(externalCache)
          .values({
            cacheKey,
            provider: 'anilist',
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
    console.warn('AniList enrichment skipped or unavailable:', error);
    return null;
  }
}
