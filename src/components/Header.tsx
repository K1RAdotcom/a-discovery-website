import { Bookmark, ChevronDown, Search, User as UserIcon } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ContentType } from '../types/wow.ts';

interface HeaderProps {
  selectedType: 'all' | ContentType;
  watchlistCount: number;
  user: User | null;
  onSelectHome: () => void;
  onSelectType: (type: 'all' | ContentType) => void;
  onOpenWatchlist: () => void;
  onOpenSearch: () => void;
  onOpenAccount: () => void;
}

const FORMAT_TABS: Array<{ id: 'all' | ContentType; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'series', label: 'TV shows' },
  { id: 'anime', label: 'Anime' },
  { id: 'cartoon', label: 'Cartoons' },
];

export function Header({
  selectedType,
  watchlistCount,
  user,
  onSelectHome,
  onSelectType,
  onOpenWatchlist,
  onOpenSearch,
  onOpenAccount,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0D0C0B]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={onSelectHome}
            className="text-base font-extrabold tracking-[0.14em] uppercase text-[#EFE9DC] hover:text-[#F2481B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            WOW
          </button>

          <nav aria-label="Formats" className="flex items-center gap-1.5">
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
                      ? 'border border-white/20 bg-white/12 text-[#EFE9DC]'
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
            aria-label="Search titles (⌘K)"
            onClick={onOpenSearch}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[#EFE9DC] transition-colors hover:border-[#F2481B] cursor-pointer"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label={`Open watchlist (${watchlistCount})`}
            onClick={onOpenWatchlist}
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[#EFE9DC] transition-colors hover:border-[#F2481B] cursor-pointer"
          >
            <Bookmark className="h-4 w-4" aria-hidden="true" />
            {watchlistCount > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#F2481B]" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenAccount}
            className="inline-flex h-10 items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] pl-1.5 pr-3.5 text-left transition-colors hover:border-[#F2481B] cursor-pointer"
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
            <span className="hidden sm:inline text-xs font-medium text-[#EFE9DC] whitespace-nowrap">
              {user?.displayName ?? 'Score Lab'}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#7C776F]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
