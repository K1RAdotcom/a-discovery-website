import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { comments, moods, titleMoods, titles, wowScores } from './schema.ts';
import { SEED_TITLES, type SeedTitle } from './seedData.ts';
import { SEED_TITLES_MORE } from './seedDataMore.ts';
import { MOOD_DEFINITIONS } from '../lib/wow/constants.ts';
import { computeTitleWowScore } from '../lib/wow/scorer.ts';

export async function runSeed(): Promise<{ moodsCount: number; titlesCount: number }> {
  // 1. Upsert all Mood definitions
  const moodSlugToId = new Map<string, number>();

  for (const moodDef of MOOD_DEFINITIONS) {
    const existing = await db
      .select()
      .from(moods)
      .where(eq(moods.slug, moodDef.slug))
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(moods)
        .set({
          name: moodDef.name,
          tagline: moodDef.tagline,
          applicableTypesJson: JSON.stringify(moodDef.applicableTypes),
          sortOrder: moodDef.sortOrder,
        })
        .where(eq(moods.id, existing[0].id));
      moodSlugToId.set(moodDef.slug, existing[0].id);
    } else {
      const inserted = await db
        .insert(moods)
        .values({
          slug: moodDef.slug,
          name: moodDef.name,
          tagline: moodDef.tagline,
          applicableTypesJson: JSON.stringify(moodDef.applicableTypes),
          sortOrder: moodDef.sortOrder,
        })
        .returning();
      moodSlugToId.set(moodDef.slug, inserted[0].id);
    }
  }

  // 2. Combine curated starter titles
  const allSeedTitles: SeedTitle[] = [...SEED_TITLES, ...SEED_TITLES_MORE];

  for (const item of allSeedTitles) {
    const existingTitle = await db
      .select()
      .from(titles)
      .where(eq(titles.slug, item.slug))
      .limit(1);

    let titleId: number;
    const existingArt = existingTitle[0];
    const titleValues = {
      slug: item.slug,
      tmdbId: item.tmdbId ?? null,
      anilistId: item.anilistId ?? null,
      type: item.type,
      audienceTier: item.audienceTier,
      title: item.title,
      year: item.year,
      posterUrl: existingArt?.posterUrl ?? item.posterUrl,
      backdropUrl: existingArt?.backdropUrl ?? item.backdropUrl,
      paletteAccent: item.paletteAccent,
      synopsis: item.synopsis,
      runtimeMinutes: item.runtimeMinutes ?? null,
      episodes: item.episodes ?? null,
      seasons: item.seasons ?? null,
      status: item.status,
      subDub: item.subDub ?? null,
      whereToWatchJson: JSON.stringify(item.whereToWatch),
      whereItGetsGood: item.whereItGetsGood ?? null,
      castJson: JSON.stringify(item.cast),
      trailerUrl: item.trailerUrl,
      genresJson: JSON.stringify(item.genres),
      directorOrCreator: item.directorOrCreator,
      starRating: item.starRating,
      isSeed: true,
      updatedAt: new Date(),
    };

    if (existingTitle.length > 0) {
      titleId = existingTitle[0].id;
      await db.update(titles).set(titleValues).where(eq(titles.id, titleId));
    } else {
      const inserted = await db.insert(titles).values(titleValues).returning();
      titleId = inserted[0].id;
    }

    // Refresh seed mood links for this title
    await db.delete(titleMoods).where(eq(titleMoods.titleId, titleId));
    for (const m of item.moods) {
      const moodId = moodSlugToId.get(m.slug);
      if (moodId) {
        await db.insert(titleMoods).values({
          titleId,
          moodId,
          strength: m.strength,
          whyPeopleLoveIt: m.whyPeopleLoveIt,
        });
      }
    }

    // Refresh seed comments (keep any user-submitted non-seed comments intact!)
    const existingComments = await db
      .select()
      .from(comments)
      .where(eq(comments.titleId, titleId));

    const hasLiveComments = existingComments.some((c) => !c.isSeed);
    if (!hasLiveComments) {
      await db.delete(comments).where(eq(comments.titleId, titleId));
      for (const c of item.comments) {
        await db.insert(comments).values({
          titleId,
          source: c.source,
          authorHandle: c.authorHandle,
          text: c.text,
          commentType: c.commentType,
          isUnprompted: c.isUnprompted,
          conviction: c.conviction,
          reasonsJson: JSON.stringify(c.reasons),
          moodTagsJson: JSON.stringify(c.moodTags),
          isSeed: true,
          scoredAt: new Date(),
        });
      }
    }

    // Compute and store normalized WowScore from all comments for this title
    const currentComments = await db
      .select()
      .from(comments)
      .where(eq(comments.titleId, titleId));

    const scoredSignals = currentComments
      .filter((c) => c.conviction !== null)
      .map((c) => ({
        text: c.text,
        source: c.source,
        authorHandle: c.authorHandle,
        isUnprompted: c.isUnprompted,
        conviction: c.conviction ?? 5,
      }));

    const wowResult = computeTitleWowScore(item.type, scoredSignals, item.starRating);

    await db
      .insert(wowScores)
      .values({
        titleId,
        rawScore: wowResult.rawScore,
        normalizedScore: wowResult.normalizedScore,
        recommenderCount: wowResult.recommenderCount,
        avgConviction: wowResult.avgConviction,
        unpromptedRatio: wowResult.unpromptedRatio,
        topQuote: wowResult.topQuote,
        topQuoteSource: wowResult.topQuoteSource,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: wowScores.titleId,
        set: {
          rawScore: wowResult.rawScore,
          normalizedScore: wowResult.normalizedScore,
          recommenderCount: wowResult.recommenderCount,
          avgConviction: wowResult.avgConviction,
          unpromptedRatio: wowResult.unpromptedRatio,
          topQuote: wowResult.topQuote,
          topQuoteSource: wowResult.topQuoteSource,
          updatedAt: new Date(),
        },
      });
  }

  return { moodsCount: moodSlugToId.size, titlesCount: allSeedTitles.length };
}

// Allow running directly via `npx tsx src/db/seed.ts`
const isDirectRun = process.argv[1]?.endsWith('seed.ts');
if (isDirectRun) {
  runSeed()
    .then((res) => {
      console.log(`WOW seed complete: ${res.moodsCount} moods, ${res.titlesCount} titles.`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('WOW seed failed:', err);
      process.exit(1);
    });
}
