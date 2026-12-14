import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  HelpCircle,
  Layers,
  Timer,
  Upload,
  Loader2,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Play,
  Pause,
  Check,
  Trash2,
  Download,
} from 'lucide-react';
import {
  FlashcardDeck,
  QuizAttempt,
  StudyMaterial,
  StudyToolTab,
} from '../types';
import {
  analyzeStudyFile,
  fileToBase64,
  generateStudyFlashcards,
  generateStudyQuiz,
} from '../lib/api';
import { exportStudyPackPdf } from '../lib/pdfExport';

interface TimerStateProps {
  mode: 'focus' | 'break';
  secondsLeft: number;
  isRunning: boolean;
  focusDuration: number;
  breakDuration: number;
  onToggleRun: () => void;
  onReset: () => void;
  onSwitchMode: (mode: 'focus' | 'break') => void;
  onLogNow: () => void;
}

interface StudyToolsViewProps {
  activeTab: StudyToolTab;
  onChangeTab: (tab: StudyToolTab) => void;
  seedTopic: string;
  seedMaterialId: string;
  materials: StudyMaterial[];
  quizzes: QuizAttempt[];
  decks: FlashcardDeck[];
  timer: TimerStateProps;
  onSaveMaterial: (
    input: Omit<StudyMaterial, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
  ) => Promise<StudyMaterial>;
  onCreateQuiz: (
    input: Omit<QuizAttempt, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
  ) => Promise<QuizAttempt>;
  onCompleteQuiz: (
    quizId: string,
    userAnswers: number[],
    correctCount: number,
    score: number
  ) => Promise<void>;
  onDeleteQuiz: (quizId: string) => Promise<void>;
  onCreateDeck: (
    input: Omit<FlashcardDeck, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
  ) => Promise<FlashcardDeck>;
  onUpdateDeck: (deckId: string, cards: FlashcardDeck['cards']) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onAskMaterialInChat: (material: StudyMaterial) => void;
}

export const StudyToolsView: React.FC<StudyToolsViewProps> = ({
  activeTab,
  onChangeTab,
  seedTopic,
  seedMaterialId,
  materials,
  quizzes,
  decks,
  timer,
  onSaveMaterial,
  onCreateQuiz,
  onCompleteQuiz,
  onDeleteQuiz,
  onCreateDeck,
  onUpdateDeck,
  onDeleteDeck,
  onAskMaterialInChat,
}) => {
  // Summarizer state
  const [summarizing, setSummarizing] = useState(false);
  const [summaryResult, setSummaryResult] = useState<StudyMaterial | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Quiz state
  const [quizTopic, setQuizTopic] = useState(seedTopic);
  const [quizMaterialId, setQuizMaterialId] = useState(seedMaterialId);
  const [quizCount, setQuizCount] = useState(5);
  const [quizDifficulty, setQuizDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});

  // Flashcards state
  const [cardTopic, setCardTopic] = useState(seedTopic);
  const [cardMaterialId, setCardMaterialId] = useState(seedMaterialId);
  const [cardCount, setCardCount] = useState(8);
  const [generatingCards, setGeneratingCards] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(decks[0]?.id ?? null);
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  useEffect(() => {
    if (seedTopic) {
      setQuizTopic(seedTopic);
      setCardTopic(seedTopic);
    }
  }, [seedTopic]);

  useEffect(() => {
    if (seedMaterialId) {
      setQuizMaterialId(seedMaterialId);
      setCardMaterialId(seedMaterialId);
    }
  }, [seedMaterialId]);

  const activeQuiz = quizzes.find((q) => q.id === activeQuizId) || null;
  const activeDeck = decks.find((d) => d.id === activeDeckId) || decks[0] || null;

  const handleSummarizePdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 18 * 1024 * 1024) {
      setSummaryError('Please choose a file under 18 MB.');
      return;
    }

    setSummarizing(true);
    setSummaryError(null);
    try {
      const isText = file.type.startsWith('text/') || file.name.endsWith('.txt') || file.name.endsWith('.md');
      const isImage = file.type.startsWith('image/');
      const mimeType = file.type || (isImage ? 'image/png' : isText ? 'text/plain' : 'application/pdf');

      const analyzed = isText
        ? await analyzeStudyFile({ fileName: file.name, mimeType, textContent: await file.text() })
        : await analyzeStudyFile({ fileName: file.name, mimeType, base64Data: await fileToBase64(file) });

      const saved = await onSaveMaterial({
        title: analyzed.title,
        fileName: file.name,
        mimeType,
        fileSize: file.size,
        kind: isImage ? 'image' : isText ? 'note' : 'pdf',
        summary: analyzed.summary,
        keyPoints: analyzed.keyPoints,
        extractedText: analyzed.extractedText,
        notes: '',
      });

      setSummaryResult(saved);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Failed to summarize document.');
    } finally {
      setSummarizing(false);
    }
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    const mat = materials.find((m) => m.id === quizMaterialId);
    if (!quizTopic.trim() && !mat) {
      setQuizError('Enter a topic or pick a study material first.');
      return;
    }

    setGeneratingQuiz(true);
    setQuizError(null);
    try {
      const result = await generateStudyQuiz({
        topic: quizTopic.trim() || mat?.title || 'Study Quiz',
        materialTitle: mat?.title,
        materialContent: mat ? `${mat.summary}\n\n${mat.extractedText}` : '',
        questionCount: quizCount,
        difficulty: quizDifficulty,
      });

      if (!result.questions.length) {
        throw new Error('No questions were returned. Please try a slightly more specific topic.');
      }

      const saved = await onCreateQuiz({
        title: result.title,
        topic: quizTopic.trim() || mat?.title || 'General',
        materialId: mat?.id || '',
        questions: result.questions,
        userAnswers: [],
        score: 0,
        correctCount: 0,
        totalQuestions: result.questions.length,
        status: 'in_progress',
      });

      setActiveQuizId(saved.id);
      setSelectedAnswers({});
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Could not generate quiz.');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz || activeQuiz.status === 'completed') return;
    const answersArr = activeQuiz.questions.map((_, i) =>
      selectedAnswers[i] !== undefined ? selectedAnswers[i] : -1
    );
    let correctCount = 0;
    activeQuiz.questions.forEach((q, idx) => {
      if (answersArr[idx] === q.correctIndex) correctCount += 1;
    });
    const score = Math.round((correctCount / activeQuiz.questions.length) * 100);
    await onCompleteQuiz(activeQuiz.id, answersArr, correctCount, score);
  };

  const handleGenerateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const mat = materials.find((m) => m.id === cardMaterialId);
    if (!cardTopic.trim() && !mat) {
      setCardError('Enter a topic or pick a study material first.');
      return;
    }

    setGeneratingCards(true);
    setCardError(null);
    try {
      const result = await generateStudyFlashcards({
        topic: cardTopic.trim() || mat?.title || 'Flashcards',
        materialTitle: mat?.title,
        materialContent: mat ? `${mat.summary}\n\n${mat.extractedText}` : '',
        cardCount,
      });

      if (!result.cards.length) {
        throw new Error('No flashcards were generated. Try another topic.');
      }

      const saved = await onCreateDeck({
        title: result.title,
        topic: cardTopic.trim() || mat?.title || 'General',
        materialId: mat?.id || '',
        cards: result.cards,
        masteredCount: 0,
        totalCards: result.cards.length,
      });

      setActiveDeckId(saved.id);
      setCardIndex(0);
      setIsFlipped(false);
    } catch (err) {
      setCardError(err instanceof Error ? err.message : 'Could not generate flashcards.');
    } finally {
      setGeneratingCards(false);
    }
  };

  const handleToggleMastered = async () => {
    if (!activeDeck) return;
    const updated = activeDeck.cards.map((c, idx) =>
      idx === cardIndex ? { ...c, mastered: !c.mastered } : c
    );
    await onUpdateDeck(activeDeck.id, updated);
  };

  const handleExportSummaryPdf = (mat: StudyMaterial) => {
    const linkedDecks = decks.filter((d) => d.materialId === mat.id);
    exportStudyPackPdf({
      documentTitle: mat.title,
      subtitle:
        linkedDecks.length > 0
          ? `${mat.fileName} • Includes ${linkedDecks.reduce((acc, d) => acc + d.cards.length, 0)} linked flashcards`
          : mat.fileName,
      materials: [mat],
      decks: linkedDecks,
    });
  };

  const handleExportDeckPdf = (deck: FlashcardDeck) => {
    const linkedMaterial = deck.materialId
      ? materials.find((m) => m.id === deck.materialId)
      : undefined;
    exportStudyPackPdf({
      documentTitle: deck.title,
      subtitle: linkedMaterial
        ? `Summary notes & ${deck.cards.length} extracted flashcards`
        : `${deck.cards.length} flashcards • Topic: ${deck.topic}`,
      materials: linkedMaterial ? [linkedMaterial] : [],
      decks: [deck],
    });
  };

  const tabs: Array<{ id: StudyToolTab; label: string; icon: React.ReactNode }> = [
    { id: 'summarizer', label: 'PDF Summarizer', icon: <FileText className="w-4 h-4" /> },
    { id: 'quiz', label: 'AI Quiz', icon: <HelpCircle className="w-4 h-4" /> },
    { id: 'flashcards', label: 'Flashcards', icon: <Layers className="w-4 h-4" /> },
    { id: 'timer', label: 'Study Timer', icon: <Timer className="w-4 h-4" /> },
  ];

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const totalTimerSecs = (timer.mode === 'focus' ? timer.focusDuration : timer.breakDuration) * 60;
  const elapsedRatio = Math.min(1, Math.max(0, (totalTimerSecs - timer.secondsLeft) / totalTimerSecs));
  const ringRadius = 96;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - elapsedRatio);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,.txt,.md,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleSummarizePdf}
      />

      {/* Header + Apple Liquid Segmented Control */}
      <div className="shrink-0 px-6 sm:px-10 pt-6 pb-5">
        <div className="max-w-4xl mx-auto">
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
            Study Tools
          </h1>
          <p className="mt-1 text-sm text-zinc-600/90 dark:text-zinc-400">
            Focused tools for summarizing PDFs, practicing quizzes, revising flashcards, and timing study sessions.
          </p>

          <div className="mt-5 inline-flex items-center gap-1 p-1.5 rounded-[16px] liquid-segment-track flex-wrap">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-[12px] text-[13.5px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'liquid-segment-active text-zinc-900 dark:text-zinc-50'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <span className={active ? 'text-[#7C5CFC] dark:text-[#C5B4FF]' : ''}>{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Tool Viewport */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 sm:px-10 pb-8">
        <div className="max-w-4xl mx-auto">
          {/* 1. PDF SUMMARIZER */}
          {activeTab === 'summarizer' && (
            <div className="space-y-6">
              <div className="rounded-[26px] liquid-glass p-9 text-center">
                <div className="w-13 h-13 rounded-[17px] bg-white/85 dark:bg-white/[0.08] border border-white/80 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_8px_20px_-6px_rgba(124,92,252,0.22)] text-[#7C5CFC] dark:text-[#C1B0FF] flex items-center justify-center mx-auto mb-4">
                  <Upload className="w-5 h-5" />
                </div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Summarize any PDF or study document
                </h2>
                <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
                  Upload lecture slides, textbook chapters, or notes. Study Buddy AI extracts key points and saves clean revision notes automatically.
                </p>
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  disabled={summarizing}
                  className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium disabled:opacity-60 cursor-pointer"
                >
                  {summarizing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Summarizing document...</span>
                    </>
                  ) : (
                    <>
                      <FileText className="w-4 h-4" />
                      <span>Choose PDF to Summarize</span>
                    </>
                  )}
                </button>
                {summaryError && (
                  <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{summaryError}</p>
                )}
              </div>

              {summaryResult && (
                <div className="rounded-[24px] liquid-glass p-6 sm:p-7 space-y-5">
                  <div className="flex items-start justify-between gap-4 border-b border-zinc-900/[0.06] dark:border-white/[0.08] pb-4">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                        {summaryResult.title}
                      </h3>
                      <p className="text-xs text-zinc-500 mt-1">
                        Saved to My Materials · {summaryResult.fileName}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleExportSummaryPdf(summaryResult)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] liquid-glass-interactive text-xs font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 text-[#7C5CFC] dark:text-[#C5B4FF]" />
                        <span>Export PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAskMaterialInChat(summaryResult)}
                        className="px-4 py-2 rounded-[12px] liquid-btn-primary text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        Ask Questions in Chat
                      </button>
                    </div>
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
                      Short Notes & Summary
                    </h4>
                    <p className="text-[14.5px] leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-line">
                      {summaryResult.summary}
                    </p>
                  </div>
                  {summaryResult.keyPoints.length > 0 && (
                    <div>
                      <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
                        Important Points
                      </h4>
                      <ul className="space-y-1.5 list-disc pl-5 text-[14.5px] text-zinc-700 dark:text-zinc-300">
                        {summaryResult.keyPoints.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {materials.length > 0 && !summaryResult && (
                <div>
                  <h3 className="font-display text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-3">
                    Recently Summarized Materials
                  </h3>
                  <div className="space-y-2.5">
                    {materials.slice(0, 5).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSummaryResult(m)}
                        className="w-full text-left flex items-center justify-between gap-4 px-4.5 py-3.5 rounded-[18px] liquid-glass-interactive cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {m.title}
                          </div>
                          <div className="text-xs text-zinc-500 truncate mt-0.5">
                            {m.fileName} · {m.keyPoints.length} key points
                          </div>
                        </div>
                        <span className="text-xs font-medium text-[#6B48F5] dark:text-[#C5B4FF] shrink-0">
                          View
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. AI QUIZ GENERATOR */}
          {activeTab === 'quiz' && (
            <div className="space-y-6">
              {!activeQuiz ? (
                <>
                  <form
                    onSubmit={handleGenerateQuiz}
                    className="rounded-[24px] liquid-glass p-6 sm:p-7 space-y-4"
                  >
                    <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                      Generate a Practice Quiz
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                          Topic or Chapter
                        </label>
                        <input
                          type="text"
                          value={quizTopic}
                          onChange={(e) => setQuizTopic(e.target.value)}
                          placeholder="e.g., Photosynthesis, World War II, Linear Algebra"
                          className="w-full px-3.5 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                          From My Materials (Optional)
                        </label>
                        <select
                          value={quizMaterialId}
                          onChange={(e) => setQuizMaterialId(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
                        >
                          <option value="">Any topic (no document attached)</option>
                          {materials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                      <div className="flex items-center gap-4 text-sm">
                        <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
                          <span>Questions:</span>
                          <select
                            value={quizCount}
                            onChange={(e) => setQuizCount(Number(e.target.value))}
                            className="px-2.5 py-1.5 rounded-[10px] liquid-input text-zinc-900 dark:text-zinc-100 font-mono tabular-nums"
                          >
                            <option value={3}>3</option>
                            <option value={5}>5</option>
                            <option value={8}>8</option>
                            <option value={10}>10</option>
                          </select>
                        </label>

                        <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
                          <span>Difficulty:</span>
                          <select
                            value={quizDifficulty}
                            onChange={(e) => setQuizDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                            className="px-2.5 py-1.5 rounded-[10px] liquid-input text-zinc-900 dark:text-zinc-100"
                          >
                            <option value="easy">Easy</option>
                            <option value="medium">Medium</option>
                            <option value="hard">Hard</option>
                          </select>
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={generatingQuiz}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        {generatingQuiz ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Creating Quiz...</span>
                          </>
                        ) : (
                          <span>Generate Quiz</span>
                        )}
                      </button>
                    </div>

                    {quizError && <p className="text-sm text-rose-600 dark:text-rose-400">{quizError}</p>}
                  </form>

                  {quizzes.length > 0 && (
                    <div>
                      <h3 className="font-display text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-3">
                        Recent Quizzes
                      </h3>
                      <div className="space-y-2.5">
                        {quizzes.map((q) => (
                          <div
                            key={q.id}
                            className="flex items-center justify-between gap-4 px-4.5 py-3.5 rounded-[18px] liquid-glass-interactive"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActiveQuizId(q.id);
                                const map: Record<number, number> = {};
                                q.userAnswers.forEach((ans, idx) => {
                                  if (ans >= 0) map[idx] = ans;
                                });
                                setSelectedAnswers(map);
                              }}
                              className="flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {q.title}
                              </div>
                              <div className="text-xs text-zinc-500 mt-0.5 font-mono tabular-nums">
                                {q.status === 'completed'
                                  ? `Score ${q.score}% · ${q.correctCount}/${q.totalQuestions} correct`
                                  : `In progress · ${q.totalQuestions} questions`}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteQuiz(q.id)}
                              aria-label="Delete quiz"
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <button
                        type="button"
                        onClick={() => setActiveQuizId(null)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 mb-1 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>All Quizzes</span>
                      </button>
                      <h2 className="font-display text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                        {activeQuiz.title}
                      </h2>
                    </div>
                    {activeQuiz.status === 'completed' && (
                      <div className="px-4 py-2.5 rounded-[16px] liquid-glass text-right font-mono tabular-nums">
                        <div className="text-2xl font-semibold text-[#7C5CFC] dark:text-[#C5B4FF]">
                          {activeQuiz.score}%
                        </div>
                        <div className="text-xs text-zinc-500">
                          {activeQuiz.correctCount} of {activeQuiz.totalQuestions} correct
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-4">
                    {activeQuiz.questions.map((q, qIdx) => {
                      const isDone = activeQuiz.status === 'completed';
                      const chosen = isDone ? activeQuiz.userAnswers[qIdx] : selectedAnswers[qIdx];
                      return (
                        <div key={qIdx} className="rounded-[22px] liquid-glass p-6 space-y-3">
                          <div className="font-display text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                            {qIdx + 1}. {q.question}
                          </div>
                          <div className="space-y-2">
                            {q.options.map((opt, oIdx) => {
                              const isSelected = chosen === oIdx;
                              const isCorrect = oIdx === q.correctIndex;
                              let cls =
                                'bg-white/55 dark:bg-white/[0.04] border-white/75 dark:border-white/10 hover:border-[#7C5CFC]/50 text-zinc-800 dark:text-zinc-200';
                              if (isDone) {
                                if (isCorrect) {
                                  cls =
                                    'border-emerald-500/65 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200';
                                } else if (isSelected && !isCorrect) {
                                  cls =
                                    'border-rose-400/65 bg-rose-500/12 text-rose-900 dark:text-rose-200';
                                }
                              } else if (isSelected) {
                                cls =
                                  'border-[#7C5CFC]/70 bg-[#7C5CFC]/12 text-zinc-900 dark:text-zinc-50';
                              }
                              return (
                                <button
                                  key={oIdx}
                                  type="button"
                                  disabled={isDone}
                                  onClick={() =>
                                    setSelectedAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                  }
                                  className={`w-full text-left flex items-center justify-between gap-3 px-4 py-3 rounded-[14px] border text-sm transition-all ${
                                    isDone ? 'cursor-default' : 'cursor-pointer'
                                  } ${cls}`}
                                >
                                  <span>{opt}</span>
                                  {isDone && isCorrect && (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                  )}
                                  {isDone && isSelected && !isCorrect && (
                                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                          {isDone && q.explanation && (
                            <p className="text-[13.5px] text-zinc-600 dark:text-zinc-400 pt-1 leading-relaxed">
                              <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                                Explanation:
                              </strong>{' '}
                              {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {activeQuiz.status !== 'completed' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleSubmitQuiz}
                        disabled={Object.keys(selectedAnswers).length < activeQuiz.questions.length}
                        className="px-6 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium disabled:opacity-40 cursor-pointer"
                      >
                        Submit Answers & Check Score
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 3. FLASHCARDS */}
          {activeTab === 'flashcards' && (
            <div className="space-y-6">
              <form
                onSubmit={handleGenerateDeck}
                className="rounded-[24px] liquid-glass p-6 sm:p-7 space-y-4"
              >
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Create Flashcards Automatically
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <input
                    type="text"
                    value={cardTopic}
                    onChange={(e) => setCardTopic(e.target.value)}
                    placeholder="Topic (e.g., Spanish Verbs, Organic Chemistry)"
                    className="w-full px-3.5 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  />
                  <select
                    value={cardMaterialId}
                    onChange={(e) => setCardMaterialId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  >
                    <option value="">Any topic (no document attached)</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
                    <span>Cards:</span>
                    <select
                      value={cardCount}
                      onChange={(e) => setCardCount(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-[10px] liquid-input text-zinc-900 dark:text-zinc-100 font-mono tabular-nums"
                    >
                      <option value={5}>5</option>
                      <option value={8}>8</option>
                      <option value={12}>12</option>
                    </select>
                  </label>
                  <button
                    type="submit"
                    disabled={generatingCards}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium disabled:opacity-60 cursor-pointer"
                  >
                    {generatingCards ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Generating Deck...</span>
                      </>
                    ) : (
                      <span>Create Flashcards</span>
                    )}
                  </button>
                </div>
                {cardError && <p className="text-sm text-rose-600 dark:text-rose-400">{cardError}</p>}
              </form>

              {activeDeck && activeDeck.cards.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {decks.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            setActiveDeckId(d.id);
                            setCardIndex(0);
                            setIsFlipped(false);
                          }}
                          className={`px-3.5 py-1.5 rounded-[12px] text-xs font-medium transition-all cursor-pointer ${
                            d.id === activeDeck.id
                              ? 'liquid-segment-active text-[#6743F5] dark:text-[#C5B4FF]'
                              : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/60 dark:hover:bg-white/10'
                          }`}
                        >
                          {d.title} ({d.masteredCount}/{d.totalCards})
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleExportDeckPdf(activeDeck)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[11px] liquid-glass-interactive text-xs font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 text-[#7C5CFC] dark:text-[#C5B4FF]" />
                        <span>Export PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteDeck(activeDeck.id);
                          setCardIndex(0);
                        }}
                        className="text-xs text-zinc-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete deck</span>
                      </button>
                    </div>
                  </div>

                  {(() => {
                    const safeIdx = Math.min(cardIndex, activeDeck.cards.length - 1);
                    const current = activeDeck.cards[safeIdx];
                    return (
                      <div className="rounded-[26px] liquid-glass p-7 sm:p-8">
                        <div className="flex items-center justify-between text-xs text-zinc-500 font-mono tabular-nums mb-6">
                          <span>
                            Card {safeIdx + 1} of {activeDeck.cards.length}
                          </span>
                          <span>{isFlipped ? 'Answer' : 'Question · Click card to flip'}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setIsFlipped((f) => !f)}
                          className="w-full min-h-[210px] flex items-center justify-center text-center px-6 py-8 rounded-[20px] liquid-glass-interactive cursor-pointer"
                        >
                          <p className="font-display text-lg sm:text-[21px] font-medium text-zinc-900 dark:text-zinc-50 leading-relaxed max-w-xl">
                            {isFlipped ? current.back : current.front}
                          </p>
                        </button>

                        <div className="mt-6 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setCardIndex((i) => Math.max(0, i - 1));
                              setIsFlipped(false);
                            }}
                            disabled={safeIdx === 0}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[13px] liquid-glass-interactive text-sm text-zinc-800 dark:text-zinc-200 disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                            <span>Previous</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleToggleMastered}
                            className={`inline-flex items-center gap-2 px-4.5 py-2 rounded-[13px] text-sm font-medium transition-all cursor-pointer ${
                              current.mastered
                                ? 'bg-emerald-600 text-white shadow-[0_8px_20px_-6px_rgba(16,185,129,0.5)] hover:bg-emerald-700'
                                : 'liquid-btn-primary'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                            <span>{current.mastered ? 'Mastered' : 'Mark as Mastered'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setCardIndex((i) => Math.min(activeDeck.cards.length - 1, i + 1));
                              setIsFlipped(false);
                            }}
                            disabled={safeIdx === activeDeck.cards.length - 1}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[13px] liquid-glass-interactive text-sm text-zinc-800 dark:text-zinc-200 disabled:opacity-35 cursor-pointer"
                          >
                            <span>Next</span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* 4. STUDY TIMER (Apple Clock / Liquid Glass Ring) */}
          {activeTab === 'timer' && (
            <div className="max-w-lg mx-auto rounded-[28px] liquid-glass p-8 sm:p-10 text-center">
              <div className="inline-flex items-center gap-1 p-1.5 rounded-[15px] liquid-segment-track mb-8">
                <button
                  type="button"
                  onClick={() => timer.onSwitchMode('focus')}
                  className={`px-4 py-1.5 rounded-[11px] text-sm font-medium transition-all cursor-pointer ${
                    timer.mode === 'focus'
                      ? 'liquid-segment-active text-zinc-900 dark:text-zinc-50'
                      : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  Study Session ({timer.focusDuration}m)
                </button>
                <button
                  type="button"
                  onClick={() => timer.onSwitchMode('break')}
                  className={`px-4 py-1.5 rounded-[11px] text-sm font-medium transition-all cursor-pointer ${
                    timer.mode === 'break'
                      ? 'liquid-segment-active text-zinc-900 dark:text-zinc-50'
                      : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  Break ({timer.breakDuration}m)
                </button>
              </div>

              {/* Circular Specular Glass Timer Ring */}
              <div className="relative w-56 h-56 mx-auto flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 220 220" aria-hidden="true">
                  <circle
                    cx="110"
                    cy="110"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    className="text-zinc-900/[0.06] dark:text-white/[0.08]"
                    strokeWidth="8"
                  />
                  <circle
                    cx="110"
                    cy="110"
                    r={ringRadius}
                    fill="none"
                    stroke="#7C5CFC"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <div className="font-mono tabular-nums text-[46px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 leading-none">
                    {formatTimer(timer.secondsLeft)}
                  </div>
                  <div className="mt-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {timer.mode === 'focus' ? 'Focus Time' : 'Rest & Recharge'}
                  </div>
                </div>
              </div>

              <div className="mt-8 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={timer.onToggleRun}
                  className="inline-flex items-center gap-2 px-7 py-3 rounded-[15px] liquid-btn-primary text-sm font-medium cursor-pointer"
                >
                  {timer.isRunning ? (
                    <>
                      <Pause className="w-4 h-4" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      <span>Start</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={timer.onReset}
                  className="inline-flex items-center gap-2 px-4.5 py-3 rounded-[15px] liquid-glass-interactive text-sm font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset</span>
                </button>
              </div>

              {timer.mode === 'focus' && totalTimerSecs - timer.secondsLeft >= 60 && (
                <button
                  type="button"
                  onClick={timer.onLogNow}
                  className="mt-5 text-xs font-medium text-[#6B48F5] dark:text-[#C5B4FF] hover:underline cursor-pointer"
                >
                  Finish early & save elapsed time to My Progress
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
