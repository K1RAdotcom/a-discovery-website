import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import type { DiscoveryCard } from '../types/wow.ts';

interface SearchModalProps {
  open: boolean;
  cartoonAudience: 'adult' | 'kids';
  onClose: () => void;
  onSelectTitle: (slug: string) => void;
  onSubmitSearch: (query: string) => void;
}

export function SearchModal({
  open,
  cartoonAudience,
  onClose,
  onSelectTitle,
  onSubmitSearch,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DiscoveryCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [scope, setScope] = useState<'adult' | 'kids'>(cartoonAudience);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setScope(cartoonAudience);
  }, [cartoonAudience]);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&cartoonAudience=${scope}`,
        );
        if (res.ok) {
          const data = (await res.json()) as { results: DiscoveryCard[] };
          setResults(data.results);
        }
      } finally {
        setLoading(false);
      }
    }, 120);

    return () => clearTimeout(timer);
  }, [query, scope, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Instant search"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0D0C0B]/85 px-4 pt-16 backdrop-blur-sm sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-[#7C776F]/35 bg-[#151412]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) {
              onSubmitSearch(query.trim());
              onClose();
            }
          }}
          className="flex items-center gap-3 border-b border-[#7C776F]/25 px-4 py-3.5"
        >
          <Search className="h-4 w-4 text-[#F2481B] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search e.g. action movie, romance movie, action anime, action TV shows..."
            className="w-full bg-transparent text-sm text-[#EFE9DC] placeholder:text-[#7C776F] focus:outline-none"
          />
          {query.trim() && (
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-full bg-[#EFE9DC] px-3 py-1 text-xs font-semibold text-[#0D0C0B] hover:bg-[#F2481B] hover:text-[#EFE9DC] transition-colors cursor-pointer shrink-0"
            >
              <span>See all</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            aria-label="Close search"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded text-[#7C776F] hover:text-[#EFE9DC] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </form>

        {/* Audience Scope Toggle */}
        <div className="flex items-center justify-between border-b border-[#7C776F]/20 bg-[#0D0C0B] px-4 py-2 text-xs text-[#7C776F]">
          <span>Typo-tolerant mood &amp; title search</span>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setScope('adult')}
              className={`px-2.5 py-1 font-semibold rounded-full cursor-pointer ${
                scope === 'adult'
                  ? 'bg-[#F2481B] text-[#EFE9DC]'
                  : 'hover:text-[#EFE9DC]'
              }`}
            >
              Adult &amp; General
            </button>
            <button
              type="button"
              onClick={() => setScope('kids')}
              className={`px-2.5 py-1 font-semibold rounded-full cursor-pointer ${
                scope === 'kids'
                  ? 'bg-[#F2481B] text-[#EFE9DC]'
                  : 'hover:text-[#EFE9DC]'
              }`}
            >
              Kids &amp; Family
            </button>
          </div>
        </div>

        {/* Results */}
        <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#7C776F]/15">
          {!query.trim() && (
            <div className="px-5 py-8 text-center font-normal text-xs text-[#7C776F]">
              Try searching “action and romance”, “Arrival”, “sevrence”, “Villeneuve”, or “2019”.
            </div>
          )}

          {query.trim() && loading && results.length === 0 && (
            <div className="px-5 py-8 text-center font-normal text-xs text-[#7C776F]">
              Scanning archive...
            </div>
          )}

          {query.trim() && !loading && results.length === 0 && (
            <div className="px-5 py-8 text-center font-normal text-xs text-[#7C776F]">
              No qualifying matches found for “{query}”.
            </div>
          )}

          {results.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTitle(item.slug);
                onClose();
              }}
              className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#EFE9DC]/5 cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-base font-semibold text-[#EFE9DC] truncate">
                  {item.title}
                </p>
                <p className="mt-0.5 font-normal text-xs text-[#7C776F] truncate">
                  {item.year} ·{' '}
                  {item.type === 'cartoon' && item.audienceTier === 'kids'
                    ? 'Family Cartoon'
                    : item.type}
                  {item.directorOrCreator ? ` · ${item.directorOrCreator}` : ''}
                </p>
                <p className="mt-1 font-normal text-xs text-[#EFE9DC]/75 truncate">
                  {item.whyPeopleLoveIt}
                </p>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#F2481B] shrink-0">
                Wow {item.wowScore.toFixed(1)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
