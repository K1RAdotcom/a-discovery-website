import { Trash2, X } from 'lucide-react';
import type { WatchlistEntry } from '../types/wow.ts';

interface WatchlistDrawerProps {
  open: boolean;
  items: WatchlistEntry[];
  onClose: () => void;
  onSelectTitle: (slug: string) => void;
  onRemove: (slug: string) => void;
  onClear: () => void;
}

export function WatchlistDrawer({
  open,
  items,
  onClose,
  onSelectTitle,
  onRemove,
  onClear,
}: WatchlistDrawerProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saved watchlist"
      className="fixed inset-0 z-50 flex justify-end bg-[#0D0C0B]/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-[#7C776F]/25 bg-[#0D0C0B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#7C776F]/20 px-5 py-4">
          <div>
            <h2 className="text-xl font-bold text-[#EFE9DC]">Your Watchlist</h2>
            <p className="font-normal text-xs text-[#7C776F]">
              Saved locally in this browser · no account needed
            </p>
          </div>
          <button
            type="button"
            aria-label="Close watchlist"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded text-[#7C776F] hover:text-[#EFE9DC] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#7C776F]/15">
          {items.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-lg font-bold text-[#EFE9DC]">
                Nothing queued for tonight yet.
              </p>
              <p className="mt-2 font-normal text-xs text-[#7C776F]">
                Bookmark any poster while exploring moods to keep a personal shortlist.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.slug}
                className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-[#151412]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectTitle(item.slug);
                    onClose();
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-xs text-[#7C776F]">
                    <span className="font-mono tabular-nums">{item.year}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{item.type}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold tabular-nums text-[#F2481B]">
                      Wow {item.wowScore.toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-1 text-base font-semibold text-[#EFE9DC] hover:text-[#F2481B]">
                    {item.title}
                  </p>
                  <p className="mt-1 font-normal text-xs text-[#7C776F] line-clamp-2">
                    {item.whyPeopleLoveIt}
                  </p>
                </button>

                <button
                  type="button"
                  aria-label={`Remove ${item.title}`}
                  onClick={() => onRemove(item.slug)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded text-[#7C776F] hover:text-[#F2481B] cursor-pointer shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="flex items-center justify-between border-t border-[#7C776F]/20 px-5 py-3.5">
            <span className="font-mono text-xs tabular-nums text-[#7C776F]">
              {items.length} saved
            </span>
            <button
              type="button"
              onClick={onClear}
              className="text-xs font-semibold text-[#7C776F] hover:text-[#F2481B] cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
