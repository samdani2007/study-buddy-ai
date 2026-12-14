import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { savedStudySpots, studyBookmarks, studyEvaluations, users } from './schema.ts';

export async function ensureSqlUser(user: { uid: string; email: string; name: string }) {
  try {
    const [row] = await db
      .insert(users)
      .values({
        id: user.uid,
        email: user.email,
        name: user.name,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          name: user.name,
          email: user.email,
        },
      })
      .returning();
    return row;
  } catch (err) {
    console.error('SQL ensureSqlUser error:', err);
    throw err;
  }
}

export async function listUserStudySpots(userId: string) {
  return db
    .select()
    .from(savedStudySpots)
    .where(eq(savedStudySpots.userId, userId))
    .orderBy(desc(savedStudySpots.createdAt))
    .limit(50);
}

export async function createUserStudySpot(
  user: { uid: string; email: string; name: string },
  input: {
    placeId: string;
    name: string;
    address: string;
    category?: string;
    latitude: number;
    longitude: number;
    rating?: number | null;
    mapsUri?: string | null;
    notes?: string;
  }
) {
  await ensureSqlUser(user);
  const [created] = await db
    .insert(savedStudySpots)
    .values({
      userId: user.uid,
      placeId: input.placeId.slice(0, 200),
      name: input.name.slice(0, 200),
      address: input.address.slice(0, 400),
      category: (input.category || 'study_spot').slice(0, 60),
      latitude: input.latitude,
      longitude: input.longitude,
      rating: typeof input.rating === 'number' ? input.rating : null,
      mapsUri: input.mapsUri ? input.mapsUri.slice(0, 500) : null,
      notes: (input.notes || '').slice(0, 1000),
    })
    .returning();
  return created;
}

export async function deleteUserStudySpot(userId: string, spotId: number) {
  const [deleted] = await db
    .delete(savedStudySpots)
    .where(and(eq(savedStudySpots.id, spotId), eq(savedStudySpots.userId, userId)))
    .returning();
  return deleted || null;
}

export async function listUserEvaluations(userId: string) {
  return db
    .select()
    .from(studyEvaluations)
    .where(eq(studyEvaluations.userId, userId))
    .orderBy(desc(studyEvaluations.createdAt))
    .limit(30);
}

export async function createUserEvaluation(
  user: { uid: string; email: string; name: string },
  input: {
    subject: string;
    prompt: string;
    studentAnswer: string;
    decisionKind: string;
    scoreValue?: number | null;
    label: string;
    rationale: string;
    metadata?: Record<string, unknown>;
  }
) {
  await ensureSqlUser(user);
  const [created] = await db
    .insert(studyEvaluations)
    .values({
      userId: user.uid,
      subject: input.subject.slice(0, 120),
      prompt: input.prompt.slice(0, 2000),
      studentAnswer: input.studentAnswer.slice(0, 4000),
      decisionKind: input.decisionKind.slice(0, 40),
      scoreValue: typeof input.scoreValue === 'number' ? input.scoreValue : null,
      label: input.label.slice(0, 160),
      rationale: input.rationale.slice(0, 2000),
      metadata: input.metadata || {},
    })
    .returning();
  return created;
}

export async function listUserBookmarks(userId: string) {
  return db
    .select()
    .from(studyBookmarks)
    .where(eq(studyBookmarks.userId, userId))
    .orderBy(desc(studyBookmarks.createdAt))
    .limit(50);
}

export async function createUserBookmark(
  user: { uid: string; email: string; name: string },
  input: {
    title: string;
    sourceUrl: string;
    sourceType?: string;
    snippet?: string;
  }
) {
  await ensureSqlUser(user);
  const [created] = await db
    .insert(studyBookmarks)
    .values({
      userId: user.uid,
      title: input.title.slice(0, 200),
      sourceUrl: input.sourceUrl.slice(0, 500),
      sourceType: (input.sourceType || 'web').slice(0, 40),
      snippet: (input.snippet || '').slice(0, 1000),
    })
    .returning();
  return created;
}

export function mapPgError(err: unknown): { status: number; message: string } {
  const code = (err as { code?: string; cause?: { code?: string } })?.code ||
    (err as { cause?: { code?: string } })?.cause?.code;
  if (code === '23505') return { status: 409, message: 'That item is already saved.' };
  if (code === '23503') return { status: 400, message: 'Referenced record not found.' };
  if (code === '22P02') return { status: 400, message: 'Invalid input format.' };
  return { status: 500, message: 'Database request could not be completed. Please try again.' };
}
