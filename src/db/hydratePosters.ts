import * as dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { titles } from './schema.ts';
import { resolveTitleArtwork } from '../lib/external/posters.ts';
import type { ContentType } from '../lib/wow/constants.ts';

dotenv.config();

async function hydrateAllPosters() {
  const allTitles = await db.select().from(titles);
  console.log(`Hydrating artwork for ${allTitles.length} titles...`);

  let updated = 0;
  // Process in small batches of 5 so external APIs stay happy
  for (let i = 0; i < allTitles.length; i += 5) {
    const batch = allTitles.slice(i, i + 5);
    await Promise.all(
      batch.map(async (t) => {
        const needsPoster = !t.posterUrl || t.posterUrl.startsWith('/src/assets/');
        const needsBackdrop = !t.backdropUrl || t.backdropUrl.startsWith('/src/assets/');
        if (!needsPoster && !needsBackdrop) return;

        const art = await resolveTitleArtwork({
          title: t.title,
          year: t.year,
          type: t.type as ContentType,
          tmdbId: t.tmdbId,
          anilistId: t.anilistId,
        });

        const safeCurrentPoster = needsPoster ? null : t.posterUrl;
        const safeCurrentBackdrop = needsBackdrop ? null : t.backdropUrl;
        const nextPoster = art.posterUrl ?? safeCurrentPoster;
        const nextBackdrop = art.backdropUrl ?? safeCurrentBackdrop ?? nextPoster;

        if (nextPoster !== t.posterUrl || nextBackdrop !== t.backdropUrl) {
          await db
            .update(titles)
            .set({
              posterUrl: nextPoster,
              backdropUrl: nextBackdrop,
              updatedAt: new Date(),
            })
            .where(eq(titles.id, t.id));
          updated++;
        }
      }),
    );
  }

  console.log(`Poster hydration complete: ${updated} titles updated with live artwork.`);
  process.exit(0);
}

hydrateAllPosters().catch((err) => {
  console.error('Poster hydration error:', err);
  process.exit(1);
});
