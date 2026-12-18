import { Shuffle } from 'lucide-react';
import type { ContentType, MoodSummary } from '../types/wow.ts';

interface FilterBarProps {
  moods: MoodSummary[];
  selectedMood: string;
  onSelectMood: (slug: string) => void;
  selectedType: 'all' | ContentType;
  cartoonAudience: 'adult' | 'kids';
  onChangeCartoonAudience: (audience: 'adult' | 'kids') => void;
  lengthFilter: 'any' | 'quick' | 'short-series' | 'long-run';
  onChangeLength: (length: 'any' | 'quick' | 'short-series' | 'long-run') => void;
  eraFilter: 'all' | 'recent' | '2000s' | 'classic';
  onChangeEra: (era: 'all' | 'recent' | '2000s' | 'classic') => void;
  surpriseLoading: boolean;
  onTriggerSurprise: () => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}

const LENGTH_OPTIONS: Array<{
  id: 'any' | 'quick' | 'short-series' | 'long-run';
  label: string;
}> = [
  { id: 'any', label: 'Any Length' },
  { id: 'quick', label: 'Quick (< 2h)' },
  { id: 'short-series', label: 'Short Series (< 15 eps)' },
  { id: 'long-run', label: 'Long Run' },
];

export function FilterBar({
  moods,
  selectedMood,
  onSelectMood,
  selectedType,
  cartoonAudience,
  onChangeCartoonAudience,
  lengthFilter,
  onChangeLength,
  eraFilter,
  onChangeEra,
  surpriseLoading,
  onTriggerSurprise,
  hasActiveFilters,
  onResetFilters,
}: FilterBarProps) {
  const visibleMoods = moods.filter((m) => {
    if (m.applicableTypes.includes('all')) return true;
    if (selectedType === 'all') return true;
    return m.applicableTypes.includes(selectedType);
  });

  return (
    <section
      aria-label="Refinement filters"
      className="mx-auto max-w-[1400px] px-4 pt-2 pb-1 sm:px-6 lg:px-8"
    >
      <div className="flex flex-col gap-2.5 rounded-2xl border border-white/12 bg-white/[0.03] px-3.5 py-3 backdrop-blur-md sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
          {/* Compact Mood Selector */}
          <label className="sr-only" htmlFor="mood-select">
            Filter by mood
          </label>
          <select
            id="mood-select"
            value={selectedMood}
            onChange={(e) => onSelectMood(e.target.value)}
            className={`min-h-[36px] w-full rounded-full border px-4 py-1 text-xs font-medium transition-colors cursor-pointer focus:outline-none sm:w-auto ${
              selectedMood !== 'all'
                ? 'border-[#F2481B] bg-[#F2481B]/15 text-[#EFE9DC]'
                : 'border-white/14 bg-black/40 text-[#EFE9DC]'
            }`}
          >
            <option value="all" className="bg-[#151412] text-[#EFE9DC]">
              All Moods
            </option>
            {visibleMoods.map((mood) => (
              <option
                key={mood.slug}
                value={mood.slug}
                className="bg-[#151412] text-[#EFE9DC]"
              >
                {mood.name} ({mood.qualifyingCount})
              </option>
            ))}
          </select>

          {/* Compact Era Selector (Recent vs Classics) */}
          <label className="sr-only" htmlFor="era-select">
            Filter by era
          </label>
          <select
            id="era-select"
            value={eraFilter}
            onChange={(e) =>
              onChangeEra(e.target.value as 'all' | 'recent' | '2000s' | 'classic')
            }
            className={`min-h-[36px] w-full rounded-full border px-4 py-1 text-xs font-medium transition-colors cursor-pointer focus:outline-none sm:w-auto ${
              eraFilter !== 'all'
                ? 'border-[#F2481B] bg-[#F2481B]/15 text-[#EFE9DC]'
                : 'border-white/14 bg-black/40 text-[#EFE9DC]'
            }`}
          >
            <option value="all" className="bg-[#151412] text-[#EFE9DC]">
              All Eras
            </option>
            <option value="recent" className="bg-[#151412] text-[#EFE9DC]">
              Recent (2020–2026)
            </option>
            <option value="2000s" className="bg-[#151412] text-[#EFE9DC]">
              2000s–2010s
            </option>
            <option value="classic" className="bg-[#151412] text-[#EFE9DC]">
              Classics (Pre-2000)
            </option>
          </select>

          {/* Length Filter Chips */}
          <div className="flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar rounded-full border border-white/12 bg-black/35 p-1">
            {LENGTH_OPTIONS.map((opt) => {
              const active = lengthFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeLength(opt.id)}
                  className={`min-h-[30px] rounded-full px-3.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white/14 text-[#EFE9DC]'
                      : 'text-[#7C776F] hover:text-[#EFE9DC]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Strict Kids vs Adult Cartoon Guard */}
          {selectedType === 'cartoon' && (
            <div
              aria-label="Animation audience filter"
              className="inline-flex items-center gap-1 rounded-full border border-white/14 bg-black/35 p-1"
            >
              <button
                type="button"
                onClick={() => onChangeCartoonAudience('adult')}
                className={`min-h-[30px] rounded-full px-3.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cartoonAudience === 'adult'
                    ? 'bg-[#F2481B] text-[#EFE9DC]'
                    : 'text-[#7C776F] hover:text-[#EFE9DC]'
                }`}
              >
                Adult Animation
              </button>
              <button
                type="button"
                onClick={() => onChangeCartoonAudience('kids')}
                className={`min-h-[30px] rounded-full px-3.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cartoonAudience === 'kids'
                    ? 'bg-[#F2481B] text-[#EFE9DC]'
                    : 'text-[#7C776F] hover:text-[#EFE9DC]'
                }`}
              >
                Kids &amp; Family
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onTriggerSurprise}
            disabled={surpriseLoading}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-white/16 bg-white/[0.06] px-4 py-1 text-xs font-semibold text-[#EFE9DC] transition-colors hover:border-[#F2481B] hover:text-[#F2481B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{surpriseLoading ? 'Rolling...' : 'Surprise Me'}</span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-2 text-xs font-semibold text-[#F2481B] hover:underline cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
