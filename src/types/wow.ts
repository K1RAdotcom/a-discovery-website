export type ContentType = 'movie' | 'series' | 'anime' | 'cartoon';

export interface MoodSummary {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  applicableTypes: string[];
  qualifyingCount: number;
  previewPosterUrl: string | null;
  previewTitle: string | null;
}

export interface DiscoveryCard {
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

export interface TitleCommentDTO {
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
  scoredAt: string | null;
}

export interface TitleDetailDTO {
  id: number;
  slug: string;
  tmdbId: number | null;
  anilistId: number | null;
  type: ContentType;
  audienceTier: string;
  title: string;
  year: number;
  posterUrl: string | null;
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
  isSeed: boolean;
  liveSource: 'curated_db' | 'anilist_cached' | 'tmdb_cached';
  wowScore: number;
  rawScore: number;
  recommenderCount: number;
  avgConviction: number;
  unpromptedRatio: number;
  topQuote: string;
  topQuoteSource: string;
  moods: Array<{
    slug: string;
    name: string;
    strength: number;
    whyPeopleLoveIt: string;
  }>;
  comments: TitleCommentDTO[];
  similarTitles: DiscoveryCard[];
}

export interface WatchlistEntry {
  slug: string;
  title: string;
  year: number;
  type: ContentType;
  wowScore: number;
  posterUrl: string | null;
  paletteAccent: string;
  directorOrCreator: string | null;
  whyPeopleLoveIt: string;
  addedAt: number;
}
