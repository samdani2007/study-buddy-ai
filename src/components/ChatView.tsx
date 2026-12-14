import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  FileText,
  Image as ImageIcon,
  Mic,
  MicOff,
  ArrowUp,
  Square,
  X,
  Copy,
  Check,
  BookmarkPlus,
  HelpCircle,
  Layers,
  BookOpen,
  Lightbulb,
  Paperclip,
  Send,
  Zap,
  Sparkles,
  Globe,
  MapPin,
  ExternalLink,
} from 'lucide-react';
import {
  ChatMessage,
  GroundingMode,
  PendingAttachment,
  ResponseSpeedMode,
  StudyMaterial,
  StudyToolTab,
} from '../types';
import { fileToBase64 } from '../lib/api';
import { StudyBuddyMark } from './Sidebar';

interface MessageRowProps {
  msg: ChatMessage;
  copied: boolean;
  saved: boolean;
  onCopy: (id: string, content: string) => void;
  onSave: (id: string, content: string) => void;
  onShareToChat: (content: string) => void;
  onLaunchTool: (tab: StudyToolTab, seedTopic?: string) => void;
}

const MessageRow = memo<MessageRowProps>(
  ({ msg, copied, saved, onCopy, onSave, onShareToChat, onLaunchTool }) => {
    if (msg.role === 'user') {
      return (
        <div className="flex justify-end">
          <div className="max-w-[82%] rounded-[20px] rounded-br-[6px] liquid-user-bubble px-4.5 py-3 text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100">
            {msg.attachmentName && (
              <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-medium text-[#4F46E5] dark:text-[#A5B4FC]">
                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{msg.attachmentName}</span>
              </div>
            )}
            <div className="whitespace-pre-wrap break-words">{msg.content}</div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex items-start gap-3.5">
        <div className="mt-0.5 shrink-0">
          <StudyBuddyMark className="w-7 h-7 drop-shadow-[0_4px_10px_rgba(79,70,229,0.24)]" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="study-prose text-zinc-800 dark:text-zinc-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
          </div>
          {msg.sources && msg.sources.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-zinc-900/[0.06] dark:border-white/[0.08]">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Sources
              </div>
              <div className="flex flex-wrap gap-1.5">
                {msg.sources.map((src, idx) => (
                  <a
                    key={`${src.uri}_${idx}`}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] bg-white/75 dark:bg-white/[0.07] border border-zinc-200/80 dark:border-white/10 text-[11.5px] font-medium text-[#4F46E5] dark:text-[#A5B4FC] hover:underline max-w-[260px]"
                  >
                    {src.type === 'maps' ? (
                      <MapPin className="w-3 h-3 shrink-0" />
                    ) : (
                      <Globe className="w-3 h-3 shrink-0" />
                    )}
                    <span className="truncate">{src.title}</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                  </a>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-1 text-[12px] text-zinc-500 dark:text-zinc-400">
            <button
              type="button"
              onClick={() => onCopy(msg.id, msg.content)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl hover:bg-white/65 dark:hover:bg-white/[0.08] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onSave(msg.id, msg.content)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl hover:bg-white/65 dark:hover:bg-white/[0.08] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              {saved ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Saved to Materials</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Save Note</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onLaunchTool('quiz', msg.content.slice(0, 140))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl hover:bg-white/65 dark:hover:bg-white/[0.08] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Quiz me</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchTool('flashcards', msg.content.slice(0, 140))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl hover:bg-white/65 dark:hover:bg-white/[0.08] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Make flashcards</span>
            </button>
            <button
              type="button"
              onClick={() => onShareToChat(msg.content)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl hover:bg-white/65 dark:hover:bg-white/[0.08] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Share to Chat</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
);

MessageRow.displayName = 'MessageRow';

interface ChatViewProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  streamingText: string;
  error: string | null;
  activeMaterial: StudyMaterial | null;
  materials: StudyMaterial[];
  speedMode: ResponseSpeedMode;
  onChangeSpeedMode: (mode: ResponseSpeedMode) => void;
  groundingMode: GroundingMode;
  onChangeGroundingMode: (mode: GroundingMode) => void;
  onSelectMaterial: (material: StudyMaterial | null) => void;
  onSendMessage: (text: string, attachment?: PendingAttachment | null) => void;
  onStopStreaming: () => void;
  onSaveAsNote: (content: string) => void;
  onShareToChat: (content: string) => void;
  onLaunchTool: (tab: StudyToolTab, seedTopic?: string) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  isStreaming,
  streamingText,
  error,
  activeMaterial,
  materials,
  speedMode,
  onChangeSpeedMode,
  groundingMode,
  onChangeGroundingMode,
  onSelectMaterial,
  onSendMessage,
  onStopStreaming,
  onSaveAsNote,
  onShareToChat,
  onLaunchTool,
}) => {
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [materialMenuOpen, setMaterialMenuOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  // Instant, zero-jank auto-scroll that only follows if the user is near the bottom
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 220 || !isStreaming) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, streamingText, isStreaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>, kind: 'pdf' | 'image') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);

    if (file.size > 18 * 1024 * 1024) {
      setUploadError('Please choose a file smaller than 18 MB.');
      return;
    }

    try {
      const base64Data = await fileToBase64(file);
      const previewUrl = kind === 'image' ? URL.createObjectURL(file) : undefined;
      setAttachment({
        fileName: file.name,
        mimeType: file.type || (kind === 'pdf' ? 'application/pdf' : 'image/png'),
        fileSize: file.size,
        base64Data,
        previewUrl,
        kind,
      });
      textareaRef.current?.focus();
    } catch {
      setUploadError('Could not read the selected file.');
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setUploadError('Voice input is not supported in this browser.');
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    setUploadError(null);
    const recognition = new SpeechRec();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const submit = () => {
    if (isStreaming) return;
    const trimmed = input.trim();
    if (!trimmed && !attachment) return;

    const finalPrompt =
      trimmed ||
      (attachment?.kind === 'pdf'
        ? `Please summarize "${attachment.fileName}" and highlight the most important study points.`
        : `Please analyze this image ("${attachment?.fileName}") and explain what it shows clearly.`);

    onSendMessage(finalPrompt, attachment);
    setInput('');
    setAttachment(null);
    setUploadError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const handleCopy = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  }, []);

  const handleSave = useCallback(
    (id: string, text: string) => {
      onSaveAsNote(text);
      setSavedId(id);
      setTimeout(() => setSavedId(null), 1800);
    },
    [onSaveAsNote]
  );

  const suggestedActions = [
    {
      title: 'Summarize a PDF',
      subtitle: 'Upload lecture slides or chapters for clear notes',
      icon: <FileText className="w-[18px] h-[18px] text-[#4F46E5] dark:text-[#A5B4FC]" />,
      onClick: () => pdfInputRef.current?.click(),
    },
    {
      title: 'Generate a Quiz',
      subtitle: 'Test your knowledge with multiple-choice questions',
      icon: <HelpCircle className="w-[18px] h-[18px] text-[#4F46E5] dark:text-[#A5B4FC]" />,
      onClick: () => onLaunchTool('quiz'),
    },
    {
      title: 'Create Flashcards',
      subtitle: 'Turn topics or notes into quick Q&A revision cards',
      icon: <Layers className="w-[18px] h-[18px] text-[#4F46E5] dark:text-[#A5B4FC]" />,
      onClick: () => onLaunchTool('flashcards'),
    },
    {
      title: 'Explain a Topic',
      subtitle: 'Break down tough concepts in simple step-by-step English',
      icon: <Lightbulb className="w-[18px] h-[18px] text-[#4F46E5] dark:text-[#A5B4FC]" />,
      onClick: () => {
        setInput('Explain ');
        textareaRef.current?.focus();
      },
    },
  ];

  const isEmpty = messages.length === 0 && !isStreaming;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,application/pdf,text/plain"
        className="hidden"
        onChange={(e) => handleFileSelect(e, 'pdf')}
      />
      <input
        ref={imgInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => handleFileSelect(e, 'image')}
      />

      {/* Scrollable Main Area */}
      <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8">
        {isEmpty ? (
          <div className="min-h-full max-w-[740px] mx-auto flex flex-col items-center justify-center py-10">
            <div className="mb-5 p-2.5 rounded-[22px] liquid-glass">
              <StudyBuddyMark className="w-12 h-12 drop-shadow-[0_8px_18px_rgba(79,70,229,0.3)]" />
            </div>
            <h1 className="font-display text-[30px] sm:text-[36px] font-semibold tracking-[-0.025em] text-zinc-900 dark:text-zinc-50 text-center [text-wrap:balance]">
              What would you like to study today?
            </h1>
            <p className="mt-2.5 text-[15px] text-zinc-600/90 dark:text-zinc-400 text-center max-w-md">
              Ask any question, upload a PDF or photo of your notes, or launch a focused study tool.
            </p>

            {/* Four Studio Glass Suggested Action Tiles */}
            <div className="mt-8 w-full grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {suggestedActions.map((action) => (
                <button
                  key={action.title}
                  type="button"
                  onClick={action.onClick}
                  className="group text-left p-4.5 rounded-[20px] liquid-glass-interactive cursor-pointer"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-[13px] bg-white/85 dark:bg-white/[0.08] border border-white/85 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_4px_12px_-4px_rgba(79,70,229,0.16)] flex items-center justify-center shrink-0">
                      {action.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-[14.5px] font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#4F46E5] dark:group-hover:text-[#A5B4FC] transition-colors">
                        {action.title}
                      </div>
                      <div className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        {action.subtitle}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-[760px] mx-auto py-7 space-y-7">
            {messages.map((msg) => (
              <MessageRow
                key={msg.id}
                msg={msg}
                copied={copiedId === msg.id}
                saved={savedId === msg.id}
                onCopy={handleCopy}
                onSave={handleSave}
                onShareToChat={onShareToChat}
                onLaunchTool={onLaunchTool}
              />
            ))}

            {/* Live Streaming Assistant Response */}
            {isStreaming && (
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 shrink-0">
                  <StudyBuddyMark className="w-7 h-7 drop-shadow-[0_4px_10px_rgba(79,70,229,0.24)]" />
                </div>
                <div className="flex-1 min-w-0">
                  {streamingText ? (
                    <div className="study-prose text-zinc-800 dark:text-zinc-200">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamingText}</ReactMarkdown>
                    </div>
                  ) : (
                    <div className="py-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                      Answering...
                    </div>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-[16px] liquid-glass border-rose-300/60 dark:border-rose-500/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="h-3" />
          </div>
        )}
      </div>

      {/* Floating Studio Glass Chat Input Composer */}
      <div className="shrink-0 px-4 sm:px-8 pb-5 pt-2">
        <div className="max-w-[760px] mx-auto">
          {activeMaterial && (
            <div className="mb-2.5 flex items-center justify-between gap-2 px-4 py-2 rounded-[14px] liquid-glass text-[13px] text-[#4338CA] dark:text-[#A5B4FC]">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Studying from <strong className="font-semibold">{activeMaterial.title}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectMaterial(null)}
                aria-label="Detach study material"
                className="p-1 rounded-lg hover:bg-indigo-500/15 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {uploadError && (
            <div className="mb-2 text-[13px] text-rose-600 dark:text-rose-400 px-2">
              {uploadError}
            </div>
          )}

          <div className="rounded-[24px] liquid-glass-composer transition-colors">
            {attachment && (
              <div className="px-4 pt-3.5 flex items-center gap-3">
                <div className="inline-flex items-center gap-2.5 max-w-full px-3 py-2 rounded-[14px] bg-white/75 dark:bg-white/[0.08] border border-white/80 dark:border-white/10">
                  {attachment.previewUrl ? (
                    <img
                      src={attachment.previewUrl}
                      alt={attachment.fileName}
                      className="w-8 h-8 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <FileText className="w-4 h-4 text-[#4F46E5] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[260px]">
                      {attachment.fileName}
                    </div>
                    <div className="text-[11.5px] text-zinc-500 tabular-nums">
                      {(attachment.fileSize / 1024).toFixed(0)} KB · Ready to study
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    aria-label="Remove attachment"
                    className="p-1 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything, paste notes, or attach a PDF..."
              aria-label="Type your study question"
              className="w-full resize-none bg-transparent px-5 pt-4 pb-2 text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none max-h-[180px]"
            />

            <div className="flex items-center justify-between gap-2 px-3.5 pb-3 pt-1">
              <div className="flex items-center gap-1 flex-wrap relative">
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[12px] text-[13px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-white/75 dark:hover:bg-white/[0.09] hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-4 h-4 text-[#4F46E5] dark:text-[#A5B4FC]" />
                  <span>Attach Doc</span>
                </button>

                <button
                  type="button"
                  onClick={() => imgInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[12px] text-[13px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-white/75 dark:hover:bg-white/[0.09] hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ImageIcon className="w-4 h-4 text-[#4F46E5] dark:text-[#A5B4FC]" />
                  <span>Image</span>
                </button>

                {/* Mutually exclusive Google Search & Google Maps Grounding toggles */}
                <button
                  type="button"
                  onClick={() =>
                    onChangeGroundingMode(groundingMode === 'search' ? 'none' : 'search')
                  }
                  title="Ground answers with live Google Search citations"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[12px] text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    groundingMode === 'search'
                      ? 'liquid-segment-active text-[#4F46E5] dark:text-[#A5B4FC]'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/75 dark:hover:bg-white/[0.09]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Web Search</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeGroundingMode(groundingMode === 'maps' ? 'none' : 'maps')
                  }
                  title="Ground answers with Google Maps places & links"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[12px] text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    groundingMode === 'maps'
                      ? 'liquid-segment-active text-[#4F46E5] dark:text-[#A5B4FC]'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/75 dark:hover:bg-white/[0.09]'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Maps</span>
                </button>

                {materials.length > 0 && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setMaterialMenuOpen((o) => !o)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[12px] text-[13px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-white/75 dark:hover:bg-white/[0.09] hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <BookOpen className="w-4 h-4 text-[#4F46E5] dark:text-[#A5B4FC]" />
                      <span className="hidden sm:inline">My Materials</span>
                    </button>
                    {materialMenuOpen && (
                      <div className="absolute bottom-full left-0 mb-2 w-64 max-h-60 overflow-y-auto rounded-[18px] liquid-glass p-1.5 z-30">
                        <div className="px-3 py-1.5 text-[11.5px] font-medium text-zinc-500">
                          Reference a saved material
                        </div>
                        {materials.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              onSelectMaterial(m);
                              setMaterialMenuOpen(false);
                            }}
                            className="w-full text-left px-3 py-2 rounded-[11px] text-[13px] text-zinc-800 dark:text-zinc-200 hover:bg-white/70 dark:hover:bg-white/10 truncate cursor-pointer"
                          >
                            {m.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Fast / Smart Response Speed Switcher */}
                <div
                  className="hidden sm:inline-flex items-center p-0.5 rounded-[11px] liquid-segment-track"
                  role="group"
                  aria-label="Response speed mode"
                >
                  <button
                    type="button"
                    onClick={() => onChangeSpeedMode('fast')}
                    title="Fast mode — instant answers"
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[9px] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      speedMode === 'fast'
                        ? 'liquid-segment-active text-[#4F46E5] dark:text-[#A5B4FC]'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>Fast</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeSpeedMode('balanced')}
                    title="Smart mode — deeper Gemini 4 reasoning"
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[9px] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      speedMode === 'balanced'
                        ? 'liquid-segment-active text-[#4F46E5] dark:text-[#A5B4FC]'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Smart</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  title={isListening ? 'Stop voice input' : 'Voice input'}
                  aria-label={isListening ? 'Stop voice input' : 'Voice input'}
                  className={`p-2 rounded-[12px] transition-colors cursor-pointer ${
                    isListening
                      ? 'bg-rose-500/18 text-rose-600 dark:text-rose-400'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-white/70 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {isListening ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
                </button>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    title="Stop response"
                    aria-label="Stop response"
                    className="w-9 h-9 rounded-[12px] bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submit}
                    disabled={!input.trim() && !attachment}
                    title="Send message"
                    aria-label="Send message"
                    className="w-9 h-9 rounded-[12px] liquid-btn-primary flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ArrowUp className="w-[18px] h-[18px]" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <p className="mt-2 text-center text-[12px] text-zinc-500/80 dark:text-zinc-500">
            Press Enter to send · Ctrl+K for quick jump · Double-check key exam facts.
          </p>
        </div>
      </div>
    </div>
  );
};
