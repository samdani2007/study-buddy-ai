import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ChatMessage,
  ChatSession,
  FlashcardDeck,
  QuizAttempt,
  StudyMaterial,
  StudySessionLog,
  UserPreferences,
  UserProfile,
} from '../types';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
}

export function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'seconds' in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  dailyGoalMinutes: 60,
  focusDuration: 25,
  breakDuration: 5,
  explanationStyle: 'simple',
};

// 1. User Profile
export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'Student').slice(0, 120),
        email: String(data.email || user.email || '').slice(0, 254),
        photoURL: String(data.photoURL || user.photoURL || '').slice(0, 500),
        dailyGoalMinutes: Number(data.dailyGoalMinutes || 60),
        focusDuration: Number(data.focusDuration || 25),
        breakDuration: Number(data.breakDuration || 5),
        explanationStyle:
          data.explanationStyle === 'detailed' || data.explanationStyle === 'step-by-step'
            ? data.explanationStyle
            : 'simple',
      };
    }

    const profilePayload = {
      uid: user.uid,
      displayName: (user.displayName || 'Student').slice(0, 120),
      email: (user.email || '').slice(0, 254),
      photoURL: (user.photoURL || '').slice(0, 500),
      ...DEFAULT_PREFERENCES,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profilePayload);
    return {
      uid: user.uid,
      displayName: profilePayload.displayName,
      email: profilePayload.email,
      photoURL: profilePayload.photoURL,
      ...DEFAULT_PREFERENCES,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(uid: string, prefs: UserPreferences): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      dailyGoalMinutes: Math.min(Math.max(Math.round(prefs.dailyGoalMinutes), 5), 600),
      focusDuration: Math.min(Math.max(Math.round(prefs.focusDuration), 5), 120),
      breakDuration: Math.min(Math.max(Math.round(prefs.breakDuration), 1), 60),
      explanationStyle: prefs.explanationStyle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// 2. Chats & Messages
export async function listChatSessions(uid: string): Promise<ChatSession[]> {
  const path = `users/${uid}/chats`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chats'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        title: String(data.title || 'New Study Chat'),
        lastMessagePreview: String(data.lastMessagePreview || ''),
        materialId: String(data.materialId || ''),
        materialName: String(data.materialName || ''),
        messageCount: Number(data.messageCount || 0),
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createChatSession(
  uid: string,
  title: string,
  materialId = '',
  materialName = '',
  customId?: string
): Promise<ChatSession> {
  const chatId = customId || makeSafeId('chat');
  const path = `users/${uid}/chats/${chatId}`;
  try {
    const cleanTitle = (title.trim() || 'New Study Chat').slice(0, 160);
    await setDoc(doc(db, 'users', uid, 'chats', chatId), {
      userId: uid,
      title: cleanTitle,
      lastMessagePreview: '',
      materialId: materialId.slice(0, 128),
      materialName: materialName.slice(0, 200),
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id: chatId,
      userId: uid,
      title: cleanTitle,
      lastMessagePreview: '',
      materialId: materialId.slice(0, 128),
      materialName: materialName.slice(0, 200),
      messageCount: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChatSessionMeta(
  uid: string,
  chatId: string,
  updates: Partial<Pick<ChatSession, 'title' | 'lastMessagePreview' | 'materialId' | 'materialName' | 'messageCount'>>
): Promise<void> {
  const path = `users/${uid}/chats/${chatId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) payload.title = (updates.title.trim() || 'Study Chat').slice(0, 160);
    if (updates.lastMessagePreview !== undefined) payload.lastMessagePreview = updates.lastMessagePreview.slice(0, 300);
    if (updates.materialId !== undefined) payload.materialId = updates.materialId.slice(0, 128);
    if (updates.materialName !== undefined) payload.materialName = updates.materialName.slice(0, 200);
    if (updates.messageCount !== undefined) payload.messageCount = Math.min(Math.max(updates.messageCount, 0), 2000);
    await updateDoc(doc(db, 'users', uid, 'chats', chatId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChatSession(uid: string, chatId: string): Promise<void> {
  const path = `users/${uid}/chats/${chatId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'chats', chatId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listChatMessages(uid: string, chatId: string): Promise<ChatMessage[]> {
  const path = `users/${uid}/chats/${chatId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chats', chatId, 'messages'),
      where('userId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        chatId: String(data.chatId),
        role: data.role === 'assistant' ? 'assistant' : 'user',
        content: String(data.content || ''),
        attachmentName: String(data.attachmentName || ''),
        attachmentType: String(data.attachmentType || ''),
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveChatMessage(
  uid: string,
  chatId: string,
  role: 'user' | 'assistant',
  content: string,
  attachmentName = '',
  attachmentType = '',
  customId?: string
): Promise<ChatMessage> {
  const msgId = customId || makeSafeId('msg');
  const path = `users/${uid}/chats/${chatId}/messages/${msgId}`;
  try {
    const cleanContent = (content.trim() || ' ').slice(0, 39500);
    await setDoc(doc(db, 'users', uid, 'chats', chatId, 'messages', msgId), {
      userId: uid,
      chatId,
      role,
      content: cleanContent,
      attachmentName: attachmentName.slice(0, 200),
      attachmentType: attachmentType.slice(0, 100),
      createdAt: serverTimestamp(),
    });
    return {
      id: msgId,
      userId: uid,
      chatId,
      role,
      content: cleanContent,
      attachmentName: attachmentName.slice(0, 200),
      attachmentType: attachmentType.slice(0, 100),
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// 3. Study Materials
export async function listStudyMaterials(uid: string): Promise<StudyMaterial[]> {
  const path = `users/${uid}/materials`;
  try {
    const q = query(
      collection(db, 'users', uid, 'materials'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        title: String(data.title || 'Untitled Material'),
        fileName: String(data.fileName || 'note.txt'),
        mimeType: String(data.mimeType || 'text/plain'),
        fileSize: Number(data.fileSize || 0),
        kind: data.kind === 'pdf' || data.kind === 'image' ? data.kind : 'note',
        summary: String(data.summary || ''),
        keyPoints: Array.isArray(data.keyPoints) ? data.keyPoints.map(String) : [],
        extractedText: String(data.extractedText || ''),
        notes: String(data.notes || ''),
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStudyMaterial(
  uid: string,
  input: Omit<StudyMaterial, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
): Promise<StudyMaterial> {
  const materialId = makeSafeId('mat');
  const path = `users/${uid}/materials/${materialId}`;
  try {
    const clean = {
      userId: uid,
      title: (input.title.trim() || 'Untitled Material').slice(0, 200),
      fileName: (input.fileName.trim() || 'note.txt').slice(0, 255),
      mimeType: (input.mimeType.trim() || 'text/plain').slice(0, 100),
      fileSize: Math.min(Math.max(Number(input.fileSize) || 0, 0), 52428800),
      kind: input.kind,
      summary: input.summary.slice(0, 9900),
      keyPoints: input.keyPoints.slice(0, 15).map((p) => p.slice(0, 490)),
      extractedText: input.extractedText.slice(0, 39500),
      notes: input.notes.slice(0, 19900),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'materials', materialId), clean);
    const now = Date.now();
    return {
      ...clean,
      id: materialId,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudyMaterialNotes(
  uid: string,
  materialId: string,
  updates: Partial<Pick<StudyMaterial, 'title' | 'notes' | 'summary' | 'keyPoints'>>
): Promise<void> {
  const path = `users/${uid}/materials/${materialId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) payload.title = (updates.title.trim() || 'Untitled').slice(0, 200);
    if (updates.notes !== undefined) payload.notes = updates.notes.slice(0, 19900);
    if (updates.summary !== undefined) payload.summary = updates.summary.slice(0, 9900);
    if (updates.keyPoints !== undefined) {
      payload.keyPoints = updates.keyPoints.slice(0, 15).map((p) => p.slice(0, 490));
    }
    await updateDoc(doc(db, 'users', uid, 'materials', materialId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyMaterial(uid: string, materialId: string): Promise<void> {
  const path = `users/${uid}/materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'materials', materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// 4. Quizzes
export async function listQuizzes(uid: string): Promise<QuizAttempt[]> {
  const path = `users/${uid}/quizzes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'quizzes'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        title: String(data.title || 'Quiz'),
        topic: String(data.topic || 'General'),
        materialId: String(data.materialId || ''),
        questions: Array.isArray(data.questions) ? data.questions : [],
        userAnswers: Array.isArray(data.userAnswers) ? data.userAnswers.map(Number) : [],
        score: Number(data.score || 0),
        correctCount: Number(data.correctCount || 0),
        totalQuestions: Number(data.totalQuestions || 1),
        status: data.status === 'completed' ? 'completed' : 'in_progress',
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createQuizAttempt(
  uid: string,
  input: Omit<QuizAttempt, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
): Promise<QuizAttempt> {
  const quizId = makeSafeId('quiz');
  const path = `users/${uid}/quizzes/${quizId}`;
  try {
    const questions = input.questions.slice(0, 20);
    const clean = {
      userId: uid,
      title: (input.title.trim() || 'Study Quiz').slice(0, 200),
      topic: (input.topic.trim() || 'Study Topic').slice(0, 200),
      materialId: input.materialId.slice(0, 128),
      questions,
      userAnswers: input.userAnswers.slice(0, 20),
      score: Math.min(Math.max(Math.round(input.score), 0), 100),
      correctCount: Math.min(Math.max(Math.round(input.correctCount), 0), 20),
      totalQuestions: Math.min(Math.max(questions.length, 1), 20),
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'quizzes', quizId), clean);
    const now = Date.now();
    return {
      ...clean,
      id: quizId,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function completeQuizAttempt(
  uid: string,
  quizId: string,
  userAnswers: number[],
  correctCount: number,
  score: number
): Promise<void> {
  const path = `users/${uid}/quizzes/${quizId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'quizzes', quizId), {
      userAnswers: userAnswers.slice(0, 20),
      correctCount: Math.min(Math.max(Math.round(correctCount), 0), 20),
      score: Math.min(Math.max(Math.round(score), 0), 100),
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuizAttempt(uid: string, quizId: string): Promise<void> {
  const path = `users/${uid}/quizzes/${quizId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'quizzes', quizId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// 5. Flashcard Decks
export async function listFlashcardDecks(uid: string): Promise<FlashcardDeck[]> {
  const path = `users/${uid}/flashcardDecks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'flashcardDecks'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        title: String(data.title || 'Flashcards'),
        topic: String(data.topic || 'General'),
        materialId: String(data.materialId || ''),
        cards: Array.isArray(data.cards) ? data.cards : [],
        masteredCount: Number(data.masteredCount || 0),
        totalCards: Number(data.totalCards || 1),
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFlashcardDeck(
  uid: string,
  input: Omit<FlashcardDeck, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
): Promise<FlashcardDeck> {
  const deckId = makeSafeId('deck');
  const path = `users/${uid}/flashcardDecks/${deckId}`;
  try {
    const cards = input.cards.slice(0, 30);
    const masteredCount = cards.filter((c) => c.mastered).length;
    const clean = {
      userId: uid,
      title: (input.title.trim() || 'Flashcards').slice(0, 200),
      topic: (input.topic.trim() || 'Study Topic').slice(0, 200),
      materialId: input.materialId.slice(0, 128),
      cards,
      masteredCount,
      totalCards: Math.min(Math.max(cards.length, 1), 30),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'flashcardDecks', deckId), clean);
    const now = Date.now();
    return {
      ...clean,
      id: deckId,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFlashcardDeckProgress(
  uid: string,
  deckId: string,
  cards: FlashcardDeck['cards']
): Promise<void> {
  const path = `users/${uid}/flashcardDecks/${deckId}`;
  try {
    const bounded = cards.slice(0, 30);
    const masteredCount = bounded.filter((c) => c.mastered).length;
    await updateDoc(doc(db, 'users', uid, 'flashcardDecks', deckId), {
      cards: bounded,
      masteredCount,
      totalCards: Math.min(Math.max(bounded.length, 1), 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFlashcardDeck(uid: string, deckId: string): Promise<void> {
  const path = `users/${uid}/flashcardDecks/${deckId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'flashcardDecks', deckId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// 6. Study Sessions (Progress tracking)
export async function listStudySessions(uid: string): Promise<StudySessionLog[]> {
  const path = `users/${uid}/studySessions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'studySessions'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId),
        activityType: data.activityType,
        label: String(data.label || 'Study Session'),
        durationMinutes: Number(data.durationMinutes || 1),
        dayKey: String(data.dayKey || getTodayKey()),
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function logStudySession(
  uid: string,
  activityType: StudySessionLog['activityType'],
  label: string,
  durationMinutes: number
): Promise<StudySessionLog> {
  const sessionId = makeSafeId('sess');
  const path = `users/${uid}/studySessions/${sessionId}`;
  try {
    const dayKey = getTodayKey();
    const clean = {
      userId: uid,
      activityType,
      label: (label.trim() || 'Study session').slice(0, 200),
      durationMinutes: Math.min(Math.max(Math.round(durationMinutes), 1), 600),
      dayKey,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'studySessions', sessionId), clean);
    return {
      ...clean,
      id: sessionId,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
