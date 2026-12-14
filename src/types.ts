export type NavSection =
  | 'chat'
  | 'materials'
  | 'tools'
  | 'live-studio'
  | 'maps'
  | 'lab-3d'
  | 'google-chat'
  | 'progress'
  | 'settings';

export type StudyToolTab = 'summarizer' | 'quiz' | 'flashcards' | 'timer';
export type ExplanationStyle = 'simple' | 'detailed' | 'step-by-step';
export type ResponseSpeedMode = 'fast' | 'balanced';
export type GroundingMode = 'none' | 'search' | 'maps';

export interface GroundingSource {
  type: 'web' | 'maps';
  title: string;
  uri: string;
  placeId?: string;
}

export interface UserPreferences {
  dailyGoalMinutes: number;
  focusDuration: number;
  breakDuration: number;
  explanationStyle: ExplanationStyle;
}

export interface UserProfile extends UserPreferences {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatSession {
  id: string;
  userId: string;
  title: string;
  lastMessagePreview: string;
  materialId: string;
  materialName: string;
  messageCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  chatId: string;
  role: 'user' | 'assistant';
  content: string;
  attachmentName: string;
  attachmentType: string;
  sources?: GroundingSource[];
  createdAtMs: number;
}

export interface StudyMaterial {
  id: string;
  userId: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  kind: 'pdf' | 'image' | 'note';
  summary: string;
  keyPoints: string[];
  extractedText: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  title: string;
  topic: string;
  materialId: string;
  questions: QuizQuestion[];
  userAnswers: number[];
  score: number;
  correctCount: number;
  totalQuestions: number;
  status: 'in_progress' | 'completed';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  mastered: boolean;
}

export interface FlashcardDeck {
  id: string;
  userId: string;
  title: string;
  topic: string;
  materialId: string;
  cards: FlashcardItem[];
  masteredCount: number;
  totalCards: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StudySessionLog {
  id: string;
  userId: string;
  activityType: 'timer' | 'quiz' | 'flashcards' | 'summary' | 'chat';
  label: string;
  durationMinutes: number;
  dayKey: string;
  createdAtMs: number;
}

export interface PendingAttachment {
  fileName: string;
  mimeType: string;
  fileSize: number;
  base64Data: string;
  previewUrl?: string;
  kind: 'pdf' | 'image';
}

export interface SavedStudySpot {
  id: number;
  userId: string;
  placeId: string;
  name: string;
  address: string;
  category: string;
  latitude: number;
  longitude: number;
  rating: number | null;
  mapsUri: string | null;
  notes: string;
  createdAt: string;
}

export interface SavedStudyEvaluation {
  id: number;
  userId: string;
  subject: string;
  prompt: string;
  studentAnswer: string;
  decisionKind: string;
  scoreValue: number | null;
  label: string;
  rationale: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}
