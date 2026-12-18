import { useEffect, useRef } from 'react';
import { ArrowRight, Bookmark, Check, Play } from 'lucide-react';
import type { DiscoveryCard } from '../types/wow.ts';
import { PosterArtwork } from './PosterArtwork.tsx';

interface ResultsGridProps {
  items: DiscoveryCard[];
  totalCount: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  isDefaultLobby: boolean;
  showFullArchive: boolean;
  searchQuery: string;
  surpriseItems: DiscoveryCard[];
  onToggleFullArchive: (expand: boolean) => void;
  isInWatchlist: (slug: string) => boolean;
  onToggleWatchlist: (item: DiscoveryCard) => void;
  onSelectTitle: (slug: string) => void;
  onLoadMore: () => void;
  onResetFilters: () => void;
}

function formatTypeLabel(item: DiscoveryCard): string {
  if (item.type === 'cartoon') {
    return item.audienceTier === 'kids' ? 'Family Cartoon' : 'Adult Animation';
  }
  const map: Record<string, string> = {
    movie: 'Movie',
    series: 'Series',
    anime: 'Anime',
  };
  return map[item.type] ?? item.type;
}

export function ResultsGrid({
  items,
  totalCount,
  loading,
  loadingMore,
  error,
  isDefaultLobby,
  showFullArchive,
  searchQuery,
  surpriseItems,
  onToggleFullArchive,
  isInWatchlist,
  onToggleWatchlist,
  onSelectTitle,
  onLoadMore,
  onResetFilters,
}: ResultsGridProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const showArchiveSection = showFullArchive || !isDefaultLobby;
  const archiveRest = showArchiveSection ? items.slice(4) : [];
  const hasMore =
    showArchiveSection && items.length < totalCount && !searchQuery.trim();

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loadingMore || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: '240px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, loading, onLoadMore]);

  if (error) {
    return (
      <section className="mx-auto max-w-[1400px] px-4 py-10 text-center sm:px-6 lg:px-8">
        <p className="text-sm font-normal text-[#EFE9DC]">{error}</p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-4 min-h-[40px] rounded-full border border-[#F2481B] px-5 py-2 text-xs font-semibold text-[#F2481B] hover:bg-[#F2481B]/10 cursor-pointer"
        >
          Retry
        </button>
      </section>
    );
  }

  if (!loading && items.length === 0) {
    return (
      <section className="mx-auto max-w-[1400px] px-4 py-12 text-center sm:px-6 lg:px-8">
        <h2 className="text-xl font-bold text-[#EFE9DC]">
          {searchQuery.trim()
            ? `No qualifying matches for “${searchQuery.trim()}”.`
            : 'No titles cleared the threshold for these filters.'}
        </h2>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-4 min-h-[40px] rounded-full border border-[#F2481B] px-5 py-2 text-xs font-semibold text-[#F2481B] hover:bg-[#F2481B] hover:text-[#EFE9DC] transition-colors cursor-pointer"
        >
          Reset Discovery
        </button>
      </section>
    );
  }

  if (surpriseItems.length === 0 && archiveRest.length === 0 && !hasMore) {
    return null;
  }

  const spotlightInterlude =
    archiveRest.find((t) => Boolean(t.whereItGetsGood)) ?? archiveRest[0] ?? null;

  return (
    <main className="mx-auto max-w-[1400px] px-4 pt-6 pb-8 sm:px-6 lg:px-8">
      {/* Random High-Conviction Picks Row (triggered by Surprise Me) */}
      {surpriseItems.length > 0 && (
        <section aria-labelledby="surprise-picks-heading" className="mb-10">
          <div className="mb-4 flex items-baseline justify-between">
            <div>
              <h2
                id="surprise-picks-heading"
                className="text-xl font-bold tracking-tight text-[#EFE9DC] sm:text-2xl"
              >
                Surprise <span className="text-[#F2481B]">Picks</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#7C776F]">
                4 high-conviction titles rolled at random
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {surpriseItems.map((item) => {
              const saved = isInWatchlist(item.slug);
              return (
                <div
                  key={item.id}
                  className="group relative aspect-[4/4.3] overflow-hidden rounded-[20px] border border-white/12 bg-[#151412]"
                >
                  <button
                    type="button"
                    onClick={() => onSelectTitle(item.slug)}
                    className="block h-full w-full text-left cursor-pointer"
                  >
                    {item.posterUrl && (
                      <img
                        src={item.posterUrl}
                        alt={`${item.title} (${item.year})`}
                        loading="eager"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent" />

                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-4">
                      <div className="min-w-0">
                        <span className="mb-1 inline-block rounded-full border border-white/20 bg-white/14 px-2.5 py-0.5 text-[11px] font-medium text-[#EFE9DC] backdrop-blur-md">
                          {formatTypeLabel(item)}
                        </span>
                        <p className="truncate text-base font-bold text-[#EFE9DC] group-hover:text-[#F2481B] transition-colors">
                          {item.title}
                        </p>
                        <p className="font-mono text-[11px] text-[#EFE9DC]/70">
                          {item.year} · Wow {item.wowScore.toFixed(1)}
                        </p>
                      </div>

                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFE9DC] text-[#0D0C0B] transition-colors group-hover:bg-[#F2481B] group-hover:text-[#EFE9DC]">
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      </span>
                    </div>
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
                    className={`absolute top-3 right-3 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition-opacity cursor-pointer ${
                      saved
                        ? 'opacity-100 border-[#F2481B] bg-[#F2481B] text-[#EFE9DC]'
                        : 'opacity-0 group-hover:opacity-100 border-white/20 bg-black/50 text-[#EFE9DC]'
                    }`}
                  >
                    {saved ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Remaining Qualifying Matches (only expanded when See all / active filter/search) */}
      {archiveRest.length > 0 && (
        <>
          {spotlightInterlude && (
            <section
              aria-label="Curator spotlight"
              className="hidden lg:block mb-10 overflow-hidden rounded-[24px] border border-white/12 bg-white/[0.03] backdrop-blur-md"
            >
              <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
                <div className="relative min-h-[210px] overflow-hidden bg-[#0D0C0B] lg:col-span-5">
                  {(spotlightInterlude.backdropUrl || spotlightInterlude.posterUrl) && (
                    <img
                      src={spotlightInterlude.backdropUrl ?? spotlightInterlude.posterUrl!}
                      alt={spotlightInterlude.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-[#141210] hidden lg:block" />
                </div>

                <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
                  <div>
                    <p className="font-mono text-xs tracking-widest text-[#F2481B] uppercase">
                      Standout Highlight · Wow {spotlightInterlude.wowScore.toFixed(1)}
                    </p>
                    <h3 className="mt-2 text-2xl font-bold text-[#EFE9DC] sm:text-3xl">
                      {spotlightInterlude.title}{' '}
                      <span className="font-mono text-base font-normal text-[#7C776F]">
                        ({spotlightInterlude.year})
                      </span>
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-[#EFE9DC]/85">
                      {spotlightInterlude.whyPeopleLoveIt}
                    </p>
                    {spotlightInterlude.whereItGetsGood && (
                      <p className="mt-3 rounded-xl border border-white/10 bg-black/35 px-4 py-3 text-xs leading-relaxed text-[#EFE9DC]/80">
                        <span className="font-mono uppercase text-[#F2481B] mr-2">
                          Where it gets good:
                        </span>
                        {spotlightInterlude.whereItGetsGood}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
                    <span className="text-xs italic text-[#7C776F] line-clamp-1">
                      “{spotlightInterlude.topQuote}”
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectTitle(spotlightInterlude.slug)}
                      className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-[#F2481B] px-4 py-1.5 text-xs font-semibold text-[#F2481B] transition-colors hover:bg-[#F2481B] hover:text-[#EFE9DC] cursor-pointer whitespace-nowrap"
                    >
                      <span>Inspect Title</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          <section aria-labelledby="archive-wall-heading">
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-4 border-b border-white/10 pb-3">
              <div>
                <h2
                  id="archive-wall-heading"
                  className="text-xl font-bold tracking-tight text-[#EFE9DC] sm:text-2xl"
                >
                  {searchQuery.trim()
                    ? 'More Matching Titles'
                    : 'All Qualifying Matches'}
                </h2>
                <p className="mt-0.5 text-xs text-[#7C776F]">
                  Every qualifying match ranked continuously by recommendation intensity
                </p>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-mono text-xs tabular-nums text-[#7C776F]">
                  {items.length} of {searchQuery.trim() ? items.length : totalCount}
                </span>
                {showFullArchive && (
                  <button
                    type="button"
                    onClick={() => onToggleFullArchive(false)}
                    className="text-xs font-semibold text-[#F2481B] hover:underline cursor-pointer"
                  >
                    Collapse
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {archiveRest.map((item) => {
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
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#7C776F]">
                      <span className="truncate">
                        <span className="font-mono tabular-nums">{item.year}</span>
                        {' · '}
                        {formatTypeLabel(item)}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[#F2481B] shrink-0">
                        {item.wowScore.toFixed(1)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectTitle(item.slug)}
                      className="mt-1 text-left text-sm font-semibold leading-snug text-[#EFE9DC] transition-colors group-hover:text-[#F2481B] line-clamp-2 cursor-pointer"
                    >
                      {item.title}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}

      {hasMore && (
        <div
          ref={sentinelRef}
          className="mt-10 flex flex-col items-center justify-center border-t border-white/10 pt-8"
        >
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="min-h-[42px] rounded-full border border-white/16 bg-white/[0.06] px-6 py-2 text-xs font-semibold text-[#EFE9DC] transition-colors hover:border-[#F2481B] hover:text-[#F2481B] disabled:opacity-50 cursor-pointer"
          >
            {loadingMore
              ? 'Loading next 24 titles...'
              : `Load more (${totalCount - items.length} remaining)`}
          </button>
        </div>
      )}
    </main>
  );
}
