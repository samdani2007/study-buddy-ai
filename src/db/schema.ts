import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  timestamp,
  jsonb,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const users = pgTable('users', {
  id: text('id').primaryKey(), // Firebase Auth UID
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedStudySpots = pgTable('saved_study_spots', {
  id: serial('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  placeId: text('place_id').notNull(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  category: text('category').default('study_spot').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  rating: doublePrecision('rating'),
  mapsUri: text('maps_uri'),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studyEvaluations = pgTable('study_evaluations', {
  id: serial('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  prompt: text('prompt').notNull(),
  studentAnswer: text('student_answer').notNull(),
  decisionKind: text('decision_kind').notNull(), // 'score' | 'choice' | 'readiness'
  scoreValue: doublePrecision('score_value'),
  label: text('label').notNull(),
  rationale: text('rationale').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studyBookmarks = pgTable('study_bookmarks', {
  id: serial('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  sourceUrl: text('source_url').notNull(),
  sourceType: text('source_type').default('web').notNull(), // 'web' | 'maps' | 'transcript'
  snippet: text('snippet').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  savedStudySpots: many(savedStudySpots),
  studyEvaluations: many(studyEvaluations),
  studyBookmarks: many(studyBookmarks),
}));

export const savedStudySpotsRelations = relations(savedStudySpots, ({ one }) => ({
  user: one(users, {
    fields: [savedStudySpots.userId],
    references: [users.id],
  }),
}));

export const studyEvaluationsRelations = relations(studyEvaluations, ({ one }) => ({
  user: one(users, {
    fields: [studyEvaluations.userId],
    references: [users.id],
  }),
}));

export const studyBookmarksRelations = relations(studyBookmarks, ({ one }) => ({
  user: one(users, {
    fields: [studyBookmarks.userId],
    references: [users.id],
  }),
}));
