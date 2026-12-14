import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Moon, PanelLeftOpen, Plus, Search, Sun, Timer } from 'lucide-react';
import { auth, clearAccessToken, getAccessToken, googleSignIn, googleSignOut } from './lib/firebase';
import {
  completeQuizAttempt,
  createChatSession,
  createFlashcardDeck,
  createQuizAttempt,
  createStudyMaterial,
  DEFAULT_PREFERENCES,
  deleteChatSession,
  deleteFlashcardDeck,
  deleteQuizAttempt,
  deleteStudyMaterial,
  ensureUserProfile,
  getTodayKey,
  listChatMessages,
  listChatSessions,
  listFlashcardDecks,
  listQuizzes,
  listStudyMaterials,
  listStudySessions,
  logStudySession,
  makeSafeId,
  saveChatMessage,
  updateChatSessionMeta,
  updateFlashcardDeckProgress,
  updateStudyMaterialNotes,
  updateUserPreferences,
} from './lib/firestoreStore';
import { streamStudyChat } from './lib/api';
import {
  ChatMessage,
  ChatSession,
  FlashcardDeck,
  GroundingMode,
  GroundingSource,
  NavSection,
  PendingAttachment,
  QuizAttempt,
  ResponseSpeedMode,
  StudyMaterial,
  StudySessionLog,
  StudyToolTab,
  UserPreferences,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { CommandPalette } from './components/CommandPalette';

// Lazy-load secondary views so initial startup & chat load are instantaneous
const MaterialsView = lazy(() =>
  import('./components/MaterialsView').then((m) => ({ default: m.MaterialsView }))
);
const StudyToolsView = lazy(() =>
  import('./components/StudyToolsView').then((m) => ({ default: m.StudyToolsView }))
);
const LiveStudioView = lazy(() =>
  import('./components/LiveStudioView').then((m) => ({ default: m.LiveStudioView }))
);
const StudySpotsMapView = lazy(() =>
  import('./components/StudySpotsMapView').then((m) => ({ default: m.StudySpotsMapView }))
);
const ThreeStudyLabView = lazy(() =>
  import('./components/ThreeStudyLabView').then((m) => ({ default: m.ThreeStudyLabView }))
);
const GoogleChatView = lazy(() =>
  import('./components/GoogleChatView').then((m) => ({ default: m.GoogleChatView }))
);
const ProgressView = lazy(() =>
  import('./components/ProgressView').then((m) => ({ default: m.ProgressView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

function SectionFallback() {
  return (
    <div className="flex-1 min-h-0 flex items-center justify-center p-8">
      <div className="w-full max-w-[680px] space-y-3">
        <div className="h-10 rounded-[16px] liquid-glass opacity-60 animate-pulse" />
        <div className="h-32 rounded-[20px] liquid-glass opacity-50 animate-pulse" />
      </div>
    </div>
  );
}

function StudyBuddyApp() {
  // Layout & Navigation
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeSection, setActiveSection] = useState<NavSection>('chat');
  const [activeToolTab, setActiveToolTab] = useState<StudyToolTab>('summarizer');
  const [toolSeedTopic, setToolSeedTopic] = useState('');
  const [toolSeedMaterialId, setToolSeedMaterialId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [commandOpen, setCommandOpen] = useState(false);

  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('studybuddy_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [speedMode, setSpeedMode] = useState<ResponseSpeedMode>(() => {
    try {
      return localStorage.getItem('studybuddy_speed') === 'balanced' ? 'balanced' : 'fast';
    } catch {
      return 'fast';
    }
  });

  // Auth & Workspace OAuth Token (kept strictly in memory)
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(() => getAccessToken());
  const [draftShareText, setDraftShareText] = useState('');

  // Domain Data
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messagesByChat, setMessagesByChat] = useState<Record<string, ChatMessage[]>>({});
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [activeMaterial, setActiveMaterial] = useState<StudyMaterial | null>(null);
  const [quizzes, setQuizzes] = useState<QuizAttempt[]>([]);
  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [sessions, setSessions] = useState<StudySessionLog[]>([]);

  // Streaming & Grounding State
  const [groundingMode, setGroundingMode] = useState<GroundingMode>('none');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Study Timer State (persists across section switches)
  const [timerMode, setTimerMode] = useState<'focus' | 'break'>('focus');
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_PREFERENCES.focusDuration * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('studybuddy_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem('studybuddy_speed', speedMode);
    } catch {
      // ignore
    }
  }, [speedMode]);

  // Responsive sidebar collapse on narrow screens
  useEffect(() => {
    if (window.innerWidth < 900) {
      setSidebarOpen(false);
    }
  }, []);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K Quick Jump)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Case A Google Maps Demo Key Quota Exceeded Listener
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Auth + Firestore initial load
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        clearAccessToken();
        setGoogleAccessToken(null);
        return;
      }

      try {
        const [profile, loadedChats, loadedMaterials, loadedQuizzes, loadedDecks, loadedSessions] =
          await Promise.all([
            ensureUserProfile(firebaseUser),
            listChatSessions(firebaseUser.uid),
            listStudyMaterials(firebaseUser.uid),
            listQuizzes(firebaseUser.uid),
            listFlashcardDecks(firebaseUser.uid),
            listStudySessions(firebaseUser.uid),
          ]);

        const loadedPrefs: UserPreferences = {
          dailyGoalMinutes: profile.dailyGoalMinutes,
          focusDuration: profile.focusDuration,
          breakDuration: profile.breakDuration,
          explanationStyle: profile.explanationStyle,
        };
        setPreferences(loadedPrefs);
        setSecondsLeft(loadedPrefs.focusDuration * 60);
        setChats(loadedChats);
        setMaterials(loadedMaterials);
        setQuizzes(loadedQuizzes);
        setDecks(loadedDecks);
        setSessions(loadedSessions);
      } catch (err) {
        console.error('Error loading user workspace:', err);
      }
    });
    return unsub;
  }, []);

  // Helper to record study session locally + in Firestore
  const recordStudyActivity = useCallback(
    async (
      activityType: StudySessionLog['activityType'],
      label: string,
      durationMinutes: number
    ) => {
      const safeMins = Math.max(1, Math.round(durationMinutes));
      if (user) {
        const logged = await logStudySession(user.uid, activityType, label, safeMins);
        setSessions((prev) => [logged, ...prev]);
      } else {
        const localLog: StudySessionLog = {
          id: makeSafeId('sess'),
          userId: 'guest',
          activityType,
          label,
          durationMinutes: safeMins,
          dayKey: getTodayKey(),
          createdAtMs: Date.now(),
        };
        setSessions((prev) => [localLog, ...prev]);
      }
    },
    [user]
  );

  // Study Timer Ticker
  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          if (timerMode === 'focus') {
            void recordStudyActivity(
              'timer',
              `${preferences.focusDuration}m focus session`,
              preferences.focusDuration
            );
            setTimerMode('break');
            return preferences.breakDuration * 60;
          } else {
            setTimerMode('focus');
            return preferences.focusDuration * 60;
          }
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [
    timerRunning,
    timerMode,
    preferences.focusDuration,
    preferences.breakDuration,
    recordStudyActivity,
  ]);

  const handleSignIn = async () => {
    try {
      const { accessToken } = await googleSignIn();
      setGoogleAccessToken(accessToken);
    } catch (err) {
      console.error('Sign in failed:', err);
      throw err;
    }
  };

  const handleSignOut = async () => {
    try {
      await googleSignOut();
      setGoogleAccessToken(null);
      setChats([]);
      setActiveChatId(null);
      setMessagesByChat({});
      setMaterials([]);
      setActiveMaterial(null);
      setQuizzes([]);
      setDecks([]);
      setSessions([]);
      setPreferences(DEFAULT_PREFERENCES);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const handleNewChat = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      setIsStreaming(false);
      setStreamingText('');
    }
    setActiveChatId(null);
    setActiveMaterial(null);
    setChatError(null);
    setActiveSection('chat');
  }, []);

  const handleSelectChat = useCallback(
    async (chatId: string) => {
      setActiveChatId(chatId);
      setActiveSection('chat');
      setChatError(null);

      const chatObj = chats.find((c) => c.id === chatId);
      if (chatObj?.materialId) {
        const mat = materials.find((m) => m.id === chatObj.materialId) || null;
        setActiveMaterial(mat);
      } else {
        setActiveMaterial(null);
      }

      if (user && !messagesByChat[chatId]) {
        try {
          const msgs = await listChatMessages(user.uid, chatId);
          setMessagesByChat((prev) => ({ ...prev, [chatId]: msgs }));
        } catch (err) {
          console.error('Could not load chat messages:', err);
        }
      }
    },
    [chats, materials, messagesByChat, user]
  );

  const handleDeleteChat = async (chatId: string) => {
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChatId === chatId) {
      setActiveChatId(null);
    }
    if (user) {
      await deleteChatSession(user.uid, chatId);
    }
  };

  // Zero-latency optimistic send: renders user message and starts streaming immediately
  // while persisting session & messages to Firestore in parallel.
  const handleSendMessage = async (text: string, attachment?: PendingAttachment | null) => {
    setChatError(null);
    const now = Date.now();
    const titleSeed = text.length > 48 ? `${text.slice(0, 48).trim()}...` : text;

    let currentChatId = activeChatId;
    const isNewSession = !currentChatId;
    const existingMessages = currentChatId ? messagesByChat[currentChatId] || [] : [];

    if (!currentChatId) {
      currentChatId = makeSafeId('chat');
      const optimisticChat: ChatSession = {
        id: currentChatId,
        userId: user?.uid || 'guest',
        title: titleSeed,
        lastMessagePreview: text.slice(0, 120),
        materialId: activeMaterial?.id || '',
        materialName: activeMaterial?.title || '',
        messageCount: 1,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setChats((prev) => [optimisticChat, ...prev]);
      setActiveChatId(currentChatId);
    }

    const userMsgId = makeSafeId('msg');
    const userMsg: ChatMessage = {
      id: userMsgId,
      userId: user?.uid || 'guest',
      chatId: currentChatId,
      role: 'user',
      content: text,
      attachmentName: attachment?.fileName || '',
      attachmentType: attachment?.mimeType || '',
      createdAtMs: now,
    };

    const updatedThread = [...existingMessages, userMsg];
    setMessagesByChat((prev) => ({ ...prev, [currentChatId!]: updatedThread }));

    // Persist session + user message in the background without delaying AI streaming
    const activeUid = user?.uid;
    const sessionAndUserPersist: Promise<void> = activeUid
      ? (async () => {
          if (isNewSession) {
            await createChatSession(
              activeUid,
              titleSeed,
              activeMaterial?.id || '',
              activeMaterial?.title || '',
              currentChatId!
            );
          }
          await saveChatMessage(
            activeUid,
            currentChatId!,
            'user',
            text,
            attachment?.fileName || '',
            attachment?.mimeType || '',
            userMsgId
          );
        })().catch((err) => console.error('Background chat persist error:', err))
      : Promise.resolve();

    // Stream Gemini response immediately
    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);
    setStreamingText('');

    try {
      let userLocation: { latitude: number; longitude: number } | null = null;
      if (groundingMode === 'maps' && navigator.geolocation) {
        userLocation = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
            () => resolve(null),
            { timeout: 2500, enableHighAccuracy: false }
          );
        });
      }

      let streamSources: GroundingSource[] = [];
      const streamResult = await streamStudyChat({
        messages: updatedThread.map((m) => ({ role: m.role, content: m.content })),
        explanationStyle: preferences.explanationStyle,
        speedMode,
        grounding: groundingMode,
        userLocation,
        materialContext: activeMaterial
          ? {
              title: activeMaterial.title,
              summary: activeMaterial.summary,
              extractedText: activeMaterial.extractedText,
            }
          : undefined,
        attachment: attachment
          ? {
              fileName: attachment.fileName,
              mimeType: attachment.mimeType,
              base64Data: attachment.base64Data,
            }
          : undefined,
        signal: controller.signal,
        onChunk: (partial) => setStreamingText(partial),
        onSources: (srcs) => {
          streamSources = srcs;
        },
      });

      const replyContent = streamResult.text.trim() || 'I finished reviewing your request.';
      const finalSources = streamResult.sources.length > 0 ? streamResult.sources : streamSources;
      const assistantMsgId = makeSafeId('msg');
      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        userId: activeUid || 'guest',
        chatId: currentChatId,
        role: 'assistant',
        content: replyContent,
        attachmentName: '',
        attachmentType: '',
        sources: finalSources.length > 0 ? finalSources : undefined,
        createdAtMs: Date.now(),
      };

      const completedThread = [...updatedThread, assistantMsg];
      setMessagesByChat((prev) => ({ ...prev, [currentChatId!]: completedThread }));

      const preview = replyContent.replace(/[#*_`]/g, '').slice(0, 140);
      setChats((prev) =>
        prev.map((c) =>
          c.id === currentChatId
            ? {
                ...c,
                lastMessagePreview: preview,
                messageCount: completedThread.length,
                updatedAtMs: Date.now(),
              }
            : c
        )
      );

      if (activeUid) {
        void sessionAndUserPersist.then(async () => {
          try {
            await Promise.all([
              saveChatMessage(activeUid, currentChatId!, 'assistant', replyContent, '', '', assistantMsgId),
              updateChatSessionMeta(activeUid, currentChatId!, {
                lastMessagePreview: preview,
                messageCount: completedThread.length,
              }),
            ]);
          } catch (err) {
            console.error('Background assistant message persist error:', err);
          }
        });
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setChatError(err instanceof Error ? err.message : 'Unable to reach Study Buddy AI.');
      }
    } finally {
      setIsStreaming(false);
      setStreamingText('');
      abortRef.current = null;
    }
  };

  const handleStopStreaming = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
  }, []);

  // Materials handlers
  const handleAddMaterial = useCallback(
    async (
      input: Omit<StudyMaterial, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
    ): Promise<StudyMaterial> => {
      const saved = user
        ? await createStudyMaterial(user.uid, input)
        : {
            ...input,
            id: makeSafeId('mat'),
            userId: 'guest',
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
          };
      setMaterials((prev) => [saved, ...prev]);
      if (input.kind === 'pdf' || input.kind === 'image') {
        void recordStudyActivity('summary', `Summarized ${saved.title}`, 5);
      }
      return saved;
    },
    [user, recordStudyActivity]
  );

  const handleUpdateMaterial = async (
    id: string,
    updates: Partial<Pick<StudyMaterial, 'title' | 'notes'>>
  ) => {
    setMaterials((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...updates, updatedAtMs: Date.now() } : m))
    );
    if (user) {
      await updateStudyMaterialNotes(user.uid, id, updates);
    }
  };

  const handleDeleteMaterial = async (id: string) => {
    setMaterials((prev) => prev.filter((m) => m.id !== id));
    if (activeMaterial?.id === id) setActiveMaterial(null);
    if (user) {
      await deleteStudyMaterial(user.uid, id);
    }
  };

  const handleSaveAssistantMessageAsNote = useCallback(
    async (content: string) => {
      const firstLine = content.split('\n')[0].replace(/[#*_]/g, '').trim();
      const title = (firstLine || 'Study Note').slice(0, 80);
      await handleAddMaterial({
        title,
        fileName: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'note'}.md`,
        mimeType: 'text/markdown',
        fileSize: content.length,
        kind: 'note',
        summary: content.slice(0, 600),
        keyPoints: [],
        extractedText: content,
        notes: content,
      });
    },
    [handleAddMaterial]
  );

  const handleShareToChat = useCallback((content: string) => {
    setDraftShareText(content.slice(0, 2000));
    setActiveSection('google-chat');
  }, []);

  const handleLaunchToolFromChat = useCallback((tab: StudyToolTab, topic?: string) => {
    setActiveToolTab(tab);
    if (topic) setToolSeedTopic(topic);
    setActiveSection('tools');
  }, []);

  // Quiz handlers
  const handleCreateQuiz = async (
    input: Omit<QuizAttempt, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
  ): Promise<QuizAttempt> => {
    const saved = user
      ? await createQuizAttempt(user.uid, input)
      : {
          ...input,
          id: makeSafeId('quiz'),
          userId: 'guest',
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        };
    setQuizzes((prev) => [saved, ...prev]);
    return saved;
  };

  const handleCompleteQuiz = async (
    quizId: string,
    userAnswers: number[],
    correctCount: number,
    score: number
  ) => {
    const target = quizzes.find((q) => q.id === quizId);
    setQuizzes((prev) =>
      prev.map((q) =>
        q.id === quizId
          ? { ...q, userAnswers, correctCount, score, status: 'completed', updatedAtMs: Date.now() }
          : q
      )
    );
    if (user) {
      await completeQuizAttempt(user.uid, quizId, userAnswers, correctCount, score);
    }
    void recordStudyActivity(
      'quiz',
      `Completed quiz: ${target?.title || 'Practice Quiz'} (${score}%)`,
      8
    );
  };

  const handleDeleteQuiz = async (quizId: string) => {
    setQuizzes((prev) => prev.filter((q) => q.id !== quizId));
    if (user) {
      await deleteQuizAttempt(user.uid, quizId);
    }
  };

  // Flashcards handlers
  const handleCreateDeck = async (
    input: Omit<FlashcardDeck, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>
  ): Promise<FlashcardDeck> => {
    const saved = user
      ? await createFlashcardDeck(user.uid, input)
      : {
          ...input,
          id: makeSafeId('deck'),
          userId: 'guest',
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        };
    setDecks((prev) => [saved, ...prev]);
    void recordStudyActivity('flashcards', `Created flashcards: ${saved.title}`, 5);
    return saved;
  };

  const handleUpdateDeck = async (deckId: string, cards: FlashcardDeck['cards']) => {
    const masteredCount = cards.filter((c) => c.mastered).length;
    setDecks((prev) =>
      prev.map((d) =>
        d.id === deckId ? { ...d, cards, masteredCount, updatedAtMs: Date.now() } : d
      )
    );
    if (user) {
      await updateFlashcardDeckProgress(user.uid, deckId, cards);
    }
  };

  const handleDeleteDeck = async (deckId: string) => {
    setDecks((prev) => prev.filter((d) => d.id !== deckId));
    if (user) {
      await deleteFlashcardDeck(user.uid, deckId);
    }
  };

  // Preferences handler
  const handleSavePreferences = async (next: UserPreferences) => {
    setPreferences(next);
    if (!timerRunning) {
      setSecondsLeft((timerMode === 'focus' ? next.focusDuration : next.breakDuration) * 60);
    }
    if (user) {
      await updateUserPreferences(user.uid, next);
    }
  };

  const activeChat = chats.find((c) => c.id === activeChatId) || null;
  const currentMessages = activeChatId ? messagesByChat[activeChatId] || [] : [];

  const headerTitle =
    activeSection === 'chat'
      ? activeChat?.title || 'Study Buddy AI'
      : activeSection === 'materials'
      ? 'My Materials'
      : activeSection === 'tools'
      ? 'Study Tools'
      : activeSection === 'live-studio'
      ? 'Live AI Studio'
      : activeSection === 'maps'
      ? 'Study Spots Explorer'
      : activeSection === 'lab-3d'
      ? '3D Study Lab'
      : activeSection === 'google-chat'
      ? 'Google Chat'
      : activeSection === 'progress'
      ? 'My Progress'
      : 'Settings';

  const formatMiniTimer = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="h-screen w-screen overflow-hidden flex liquid-canvas text-zinc-900 dark:text-zinc-100">
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={() => setSidebarOpen((o) => !o)}
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          if (window.innerWidth < 768) setSidebarOpen(false);
        }}
        chats={chats}
        activeChatId={activeChatId}
        onNewChat={() => {
          handleNewChat();
          if (window.innerWidth < 768) setSidebarOpen(false);
        }}
        onSelectChat={(id) => {
          void handleSelectChat(id);
          if (window.innerWidth < 768) setSidebarOpen(false);
        }}
        onDeleteChat={(id) => void handleDeleteChat(id)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        user={user}
        authReady={authReady}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-300 px-4 py-2 text-xs sm:text-sm text-amber-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span>
              <strong>Google Maps Demo Quota Exceeded:</strong> Switch to your own Google Cloud API key to continue using interactive Maps and Places features.{' '}
              <a
                href="https://console.cloud.google.com/google/maps-apis/credentials"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium"
              >
                Create an API key in Google Cloud Console
              </a>
            </span>
            <button
              type="button"
              onClick={() => setMapsQuotaExceeded(false)}
              className="text-amber-800 hover:text-amber-950 font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Minimal Floating Top Header */}
        <header className="h-14 shrink-0 px-4 sm:px-7 pt-2 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Open sidebar"
                aria-label="Open sidebar"
                className="p-2 rounded-[12px] liquid-glass-interactive text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-50 cursor-pointer shrink-0"
              >
                <PanelLeftOpen className="w-[18px] h-[18px]" />
              </button>
            )}
            <span className="font-display text-[14.5px] font-semibold tracking-tight text-zinc-800 dark:text-zinc-200 truncate">
              {headerTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {timerRunning && (
              <button
                type="button"
                onClick={() => {
                  setActiveSection('tools');
                  setActiveToolTab('timer');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] liquid-glass text-[#4F46E5] dark:text-[#A5B4FC] text-xs font-mono tabular-nums font-medium cursor-pointer whitespace-nowrap"
              >
                <Timer className="w-3.5 h-3.5" />
                <span>{formatMiniTimer(secondsLeft)}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              title="Quick jump (Ctrl+K)"
              aria-label="Open quick jump menu"
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-[12px] liquid-glass-interactive text-[12.5px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Quick jump</span>
              <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500">Ctrl K</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-[12px] liquid-glass-interactive text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {activeSection === 'chat' && currentMessages.length > 0 && (
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[12px] liquid-glass-interactive text-[13px] font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 text-[#4F46E5] dark:text-[#A5B4FC]" />
                <span>New Chat</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Section View */}
        {activeSection === 'chat' && (
          <ChatView
            messages={currentMessages}
            isStreaming={isStreaming}
            streamingText={streamingText}
            error={chatError}
            activeMaterial={activeMaterial}
            materials={materials}
            speedMode={speedMode}
            onChangeSpeedMode={setSpeedMode}
            groundingMode={groundingMode}
            onChangeGroundingMode={setGroundingMode}
            onSelectMaterial={setActiveMaterial}
            onSendMessage={(text, att) => void handleSendMessage(text, att)}
            onStopStreaming={handleStopStreaming}
            onSaveAsNote={(content) => void handleSaveAssistantMessageAsNote(content)}
            onShareToChat={handleShareToChat}
            onLaunchTool={handleLaunchToolFromChat}
          />
        )}

        {activeSection !== 'chat' && (
          <Suspense fallback={<SectionFallback />}>
            {activeSection === 'materials' && (
              <MaterialsView
                materials={materials}
                decks={decks}
                onAddMaterial={handleAddMaterial}
                onUpdateMaterial={handleUpdateMaterial}
                onDeleteMaterial={handleDeleteMaterial}
                onAskInChat={(mat) => {
                  handleNewChat();
                  setActiveMaterial(mat);
                  setActiveSection('chat');
                }}
                onLaunchToolWithMaterial={(tab, mat) => {
                  setToolSeedMaterialId(mat.id);
                  setToolSeedTopic(mat.title);
                  setActiveToolTab(tab);
                  setActiveSection('tools');
                }}
                onShareMaterialToChat={(mat) => {
                  const pts =
                    mat.keyPoints.length > 0
                      ? `\n\nKey Takeaways:\n${mat.keyPoints
                          .slice(0, 5)
                          .map((p) => `• ${p}`)
                          .join('\n')}`
                      : '';
                  setDraftShareText(
                    `*Study Notes: ${mat.title}*\n\n${mat.summary.slice(0, 1200)}${pts}`
                  );
                  setActiveSection('google-chat');
                }}
              />
            )}

            {activeSection === 'live-studio' && (
              <LiveStudioView
                user={user}
                materials={materials}
                onSaveTranscriptAsNote={async (title, content) => {
                  await handleAddMaterial({
                    title: title.slice(0, 120),
                    fileName: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'transcript'}.txt`,
                    mimeType: 'text/plain',
                    fileSize: content.length,
                    kind: 'note',
                    summary: content.slice(0, 500),
                    keyPoints: [],
                    extractedText: content,
                    notes: content,
                  });
                }}
                onAskMaterialInChat={(mat) => {
                  handleNewChat();
                  setActiveMaterial(mat);
                  setActiveSection('chat');
                }}
              />
            )}

            {activeSection === 'maps' && (
              <StudySpotsMapView user={user} onSignIn={handleSignIn} />
            )}

            {activeSection === 'lab-3d' && <ThreeStudyLabView />}

            {activeSection === 'google-chat' && (
              <GoogleChatView
                user={user}
                accessToken={googleAccessToken}
                onSignIn={handleSignIn}
                materials={materials}
                draftShareText={draftShareText}
                onClearDraftShare={() => setDraftShareText('')}
                onAskStudyBuddy={(questionText) => {
                  handleNewChat();
                  setActiveSection('chat');
                  void handleSendMessage(
                    `Explain this question from my study group:\n\n${questionText}`
                  );
                }}
              />
            )}

            {activeSection === 'tools' && (
              <StudyToolsView
                activeTab={activeToolTab}
                onChangeTab={setActiveToolTab}
                seedTopic={toolSeedTopic}
                seedMaterialId={toolSeedMaterialId}
                materials={materials}
                quizzes={quizzes}
                decks={decks}
                timer={{
                  mode: timerMode,
                  secondsLeft,
                  isRunning: timerRunning,
                  focusDuration: preferences.focusDuration,
                  breakDuration: preferences.breakDuration,
                  onToggleRun: () => setTimerRunning((r) => !r),
                  onReset: () => {
                    setTimerRunning(false);
                    setSecondsLeft(
                      (timerMode === 'focus'
                        ? preferences.focusDuration
                        : preferences.breakDuration) * 60
                    );
                  },
                  onSwitchMode: (m) => {
                    setTimerRunning(false);
                    setTimerMode(m);
                    setSecondsLeft(
                      (m === 'focus' ? preferences.focusDuration : preferences.breakDuration) * 60
                    );
                  },
                  onLogNow: () => {
                    const elapsedMins = Math.max(
                      1,
                      Math.round((preferences.focusDuration * 60 - secondsLeft) / 60)
                    );
                    void recordStudyActivity(
                      'timer',
                      `Focus session (${elapsedMins}m)`,
                      elapsedMins
                    );
                    setTimerRunning(false);
                    setSecondsLeft(preferences.focusDuration * 60);
                  },
                }}
                onSaveMaterial={handleAddMaterial}
                onCreateQuiz={handleCreateQuiz}
                onCompleteQuiz={handleCompleteQuiz}
                onDeleteQuiz={handleDeleteQuiz}
                onCreateDeck={handleCreateDeck}
                onUpdateDeck={handleUpdateDeck}
                onDeleteDeck={handleDeleteDeck}
                onAskMaterialInChat={(mat) => {
                  handleNewChat();
                  setActiveMaterial(mat);
                  setActiveSection('chat');
                }}
              />
            )}

            {activeSection === 'progress' && (
              <ProgressView
                sessions={sessions}
                quizzes={quizzes}
                decks={decks}
                dailyGoalMinutes={preferences.dailyGoalMinutes}
              />
            )}

            {activeSection === 'settings' && (
              <SettingsView
                preferences={preferences}
                onSavePreferences={handleSavePreferences}
                darkMode={darkMode}
                onToggleDarkMode={setDarkMode}
                user={user}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
              />
            )}
          </Suspense>
        )}
      </div>

      {/* Quick Jump Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPalette
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
        chats={chats}
        materials={materials}
        darkMode={darkMode}
        speedMode={speedMode}
        onNewChat={handleNewChat}
        onSelectSection={setActiveSection}
        onLaunchTool={(tab) => {
          setActiveToolTab(tab);
          setActiveSection('tools');
        }}
        onSelectChat={(id) => void handleSelectChat(id)}
        onAskMaterial={(mat) => {
          handleNewChat();
          setActiveMaterial(mat);
          setActiveSection('chat');
        }}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onToggleSpeedMode={() => setSpeedMode((m) => (m === 'fast' ? 'balanced' : 'fast'))}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudyBuddyApp />
    </ErrorBoundary>
  );
}
