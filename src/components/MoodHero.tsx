import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { User } from 'firebase/auth';
import type { ContentType, DiscoveryCard, MoodSummary } from '../types/wow.ts';

interface MoodHeroProps {
  spotlightItems: DiscoveryCard[];
  youMightLikeItems: DiscoveryCard[];
  trendingMovies: DiscoveryCard[];
  trendingSeries: DiscoveryCard[];
  trendingAnime: DiscoveryCard[];
  selectedType: 'all' | ContentType;
  selectedMoodObj?: MoodSummary;
  searchQuery: string;
  watchlistCount: number;
  user: User | null;
  showFullArchive: boolean;
  totalCount: number;
  onSelectHome: () => void;
  onSelectType: (type: 'all' | ContentType) => void;
  onChangeSearchQuery: (q: string) => void;
  onSubmitSearch: (q: string) => void;
  onOpenWatchlist: () => void;
  onOpenAccount: () => void;
  onToggleFullArchive: (expand: boolean) => void;
  isInWatchlist: (slug: string) => boolean;
  onToggleWatchlist: (item: DiscoveryCard) => void;
  onSelectTitle: (slug: string) => void;
}

const FORMAT_TABS: Array<{ id: 'all' | ContentType; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'series', label: 'TV shows' },
  { id: 'anime', label: 'Anime' },
  { id: 'cartoon', label: 'Cartoons' },
];

function formatMiniMeta(item: DiscoveryCard): string {
  if (item.episodes) {
    return `${item.year} · ${item.episodes} eps`;
  }
  if (item.runtimeMinutes) {
    const h = Math.floor(item.runtimeMinutes / 60);
    const m = item.runtimeMinutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }
  return String(item.year);
}

function primaryBadgeLabel(item: DiscoveryCard): string {
  if (item.genres.length > 0) return item.genres[0];
  if (item.type === 'anime') return 'Animation';
  if (item.type === 'cartoon') return 'Animation';
  if (item.type === 'series') return 'Series';
  return 'Movie';
}

export function MoodHero({
  spotlightItems,
  youMightLikeItems,
  trendingMovies,
  trendingSeries,
  trendingAnime,
  selectedType,
  selectedMoodObj,
  searchQuery,
  watchlistCount,
  user,
  showFullArchive,
  totalCount,
  onSelectHome,
  onSelectType,
  onChangeSearchQuery,
  onSubmitSearch,
  onOpenWatchlist,
  onOpenAccount,
  onToggleFullArchive,
  isInWatchlist,
  onToggleWatchlist,
  onSelectTitle,
}: MoodHeroProps) {
  const candidates = spotlightItems.slice(0, 5);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isCarouselHovered, setIsCarouselHovered] = useState(false);
  const [trendingMoviesPaused, setTrendingMoviesPaused] = useState(false);
  const [trendingMoviePage, setTrendingMoviePage] = useState(0);
  const [youMightLikePaused, setYouMightLikePaused] = useState(false);
  const [railTab, setRailTab] = useState<'series' | 'anime'>('series');

  const moviePairsCount = Math.max(1, Math.ceil(trendingMovies.length / 2));

  useEffect(() => {
    setActiveIndex(0);
  }, [candidates[0]?.slug, selectedMoodObj?.slug, selectedType]);

  useEffect(() => {
    if (trendingMoviesPaused || moviePairsCount <= 1) return;
    const id = setInterval(() => {
      setTrendingMoviePage((prev) => (prev + 1) % moviePairsCount);
    }, 4500);
    return () => clearInterval(id);
  }, [trendingMoviesPaused, moviePairsCount]);

  useEffect(() => {
    if (trendingMoviePage >= moviePairsCount) {
      setTrendingMoviePage(0);
    }
  }, [trendingMoviePage, moviePairsCount]);

  useEffect(() => {
    if (!isCarouselHovered || candidates.length <= 1) return;
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const startTimer = setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % candidates.length);
      intervalId = setInterval(() => {
        setActiveIndex((prev) => (prev + 1) % candidates.length);
      }, 1500);
    }, 350);

    return () => {
      clearTimeout(startTimer);
      if (intervalId) clearInterval(intervalId);
    };
  }, [isCarouselHovered, candidates.length]);

  const active = candidates[activeIndex] ?? candidates[0];
  const trendingMoviePairs: DiscoveryCard[][] = [];
  for (let i = 0; i < trendingMovies.length; i += 2) {
    trendingMoviePairs.push(trendingMovies.slice(i, i + 2));
  }
  const compactRailItems = railTab === 'series' ? trendingSeries : trendingAnime;
  const ambientBackdrop = active?.backdropUrl ?? active?.posterUrl;
  const shouldMarquee = youMightLikeItems.length >= 3;
  const marqueeLoopItems = shouldMarquee
    ? [...youMightLikeItems, ...youMightLikeItems]
    : youMightLikeItems;

  const handlePrev = () => {
    if (candidates.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + candidates.length) % candidates.length);
  };

  const handleNext = () => {
    if (candidates.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % candidates.length);
  };

  return (
    <section className="relative overflow-hidden bg-[#0D0C0B] px-3 pt-4 pb-8 sm:px-6 sm:pt-6 lg:px-8">
      {/* Subtle Ambient Film Aura Behind Spatial Glass Window */}
      {ambientBackdrop && (
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <img
            src={ambientBackdrop}
            alt=""
            aria-hidden="true"
            loading="eager"
            referrerPolicy="no-referrer"
            className="h-full w-full scale-110 object-cover opacity-30 blur-3xl"
          />
          <div className="absolute inset-0 bg-[#0D0C0B]/65" />
        </div>
      )}

      {/* Spatial Glass Window Container */}
      <div className="relative z-10 mx-auto max-w-[1400px] rounded-[28px] border border-white/14 bg-[#141210]/92 p-4 shadow-[0_32px_90px_rgba(0,0,0,0.75)] sm:p-6 lg:p-7">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)]">
          {/* LEFT SIDEBAR RAIL */}
          <aside className="flex flex-col gap-4 order-2 lg:order-1">
            {/* Search Here Pill (Enter or click Go opens dedicated Search Results page) */}
            <div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (searchQuery.trim()) {
                    onSubmitSearch(searchQuery.trim());
                  }
                }}
                className="relative"
              >
                <Search
                  className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#EFE9DC]/75"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onChangeSearchQuery(e.target.value)}
                  placeholder="Search here (e.g. action movie)"
                  aria-label="Search movies, series, anime, genres, or moods"
                  className="h-11 w-full rounded-full border border-white/16 bg-white/[0.04] pr-16 pl-11 text-sm font-normal text-[#EFE9DC] placeholder:text-[#EFE9DC]/55 transition-colors focus:border-[#F2481B] focus:bg-white/[0.07] focus:outline-none"
                />
                {searchQuery && (
                  <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => onChangeSearchQuery('')}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#7C776F] hover:text-[#EFE9DC] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="submit"
                      aria-label="Open full search results"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#EFE9DC] text-[#0D0C0B] transition-colors hover:bg-[#F2481B] hover:text-[#EFE9DC] cursor-pointer"
                    >
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </form>

              {searchQuery.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => onSubmitSearch(searchQuery.trim())}
                  className="mt-2 flex w-full items-center justify-between rounded-xl border border-[#F2481B]/45 bg-[#F2481B]/12 px-3.5 py-2 text-left text-xs font-medium text-[#EFE9DC] transition-colors hover:bg-[#F2481B]/22 cursor-pointer"
                >
                  <span className="truncate">
                    Open all results for “{searchQuery.trim()}”
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#F2481B]" />
                </button>
              )}
            </div>

            {/* Top Left Panel: Side A Trending Movies (auto-playing unless paused) */}
            {trendingMovies.length > 0 && (
              <div className="rounded-[22px] border border-white/14 bg-white/[0.03] p-3.5">
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-semibold tracking-tight text-[#EFE9DC]">
                      Trending Movies
                    </h2>
                    {moviePairsCount > 1 && (
                      <span className="font-mono text-[10px] tabular-nums text-[#7C776F]">
                        {trendingMoviePage + 1}/{moviePairsCount}
                      </span>
                    )}
                  </div>

                  {moviePairsCount > 1 && (
                    <button
                      type="button"
                      onClick={() => setTrendingMoviesPaused((p) => !p)}
                      aria-label={
                        trendingMoviesPaused
                          ? 'Resume auto-playing trending movies'
                          : 'Pause auto-playing trending movies'
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-white/14 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-[#EFE9DC]/85 transition-colors hover:border-[#F2481B] hover:text-[#EFE9DC] cursor-pointer"
                    >
                      {trendingMoviesPaused ? (
                        <>
                          <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                          <span>Play</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="h-[236px] overflow-hidden">
                  <div
                    className="transition-transform duration-500 ease-out will-change-transform"
                    style={{
                      transform: `translate3d(0, -${trendingMoviePage * 236}px, 0)`,
                    }}
                  >
                    {trendingMoviePairs.map((pair, pageIdx) => (
                      <div
                        key={`trending-pair-${pageIdx}`}
                        className="flex h-[236px] shrink-0 flex-col gap-3"
                      >
                        {pair.map((movie) => {
                          const thumb = movie.backdropUrl ?? movie.posterUrl;
                          return (
                            <button
                              key={movie.id}
                              type="button"
                              onClick={() => onSelectTitle(movie.slug)}
                              className="group relative flex h-[112px] w-full shrink-0 items-end justify-between overflow-hidden rounded-2xl border border-white/12 bg-[#171513] p-3.5 text-left transition-colors hover:border-[#F2481B] cursor-pointer"
                            >
                              {thumb && (
                                <img
                                  src={thumb}
                                  alt=""
                                  aria-hidden="true"
                                  loading="eager"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                  className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-300 group-hover:scale-105"
                                />
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

                              <div className="relative z-10 min-w-0 pr-2">
                                <p className="truncate text-sm font-bold leading-snug text-[#EFE9DC] group-hover:text-[#F2481B] transition-colors">
                                  {movie.title}
                                </p>
                                <p className="font-mono text-[11px] text-[#EFE9DC]/70">
                                  {movie.year} · Wow {movie.wowScore.toFixed(1)}
                                </p>
                              </div>

                              <span className="relative z-10 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFE9DC] text-[#0D0C0B] shadow-md transition-colors group-hover:bg-[#F2481B] group-hover:text-[#EFE9DC]">
                                <Play
                                  className="h-3.5 w-3.5 fill-current ml-0.5"
                                  aria-hidden="true"
                                />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Left Panel: Trending TV Shows / Trending Anime Switcher */}
            {(trendingSeries.length > 0 || trendingAnime.length > 0) && (
              <div className="flex-1 rounded-[22px] border border-white/14 bg-white/[0.03] p-3.5">
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <h2 className="text-xs font-semibold tracking-tight text-[#EFE9DC]">
                    {railTab === 'series' ? 'Trending TV Shows' : 'Trending Anime'}
                  </h2>

                  <div className="inline-flex items-center gap-0.5 rounded-full border border-white/12 bg-black/35 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setRailTab('series')}
                      className={`rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer ${
                        railTab === 'series'
                          ? 'bg-white/15 text-[#EFE9DC]'
                          : 'text-[#7C776F] hover:text-[#EFE9DC]'
                      }`}
                    >
                      TV Shows
                    </button>
                    <button
                      type="button"
                      onClick={() => setRailTab('anime')}
                      className={`rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer ${
                        railTab === 'anime'
                          ? 'bg-white/15 text-[#EFE9DC]'
                          : 'text-[#7C776F] hover:text-[#EFE9DC]'
                      }`}
                    >
                      Anime
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {compactRailItems.map((entry) => {
                    const fillWidth = `${Math.min(100, Math.max(40, Math.round(entry.wowScore * 10)))}%`;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onSelectTitle(entry.slug)}
                        className="group flex w-full items-center justify-between gap-3 rounded-xl px-1.5 py-1.5 text-left transition-colors hover:bg-white/[0.05] cursor-pointer"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-white/12 bg-[#0D0C0B]">
                            {entry.posterUrl && (
                              <img
                                src={entry.posterUrl}
                                alt=""
                                aria-hidden="true"
                                loading="eager"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#EFE9DC] group-hover:text-[#F2481B] transition-colors">
                              {entry.title}
                            </p>
                            {/* Subtle conviction progress accent bar matching Spatial UI aesthetic */}
                            <div className="mt-1.5 h-[2px] w-full max-w-[110px] overflow-hidden rounded-full bg-white/12">
                              <div
                                className="h-full rounded-full bg-[#F2481B]"
                                style={{ width: fillWidth }}
                              />
                            </div>
                            <p className="mt-1 font-mono text-[10px] text-[#7C776F]">
                              {formatMiniMeta(entry)}
                            </p>
                          </div>
                        </div>

                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EFE9DC] text-[#0D0C0B] transition-colors group-hover:bg-[#F2481B] group-hover:text-[#EFE9DC]">
                          <Play
                            className="h-3 w-3 fill-current ml-0.5"
                            aria-hidden="true"
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>

          {/* RIGHT MAIN COLUMN (Top Nav + Widescreen Hero Banner + You Might Like Row) */}
          <div className="min-w-0 space-y-5 order-1 lg:order-2">
            {/* Spatial Top Bar */}
            <header className="flex h-11 items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3 sm:gap-5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={onSelectHome}
                  className="text-base font-extrabold tracking-[0.14em] uppercase text-[#EFE9DC] hover:text-[#F2481B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  WOW
                </button>

                <nav
                  aria-label="Content formats"
                  className="flex items-center gap-1 sm:gap-1.5"
                >
                  {FORMAT_TABS.map((tab) => {
                    const active = selectedType === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          if (tab.id === 'all') {
                            onSelectHome();
                          } else {
                            onSelectType(tab.id);
                          }
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'border border-white/22 bg-white/12 text-[#EFE9DC]'
                            : 'border border-transparent text-[#EFE9DC]/65 hover:text-[#EFE9DC]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  aria-label={`Open watchlist (${watchlistCount})`}
                  onClick={onOpenWatchlist}
                  className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/16 bg-white/[0.06] text-[#EFE9DC] transition-colors hover:border-[#F2481B] cursor-pointer"
                >
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                  {watchlistCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#F2481B]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="inline-flex h-10 items-center gap-2.5 rounded-full border border-white/16 bg-white/[0.06] pl-1.5 pr-3.5 text-left transition-colors hover:border-[#F2481B] cursor-pointer"
                >
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName ?? 'Account'}
                      referrerPolicy="no-referrer"
                      className="h-7 w-7 rounded-full object-cover"
                    />
                  ) : (
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#EFE9DC]/15 text-[#EFE9DC]">
                      <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  )}
                  <div className="hidden sm:block leading-tight">
                    <p className="text-xs font-semibold text-[#EFE9DC] whitespace-nowrap">
                      {user?.displayName ?? 'Score Lab'}
                    </p>
                    <p className="text-[10px] text-[#7C776F] whitespace-nowrap">
                      {user ? 'Signed in' : 'Thresholds'}
                    </p>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-[#7C776F]" aria-hidden="true" />
                </button>
              </div>
            </header>

            {/* Centered 5-Card Fanned Hero Stage */}
            {active ? (
              <div className="relative flex min-h-[380px] sm:min-h-[410px] flex-col items-center justify-center gap-3 overflow-hidden rounded-[24px] border border-white/14 bg-[#09090B] px-4 py-6 text-center sm:px-8 sm:py-7">
                {/* Dimmed Ambient Film Silhouette Background */}
                {(active.backdropUrl ?? active.posterUrl) && (
                  <img
                    src={(active.backdropUrl ?? active.posterUrl)!}
                    alt=""
                    aria-hidden="true"
                    loading="eager"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-20"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#09090B]/55 via-[#09090B]/45 to-[#09090B]/95" />
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_25%,#09090B_88%)]" />

                {selectedMoodObj && (
                  <div className="relative z-10 flex w-full items-center justify-start">
                    <span className="text-[11px] font-medium text-[#EFE9DC]/70">
                      {selectedMoodObj.name}
                    </span>
                  </div>
                )}

                {/* 5-Card Curved Fanned Poster Deck (auto-moves while hovered) */}
                <div
                  onMouseEnter={() => setIsCarouselHovered(true)}
                  onMouseLeave={() => setIsCarouselHovered(false)}
                  className="relative z-10 my-2 flex h-[185px] w-full items-center justify-center sm:h-[210px]"
                >
                  <div className="relative flex h-full w-full max-w-[660px] items-center justify-center scale-[0.68] sm:scale-100">
                    {candidates.map((item, idx) => {
                      let offset = idx - activeIndex;
                      if (offset > Math.floor(candidates.length / 2)) {
                        offset -= candidates.length;
                      } else if (offset < -Math.floor(candidates.length / 2)) {
                        offset += candidates.length;
                      }

                      const absOffset = Math.abs(offset);
                      const isCenter = offset === 0;
                      const x =
                        absOffset === 0
                          ? 0
                          : absOffset === 1
                            ? offset * 124
                            : offset * 116;
                      const y = absOffset === 0 ? -4 : absOffset === 1 ? 12 : 34;
                      const rotate =
                        absOffset === 0 ? 0 : absOffset === 1 ? offset * 7 : offset * 13;
                      const scale =
                        absOffset === 0 ? 1 : absOffset === 1 ? 0.85 : 0.68;
                      const opacity =
                        absOffset === 0 ? 1 : absOffset === 1 ? 0.92 : 0.48;
                      const zIndex = 30 - absOffset * 10;
                      const art = item.posterUrl ?? item.backdropUrl;

                      return (
                        <motion.button
                          key={item.id}
                          type="button"
                          aria-label={
                            isCenter
                              ? `Open ${item.title}`
                              : `Spotlight ${item.title}`
                          }
                          onClick={() => {
                            if (isCenter) {
                              onSelectTitle(item.slug);
                            } else {
                              setActiveIndex(idx);
                            }
                          }}
                          animate={{ x, y, rotate, scale, opacity }}
                          transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                          style={{ zIndex }}
                          className={`absolute h-[168px] w-[160px] sm:h-[176px] sm:w-[168px] overflow-hidden rounded-2xl border bg-[#151412] cursor-pointer transition-colors ${
                            isCenter
                              ? 'border-white/55 shadow-[0_24px_60px_rgba(0,0,0,0.9)]'
                              : absOffset === 1
                                ? 'border-white/30 hover:border-white/60 shadow-[0_14px_34px_rgba(0,0,0,0.7)]'
                                : 'border-white/18 hover:border-white/40'
                          }`}
                        >
                          {art && (
                            <img
                              src={art}
                              alt={`${item.title} (${item.year})`}
                              loading="eager"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Centered Title & Pill CTA */}
                <div className="relative z-10 flex flex-col items-center">
                  <h1 className="max-w-xl text-2xl font-medium tracking-tight text-[#EFE9DC] text-balance sm:text-4xl leading-tight">
                    {active.title}
                  </h1>

                  <p className="mt-1 max-w-md text-xs text-[#EFE9DC]/65 line-clamp-1">
                    {active.genres.slice(0, 2).join(' · ')}
                    {active.genres.length > 0 ? ' · ' : ''}
                    {active.year} · {active.whyPeopleLoveIt}
                  </p>

                  <div className="mt-4 flex items-center justify-center gap-2.5">
                    {candidates.length > 1 && (
                      <button
                        type="button"
                        aria-label="Previous spotlight title"
                        onClick={handlePrev}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/16 bg-white/[0.06] text-[#EFE9DC]/85 backdrop-blur-md transition-colors hover:border-[#F2481B] hover:text-[#EFE9DC] cursor-pointer"
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectTitle(active.slug)}
                      className="group inline-flex h-10 items-center gap-2.5 rounded-full bg-[#EFE9DC] pl-5 pr-1.5 text-xs sm:text-sm font-semibold text-[#0D0C0B] transition-colors hover:bg-[#F2481B] hover:text-[#EFE9DC] cursor-pointer whitespace-nowrap"
                    >
                      <span>Watch &amp; Explore</span>
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0D0C0B] text-[#EFE9DC] transition-colors group-hover:bg-[#EFE9DC] group-hover:text-[#0D0C0B]">
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </button>

                    <button
                      type="button"
                      aria-label={
                        isInWatchlist(active.slug)
                          ? `Remove ${active.title} from watchlist`
                          : `Save ${active.title} to watchlist`
                      }
                      onClick={() => onToggleWatchlist(active)}
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition-colors cursor-pointer ${
                        isInWatchlist(active.slug)
                          ? 'border-[#F2481B] bg-[#F2481B] text-[#EFE9DC]'
                          : 'border-white/16 bg-white/[0.06] text-[#EFE9DC]/85 hover:border-[#F2481B]'
                      }`}
                    >
                      {isInWatchlist(active.slug) ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Bookmark className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>

                    {candidates.length > 1 && (
                      <button
                        type="button"
                        aria-label="Next spotlight title"
                        onClick={handleNext}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/16 bg-white/[0.06] text-[#EFE9DC]/85 backdrop-blur-md transition-colors hover:border-[#F2481B] hover:text-[#EFE9DC] cursor-pointer"
                      >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[340px] items-center justify-center rounded-[24px] border border-white/14 bg-[#151412] p-8 text-center">
                <p className="text-lg font-semibold text-[#EFE9DC]">
                  No titles match those exact filters yet.
                </p>
              </div>
            )}

            {/* YOU MIGHT LIKE — Continuous Straight-Line Moving Marquee */}
            <div>
              <div className="mb-3.5 flex items-center justify-between gap-4">
                <h2 className="text-xl font-bold tracking-tight text-[#EFE9DC] sm:text-2xl">
                  {searchQuery.trim()
                    ? `Matches for “${searchQuery.trim()}”`
                    : selectedMoodObj
                      ? `${selectedMoodObj.name} Picks`
                      : 'You Might Like'}
                </h2>

                <div className="flex items-center gap-2 shrink-0">
                  {shouldMarquee && (
                    <button
                      type="button"
                      onClick={() => setYouMightLikePaused((p) => !p)}
                      aria-label={
                        youMightLikePaused
                          ? 'Resume moving You Might Like cards'
                          : 'Pause moving You Might Like cards'
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-white/16 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-[#EFE9DC]/85 transition-colors hover:border-[#F2481B] hover:text-[#EFE9DC] cursor-pointer whitespace-nowrap"
                    >
                      {youMightLikePaused ? (
                        <>
                          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                          <span>Play</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3 w-3" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleFullArchive(!showFullArchive)}
                    className="rounded-full border border-white/16 bg-white/[0.06] px-4 py-1.5 text-xs font-medium text-[#EFE9DC] transition-colors hover:border-[#F2481B] hover:text-[#F2481B] cursor-pointer whitespace-nowrap"
                  >
                    {showFullArchive ? 'Hide archive' : `See all (${totalCount})`}
                  </button>
                </div>
              </div>

              {/* Mobile: Continuous Horizontal Straight-Line Poster Strip */}
              <div className="wow-marquee-group relative overflow-hidden sm:hidden">
                <div
                  className={`${
                    shouldMarquee ? 'wow-marquee-track' : 'flex'
                  } gap-2.5 pr-2.5 ${youMightLikePaused ? 'wow-marquee-track--paused' : ''}`}
                >
                  {marqueeLoopItems.map((item, idx) => (
                    <button
                      key={`mob-${item.id}-${idx}`}
                      type="button"
                      onClick={() => onSelectTitle(item.slug)}
                      className="group relative aspect-[2/3] w-[114px] shrink-0 overflow-hidden rounded-xl border border-white/14 bg-[#151412] cursor-pointer text-left"
                    >
                      {item.posterUrl && (
                        <img
                          src={item.posterUrl}
                          alt={`${item.title} (${item.year})`}
                          loading="eager"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Desktop / Tablet: Continuous Straight-Line Moving Marquee */}
              <div className="wow-marquee-group relative hidden overflow-hidden sm:block">
                <div
                  className={`${
                    shouldMarquee ? 'wow-marquee-track' : 'flex'
                  } gap-4 pr-4 ${youMightLikePaused ? 'wow-marquee-track--paused' : ''}`}
                >
                  {marqueeLoopItems.map((item, idx) => {
                    const saved = isInWatchlist(item.slug);
                    const badge = primaryBadgeLabel(item);
                    return (
                      <div
                        key={`desk-${item.id}-${idx}`}
                        className="group relative aspect-[4/4.35] w-[215px] lg:w-[228px] shrink-0 overflow-hidden rounded-[20px] border border-white/12 bg-[#151412]"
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
                              <span className="mb-1.5 inline-block rounded-full border border-white/20 bg-white/14 px-2.5 py-0.5 text-[11px] font-medium text-[#EFE9DC] backdrop-blur-md">
                                {badge}
                              </span>
                              <p className="truncate text-base font-bold leading-snug text-[#EFE9DC] group-hover:text-[#F2481B] transition-colors">
                                {item.title}
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] text-[#EFE9DC]/70">
                                {item.year} · Wow {item.wowScore.toFixed(1)}
                              </p>
                            </div>

                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFE9DC] text-[#0D0C0B] shadow-md transition-colors group-hover:bg-[#F2481B] group-hover:text-[#EFE9DC]">
                              <Play
                                className="h-3.5 w-3.5 fill-current ml-0.5"
                                aria-hidden="true"
                              />
                            </span>
                          </div>
                        </button>

                        {/* Quick Save Overlay */}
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
                              : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 border-white/20 bg-black/50 text-[#EFE9DC] hover:border-[#F2481B]'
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
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
