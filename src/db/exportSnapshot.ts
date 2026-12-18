import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { comments, moods, titleMoods, titles, wowScores } from './schema.ts';
import { WOW_THRESHOLDS } from '../lib/wow/constants.ts';

dotenv.config();

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function exportCatalogSnapshot() {
  const [baseRows, allMoods, allTitleMoods, allComments] = await Promise.all([
    db
      .select({ title: titles, wow: wowScores })
      .from(titles)
      .innerJoin(wowScores, eq(titles.id, wowScores.titleId))
      .orderBy(
        desc(wowScores.normalizedScore),
        desc(wowScores.recommenderCount),
        desc(titles.starRating),
      ),
    db.select().from(moods).orderBy(moods.sortOrder),
    db.select().from(titleMoods),
    db.select().from(comments).orderBy(desc(comments.conviction)),
  ]);

  const moodById = new Map(allMoods.map((m) => [m.id, m]));
  const moodsByTitleId = new Map<
    number,
    Array<{ slug: string; name: string; strength: number; whyPeopleLoveIt: string }>
  >();
  for (const tm of allTitleMoods) {
    const m = moodById.get(tm.moodId);
    if (!m) continue;
    const arr = moodsByTitleId.get(tm.titleId) ?? [];
    arr.push({
      slug: m.slug,
      name: m.name,
      strength: tm.strength,
      whyPeopleLoveIt: tm.whyPeopleLoveIt,
    });
    moodsByTitleId.set(tm.titleId, arr);
  }

  const commentsByTitleId = new Map<number, typeof allComments>();
  for (const c of allComments) {
    const arr = commentsByTitleId.get(c.titleId) ?? [];
    if (arr.length < 4) {
      arr.push(c);
      commentsByTitleId.set(c.titleId, arr);
    }
  }

  const records = [];
  for (const row of baseRows) {
    const t = row.title;
    const w = row.wow;
    if (
      w.normalizedScore < WOW_THRESHOLDS.MIN_WOW_SCORE ||
      w.recommenderCount < WOW_THRESHOLDS.MIN_INDEPENDENT_RECOMMENDERS
    ) {
      continue;
    }

    const linkedMoods = moodsByTitleId.get(t.id) ?? [];
    const titleComments = (commentsByTitleId.get(t.id) ?? []).map((c) => ({
      id: c.id,
      source: c.source,
      authorHandle: c.authorHandle,
      text: c.text,
      commentType: c.commentType,
      isUnprompted: c.isUnprompted,
      conviction: c.conviction,
      reasons: safeJson<string[]>(c.reasonsJson, []),
      moodTags: safeJson<string[]>(c.moodTagsJson, []),
      isSeed: c.isSeed,
      scoredAt: c.scoredAt,
    }));

    records.push({
      id: t.id,
      slug: t.slug,
      tmdbId: t.tmdbId,
      anilistId: t.anilistId,
      type: t.type,
      audienceTier: t.audienceTier,
      title: t.title,
      year: t.year,
      posterUrl: t.posterUrl,
      backdropUrl: t.backdropUrl,
      paletteAccent: t.paletteAccent,
      synopsis: t.synopsis,
      directorOrCreator: t.directorOrCreator,
      runtimeMinutes: t.runtimeMinutes,
      episodes: t.episodes,
      seasons: t.seasons,
      status: t.status,
      subDub: t.subDub,
      starRating: t.starRating,
      wowScore: Number(w.normalizedScore.toFixed(1)),
      rawScore: w.rawScore,
      recommenderCount: w.recommenderCount,
      avgConviction: Number(w.avgConviction.toFixed(1)),
      unpromptedRatio: w.unpromptedRatio,
      whyPeopleLoveIt: linkedMoods[0]?.whyPeopleLoveIt ?? w.topQuote,
      topQuote: w.topQuote,
      topQuoteSource: w.topQuoteSource,
      moods: linkedMoods,
      genres: safeJson<string[]>(t.genresJson, []),
      whereToWatch: safeJson<string[]>(t.whereToWatchJson, []),
      whereItGetsGood: t.whereItGetsGood,
      cast: safeJson<Array<{ name: string; role: string }>>(t.castJson, []),
      trailerUrl: t.trailerUrl,
      comments: titleComments,
    });
  }

  const outDir = path.resolve(process.cwd(), 'src/data');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'catalog.json.gz');
  const payload = JSON.stringify({
    moods: allMoods.map((m) => ({
      id: m.id,
      slug: m.slug,
      name: m.name,
      tagline: m.tagline,
      applicableTypes: safeJson<string[]>(m.applicableTypesJson, ['all']),
      sortOrder: m.sortOrder,
    })),
    titles: records,
  });

  const gz = zlib.gzipSync(Buffer.from(payload, 'utf8'), { level: 9 });
  fs.writeFileSync(outFile, gz);
  console.log(
    `Exported ${records.length} titles to ${outFile} (${(gz.length / 1024).toFixed(1)} KB gzipped).`,
  );
  process.exit(0);
}

exportCatalogSnapshot().catch((err) => {
  console.error('Snapshot export failed:', err);
  process.exit(1);
});
