import { useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, Check, Play, Send, X } from 'lucide-react';
import { motion } from 'motion/react';
import type { TitleDetailDTO } from '../types/wow.ts';
import { PosterArtwork } from './PosterArtwork.tsx';
import { authFetch } from '../lib/firebase.ts';
import type { User } from 'firebase/auth';

interface TitleDetailViewProps {
  slug: string;
  user: User | null;
  onSignIn: () => Promise<unknown>;
  isInWatchlist: (slug: string) => boolean;
  onToggleWatchlist: (detail: TitleDetailDTO) => void;
  onSelectTitle: (slug: string) => void;
  onClose: () => void;
  onScoreUpdated: () => void;
}

export function TitleDetailView({
  slug,
  user,
  onSignIn,
  isInWatchlist,
  onToggleWatchlist,
  onSelectTitle,
  onClose,
  onScoreUpdated,
}: TitleDetailViewProps) {
  const [detail, setDetail] = useState<TitleDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTrailer, setShowTrailer] = useState(false);

  const [recText, setRecText] = useState('');
  const [recSource, setRecSource] = useState('WOW Community');
  const [isUnprompted, setIsUnprompted] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadDetail = async (targetSlug: string) => {
    setLoading(true);
    setError(null);
    setShowTrailer(false);
    setSubmitMessage(null);
    setSubmitError(null);

    try {
      const res = await fetch(`/api/titles/${encodeURIComponent(targetSlug)}`);
      if (!res.ok) {
        throw new Error(
          res.status === 404 ? 'Title not found in archive.' : 'Failed to load title details.',
        );
      }
      const data = (await res.json()) as { title: TitleDetailDTO };
      setDetail(data.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load title details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDetail(slug);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [slug]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showTrailer) {
          setShowTrailer(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, showTrailer]);

  useEffect(() => {
    if (!detail) return;
    const prevTitle = document.title;
    document.title = `${detail.title} (${detail.year}) — WOW`;

    const schemaType = detail.type === 'movie' ? 'Movie' : 'TVSeries';
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': schemaType,
      name: detail.title,
      datePublished: String(detail.year),
      description: detail.synopsis,
      genre: detail.genres,
      director: detail.directorOrCreator
        ? { '@type': 'Person', name: detail.directorOrCreator }
        : undefined,
      numberOfSeasons: detail.seasons ?? undefined,
      numberOfEpisodes: detail.episodes ?? undefined,
    };

    const existingScript = document.getElementById('wow-title-jsonld');
    if (existingScript) existingScript.remove();

    const script = document.createElement('script');
    script.id = 'wow-title-jsonld';
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(jsonLd);
    document.head.appendChild(script);

    return () => {
      document.title = prevTitle;
      const el = document.getElementById('wow-title-jsonld');
      if (el) el.remove();
    };
  }, [detail]);

  const handleSubmitRecommendation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmitError(null);
    setSubmitMessage(null);

    if (recText.trim().length < 10) {
      setSubmitError('Write at least 10 characters explaining why this title stayed with you.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch('/api/wow/comment', {
        method: 'POST',
        body: JSON.stringify({
          titleId: detail.id,
          text: recText.trim(),
          source: recSource,
          isUnprompted,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        evaluation?: { conviction: number; reasons: string[] } | null;
        wowScore?: { normalizedScore: number };
      };
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to evaluate recommendation.');
      }

      setRecText('');
      const conv = data.evaluation?.conviction ?? 0;
      const newWow = data.wowScore?.normalizedScore ?? detail.wowScore;
      setSubmitMessage(
        `Scored conviction ${conv.toFixed(1)}/10 · Updated Wow Score to ${newWow.toFixed(1)}.`,
      );
      await loadDetail(slug);
      onScoreUpdated();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit recommendation right now.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-8 w-36 animate-pulse rounded bg-[#151412]" />
        <div className="mt-8 grid gap-10 md:grid-cols-[280px_1fr]">
          <div className="aspect-[3/4] animate-pulse rounded bg-[#151412]" />
          <div className="space-y-4">
            <div className="h-12 w-2/3 animate-pulse rounded bg-[#151412]" />
            <div className="h-4 w-full animate-pulse rounded bg-[#151412]" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-[#151412]" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-20 text-center sm:px-6 lg:px-8">
        <p className="text-2xl font-bold text-[#EFE9DC]">
          {error ?? 'Title could not be loaded.'}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-6 min-h-[42px] border border-[#F2481B] px-5 py-2 text-xs font-semibold text-[#F2481B] cursor-pointer rounded-full"
        >
          Return to Lobby
        </button>
      </div>
    );
  }

  const saved = isInWatchlist(detail.slug);
  const backdropSource = detail.backdropUrl ?? detail.posterUrl;
  const isEpisodic = detail.type !== 'movie' && detail.episodes !== null;

  return (
    <motion.article
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="relative min-h-screen pb-20"
    >
      {/* Full-Bleed Real Film Backdrop (No AI background, loads immediately) */}
      <div className="relative h-[48vh] min-h-[340px] max-h-[520px] w-full overflow-hidden bg-[#0D0C0B]">
        {backdropSource && (
          <img
            src={backdropSource}
            alt=""
            aria-hidden="true"
            loading="eager"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-50"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0D0C0B]/35 via-[#0D0C0B]/65 to-[#0D0C0B]" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0D0C0B]/90 via-transparent to-[#0D0C0B]/70" />

        {/* Back Navigation */}
        <div className="absolute top-6 left-0 right-0 z-10 mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#7C776F]/40 bg-[#0D0C0B]/80 px-4 py-2 text-xs font-semibold text-[#EFE9DC] backdrop-blur-md transition-colors hover:border-[#F2481B] hover:text-[#F2481B] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Discovery</span>
          </button>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto -mt-40 max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[260px_1fr] lg:grid-cols-[290px_1fr] lg:gap-12">
          {/* Left Poster Column */}
          <div>
            <div className="overflow-hidden rounded-xl border border-[#7C776F]/30 bg-[#151412]">
              <PosterArtwork
                title={detail.title}
                year={detail.year}
                posterUrl={detail.posterUrl}
                priority
              />
            </div>

            {/* Action Buttons */}
            <div className="mt-4 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => onToggleWatchlist(detail)}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  saved
                    ? 'border-[#F2481B] bg-[#F2481B] text-[#EFE9DC]'
                    : 'border-[#7C776F]/40 bg-[#151412] text-[#EFE9DC] hover:border-[#F2481B]'
                }`}
              >
                {saved ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Saved to Watchlist</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="h-4 w-4" aria-hidden="true" />
                    <span>Save to Watchlist</span>
                  </>
                )}
              </button>

              {detail.trailerUrl && (
                <button
                  type="button"
                  onClick={() => setShowTrailer((prev) => !prev)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#7C776F]/35 bg-[#151412] px-4 py-2.5 text-sm font-semibold text-[#EFE9DC]/90 transition-colors hover:border-[#EFE9DC]/60 hover:text-[#EFE9DC] cursor-pointer"
                >
                  <Play className="h-4 w-4 text-[#F2481B]" aria-hidden="true" />
                  <span>{showTrailer ? 'Hide Trailer' : 'Watch Trailer'}</span>
                </button>
              )}
            </div>

            {/* Where to Watch */}
            <div className="mt-6 border-t border-[#7C776F]/25 pt-4">
              <h3 className="text-xs font-bold tracking-wider text-[#7C776F] uppercase">
                Where to Watch
              </h3>
              <p className="mt-2 font-normal text-sm text-[#EFE9DC]">
                {detail.whereToWatch.length > 0
                  ? detail.whereToWatch.join(' · ')
                  : 'Check local rental listings'}
              </p>
            </div>
          </div>

          {/* Right Editorial Metadata Column */}
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#EFE9DC]/85">
              <span className="font-mono tabular-nums text-[#F2481B] font-semibold">
                Wow {detail.wowScore.toFixed(1)}
              </span>
              <span className="text-[#7C776F]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums">{detail.year}</span>
              <span className="text-[#7C776F]" aria-hidden="true">
                ·
              </span>
              <span className="capitalize">
                {detail.type === 'cartoon'
                  ? detail.audienceTier === 'kids'
                    ? 'Family & Kids Cartoon'
                    : 'Adult Animation'
                  : detail.type}
              </span>
              {detail.runtimeMinutes && (
                <>
                  <span className="text-[#7C776F]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums">
                    {Math.floor(detail.runtimeMinutes / 60)}h {detail.runtimeMinutes % 60}m
                  </span>
                </>
              )}
              {isEpisodic && (
                <>
                  <span className="text-[#7C776F]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums">
                    {detail.seasons ?? 1} {(detail.seasons ?? 1) === 1 ? 'season' : 'seasons'} ·{' '}
                    {detail.episodes} episodes
                  </span>
                  <span className="text-[#7C776F]" aria-hidden="true">
                    ·
                  </span>
                  <span className="capitalize">{detail.status}</span>
                </>
              )}
              {detail.subDub && (
                <>
                  <span className="text-[#7C776F]" aria-hidden="true">
                    ·
                  </span>
                  <span>{detail.subDub}</span>
                </>
              )}
            </div>

            <h1 className="mt-3 font-display text-5xl font-bold uppercase leading-[0.94] tracking-tight text-[#EFE9DC] text-balance sm:text-6xl">
              {detail.title}
            </h1>

            {detail.directorOrCreator && (
              <p className="mt-2 font-normal text-sm text-[#7C776F]">
                Created by{' '}
                <span className="font-semibold text-[#EFE9DC]">
                  {detail.directorOrCreator}
                </span>
                {detail.genres.length > 0 && ` · ${detail.genres.join(' · ')}`}
              </p>
            )}

            {/* Embedded Trailer */}
            {showTrailer && detail.trailerUrl && (
              <div className="mt-6 overflow-hidden rounded-xl border border-[#7C776F]/30 bg-black">
                <div className="flex items-center justify-between border-b border-[#7C776F]/25 px-4 py-2 text-xs text-[#7C776F]">
                  <span>Official Trailer</span>
                  <button
                    type="button"
                    onClick={() => setShowTrailer(false)}
                    className="inline-flex items-center gap-1 font-semibold text-[#EFE9DC]/85 hover:text-[#EFE9DC] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" /> Close
                  </button>
                </div>
                <div className="aspect-video w-full">
                  <iframe
                    src={`${detail.trailerUrl}?autoplay=1`}
                    title={`${detail.title} trailer`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                </div>
              </div>
            )}

            {/* Synopsis */}
            <p className="mt-6 max-w-2xl font-normal text-base leading-relaxed text-[#EFE9DC]/85">
              {detail.synopsis}
            </p>

            {/* "Where It Gets Good" */}
            {detail.whereItGetsGood && (
              <div className="mt-6 rounded-xl border border-[#7C776F]/30 bg-[#151412] p-5">
                <h2 className="text-xs font-bold tracking-wider text-[#F2481B] uppercase">
                  Where It Gets Good
                </h2>
                <p className="mt-2 font-normal text-sm leading-relaxed text-[#EFE9DC]">
                  {detail.whereItGetsGood}
                </p>
              </div>
            )}

            {/* Mood Signatures */}
            <div className="mt-8 border-t border-[#7C776F]/25 pt-6">
              <h2 className="text-xs font-bold tracking-wider text-[#7C776F] uppercase">
                Why People Rave About It
              </h2>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                {detail.moods.map((m) => (
                  <div
                    key={m.slug}
                    className="rounded-xl border border-[#7C776F]/20 bg-[#151412] p-4"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#F2481B]">{m.name}</span>
                      <span className="font-mono tabular-nums text-[#7C776F]">
                        {Math.round(m.strength * 100)}% fit
                      </span>
                    </div>
                    <p className="mt-1.5 font-normal text-sm leading-snug text-[#EFE9DC]/85">
                      {m.whyPeopleLoveIt}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Cast */}
            {detail.cast.length > 0 && (
              <div className="mt-8 border-t border-[#7C776F]/25 pt-6">
                <h2 className="text-xs font-bold tracking-wider text-[#7C776F] uppercase">
                  Principal Cast
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {detail.cast.map((member, i) => (
                    <div key={i} className="text-sm">
                      <p className="font-semibold text-[#EFE9DC]">{member.name}</p>
                      <p className="font-normal text-xs text-[#7C776F]">{member.role}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Community Conviction Quotes */}
            <div className="mt-8 border-t border-[#7C776F]/25 pt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wider text-[#7C776F] uppercase">
                  Independent Recommendations ({detail.recommenderCount})
                </h2>
                <span className="font-mono text-xs tabular-nums text-[#7C776F]">
                  Avg conviction {detail.avgConviction.toFixed(1)}/10 ·{' '}
                  {Math.round(detail.unpromptedRatio * 100)}% unprompted
                </span>
              </div>

              <div className="mt-4 space-y-4">
                {detail.comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[#7C776F]/20 bg-[#151412] p-4"
                  >
                    <p className="font-normal text-sm italic leading-relaxed text-[#EFE9DC]">
                      “{c.text}”
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#7C776F]">
                      <span>
                        {c.authorHandle} · {c.source}
                        {c.isUnprompted ? ' · Unprompted' : ''}
                      </span>
                      <span className="font-mono tabular-nums text-[#F2481B]">
                        Conviction {(c.conviction ?? 0).toFixed(1)}/10
                      </span>
                    </div>
                    {c.reasons.length > 0 && (
                      <p className="mt-1.5 text-xs text-[#7C776F]/80">
                        Extracted signals: {c.reasons.join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Add Live Recommendation */}
              <div className="mt-6 rounded-xl border border-[#7C776F]/25 bg-[#151412] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-[#EFE9DC]">
                      Did this floor you? Add your conviction.
                    </h3>
                    <p className="mt-0.5 font-normal text-xs text-[#7C776F]">
                      Our Wow Engine scores recommendation intensity and updates this
                      title’s rank live.
                    </p>
                  </div>

                  {!user && (
                    <button
                      type="button"
                      onClick={() => void onSignIn()}
                      className="min-h-[40px] rounded-full border border-[#F2481B] px-4 py-2 text-xs font-semibold text-[#F2481B] hover:bg-[#F2481B] hover:text-[#EFE9DC] cursor-pointer whitespace-nowrap"
                    >
                      Sign in with Google to Post
                    </button>
                  )}
                </div>

                {user && (
                  <form onSubmit={handleSubmitRecommendation} className="mt-4 space-y-3">
                    <textarea
                      rows={3}
                      value={recText}
                      onChange={(e) => setRecText(e.target.value)}
                      placeholder="Write honestly why someone should watch this (e.g., 'Go in blind—the ending stayed with me for days')..."
                      className="w-full rounded-lg border border-[#7C776F]/35 bg-[#0D0C0B] p-3 text-sm text-[#EFE9DC] placeholder:text-[#7C776F] focus:border-[#F2481B] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#EFE9DC]/85">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isUnprompted}
                            onChange={(e) => setIsUnprompted(e.target.checked)}
                            className="accent-[#F2481B]"
                          />
                          <span>I recommend this unprompted</span>
                        </label>
                        <select
                          aria-label="Recommendation source"
                          value={recSource}
                          onChange={(e) => setRecSource(e.target.value)}
                          className="rounded border border-[#7C776F]/35 bg-[#0D0C0B] px-2.5 py-1.5 text-xs text-[#EFE9DC]"
                        >
                          <option value="WOW Community">WOW Community</option>
                          <option value="Letterboxd">Letterboxd</option>
                          <option value="Reddit">Reddit</option>
                          <option value="AniList">AniList</option>
                        </select>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex min-h-[40px] items-center gap-2 bg-[#F2481B] px-4 py-2 text-xs font-semibold text-[#EFE9DC] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer rounded-full"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{submitting ? 'Scoring...' : 'Submit & Score'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {submitMessage && (
                  <p className="mt-3 text-xs text-[#F2481B]">{submitMessage}</p>
                )}
                {submitError && (
                  <p className="mt-3 text-xs text-[#F2481B]">{submitError}</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Similar Qualifying Titles */}
        {detail.similarTitles.length > 0 && (
          <section className="mt-16 border-t border-[#7C776F]/25 pt-10">
            <h2 className="text-2xl font-bold text-[#EFE9DC]">
              If This Hit the Spot
            </h2>
            <div className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-4">
              {detail.similarTitles.map((sim) => (
                <button
                  key={sim.id}
                  type="button"
                  onClick={() => onSelectTitle(sim.slug)}
                  className="group text-left cursor-pointer"
                >
                  <div className="overflow-hidden rounded-lg border border-[#7C776F]/25 transition-transform duration-200 group-hover:-translate-y-1 group-hover:border-[#F2481B]">
                    <PosterArtwork
                      title={sim.title}
                      year={sim.year}
                      posterUrl={sim.posterUrl}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs font-normal text-[#7C776F]">
                    <span className="font-mono tabular-nums">{sim.year}</span>
                    <span className="font-mono font-semibold tabular-nums text-[#F2481B]">
                      {sim.wowScore.toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-1 text-base font-semibold text-[#EFE9DC] group-hover:text-[#F2481B] line-clamp-1">
                    {sim.title}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </motion.article>
  );
}
