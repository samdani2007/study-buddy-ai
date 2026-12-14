import {
  ExplanationStyle,
  FlashcardItem,
  GroundingMode,
  GroundingSource,
  QuizQuestion,
  ResponseSpeedMode,
  SavedStudyEvaluation,
  SavedStudySpot,
} from '../types';
import { authFetch } from './firebase';

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export async function streamStudyChat(params: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  explanationStyle: ExplanationStyle;
  speedMode?: ResponseSpeedMode;
  grounding?: GroundingMode;
  userLocation?: { latitude: number; longitude: number } | null;
  materialContext?: { title: string; summary: string; extractedText: string };
  attachment?: { fileName: string; mimeType: string; base64Data: string };
  signal?: AbortSignal;
  onChunk: (text: string) => void;
  onSources?: (sources: GroundingSource[]) => void;
}): Promise<{ text: string; sources: GroundingSource[] }> {
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: params.messages,
      explanationStyle: params.explanationStyle,
      speedMode: params.speedMode ?? 'fast',
      grounding: params.grounding ?? 'none',
      userLocation: params.userLocation ?? undefined,
      materialContext: params.materialContext,
      attachment: params.attachment,
    }),
    signal: params.signal,
  });

  if (!response.ok) {
    let errMsg = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.error) errMsg = data.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(errMsg);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Streaming response body unavailable.');
  }

  const decoder = new TextDecoder();
  let fullText = '';
  let collectedSources: GroundingSource[] = [];
  let buffer = '';
  let rafId: number | null = null;

  const scheduleEmit = () => {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      params.onChunk(fullText);
    });
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const event = JSON.parse(jsonStr) as {
            text?: string;
            sources?: GroundingSource[];
            error?: string;
            done?: boolean;
          };
          if (event.error) {
            throw new Error(event.error);
          }
          if (event.text) {
            fullText += event.text;
            scheduleEmit();
          }
          if (Array.isArray(event.sources) && event.sources.length > 0) {
            collectedSources = event.sources;
            params.onSources?.(collectedSources);
          }
        } catch (e) {
          if (e instanceof Error && e.message !== 'Unexpected end of JSON input') {
            throw e;
          }
        }
      }
    }
  } finally {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  params.onChunk(fullText);
  return { text: fullText, sources: collectedSources };
}

export async function analyzeStudyFile(payload: {
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}): Promise<{
  title: string;
  summary: string;
  keyPoints: string[];
  extractedText: string;
}> {
  const res = await fetch('/api/materials/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Could not analyze document.');
  }
  return data;
}

export async function generateStudyQuiz(payload: {
  topic: string;
  materialTitle?: string;
  materialContent?: string;
  questionCount?: number;
  difficulty?: 'easy' | 'medium' | 'hard';
}): Promise<{ title: string; questions: QuizQuestion[] }> {
  const res = await fetch('/api/tools/quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Could not generate quiz.');
  }
  return data;
}

export async function generateStudyFlashcards(payload: {
  topic: string;
  materialTitle?: string;
  materialContent?: string;
  cardCount?: number;
}): Promise<{ title: string; cards: FlashcardItem[] }> {
  const res = await fetch('/api/tools/flashcards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Could not generate flashcards.');
  }
  return data;
}

export async function transcribeStudyAudio(payload: {
  fileName: string;
  mimeType: string;
  base64Data: string;
}): Promise<{ transcript: string }> {
  const res = await fetch('/api/audio/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Could not transcribe audio.');
  }
  return data;
}

export async function semanticSearchMaterials(payload: {
  query: string;
  documents: Array<{ id: string; title: string; text: string }>;
}): Promise<{
  matches: Array<{ id: string; title: string; score: number; excerpt: string }>;
}> {
  const res = await fetch('/api/search/semantic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Semantic search failed.');
  }
  return data;
}

export interface DecisionEvaluationResult {
  examReady: boolean;
  readinessConfidence: number;
  subjectArea: string;
  masteryScore: number;
  label: string;
  rationale: string;
}

export async function evaluateStudyAnswer(payload: {
  question: string;
  studentAnswer: string;
  subjectHint?: string;
}): Promise<DecisionEvaluationResult> {
  const res = await fetch('/api/decisions/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Could not evaluate answer.');
  }
  return data;
}

export async function askMapsStudyAdvisor(payload: {
  query: string;
  latitude?: number;
  longitude?: number;
}): Promise<{ answer: string; sources: GroundingSource[] }> {
  const res = await fetch('/api/maps/grounding', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Maps advisor request failed.');
  }
  return data;
}

// Authenticated Cloud SQL API helpers
export async function fetchSavedStudySpots(): Promise<SavedStudySpot[]> {
  const res = await authFetch('/api/sql/study-spots');
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Could not load saved study spots.');
  return data.spots || [];
}

export async function saveStudySpotToSql(spot: {
  placeId: string;
  name: string;
  address: string;
  category?: string;
  latitude: number;
  longitude: number;
  rating?: number | null;
  mapsUri?: string | null;
  notes?: string;
}): Promise<SavedStudySpot> {
  const res = await authFetch('/api/sql/study-spots', {
    method: 'POST',
    body: JSON.stringify(spot),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Could not save study spot.');
  return data.spot;
}

export async function deleteStudySpotFromSql(spotId: number): Promise<void> {
  const res = await authFetch(`/api/sql/study-spots/${spotId}`, { method: 'DELETE' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || 'Could not remove study spot.');
  }
}

export async function fetchSavedEvaluations(): Promise<SavedStudyEvaluation[]> {
  const res = await authFetch('/api/sql/evaluations');
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Could not load evaluations.');
  return data.evaluations || [];
}

export async function saveEvaluationToSql(payload: {
  subject: string;
  prompt: string;
  studentAnswer: string;
  decisionKind: string;
  scoreValue?: number | null;
  label: string;
  rationale: string;
  metadata?: Record<string, unknown>;
}): Promise<SavedStudyEvaluation> {
  const res = await authFetch('/api/sql/evaluations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Could not save evaluation.');
  return data.evaluation;
}
