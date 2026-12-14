import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  BookmarkPlus,
  CheckCircle2,
  FileAudio,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Scale,
  Search,
  Send,
  Sparkles,
  Upload,
  Volume2,
  AlertCircle,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { SavedStudyEvaluation, StudyMaterial } from '../types';
import {
  DecisionEvaluationResult,
  evaluateStudyAnswer,
  fetchSavedEvaluations,
  fileToBase64,
  saveEvaluationToSql,
  semanticSearchMaterials,
  transcribeStudyAudio,
} from '../lib/api';

type StudioTab = 'voice' | 'translate' | 'transcribe' | 'semantic' | 'decisions';

interface LiveStudioViewProps {
  user: User | null;
  materials: StudyMaterial[];
  onSaveTranscriptAsNote: (title: string, content: string) => Promise<void>;
  onAskMaterialInChat: (mat: StudyMaterial) => void;
}

const TARGET_LANGUAGES = [
  'Spanish',
  'French',
  'Hindi',
  'Japanese',
  'German',
  'Arabic',
  'Portuguese',
  'Mandarin Chinese',
];

function float32ToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64Pcm24kToFloat32(base64: string): Float32Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export const LiveStudioView: React.FC<LiveStudioViewProps> = ({
  user,
  materials,
  onSaveTranscriptAsNote,
  onAskMaterialInChat,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('voice');

  // Shared Live WebSocket + Dual AudioContext state
  const [liveModeActive, setLiveModeActive] = useState<'voice' | 'translate' | 'transcribe' | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>('Ready');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState('Spanish');
  const [liveTextInput, setLiveTextInput] = useState('');
  const [liveTranscriptLog, setLiveTranscriptLog] = useState<
    Array<{ id: string; speaker: 'You' | 'Study Buddy'; text: string }>
  >([]);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const isLiveRef = useRef(false);

  // Uploaded audio transcription state
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [transcribingFile, setTranscribingFile] = useState(false);
  const [fileTranscript, setFileTranscript] = useState('');
  const [fileTranscriptName, setFileTranscriptName] = useState('');
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [savedTranscriptNotice, setSavedTranscriptNotice] = useState(false);

  // Semantic Search state (gemini-embedding-2)
  const [semanticQuery, setSemanticQuery] = useState('');
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [semanticMatches, setSemanticMatches] = useState<
    Array<{ id: string; title: string; score: number; excerpt: string }>
  >([]);

  // Rubric Scorer & Router state (gemini-decision-1 + Cloud SQL history)
  const [evalQuestion, setEvalQuestion] = useState('');
  const [evalAnswer, setEvalAnswer] = useState('');
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalResult, setEvalResult] = useState<DecisionEvaluationResult | null>(null);
  const [evalHistory, setEvalHistory] = useState<SavedStudyEvaluation[]>([]);

  // Load Cloud SQL evaluation history
  useEffect(() => {
    if (!user) {
      setEvalHistory([]);
      return;
    }
    let active = true;
    fetchSavedEvaluations()
      .then((rows) => {
        if (active) setEvalHistory(rows);
      })
      .catch((err) => console.error('Could not load saved evaluations:', err));
    return () => {
      active = false;
    };
  }, [user]);

  const stopPlaybackQueue = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
  };

  const stopLiveSession = () => {
    isLiveRef.current = false;
    setLiveModeActive(null);
    setLiveStatus('Ready');

    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    stopPlaybackQueue();
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  };

  // Cleanup live session on unmount
  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, []);

  const schedulePcm24kAudio = (base64Pcm: string) => {
    if (!outputCtxRef.current) {
      outputCtxRef.current = new AudioContext({ sampleRate: 24000 });
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
    const ctx = outputCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const float32 = base64Pcm24kToFloat32(base64Pcm);
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration;
    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
  };

  const appendLiveTranscript = (speaker: 'You' | 'Study Buddy', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLiveTranscriptLog((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text} ${clean}`.replace(/\s+/g, ' ').trim() },
        ];
      }
      return [...prev, { id: `${Date.now()}_${Math.random()}`, speaker, text: clean }];
    });
  };

  const startLiveSession = async (mode: 'voice' | 'translate' | 'transcribe') => {
    stopLiveSession();
    setLiveError(null);
    setLiveStatus('Connecting...');
    setLiveModeActive(mode);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({ mode });
      if (mode === 'translate') {
        params.set('lang', targetLang);
      }
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?${params.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        isLiveRef.current = true;
        setLiveStatus('Connected — initializing audio...');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
          };
          if (msg.type === 'ready') {
            setLiveStatus(
              mode === 'voice'
                ? 'Listening — speak naturally'
                : mode === 'translate'
                ? `Translating live to ${targetLang}`
                : 'Live transcription active'
            );

            // Start 16kHz microphone capture once Gemini Live session is open
            const inputCtx = new AudioContext({ sampleRate: 16000 });
            inputCtxRef.current = inputCtx;
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (ev) => {
              if (!isLiveRef.current || wsRef.current?.readyState !== WebSocket.OPEN) return;
              const pcm = ev.inputBuffer.getChannelData(0);
              const base64 = float32ToInt16Base64(pcm);
              wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
          } else if (msg.type === 'audio' && msg.data) {
            schedulePcm24kAudio(msg.data);
          } else if (msg.type === 'input_transcript' && msg.text) {
            appendLiveTranscript('You', msg.text);
          } else if (msg.type === 'output_transcript' && msg.text) {
            appendLiveTranscript('Study Buddy', msg.text);
          } else if (msg.type === 'text' && msg.text) {
            if (mode === 'transcribe') {
              setFileTranscript((prev) => `${prev}${prev ? ' ' : ''}${msg.text}`.trim());
            } else {
              appendLiveTranscript('Study Buddy', msg.text);
            }
          } else if (msg.type === 'interrupted') {
            stopPlaybackQueue();
          } else if (msg.type === 'error') {
            setLiveError(msg.message || 'Live session error.');
            stopLiveSession();
          } else if (msg.type === 'closed') {
            stopLiveSession();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        setLiveError('Could not establish live WebSocket connection.');
        stopLiveSession();
      };
    } catch (err) {
      setLiveError(
        err instanceof Error
          ? err.message
          : 'Microphone access is required for live audio sessions.'
      );
      stopLiveSession();
    }
  };

  const handleSendLiveText = (e: React.FormEvent) => {
    e.preventDefault();
    const text = liveTextInput.trim();
    if (!text || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text', text }));
    appendLiveTranscript('You', text);
    setLiveTextInput('');
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 18 * 1024 * 1024) {
      setTranscribeError('Please upload an audio recording smaller than 18 MB.');
      return;
    }
    setTranscribingFile(true);
    setTranscribeError(null);
    setFileTranscriptName(file.name);
    try {
      const base64Data = await fileToBase64(file);
      const res = await transcribeStudyAudio({
        fileName: file.name,
        mimeType: file.type || 'audio/mpeg',
        base64Data,
      });
      setFileTranscript(res.transcript);
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Transcription failed.');
    } finally {
      setTranscribingFile(false);
    }
  };

  const handleSaveTranscript = async () => {
    if (!fileTranscript.trim()) return;
    await onSaveTranscriptAsNote(
      fileTranscriptName ? `Transcript: ${fileTranscriptName}` : 'Lecture Transcript',
      fileTranscript
    );
    setSavedTranscriptNotice(true);
    setTimeout(() => setSavedTranscriptNotice(false), 2000);
  };

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semanticQuery.trim()) return;
    if (materials.length === 0) {
      setSemanticError('Upload or create at least one study material first to search semantically.');
      return;
    }
    setSemanticLoading(true);
    setSemanticError(null);
    try {
      const res = await semanticSearchMaterials({
        query: semanticQuery.trim(),
        documents: materials.map((m) => ({
          id: m.id,
          title: m.title,
          text: `${m.summary}\n${m.extractedText}\n${m.notes}`.trim(),
        })),
      });
      setSemanticMatches(res.matches);
    } catch (err) {
      setSemanticError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSemanticLoading(false);
    }
  };

  const handleEvaluateAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalQuestion.trim() || !evalAnswer.trim()) return;
    setEvalLoading(true);
    setEvalError(null);
    try {
      const result = await evaluateStudyAnswer({
        question: evalQuestion.trim(),
        studentAnswer: evalAnswer.trim(),
      });
      setEvalResult(result);

      if (user) {
        try {
          const saved = await saveEvaluationToSql({
            subject: result.subjectArea,
            prompt: evalQuestion.trim(),
            studentAnswer: evalAnswer.trim(),
            decisionKind: 'score',
            scoreValue: result.masteryScore,
            label: result.label,
            rationale: result.rationale,
            metadata: {
              examReady: result.examReady,
              readinessConfidence: result.readinessConfidence,
            },
          });
          setEvalHistory((prev) => [saved, ...prev]);
        } catch (err) {
          console.error('Could not persist evaluation to Cloud SQL:', err);
        }
      }
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Rubric evaluation failed.');
    } finally {
      setEvalLoading(false);
    }
  };

  const tabs: Array<{ id: StudioTab; label: string; icon: React.ReactNode }> = [
    { id: 'voice', label: 'Voice Tutor', icon: <AudioLines className="w-4 h-4" /> },
    { id: 'translate', label: 'Live Translate', icon: <Languages className="w-4 h-4" /> },
    { id: 'transcribe', label: 'Audio Transcribe', icon: <FileAudio className="w-4 h-4" /> },
    { id: 'semantic', label: 'Smart Match', icon: <Search className="w-4 h-4" /> },
    { id: 'decisions', label: 'Rubric Grader', icon: <Scale className="w-4 h-4" /> },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-8 py-5">
      <div className="max-w-5xl mx-auto space-y-5 pb-8">
        <div>
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
            Live AI Studio
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Talk hands-free with your voice tutor, translate lectures live, transcribe audio, search notes by meaning, or score practice answers.
          </p>
        </div>

        {/* Segmented Tab Bar */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1.5 rounded-[16px] liquid-segment-track">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (liveModeActive && tab.id !== activeTab) {
                  stopLiveSession();
                }
                setActiveTab(tab.id);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'liquid-segment-active text-[#4F46E5] dark:text-[#A5B4FC]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1 & 2: LIVE VOICE TUTOR & LIVE TRANSLATOR */}
        {(activeTab === 'voice' || activeTab === 'translate') && (
          <div className="rounded-[24px] liquid-glass p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  {activeTab === 'voice'
                    ? 'Real-Time Voice Study Tutor'
                    : 'Live Lecture & Language Translator'}
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                  {activeTab === 'voice'
                    ? 'Hold a natural, interruptible two-way voice conversation about any subject.'
                    : 'Speak naturally and hear instant spoken translation in your chosen study language.'}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {activeTab === 'translate' && (
                  <select
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                    disabled={liveModeActive !== null}
                    aria-label="Target translation language"
                    className="px-3.5 py-2.5 rounded-[13px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  >
                    {TARGET_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                )}

                {liveModeActive === activeTab ? (
                  <button
                    type="button"
                    onClick={stopLiveSession}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium cursor-pointer"
                  >
                    <MicOff className="w-4 h-4" />
                    <span>End Session</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startLiveSession(activeTab)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    <span>{activeTab === 'voice' ? 'Start Voice Tutor' : 'Start Live Translate'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 px-3.5 py-2 rounded-[12px] bg-white/50 dark:bg-white/[0.04] border border-white/70 dark:border-white/10">
              <Volume2 className="w-4 h-4 text-[#4F46E5] dark:text-[#A5B4FC]" />
              <span>{liveStatus}</span>
            </div>

            {liveError && (
              <div className="rounded-[14px] bg-rose-500/10 border border-rose-400/40 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-300">
                {liveError}
              </div>
            )}

            {/* Live Transcript Feed */}
            <div className="rounded-[18px] bg-white/55 dark:bg-white/[0.03] border border-white/75 dark:border-white/10 p-4 min-h-[220px] max-h-[340px] overflow-y-auto space-y-3">
              {liveTranscriptLog.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-12">
                  Press Start above and speak into your microphone. Live transcripts will appear here as you talk.
                </p>
              ) : (
                liveTranscriptLog.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex flex-col ${entry.speaker === 'You' ? 'items-end' : 'items-start'}`}
                  >
                    <span className="text-[11px] font-medium text-zinc-500 mb-1">
                      {entry.speaker}
                    </span>
                    <div
                      className={`max-w-[85%] px-3.5 py-2.5 rounded-[15px] text-sm leading-relaxed ${
                        entry.speaker === 'You'
                          ? 'liquid-user-bubble text-zinc-900 dark:text-zinc-100'
                          : 'bg-white/80 dark:bg-white/[0.07] text-zinc-800 dark:text-zinc-200 border border-white/80 dark:border-white/10'
                      }`}
                    >
                      {entry.text}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Optional text nudge while live session is open */}
            <form onSubmit={handleSendLiveText} className="flex gap-2">
              <input
                type="text"
                value={liveTextInput}
                onChange={(e) => setLiveTextInput(e.target.value)}
                disabled={liveModeActive !== activeTab}
                placeholder={
                  liveModeActive === activeTab
                    ? 'Or type a quick prompt into the live voice session...'
                    : 'Start a live session above to send voice or text prompts'
                }
                className="flex-1 px-4 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={liveModeActive !== activeTab || !liveTextInput.trim()}
                className="px-4 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: AUDIO TRANSCRIBER (File + Live Mic) */}
        {activeTab === 'transcribe' && (
          <div className="rounded-[24px] liquid-glass p-6 space-y-5">
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
              className="hidden"
              onChange={handleAudioFileUpload}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Lecture Audio Transcriber
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Upload recorded lectures (MP3, WAV, M4A) or transcribe live from your microphone into saved notes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  disabled={transcribingFile}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer disabled:opacity-60"
                >
                  {transcribingFile ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{transcribingFile ? 'Transcribing...' : 'Upload Audio'}</span>
                </button>

                {liveModeActive === 'transcribe' ? (
                  <button
                    type="button"
                    onClick={stopLiveSession}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium cursor-pointer"
                  >
                    <MicOff className="w-4 h-4" />
                    <span>Stop Live Mic</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startLiveSession('transcribe')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] liquid-glass-interactive text-sm font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer"
                  >
                    <Mic className="w-4 h-4 text-[#4F46E5] dark:text-[#A5B4FC]" />
                    <span>Live Dictation</span>
                  </button>
                )}
              </div>
            </div>

            {transcribeError && (
              <div className="rounded-[14px] bg-rose-500/10 border border-rose-400/40 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-300">
                {transcribeError}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {fileTranscriptName ? `Source: ${fileTranscriptName}` : 'Transcript Output'}
                </span>
                {fileTranscript.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleSaveTranscript()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-indigo-500/10 cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>{savedTranscriptNotice ? 'Saved to Materials' : 'Save as Study Note'}</span>
                  </button>
                )}
              </div>
              <textarea
                rows={9}
                value={fileTranscript}
                onChange={(e) => setFileTranscript(e.target.value)}
                placeholder="Your transcribed lecture notes will appear here..."
                className="w-full resize-y rounded-[16px] liquid-input p-4 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* TAB 4: SMART SEMANTIC SEARCH (gemini-embedding-2) */}
        {activeTab === 'semantic' && (
          <div className="rounded-[24px] liquid-glass p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Smart Search &amp; Concept Match
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                Search across your saved study materials by meaning and conceptual similarity, even when exact keywords differ.
              </p>
            </div>

            <form onSubmit={handleSemanticSearch} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={semanticQuery}
                onChange={(e) => setSemanticQuery(e.target.value)}
                placeholder="Ask a concept question (e.g., how cells turn glucose into ATP energy)..."
                className="flex-1 px-4 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={semanticLoading || !semanticQuery.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {semanticLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Match Materials</span>
              </button>
            </form>

            {semanticError && (
              <p className="text-sm text-rose-600 dark:text-rose-400">{semanticError}</p>
            )}

            <div className="space-y-3">
              {semanticMatches.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 py-6 text-center">
                  {materials.length === 0
                    ? 'Add PDFs, docs, or notes in My Materials first to run semantic matching.'
                    : `Ready to search across ${materials.length} saved study material${materials.length === 1 ? '' : 's'}.`}
                </p>
              ) : (
                semanticMatches.map((match) => {
                  const matObj = materials.find((m) => m.id === match.id);
                  return (
                    <div
                      key={match.id}
                      className="p-4 rounded-[18px] bg-white/55 dark:bg-white/[0.04] border border-white/75 dark:border-white/10 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {match.title}
                        </h3>
                        <span className="text-xs font-mono font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                          {match.score}% match
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-200/70 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#4F46E5]"
                          style={{ width: `${Math.max(6, match.score)}%` }}
                        />
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                        {match.excerpt}
                      </p>
                      {matObj && (
                        <button
                          type="button"
                          onClick={() => onAskMaterialInChat(matObj)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F46E5] dark:text-[#A5B4FC] hover:underline cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Open in Study Chat</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 5: SORT, SCORE & DECIDE (gemini-decision-1 + Cloud SQL history) */}
        {activeTab === 'decisions' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={handleEvaluateAnswer}
              className="lg:col-span-7 rounded-[24px] liquid-glass p-6 space-y-4"
            >
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Calibrated Rubric Grader &amp; Topic Router
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Test your exam readiness with calibrated scoring, subject routing, and instant grading feedback.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Practice Question
                </label>
                <input
                  type="text"
                  value={evalQuestion}
                  onChange={(e) => setEvalQuestion(e.target.value)}
                  placeholder="e.g., Explain the difference between mitosis and meiosis."
                  className="w-full px-4 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Your Answer
                </label>
                <textarea
                  rows={5}
                  value={evalAnswer}
                  onChange={(e) => setEvalAnswer(e.target.value)}
                  placeholder="Write your explanation here to receive a calibrated 1–5 mastery score..."
                  className="w-full resize-y px-4 py-3 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                />
              </div>

              {evalError && (
                <p className="text-sm text-rose-600 dark:text-rose-400">{evalError}</p>
              )}

              <button
                type="submit"
                disabled={evalLoading || !evalQuestion.trim() || !evalAnswer.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {evalLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Scale className="w-4 h-4" />
                )}
                <span>Score My Answer</span>
              </button>

              {evalResult && (
                <div className="mt-4 rounded-[18px] bg-white/60 dark:bg-white/[0.05] border border-white/80 dark:border-white/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {evalResult.examReady ? (
                        <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600" />
                      ) : (
                        <AlertCircle className="w-4.5 h-4.5 text-amber-500" />
                      )}
                      <span>{evalResult.label}</span>
                    </div>
                    <span className="font-mono text-sm font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                      {evalResult.masteryScore.toFixed(1)} / 5.0
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-[12px] bg-white/60 dark:bg-white/[0.04]">
                      <div className="text-zinc-500">Subject Routed</div>
                      <div className="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                        {evalResult.subjectArea}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-[12px] bg-white/60 dark:bg-white/[0.04]">
                      <div className="text-zinc-500">Exam Readiness</div>
                      <div className="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                        {evalResult.examReady ? 'Ready' : 'Needs Polish'} ({evalResult.readinessConfidence}%)
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    {evalResult.rationale}
                  </p>
                </div>
              )}
            </form>

            {/* Saved Cloud SQL Evaluation History */}
            <div className="lg:col-span-5 rounded-[24px] liquid-glass p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Recent Graded Answers ({evalHistory.length})
              </h3>
              {!user ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Sign in with Google to save your rubric scores and track mastery over time.
                </p>
              ) : evalHistory.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Your graded practice answers will appear here automatically.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {evalHistory.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-[15px] bg-white/55 dark:bg-white/[0.04] border border-white/75 dark:border-white/10 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {item.subject}
                        </span>
                        <span className="text-xs font-mono font-semibold text-[#4F46E5] dark:text-[#A5B4FC] shrink-0">
                          {item.scoreValue !== null ? `${item.scoreValue.toFixed(1)}/5` : item.label}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 line-clamp-2">
                        {item.prompt}
                      </p>
                      <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                        {item.rationale}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
