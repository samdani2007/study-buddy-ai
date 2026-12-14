import React, { useCallback, useEffect, useState } from 'react';
import {
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Users,
  Trash2,
  Search,
  BookOpen,
  ExternalLink,
  Loader2,
  AlertCircle,
  Sparkles,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { StudyMaterial } from '../types';
import {
  CHAT_CONSOLE_CONFIG_URL,
  createChatSpace,
  deleteSpaceMessage,
  GoogleChatApiError,
  GoogleChatMember,
  GoogleChatMessage,
  GoogleChatSpace,
  listChatSpaces,
  listSpaceMembers,
  listSpaceMessages,
  sendSpaceMessage,
} from '../lib/googleChat';
import { GoogleSignInButton } from './GoogleSignInButton';

interface PendingConfirmAction {
  title: string;
  description: string;
  preview?: string;
  confirmLabel: string;
  isDestructive?: boolean;
  onConfirm: () => Promise<void>;
}

interface GoogleChatViewProps {
  user: User | null;
  accessToken: string | null;
  onSignIn: () => Promise<void>;
  materials: StudyMaterial[];
  draftShareText: string;
  onClearDraftShare: () => void;
  onAskStudyBuddy: (questionText: string) => void;
}

export const GoogleChatView: React.FC<GoogleChatViewProps> = ({
  user,
  accessToken,
  onSignIn,
  materials,
  draftShareText,
  onClearDraftShare,
  onAskStudyBuddy,
}) => {
  const [spaces, setSpaces] = useState<GoogleChatSpace[]>([]);
  const [spaceSearch, setSpaceSearch] = useState('');
  const [selectedSpaceName, setSelectedSpaceName] = useState<string | null>(null);
  const [messages, setMessages] = useState<GoogleChatMessage[]>([]);
  const [members, setMembers] = useState<GoogleChatMember[]>([]);
  const [showMembers, setShowMembers] = useState(false);

  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [apiError, setApiError] = useState<{
    message: string;
    isAppNotConfigured?: boolean;
    isWorkspaceRequired?: boolean;
    isAuthError?: boolean;
  } | null>(null);

  const [composerText, setComposerText] = useState('');
  const [showMaterialPicker, setShowMaterialPicker] = useState(false);

  // Create Space Form
  const [creatingSpace, setCreatingSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceDesc, setNewSpaceDesc] = useState('');

  // Mandatory Confirmation Dialog State
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);

  // Sync incoming shared study note into composer
  useEffect(() => {
    if (draftShareText) {
      setComposerText(draftShareText);
      onClearDraftShare();
    }
  }, [draftShareText, onClearDraftShare]);

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof GoogleChatApiError) {
      setApiError({
        message: err.message,
        isAppNotConfigured: err.isAppNotConfigured,
        isWorkspaceRequired: err.isWorkspaceRequired,
        isAuthError: err.isAuthError,
      });
    } else {
      setApiError({
        message: err instanceof Error ? err.message : 'Unable to reach Google Chat.',
      });
    }
  }, []);

  const loadSpaces = useCallback(async () => {
    if (!accessToken) return;
    setLoadingSpaces(true);
    setApiError(null);
    try {
      const list = await listChatSpaces(accessToken);
      setSpaces(list);
      setSelectedSpaceName((prev) => {
        if (prev && list.some((s) => s.name === prev)) return prev;
        return list[0]?.name ?? null;
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingSpaces(false);
    }
  }, [accessToken, handleApiError]);

  const loadMessages = useCallback(
    async (spaceName: string) => {
      if (!accessToken) return;
      setLoadingMessages(true);
      setApiError(null);
      try {
        const msgs = await listSpaceMessages(accessToken, spaceName);
        setMessages(msgs);
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingMessages(false);
      }
    },
    [accessToken, handleApiError]
  );

  const loadMembers = useCallback(
    async (spaceName: string) => {
      if (!accessToken) return;
      try {
        const list = await listSpaceMembers(accessToken, spaceName);
        setMembers(list);
      } catch (err) {
        handleApiError(err);
      }
    },
    [accessToken, handleApiError]
  );

  useEffect(() => {
    if (accessToken) {
      void loadSpaces();
    } else {
      setSpaces([]);
      setSelectedSpaceName(null);
      setMessages([]);
      setMembers([]);
    }
  }, [accessToken, loadSpaces]);

  useEffect(() => {
    if (accessToken && selectedSpaceName) {
      setShowMembers(false);
      void loadMessages(selectedSpaceName);
    }
  }, [accessToken, selectedSpaceName, loadMessages]);

  const handleConnectClick = async () => {
    setIsSigningIn(true);
    setApiError(null);
    try {
      await onSignIn();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsSigningIn(false);
    }
  };

  const selectedSpace = spaces.find((s) => s.name === selectedSpaceName) || null;
  const getSpaceTitle = (s: GoogleChatSpace) =>
    s.displayName?.trim() ||
    (s.spaceType === 'DIRECT_MESSAGE' ? 'Direct Message' : s.name.replace('spaces/', 'Space '));

  const filteredSpaces = spaceSearch.trim()
    ? spaces.filter((s) =>
        getSpaceTitle(s).toLowerCase().includes(spaceSearch.toLowerCase())
      )
    : spaces;

  // Request confirmation before sending a Google Chat message
  const requestSendMessage = () => {
    if (!accessToken || !selectedSpace || !composerText.trim()) return;
    const textToSend = composerText.trim();
    const targetName = getSpaceTitle(selectedSpace);
    setPendingConfirm({
      title: `Send message to "${targetName}"?`,
      description:
        'This will post your message to Google Chat on your behalf so members of this space can see it.',
      preview: textToSend,
      confirmLabel: 'Send Message',
      onConfirm: async () => {
        const sent = await sendSpaceMessage(accessToken, selectedSpace.name, textToSend);
        setMessages((prev) => [...prev, sent]);
        setComposerText('');
      },
    });
  };

  // Request confirmation before creating a new Google Chat space
  const requestCreateSpace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !newSpaceName.trim()) return;
    const name = newSpaceName.trim();
    const desc = newSpaceDesc.trim();
    setPendingConfirm({
      title: `Create Google Chat space "${name}"?`,
      description: 'This will create a new study space inside your Google Workspace account.',
      preview: desc || undefined,
      confirmLabel: 'Create Space',
      onConfirm: async () => {
        const created = await createChatSpace(accessToken, name, desc);
        setSpaces((prev) => [created, ...prev]);
        setSelectedSpaceName(created.name);
        setNewSpaceName('');
        setNewSpaceDesc('');
        setCreatingSpace(false);
      },
    });
  };

  // Request confirmation before deleting a Google Chat message
  const requestDeleteMessage = (msg: GoogleChatMessage) => {
    if (!accessToken) return;
    setPendingConfirm({
      title: 'Delete this message from Google Chat?',
      description: 'This permanently removes the message from the Google Chat space and cannot be undone.',
      preview: msg.text || '(No text content)',
      confirmLabel: 'Delete Message',
      isDestructive: true,
      onConfirm: async () => {
        await deleteSpaceMessage(accessToken, msg.name);
        setMessages((prev) => prev.filter((m) => m.name !== msg.name));
      },
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setIsMutating(true);
    setApiError(null);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      setPendingConfirm(null);
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const insertMaterialIntoComposer = (mat: StudyMaterial) => {
    const bulletBlock =
      mat.keyPoints.length > 0
        ? `\n\nKey Takeaways:\n${mat.keyPoints.slice(0, 5).map((p) => `• ${p}`).join('\n')}`
        : '';
    const formatted = `*Study Notes: ${mat.title}*\n\n${mat.summary.slice(0, 1200)}${bulletBlock}`;
    setComposerText(formatted);
    setShowMaterialPicker(false);
  };

  // Unauthenticated / Token Unavailable Gate
  if (!user || !accessToken) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto px-6 sm:px-10 py-10 flex items-center justify-center">
        <div className="max-w-lg w-full rounded-[28px] liquid-glass p-8 sm:p-9 text-center space-y-5">
          <div className="w-13 h-13 rounded-[18px] bg-white/85 dark:bg-white/[0.08] border border-white/80 dark:border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_8px_20px_-6px_rgba(124,92,252,0.22)] text-[#7C5CFC] dark:text-[#C5B4FF] flex items-center justify-center mx-auto">
            <MessageSquare className="w-6 h-6" />
          </div>

          <div>
            <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
              Connect Google Chat
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Browse your Google Chat study spaces, send saved notes or summaries with your classmates, and bring group questions straight into Study Buddy AI.
            </p>
          </div>

          <div className="pt-1 flex justify-center">
            <GoogleSignInButton
              onClick={handleConnectClick}
              disabled={isSigningIn}
              label={
                isSigningIn
                  ? 'Connecting...'
                  : user
                  ? 'Reconnect with Google Chat'
                  : 'Sign in with Google'
              }
            />
          </div>

          {apiError && (
            <div className="text-left rounded-[16px] bg-rose-500/10 border border-rose-500/25 p-3.5 text-xs text-rose-700 dark:text-rose-300">
              {apiError.message}
            </div>
          )}

          <div className="pt-3 border-t border-zinc-900/[0.06] dark:border-white/[0.08] text-left space-y-2 text-[12.5px] text-zinc-600 dark:text-zinc-400">
            <div className="font-medium text-zinc-800 dark:text-zinc-200">
              Google Chat Requirements
            </div>
            <p>
              1. Requires a Business or Enterprise Google Workspace account with Google Chat access (personal @gmail.com accounts are not supported by the Google Chat API).
            </p>
            <p>
              2. Complete the one-time Chat app setup in Google Cloud Console:{' '}
              <a
                href={CHAT_CONSOLE_CONFIG_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#6B48F5] dark:text-[#C5B4FF] underline inline-flex items-center gap-1"
              >
                <span>Open Chat API Configuration</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden relative">
      {/* Header */}
      <div className="shrink-0 px-6 sm:px-10 pt-5 pb-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
              Google Chat
            </h1>
            <p className="mt-0.5 text-sm text-zinc-600/90 dark:text-zinc-400">
              Collaborate in your Workspace study spaces and share notes directly from Study Buddy AI.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadSpaces()}
              disabled={loadingSpaces}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[13px] liquid-glass-interactive text-[13px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSpaces ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setCreatingSpace(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[13px] liquid-btn-primary text-[13px] font-medium cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Study Space</span>
            </button>
          </div>
        </div>

        {/* Structured API Error Banner (404 Chat App Not Configured / 403 Workspace / 401 Auth) */}
        {apiError && (
          <div className="max-w-6xl mx-auto mt-3.5 rounded-[18px] liquid-glass border-amber-400/50 dark:border-amber-500/35 p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0 text-sm space-y-1.5">
              <div className="font-medium text-zinc-900 dark:text-zinc-100">
                {apiError.isAppNotConfigured
                  ? 'Google Chat App Configuration Required'
                  : apiError.isWorkspaceRequired
                  ? 'Google Workspace Account Required'
                  : apiError.isAuthError
                  ? 'Session Expired — Please Reconnect'
                  : 'Google Chat Notice'}
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 text-[13px] leading-relaxed">
                {apiError.message}
              </p>
              {apiError.isAppNotConfigured && (
                <a
                  href={CHAT_CONSOLE_CONFIG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6B48F5] dark:text-[#C5B4FF] underline"
                >
                  <span>Configure Google Chat App in Cloud Console</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {apiError.isWorkspaceRequired && (
                <p className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
                  Tip: Sign in with a Business or Enterprise Google Workspace account (consumer @gmail.com accounts are not supported by Google Chat API).
                </p>
              )}
              {apiError.isAuthError && (
                <div className="pt-1">
                  <GoogleSignInButton onClick={handleConnectClick} label="Reconnect Google Chat" />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setApiError(null)}
              aria-label="Dismiss message"
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Create Space Inline Sheet */}
      {creatingSpace && (
        <div className="shrink-0 px-6 sm:px-10 pb-4">
          <form
            onSubmit={requestCreateSpace}
            className="max-w-6xl mx-auto rounded-[20px] liquid-glass p-5 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
          >
            <div className="flex-1">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Study Space Name
              </label>
              <input
                type="text"
                value={newSpaceName}
                onChange={(e) => setNewSpaceName(e.target.value)}
                placeholder="e.g., Organic Chemistry Exam Group"
                className="w-full px-3.5 py-2 rounded-[12px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
                autoFocus
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Description (Optional)
              </label>
              <input
                type="text"
                value={newSpaceDesc}
                onChange={(e) => setNewSpaceDesc(e.target.value)}
                placeholder="Shared notes, summaries, and revision prep"
                className="w-full px-3.5 py-2 rounded-[12px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCreatingSpace(false)}
                className="px-3.5 py-2 rounded-[12px] text-sm text-zinc-600 dark:text-zinc-400 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newSpaceName.trim()}
                className="px-4 py-2 rounded-[12px] liquid-btn-primary text-sm font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                Continue
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main 2-Column Glass Workspace */}
      <div className="flex-1 min-h-0 px-6 sm:px-10 pb-6 overflow-hidden">
        <div className="max-w-6xl mx-auto h-full grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-0">
          {/* Left: Spaces List */}
          <div className="lg:col-span-4 h-full min-h-0 flex flex-col rounded-[24px] liquid-glass p-4 overflow-hidden">
            <div className="relative mb-3 shrink-0">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={spaceSearch}
                onChange={(e) => setSpaceSearch(e.target.value)}
                placeholder="Filter spaces..."
                aria-label="Filter Google Chat spaces"
                className="w-full pl-8.5 pr-3 py-2 rounded-[12px] liquid-input text-[13px] text-zinc-800 dark:text-zinc-200 focus:outline-none"
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5">
              {loadingSpaces ? (
                <div className="py-12 flex flex-col items-center gap-2 text-xs text-zinc-500">
                  <Loader2 className="w-5 h-5 animate-spin text-[#7C5CFC]" />
                  <span>Loading spaces...</span>
                </div>
              ) : filteredSpaces.length === 0 ? (
                <div className="py-10 px-3 text-center text-[13px] text-zinc-500 dark:text-zinc-400">
                  {spaces.length === 0
                    ? 'No Google Chat spaces found yet.'
                    : 'No spaces match your filter.'}
                </div>
              ) : (
                filteredSpaces.map((space) => {
                  const selected = space.name === selectedSpaceName;
                  return (
                    <button
                      key={space.name}
                      type="button"
                      onClick={() => setSelectedSpaceName(space.name)}
                      className={`w-full text-left px-3.5 py-3 rounded-[15px] transition-all cursor-pointer ${
                        selected
                          ? 'liquid-segment-active text-zinc-900 dark:text-zinc-50'
                          : 'hover:bg-white/55 dark:hover:bg-white/[0.06] text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <div className="font-display text-[13.5px] font-semibold truncate">
                        {getSpaceTitle(space)}
                      </div>
                      <div className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                        {space.spaceType === 'DIRECT_MESSAGE'
                          ? 'Direct message'
                          : space.spaceDetails?.description || 'Google Chat space'}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Active Space Thread & Composer */}
          <div className="lg:col-span-8 h-full min-h-0 flex flex-col rounded-[24px] liquid-glass overflow-hidden">
            {!selectedSpace ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <MessageSquare className="w-8 h-8 text-zinc-400 mb-3" />
                <p className="font-display text-base font-medium text-zinc-800 dark:text-zinc-200">
                  Select a Google Chat space
                </p>
                <p className="mt-1 text-sm text-zinc-500 max-w-sm">
                  Choose a space on the left to read messages or share study notes, or create a new study space.
                </p>
              </div>
            ) : (
              <>
                {/* Space Header */}
                <div className="shrink-0 px-5 py-4 border-b border-zinc-900/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {getSpaceTitle(selectedSpace)}
                    </h2>
                    {selectedSpace.spaceDetails?.description && (
                      <p className="text-xs text-zinc-500 truncate mt-0.5">
                        {selectedSpace.spaceDetails.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showMembers;
                        setShowMembers(next);
                        if (next) void loadMembers(selectedSpace.name);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[11px] text-xs font-medium transition-colors cursor-pointer ${
                        showMembers
                          ? 'liquid-segment-active text-[#6743F5] dark:text-[#C5B4FF]'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/60 dark:hover:bg-white/10'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Members</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadMessages(selectedSpace.name)}
                      title="Refresh messages"
                      aria-label="Refresh messages"
                      className="p-2 rounded-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingMessages ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Optional Members Strip */}
                {showMembers && (
                  <div className="shrink-0 px-5 py-3 border-b border-zinc-900/[0.06] dark:border-white/[0.08] bg-white/35 dark:bg-white/[0.03] text-xs text-zinc-600 dark:text-zinc-300">
                    <span className="font-medium text-zinc-800 dark:text-zinc-100 mr-2">
                      Members ({members.length}):
                    </span>
                    {members.length === 0
                      ? 'No member details returned.'
                      : members
                          .map((m) => m.member?.displayName || m.member?.name || 'Member')
                          .join(' · ')}
                  </div>
                )}

                {/* Messages Scroll Area */}
                <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-3.5">
                  {loadingMessages ? (
                    <div className="py-12 flex flex-col items-center gap-2 text-xs text-zinc-500">
                      <Loader2 className="w-5 h-5 animate-spin text-[#7C5CFC]" />
                      <span>Loading conversation...</span>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="py-14 text-center text-sm text-zinc-500 dark:text-zinc-400">
                      No messages in this space yet. Start by sharing a study note or question below.
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.name}
                        className="group rounded-[16px] bg-white/60 dark:bg-white/[0.04] border border-white/75 dark:border-white/[0.08] p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            {msg.sender?.displayName || msg.sender?.name || 'Workspace Member'}
                            {msg.createTime && (
                              <span className="text-zinc-400 font-normal ml-2">
                                {new Date(msg.createTime).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            {msg.text && (
                              <button
                                type="button"
                                onClick={() => onAskStudyBuddy(msg.text || '')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium text-[#6743F5] dark:text-[#C5B4FF] hover:bg-[#7C5CFC]/10 cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>Ask AI</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => requestDeleteMessage(msg)}
                              title="Delete message"
                              aria-label="Delete message"
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[14px] leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
                          {msg.text || '(Attachment or empty message)'}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                {/* Composer */}
                <div className="shrink-0 p-4 border-t border-zinc-900/[0.06] dark:border-white/[0.08] space-y-2.5">
                  {materials.length > 0 && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowMaterialPicker((o) => !o)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[11px] text-xs font-medium text-[#6743F5] dark:text-[#C5B4FF] hover:bg-[#7C5CFC]/10 transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Insert Saved Study Material</span>
                      </button>
                      {showMaterialPicker && (
                        <div className="absolute bottom-full left-0 mb-2 w-72 max-h-56 overflow-y-auto rounded-[16px] liquid-glass p-1.5 z-20">
                          {materials.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => insertMaterialIntoComposer(m)}
                              className="w-full text-left px-3 py-2 rounded-[10px] text-xs text-zinc-800 dark:text-zinc-200 hover:bg-white/70 dark:hover:bg-white/10 truncate cursor-pointer"
                            >
                              {m.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-end gap-2.5">
                    <textarea
                      rows={2}
                      value={composerText}
                      onChange={(e) => setComposerText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          requestSendMessage();
                        }
                      }}
                      placeholder={`Message ${getSpaceTitle(selectedSpace)}...`}
                      className="flex-1 resize-none rounded-[15px] liquid-input px-4 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={requestSendMessage}
                      disabled={!composerText.trim() || isMutating}
                      className="h-11 px-4 rounded-[14px] liquid-btn-primary inline-flex items-center gap-2 text-sm font-medium disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      <Send className="w-4 h-4" />
                      <span>Send</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mandatory User Confirmation Modal for All Mutating / Destructive Google Chat Actions */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gchat-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-xs p-4"
        >
          <div className="max-w-md w-full rounded-[24px] liquid-glass p-6 space-y-4">
            <h3
              id="gchat-confirm-title"
              className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-50"
            >
              {pendingConfirm.title}
            </h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {pendingConfirm.description}
            </p>
            {pendingConfirm.preview && (
              <div className="max-h-40 overflow-y-auto rounded-[14px] bg-white/65 dark:bg-white/[0.05] border border-white/80 dark:border-white/10 p-3.5 text-[13px] text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
                {pendingConfirm.preview}
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                disabled={isMutating}
                className="px-4 py-2 rounded-[12px] liquid-glass-interactive text-sm font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                disabled={isMutating}
                className={`inline-flex items-center gap-2 px-4.5 py-2 rounded-[12px] text-sm font-medium text-white cursor-pointer disabled:opacity-60 ${
                  pendingConfirm.isDestructive
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-[0_8px_20px_-6px_rgba(225,29,72,0.5)]'
                    : 'liquid-btn-primary'
                }`}
              >
                {isMutating && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{pendingConfirm.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
