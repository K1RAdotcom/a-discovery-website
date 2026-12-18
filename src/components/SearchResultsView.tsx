import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bookmark, Check, Play, Search, X } from 'lucide-react';
import type { ContentType, DiscoveryCard } from '../types/wow.ts';
import { PosterArtwork } from './PosterArtwork.tsx';

interface SearchResultsViewProps {
  query: string;
  cartoonAudience: 'adult' | 'kids';
  onSubmitQuery: (nextQuery: string) => void;
  onBackHome: () => void;
  isInWatchlist: (slug: string) => boolean;
  onToggleWatchlist: (item: DiscoveryCard) => void;
  onSelectTitle: (slug: string) => void;
}

const SUGGESTED_SEARCHES = [
  'action movies',
  'action anime',
  'recent anime',
  '90s action movies',
  'romance movies',
  'action tv shows',
];

const ERA_FILTERS: Array<{ id: 'all' | 'recent' | '2000s' | 'classic'; label: string }> = [
  { id: 'all', label: 'All Eras' },
  { id: 'recent', label: 'Recent (2020+)' },
  { id: '2000s', label: '2000s–2010s' },
  { id: 'classic', label: 'Classics (< 2000)' },
];

const TYPE_FILTERS: Array<{ id: 'all' | ContentType; label: string }> = [
  { id: 'all', label: 'All Formats' },
  { id: 'movie', label: 'Movies' },
  { id: 'series', label: 'TV Shows' },
  { id: 'anime', label: 'Anime' },
  { id: 'cartoon', label: 'Cartoons' },
];

function formatTypeLabel(item: DiscoveryCard): string {
  if (item.type === 'cartoon') {
    return item.audienceTier === 'kids' ? 'Family Cartoon' : 'Adult Animation';
  }
  const map: Record<string, string> = {
    movie: 'Movie',
    series: 'TV Show',
    anime: 'Anime',
  };
  return map[item.type] ?? item.type;
}

export function SearchResultsView({
  query,
  cartoonAudience,
  onSubmitQuery,
  onBackHome,
  isInWatchlist,
  onToggleWatchlist,
  onSelectTitle,
}: SearchResultsViewProps) {
  const [draftQuery, setDraftQuery] = useState(query);
  const [results, setResults] = useState<DiscoveryCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | ContentType>('all');
  const [eraFilter, setEraFilter] = useState<'all' | 'recent' | '2000s' | 'classic'>('all');
  const [visibleCount, setVisibleCount] = useState(30);

  useEffect(() => {
    setDraftQuery(query);
    setTypeFilter('all');
    setEraFilter('all');
    setVisibleCount(30);
  }, [query]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(
      `/api/search?q=${encodeURIComponent(trimmed)}&cartoonAudience=${cartoonAudience}`,
    )
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Could not load search results right now.');
        }
        return (await res.json()) as { results: DiscoveryCard[] };
      })
      .then((data) => {
        if (!cancelled) {
          setResults(data.results);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to reach search index.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [query, cartoonAudience]);

  const filteredResults = useMemo(() => {
    return results.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (eraFilter === 'recent' && item.year < 2020) return false;
      if (eraFilter === '2000s' && (item.year < 2000 || item.year > 2019)) return false;
      if (eraFilter === 'classic' && item.year >= 2000) return false;
      return true;
    });
  }, [results, typeFilter, eraFilter]);

  const displayedResults = useMemo(
    () => filteredResults.slice(0, visibleCount),
    [filteredResults, visibleCount],
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftQuery.trim();
    if (cleaned) {
      onSubmitQuery(cleaned);
    }
  };

  return (
    <main className="mx-auto min-h-[75vh] max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8">
      {/* Top Bar: Back + Live Refined Search Input */}
      <div className="mb-8 flex flex-col gap-4 rounded-[24px] border border-white/12 bg-white/[0.03] p-5 backdrop-blur-xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-[#EFE9DC] transition-colors hover:border-[#F2481B] hover:text-[#F2481B] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </button>

          <form
            onSubmit={handleFormSubmit}
            className="relative flex w-full flex-1 items-center sm:max-w-md"
          >
            <Search
              className="pointer-events-none absolute left-4 h-4 w-4 text-[#EFE9DC]/70"
              aria-hidden="true"
            />
            <input
              type="text"
              value={draftQuery}
              onChange={(e) => setDraftQuery(e.target.value)}
              placeholder="Try: action movie, romance movie, action anime..."
              aria-label="Search archive"
              className="h-11 w-full rounded-full border border-white/16 bg-black/45 pr-20 pl-11 text-sm text-[#EFE9DC] placeholder:text-[#7C776F] focus:border-[#F2481B] focus:outline-none"
            />
            {draftQuery && (
              <button
                type="button"
                aria-label="Clear query"
                onClick={() => setDraftQuery('')}
                className="absolute right-14 inline-flex h-6 w-6 items-center justify-center rounded-full text-[#7C776F] hover:text-[#EFE9DC] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="submit"
              className="absolute right-1.5 rounded-full bg-[#EFE9DC] px-3.5 py-1.5 text-xs font-semibold text-[#0D0C0B] transition-colors hover:bg-[#F2481B] hover:text-[#EFE9DC] cursor-pointer"
            >
              Search
            </button>
          </form>
        </div>

        <div className="flex flex-col justify-between gap-4 border-t border-white/10 pt-5 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#EFE9DC] sm:text-4xl">
              {query.trim() ? (
                <>
                  Results for <span className="text-[#F2481B]">“{query.trim()}”</span>
                </>
              ) : (
                'Search WOW'
              )}
            </h1>
            <p className="mt-1 text-xs text-[#7C776F] sm:text-sm">
              {loading
                ? 'Scanning qualifying archive...'
                : `${filteredResults.length} ${
                    filteredResults.length === 1 ? 'qualifying match' : 'qualifying matches'
                  }, ranked by recommendation conviction`}
            </p>
          </div>

          {/* Format & Era Filter Chips */}
          {results.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar rounded-full border border-white/12 bg-black/40 p-1">
                {TYPE_FILTERS.map((f) => {
                  const active = typeFilter === f.id;
                  const count =
                    f.id === 'all'
                      ? results.length
                      : results.filter((r) => r.type === f.id).length;
                  if (f.id !== 'all' && count === 0) return null;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setTypeFilter(f.id);
                        setVisibleCount(30);
                      }}
                      className={`rounded-full px-3.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white/15 text-[#EFE9DC]'
                          : 'text-[#7C776F] hover:text-[#EFE9DC]'
                      }`}
                    >
                      {f.label} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar rounded-full border border-white/12 bg-black/40 p-1">
                {ERA_FILTERS.map((ef) => {
                  const active = eraFilter === ef.id;
                  return (
                    <button
                      key={ef.id}
                      type="button"
                      onClick={() => {
                        setEraFilter(ef.id);
                        setVisibleCount(30);
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#F2481B] text-[#EFE9DC]'
                          : 'text-[#7C776F] hover:text-[#EFE9DC]'
                      }`}
                    >
                      {ef.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="animate-pulse">
              <div className="aspect-[3/4] rounded-2xl bg-[#151412]" />
              <div className="mt-3 h-4 w-3/4 rounded bg-[#151412]" />
              <div className="mt-2 h-3 w-1/2 rounded bg-[#151412]" />
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="rounded-2xl border border-white/12 bg-white/[0.03] p-12 text-center">
          <p className="text-sm text-[#EFE9DC]">{error}</p>
        </div>
      )}

      {/* Empty State with Quick Try Suggestions */}
      {!loading && !error && filteredResults.length === 0 && (
        <div className="rounded-[24px] border border-white/12 bg-white/[0.03] p-10 text-center">
          <h2 className="text-xl font-bold text-[#EFE9DC]">
            No qualifying titles matched “{query}”.
          </h2>
          <p className="mt-2 text-xs text-[#7C776F]">
            Try searching by genre and format, or click one of these popular queries:
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {SUGGESTED_SEARCHES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSubmitQuery(s)}
                className="rounded-full border border-white/15 bg-white/[0.05] px-4 py-1.5 text-xs font-medium text-[#EFE9DC] transition-colors hover:border-[#F2481B] hover:text-[#F2481B] cursor-pointer"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Full Matching Results Grid */}
      {!loading && !error && displayedResults.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {displayedResults.map((item) => {
            const saved = isInWatchlist(item.slug);
            return (
              <article key={item.id} className="group flex flex-col">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => onSelectTitle(item.slug)}
                    className="block w-full overflow-hidden rounded-2xl border border-white/12 transition-all duration-200 group-hover:-translate-y-1 group-hover:border-[#F2481B] cursor-pointer text-left"
                  >
                    <PosterArtwork
                      title={item.title}
                      year={item.year}
                      posterUrl={item.posterUrl}
                      priority
                    />
                  </button>

                  <button
                    type="button"
                    aria-label={
                      saved
                        ? `Remove ${item.title} from watchlist`
                        : `Save ${item.title} to watchlist`
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatchlist(item);
                    }}
                    className={`absolute top-2.5 right-2.5 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition-opacity cursor-pointer ${
                      saved
                        ? 'opacity-100 border-[#F2481B] bg-[#F2481B] text-[#EFE9DC]'
                        : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 border-white/20 bg-black/60 text-[#EFE9DC] hover:border-[#F2481B]'
                    }`}
                  >
                    {saved ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#EFE9DC] text-[#0D0C0B] opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                    <Play className="h-3.5 w-3.5 fill-current ml-0.5" aria-hidden="true" />
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#7C776F]">
                  <span className="truncate">
                    <span className="font-mono tabular-nums">{item.year}</span>
                    {' · '}
                    {formatTypeLabel(item)}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#F2481B] shrink-0">
                    Wow {item.wowScore.toFixed(1)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectTitle(item.slug)}
                  className="mt-1 text-left text-base font-semibold leading-snug text-[#EFE9DC] transition-colors group-hover:text-[#F2481B] line-clamp-2 cursor-pointer"
                >
                  {item.title}
                </button>

                <p className="mt-1 text-xs leading-snug text-[#7C776F] line-clamp-2">
                  {item.whyPeopleLoveIt}
                </p>
              </article>
            );
          })}
          </div>

          {displayedResults.length < filteredResults.length && (
            <div className="mt-10 flex justify-center border-t border-white/10 pt-8">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 30)}
                className="min-h-[42px] rounded-full border border-white/16 bg-white/[0.06] px-6 py-2 text-xs font-semibold text-[#EFE9DC] transition-colors hover:border-[#F2481B] hover:text-[#F2481B] cursor-pointer"
              >
                Show more results ({filteredResults.length - displayedResults.length} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
