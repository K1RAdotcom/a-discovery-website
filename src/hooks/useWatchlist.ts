import { useCallback, useEffect, useState } from 'react';
import type { DiscoveryCard, TitleDetailDTO, WatchlistEntry } from '../types/wow.ts';

const STORAGE_KEY = 'wow_watchlist_v1';

function readStoredWatchlist(): WatchlistEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WatchlistEntry[]) : [];
  } catch {
    return [];
  }
}

export function useWatchlist() {
  const [items, setItems] = useState<WatchlistEntry[]>(() => readStoredWatchlist());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const isInWatchlist = useCallback(
    (slug: string) => items.some((item) => item.slug === slug),
    [items],
  );

  const toggleWatchlist = useCallback((entry: DiscoveryCard | TitleDetailDTO) => {
    setItems((prev) => {
      const exists = prev.some((i) => i.slug === entry.slug);
      if (exists) {
        return prev.filter((i) => i.slug !== entry.slug);
      }
      const why =
        'whyPeopleLoveIt' in entry
          ? entry.whyPeopleLoveIt
          : entry.moods[0]?.whyPeopleLoveIt ?? entry.topQuote;
      const newEntry: WatchlistEntry = {
        slug: entry.slug,
        title: entry.title,
        year: entry.year,
        type: entry.type,
        wowScore: entry.wowScore,
        posterUrl: entry.posterUrl,
        paletteAccent: entry.paletteAccent,
        directorOrCreator: entry.directorOrCreator,
        whyPeopleLoveIt: why,
        addedAt: Date.now(),
      };
      return [newEntry, ...prev];
    });
  }, []);

  const removeFromWatchlist = useCallback((slug: string) => {
    setItems((prev) => prev.filter((i) => i.slug !== slug));
  }, []);

  const clearWatchlist = useCallback(() => {
    setItems([]);
  }, []);

  return {
    items,
    isInWatchlist,
    toggleWatchlist,
    removeFromWatchlist,
    clearWatchlist,
  };
}
