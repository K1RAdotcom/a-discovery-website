import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const titles = pgTable(
  'titles',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    tmdbId: integer('tmdb_id'),
    anilistId: integer('anilist_id'),
    type: text('type').notNull(), // 'movie' | 'series' | 'anime' | 'cartoon'
    audienceTier: text('audience_tier').notNull().default('general'), // 'general' | 'adult' | 'kids'
    title: text('title').notNull(),
    year: integer('year').notNull(),
    posterUrl: text('poster_url'),
    backdropUrl: text('backdrop_url'),
    paletteAccent: text('palette_accent').notNull().default('#E5A93C'),
    synopsis: text('synopsis').notNull(),
    runtimeMinutes: integer('runtime_minutes'),
    episodes: integer('episodes'),
    seasons: integer('seasons'),
    status: text('status').notNull().default('released'), // 'released' | 'finished' | 'ongoing'
    subDub: text('sub_dub'), // 'Sub & Dub' | 'Sub Only' | 'Dub Available' | null
    whereToWatchJson: text('where_to_watch_json').notNull().default('[]'),
    whereItGetsGood: text('where_it_gets_good'),
    castJson: text('cast_json').notNull().default('[]'),
    trailerUrl: text('trailer_url'),
    genresJson: text('genres_json').notNull().default('[]'),
    directorOrCreator: text('director_or_creator'),
    starRating: real('star_rating').notNull().default(7.5),
    isSeed: boolean('is_seed').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('titles_type_idx').on(table.type),
    index('titles_year_idx').on(table.year),
    index('titles_audience_idx').on(table.audienceTier),
  ],
);

export const moods = pgTable('moods', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  applicableTypesJson: text('applicable_types_json').notNull().default('["all"]'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const titleMoods = pgTable(
  'title_moods',
  {
    id: serial('id').primaryKey(),
    titleId: integer('title_id')
      .notNull()
      .references(() => titles.id, { onDelete: 'cascade' }),
    moodId: integer('mood_id')
      .notNull()
      .references(() => moods.id, { onDelete: 'cascade' }),
    strength: real('strength').notNull().default(0.85),
    whyPeopleLoveIt: text('why_people_love_it').notNull(),
  },
  (table) => [
    uniqueIndex('title_moods_unique_idx').on(table.titleId, table.moodId),
    index('title_moods_mood_idx').on(table.moodId),
  ],
);

export const comments = pgTable(
  'comments',
  {
    id: serial('id').primaryKey(),
    titleId: integer('title_id')
      .notNull()
      .references(() => titles.id, { onDelete: 'cascade' }),
    source: text('source').notNull(),
    authorHandle: text('author_handle').notNull(),
    text: text('text').notNull(),
    commentType: text('comment_type').notNull().default('unprompted'), // 'unprompted' | 'thread_reply' | 'review'
    isUnprompted: boolean('is_unprompted').notNull().default(true),
    conviction: real('conviction'),
    reasonsJson: text('reasons_json').notNull().default('[]'),
    moodTagsJson: text('mood_tags_json').notNull().default('[]'),
    isSeed: boolean('is_seed').notNull().default(true),
    scoredAt: timestamp('scored_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('comments_title_idx').on(table.titleId)],
);

export const wowScores = pgTable(
  'wow_scores',
  {
    id: serial('id').primaryKey(),
    titleId: integer('title_id')
      .notNull()
      .unique()
      .references(() => titles.id, { onDelete: 'cascade' }),
    rawScore: real('raw_score').notNull(),
    normalizedScore: real('normalized_score').notNull(),
    recommenderCount: integer('recommender_count').notNull(),
    avgConviction: real('avg_conviction').notNull(),
    unpromptedRatio: real('unprompted_ratio').notNull(),
    topQuote: text('top_quote').notNull(),
    topQuoteSource: text('top_quote_source').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('wow_scores_norm_idx').on(table.normalizedScore)],
);

export const externalCache = pgTable('external_cache', {
  id: serial('id').primaryKey(),
  cacheKey: text('cache_key').notNull().unique(),
  provider: text('provider').notNull(), // 'anilist' | 'tmdb'
  payloadJson: text('payload_json').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const titlesRelations = relations(titles, ({ many, one }) => ({
  titleMoods: many(titleMoods),
  comments: many(comments),
  wowScore: one(wowScores, {
    fields: [titles.id],
    references: [wowScores.titleId],
  }),
}));

export const moodsRelations = relations(moods, ({ many }) => ({
  titleMoods: many(titleMoods),
}));

export const titleMoodsRelations = relations(titleMoods, ({ one }) => ({
  title: one(titles, {
    fields: [titleMoods.titleId],
    references: [titles.id],
  }),
  mood: one(moods, {
    fields: [titleMoods.moodId],
    references: [moods.id],
  }),
}));

export const commentsRelations = relations(comments, ({ one }) => ({
  title: one(titles, {
    fields: [comments.titleId],
    references: [titles.id],
  }),
}));

export const wowScoresRelations = relations(wowScores, ({ one }) => ({
  title: one(titles, {
    fields: [wowScores.titleId],
    references: [titles.id],
  }),
}));
