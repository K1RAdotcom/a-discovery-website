/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import type { ContentType, DiscoveryCard, MoodSummary } from './types/wow.ts';
import { useWatchlist } from './hooks/useWatchlist.ts';
import { useAuth } from './hooks/useAuth.ts';
import { Header } from './components/Header.tsx';
import { MoodHero } from './components/MoodHero.tsx';
import { FilterBar } from './components/FilterBar.tsx';
import { ResultsGrid } from './components/ResultsGrid.tsx';
import { TitleDetailView } from './components/TitleDetailView.tsx';
import { SearchResultsView } from './components/SearchResultsView.tsx';
import { SearchModal } from './components/SearchModal.tsx';
import { WatchlistDrawer } from './components/WatchlistDrawer.tsx';
import { ScoreLabModal } from './components/ScoreLabModal.tsx';

function getSlugFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/title\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function getSearchFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  if (window.location.pathname !== '/search') return null;
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q')?.trim();
  return q ? q : '';
}

export default function App() {
  const [moods, setMoods] = useState<MoodSummary[]>([]);
  const [selectedMood, setSelectedMood] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<'all' | ContentType>('all');
  const [cartoonAudience, setCartoonAudience] = useState<'adult' | 'kids'>('adult');
  const [lengthFilter, setLengthFilter] = useState<
    'any' | 'quick' | 'short-series' | 'long-run'
  >('any');
  const [eraFilter, setEraFilter] = useState<'all' | 'recent' | '2000s' | 'classic'>('all');
  const [inlineSearch, setInlineSearch] = useState<string>('');
  const [showFullArchive, setShowFullArchive] = useState<boolean>(false);

  const [items, setItems] = useState<DiscoveryCard[]>([]);
  const [spotlightFallback, setSpotlightFallback] = useState<DiscoveryCard[]>([]);
  const [trendingMovies, setTrendingMovies] = useState<DiscoveryCard[]>([]);
  const [trendingSeries, setTrendingSeries] = useState<DiscoveryCard[]>([]);
  const [trendingAnime, setTrendingAnime] = useState<DiscoveryCard[]>([]);

  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [surpriseItems, setSurpriseItems] = useState<DiscoveryCard[]>([]);
  const [surpriseLoading, setSurpriseLoading] = useState<boolean>(false);

  const [activeTitleSlug, setActiveTitleSlug] = useState<string | null>(() =>
    getSlugFromLocation(),
  );
  const [activeSearchQuery, setActiveSearchQuery] = useState<string | null>(() =>
    getSearchFromLocation(),
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [scoreLabOpen, setScoreLabOpen] = useState(false);

  const {
    items: watchlistItems,
    isInWatchlist,
    toggleWatchlist,
    removeFromWatchlist,
    clearWatchlist,
  } = useWatchlist();

  const { user, signInWithGoogle, logOut } = useAuth();

  useEffect(() => {
    const onPopState = () => {
      setActiveTitleSlug(getSlugFromLocation());
      setActiveSearchQuery(getSearchFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigateToTitle = useCallback((slug: string) => {
    setActiveTitleSlug(slug);
    window.history.pushState({ slug }, '', `/title/${encodeURIComponent(slug)}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToSearch = useCallback((query: string) => {
    const cleaned = query.trim();
    if (!cleaned) return;
    setActiveTitleSlug(null);
    setActiveSearchQuery(cleaned);
    window.history.pushState(
      { search: cleaned },
      '',
      `/search?q=${encodeURIComponent(cleaned)}`,
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeTitleDetail = useCallback(() => {
    setActiveTitleSlug(null);
    if (window.location.pathname.startsWith('/title/')) {
      window.history.back();
    }
  }, []);

  const closeSubRoutes = useCallback(() => {
    setActiveTitleSlug(null);
    setActiveSearchQuery(null);
    if (
      window.location.pathname.startsWith('/title/') ||
      window.location.pathname === '/search'
    ) {
      window.history.pushState({}, '', '/');
    }
  }, []);

  const fetchTrending = useCallback(async () => {
    try {
      const res = await fetch('/api/trending');
      if (res.ok) {
        const data = (await res.json()) as {
          movies: DiscoveryCard[];
          series: DiscoveryCard[];
          anime: DiscoveryCard[];
        };
        setTrendingMovies(data.movies);
        setTrendingSeries(data.series);
        setTrendingAnime(data.anime);
      }
    } catch {
      // Transient failure guard
    }
  }, []);

  const fetchMoods = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/moods?type=${selectedType}&cartoonAudience=${cartoonAudience}`,
      );
      if (res.ok) {
        const data = (await res.json()) as { moods: MoodSummary[] };
        setMoods(data.moods);
      }
    } catch {
      // Keep previous moods if transient error occurs
    }
  }, [selectedType, cartoonAudience]);

  const fetchResults = useCallback(
    async (offset: number, append: boolean) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const eraMin =
          eraFilter === 'recent' ? 2020 : eraFilter === '2000s' ? 2000 : 1920;
        const eraMax =
          eraFilter === '2000s' ? 2019 : eraFilter === 'classic' ? 1999 : 2026;

        const trimmedSearch = inlineSearch.trim();
        if (trimmedSearch.length > 0) {
          const res = await fetch(
            `/api/search?q=${encodeURIComponent(trimmedSearch)}&cartoonAudience=${cartoonAudience}`,
          );
          if (!res.ok) {
            throw new Error('Could not search archive right now.');
          }
          const data = (await res.json()) as { results: DiscoveryCard[] };
          const filteredByTypeAndLength = data.results.filter((item) => {
            if (selectedType !== 'all' && item.type !== selectedType) return false;
            if (item.year < eraMin || item.year > eraMax) return false;
            if (lengthFilter === 'quick') {
              const isQuickMovie =
                item.type === 'movie' && (item.runtimeMinutes ?? 999) <= 120;
              const isQuickAnim =
                (item.type === 'cartoon' || item.type === 'anime') &&
                item.runtimeMinutes !== null &&
                item.runtimeMinutes <= 120;
              return isQuickMovie || isQuickAnim;
            }
            if (lengthFilter === 'short-series') {
              return item.episodes !== null && item.episodes <= 15;
            }
            if (lengthFilter === 'long-run') {
              return item.episodes !== null && item.episodes > 15;
            }
            return true;
          });
          setTotalCount(filteredByTypeAndLength.length);
          setItems(filteredByTypeAndLength);
          return;
        }

        const params = new URLSearchParams({
          mood: selectedMood,
          type: selectedType,
          cartoonAudience,
          eraMin: String(eraMin),
          eraMax: String(eraMax),
          length: lengthFilter,
          offset: String(offset),
          limit: '24',
        });

        const res = await fetch(`/api/discover?${params.toString()}`);
        if (!res.ok) {
          throw new Error('Could not load curated titles right now.');
        }

        const data = (await res.json()) as {
          totalCount: number;
          items: DiscoveryCard[];
        };

        setTotalCount(data.totalCount);
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        if (!append && data.items.length > 0) {
          setSpotlightFallback((prev) =>
            prev.length === 0 ? data.items.slice(0, 5) : prev,
          );
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach discovery archive.',
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [selectedMood, selectedType, cartoonAudience, lengthFilter, eraFilter, inlineSearch],
  );

  useEffect(() => {
    void fetchTrending();
  }, [fetchTrending]);

  useEffect(() => {
    void fetchMoods();
  }, [fetchMoods]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchResults(0, false);
    }, inlineSearch.trim() ? 140 : 0);
    return () => clearTimeout(timer);
  }, [fetchResults, inlineSearch]);

  const handleLoadMore = useCallback(() => {
    if (loadingMore || loading || items.length >= totalCount) return;
    void fetchResults(items.length, true);
  }, [fetchResults, items.length, loading, loadingMore, totalCount]);

  const handleTriggerSurprise = useCallback(async () => {
    setSurpriseLoading(true);
    try {
      const res = await fetch(
        `/api/discover/surprise?type=${selectedType}&cartoonAudience=${cartoonAudience}&count=4`,
      );
      if (res.ok) {
        const data = (await res.json()) as { items: DiscoveryCard[] };
        setSurpriseItems(data.items);
      }
    } finally {
      setSurpriseLoading(false);
    }
  }, [selectedType, cartoonAudience]);

  const handleResetFilters = useCallback(() => {
    setSelectedMood('all');
    setSelectedType('all');
    setCartoonAudience('adult');
    setLengthFilter('any');
    setEraFilter('all');
    setInlineSearch('');
    setShowFullArchive(false);
  }, []);

  const handleSelectType = useCallback(
    (nextType: 'all' | ContentType) => {
      closeSubRoutes();
      setSelectedType(nextType);
      setSelectedMood((prevMood) => {
        if (prevMood === 'emotional-wreck' && nextType !== 'all' && nextType !== 'anime') {
          return 'all';
        }
        if (
          prevMood === 'midnight-comedy' &&
          nextType !== 'all' &&
          nextType !== 'series' &&
          nextType !== 'cartoon'
        ) {
          return 'all';
        }
        return prevMood;
      });
    },
    [closeSubRoutes],
  );

  const handleSelectHome = useCallback(() => {
    closeSubRoutes();
    handleResetFilters();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [closeSubRoutes, handleResetFilters]);

  const refreshData = useCallback(() => {
    void fetchTrending();
    void fetchMoods();
    void fetchResults(0, false);
  }, [fetchTrending, fetchMoods, fetchResults]);

  const selectedMoodObj = moods.find((m) => m.slug === selectedMood);
  const heroSpotlightItems = items.length > 0 ? items : spotlightFallback;
  const youMightLikeItems =
    items.length > 1 && selectedMood === 'all' && selectedType === 'all' && !inlineSearch.trim()
      ? items.slice(1, 11)
      : items.slice(0, 10);

  const isDefaultLobby =
    selectedMood === 'all' &&
    selectedType === 'all' &&
    lengthFilter === 'any' &&
    eraFilter === 'all' &&
    inlineSearch.trim().length === 0;
  const hasActiveFilters = !isDefaultLobby || showFullArchive;

  return (
    <div className="min-h-screen bg-[#0D0C0B] text-[#EFE9DC]">
      {activeTitleSlug ? (
        <>
          <Header
            selectedType={selectedType}
            watchlistCount={watchlistItems.length}
            user={user}
            onSelectHome={handleSelectHome}
            onSelectType={(t) => handleSelectType(t)}
            onOpenWatchlist={() => setWatchlistOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenAccount={() => setScoreLabOpen(true)}
          />
          <TitleDetailView
            slug={activeTitleSlug}
            user={user}
            onSignIn={signInWithGoogle}
            isInWatchlist={isInWatchlist}
            onToggleWatchlist={toggleWatchlist}
            onSelectTitle={navigateToTitle}
            onClose={closeTitleDetail}
            onScoreUpdated={refreshData}
          />
        </>
      ) : activeSearchQuery !== null ? (
        <>
          <Header
            selectedType={selectedType}
            watchlistCount={watchlistItems.length}
            user={user}
            onSelectHome={handleSelectHome}
            onSelectType={(t) => handleSelectType(t)}
            onOpenWatchlist={() => setWatchlistOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenAccount={() => setScoreLabOpen(true)}
          />
          <SearchResultsView
            query={activeSearchQuery}
            cartoonAudience={cartoonAudience}
            onSubmitQuery={navigateToSearch}
            onBackHome={handleSelectHome}
            isInWatchlist={isInWatchlist}
            onToggleWatchlist={toggleWatchlist}
            onSelectTitle={navigateToTitle}
          />
        </>
      ) : (
        <>
          <MoodHero
            spotlightItems={heroSpotlightItems}
            youMightLikeItems={youMightLikeItems}
            trendingMovies={trendingMovies}
            trendingSeries={trendingSeries}
            trendingAnime={trendingAnime}
            selectedType={selectedType}
            selectedMoodObj={selectedMoodObj}
            searchQuery={inlineSearch}
            watchlistCount={watchlistItems.length}
            user={user}
            showFullArchive={showFullArchive}
            totalCount={totalCount}
            onSelectHome={handleSelectHome}
            onSelectType={(t) => handleSelectType(t)}
            onChangeSearchQuery={(q) => setInlineSearch(q)}
            onSubmitSearch={navigateToSearch}
            onOpenWatchlist={() => setWatchlistOpen(true)}
            onOpenAccount={() => setScoreLabOpen(true)}
            onToggleFullArchive={(expand) => {
              setShowFullArchive(expand);
              if (expand) {
                setTimeout(() => {
                  document
                    .getElementById('archive-wall-heading')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 60);
              }
            }}
            isInWatchlist={isInWatchlist}
            onToggleWatchlist={toggleWatchlist}
            onSelectTitle={navigateToTitle}
          />

          <FilterBar
            moods={moods}
            selectedMood={selectedMood}
            onSelectMood={(slug) => setSelectedMood(slug)}
            selectedType={selectedType}
            cartoonAudience={cartoonAudience}
            onChangeCartoonAudience={setCartoonAudience}
            lengthFilter={lengthFilter}
            onChangeLength={setLengthFilter}
            eraFilter={eraFilter}
            onChangeEra={setEraFilter}
            surpriseLoading={surpriseLoading}
            onTriggerSurprise={() => void handleTriggerSurprise()}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={handleResetFilters}
          />

          <ResultsGrid
            items={items}
            totalCount={totalCount}
            loading={loading}
            loadingMore={loadingMore}
            error={error}
            isDefaultLobby={isDefaultLobby}
            showFullArchive={showFullArchive}
            searchQuery={inlineSearch}
            surpriseItems={surpriseItems}
            onToggleFullArchive={(expand) => setShowFullArchive(expand)}
            isInWatchlist={isInWatchlist}
            onToggleWatchlist={toggleWatchlist}
            onSelectTitle={navigateToTitle}
            onLoadMore={handleLoadMore}
            onResetFilters={handleResetFilters}
          />
        </>
      )}

      <footer className="mt-6 border-t border-white/10 bg-[#0D0C0B] py-7 sm:mt-10">
        <div className="mx-auto flex max-w-[1400px] flex-col items-center justify-between gap-4 px-4 text-center text-xs text-[#7C776F] sm:flex-row sm:items-center sm:px-6 sm:text-left lg:px-8">
          <div className="flex flex-col items-center gap-1 sm:flex-row sm:items-center sm:gap-2.5">
            <span className="text-sm font-extrabold tracking-[0.16em] uppercase text-[#EFE9DC]">
              WOW
            </span>
            <span className="hidden text-white/20 sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="max-w-[280px] leading-relaxed sm:max-w-none">
              Discovery only · No streaming hosted · Ranked by conviction
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-end">
            <button
              type="button"
              onClick={() => setScoreLabOpen(true)}
              className="rounded-full border border-white/14 bg-white/[0.04] px-4 py-1.5 text-xs font-medium text-[#EFE9DC]/85 transition-colors hover:border-[#F2481B] hover:text-[#EFE9DC] cursor-pointer whitespace-nowrap"
            >
              Scoring Thresholds
            </button>
            <button
              type="button"
              onClick={() => setWatchlistOpen(true)}
              className="rounded-full border border-white/14 bg-white/[0.04] px-4 py-1.5 text-xs font-medium text-[#EFE9DC]/85 transition-colors hover:border-[#F2481B] hover:text-[#EFE9DC] cursor-pointer whitespace-nowrap"
            >
              Local Watchlist
            </button>
          </div>
        </div>
      </footer>

      <SearchModal
        open={searchOpen}
        cartoonAudience={cartoonAudience}
        onClose={() => setSearchOpen(false)}
        onSelectTitle={navigateToTitle}
        onSubmitSearch={navigateToSearch}
      />

      <WatchlistDrawer
        open={watchlistOpen}
        items={watchlistItems}
        onClose={() => setWatchlistOpen(false)}
        onSelectTitle={navigateToTitle}
        onRemove={removeFromWatchlist}
        onClear={clearWatchlist}
      />

      <ScoreLabModal
        open={scoreLabOpen}
        user={user}
        onSignIn={signInWithGoogle}
        onSignOut={logOut}
        onClose={() => setScoreLabOpen(false)}
        onScoresChanged={refreshData}
      />
    </div>
  );
}
