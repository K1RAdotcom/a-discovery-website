import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { authFetch } from '../lib/firebase.ts';

interface OverviewResponse {
  thresholds: {
    MIN_WOW_SCORE: number;
    MIN_INDEPENDENT_RECOMMENDERS: number;
    TOP_PICKS_COUNT: number;
    PAGE_BATCH_SIZE: number;
  };
  baselines: Record<string, { p95Raw: number; label: string }>;
  tmdbConfigured: boolean;
  qualifyingCount: number;
  filteredOutCount: number;
  filteredOutSamples: Array<{
    id: number;
    title: string;
    type: string;
    year: number;
    normalizedScore: number;
    recommenderCount: number;
  }>;
  pendingCommentsCount: number;
  topByType: Record<
    string,
    Array<{
      id: number;
      title: string;
      year: number;
      normalizedScore: number;
      recommenderCount: number;
      avgConviction: number;
    }>
  >;
}

interface ScoreLabModalProps {
  open: boolean;
  user: User | null;
  onSignIn: () => Promise<unknown>;
  onSignOut: () => Promise<unknown>;
  onClose: () => void;
  onScoresChanged: () => void;
}

export function ScoreLabModal({
  open,
  user,
  onSignIn,
  onSignOut,
  onClose,
  onScoresChanged,
}: ScoreLabModalProps) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [runningBatch, setRunningBatch] = useState(false);
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/wow/overview');
      if (res.ok) {
        setData((await res.json()) as OverviewResponse);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setBatchMessage(null);
    setBatchError(null);
    void loadOverview();
  }, [open]);

  if (!open) return null;

  const handleRunBatch = async () => {
    setRunningBatch(true);
    setBatchError(null);
    setBatchMessage(null);
    try {
      const res = await authFetch('/api/wow/score-batch', { method: 'POST' });
      const json = (await res.json()) as {
        processed?: number;
        updatedTitles?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error ?? 'Batch scoring failed.');
      }
      setBatchMessage(
        json.processed === 0
          ? 'All recommendation comments are already scored.'
          : `Evaluated ${json.processed} comments and refreshed ${json.updatedTitles} titles.`,
      );
      await loadOverview();
      onScoresChanged();
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Batch scoring error.');
    } finally {
      setRunningBatch(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Wow Score Engine"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D0C0B]/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-[#7C776F]/35 bg-[#151412] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#7C776F]/25 pb-4">
          <div>
            <h2 className="text-2xl font-bold text-[#EFE9DC]">
              How the Wow Score Ranks Titles
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close Wow Engine modal"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded text-[#7C776F] hover:text-[#EFE9DC] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading || !data ? (
          <div className="py-12 text-center text-sm text-[#7C776F]">
            Loading scoring thresholds...
          </div>
        ) : (
          <div className="mt-5 space-y-6 text-sm text-[#EFE9DC]/85">
            <div className="rounded-lg border border-[#7C776F]/25 bg-[#0D0C0B] p-4">
              <p className="font-mono text-xs text-[#F2481B]">
                rawScore = avgConviction × √(recommenders) × (1 + 0.65 × unpromptedRatio) + 0.15 × starRating
              </p>
              <p className="mt-2 font-normal text-xs leading-relaxed text-[#7C776F]">
                Scores are normalized independently per content type (Movies, Series, Anime,
                Cartoons) so high-volume anime fandoms never drown out films. Minimum cutoffs
                require{' '}
                <span className="font-mono text-[#EFE9DC]">
                  Wow ≥ {data.thresholds.MIN_WOW_SCORE}
                </span>{' '}
                and{' '}
                <span className="font-mono text-[#EFE9DC]">
                  ≥ {data.thresholds.MIN_INDEPENDENT_RECOMMENDERS} independent voices
                </span>
                .
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#7C776F]/25 bg-[#0D0C0B] p-4">
                <p className="text-xs text-[#7C776F]">Qualifying Titles</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#EFE9DC]">
                  {data.qualifyingCount}
                </p>
                <p className="mt-1 font-normal text-xs text-[#7C776F]">
                  Live AniList enrichment active · TMDB key{' '}
                  {data.tmdbConfigured ? 'connected' : 'optional (using catalog cache)'}
                </p>
              </div>

              <div className="rounded-lg border border-[#7C776F]/25 bg-[#0D0C0B] p-4">
                <p className="text-xs text-[#7C776F]">Filtered Out Below Cutoff</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#F2481B]">
                  {data.filteredOutCount}
                </p>
                {data.filteredOutSamples.length > 0 && (
                  <p className="mt-1 font-normal text-xs text-[#7C776F]">
                    Excluded:{' '}
                    {data.filteredOutSamples
                      .map(
                        (s) =>
                          `${s.title} (${s.normalizedScore.toFixed(1)}, ${s.recommenderCount} voices)`,
                      )
                      .join(', ')}
                  </p>
                )}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold tracking-wider text-[#7C776F] uppercase">
                Normalized Top 3 Per Format
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {(['movie', 'series', 'anime', 'cartoon'] as const).map((t) => (
                  <div
                    key={t}
                    className="rounded-lg border border-[#7C776F]/20 bg-[#0D0C0B] p-3.5"
                  >
                    <p className="font-mono text-xs uppercase text-[#F2481B]">
                      {data.baselines[t]?.label ?? t} (p95 baseline{' '}
                      {data.baselines[t]?.p95Raw})
                    </p>
                    <ul className="mt-2 space-y-1.5 text-xs">
                      {(data.topByType[t] ?? []).map((entry) => (
                        <li
                          key={entry.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate text-[#EFE9DC]">
                            {entry.title} ({entry.year})
                          </span>
                          <span className="font-mono tabular-nums text-[#7C776F]">
                            {entry.normalizedScore.toFixed(1)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-[#7C776F]/25 bg-[#0D0C0B] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-[#EFE9DC]">
                    Gemini Conviction Batch Scorer
                  </h3>
                  <p className="mt-0.5 font-normal text-xs text-[#7C776F]">
                    Pending unscored comments:{' '}
                    <span className="font-mono text-[#EFE9DC]">
                      {data.pendingCommentsCount}
                    </span>
                  </p>
                </div>

                {user ? (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={runningBatch}
                      onClick={() => void handleRunBatch()}
                      className="inline-flex min-h-[40px] items-center gap-2 bg-[#F2481B] px-4 py-2 text-xs font-semibold text-[#EFE9DC] hover:opacity-90 disabled:opacity-50 cursor-pointer rounded-full"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {runningBatch ? 'Scoring Batch...' : 'Run Scoring Batch'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onSignOut()}
                      className="min-h-[40px] border border-[#7C776F]/35 px-3 py-2 text-xs font-semibold text-[#7C776F] hover:text-[#EFE9DC] cursor-pointer rounded-full"
                    >
                      Sign out
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    className="min-h-[40px] border border-[#F2481B] px-4 py-2 text-xs font-semibold text-[#F2481B] hover:bg-[#F2481B] hover:text-[#EFE9DC] cursor-pointer rounded-full"
                  >
                    Sign in with Google
                  </button>
                )}
              </div>

              {batchMessage && (
                <p className="mt-2.5 text-xs text-[#F2481B]">{batchMessage}</p>
              )}
              {batchError && (
                <p className="mt-2.5 text-xs text-[#F2481B]">{batchError}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
