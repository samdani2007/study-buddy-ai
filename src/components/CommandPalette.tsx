import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  FolderOpen,
  Layers,
  BarChart3,
  Settings,
  MessagesSquare,
  MessageSquare,
  BookOpen,
  Sun,
  Moon,
  Zap,
  Sparkles,
  Timer,
  HelpCircle,
  X,
  AudioLines,
  MapPin,
  Box,
} from 'lucide-react';
import { ChatSession, NavSection, ResponseSpeedMode, StudyMaterial, StudyToolTab } from '../types';

interface CommandItem {
  id: string;
  label: string;
  hint: string;
  group: 'Actions' | 'Recent Chats' | 'Materials';
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  chats: ChatSession[];
  materials: StudyMaterial[];
  darkMode: boolean;
  speedMode: ResponseSpeedMode;
  onNewChat: () => void;
  onSelectSection: (section: NavSection) => void;
  onLaunchTool: (tab: StudyToolTab) => void;
  onSelectChat: (chatId: string) => void;
  onAskMaterial: (material: StudyMaterial) => void;
  onToggleDarkMode: () => void;
  onToggleSpeedMode: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  chats,
  materials,
  darkMode,
  speedMode,
  onNewChat,
  onSelectSection,
  onLaunchTool,
  onSelectChat,
  onAskMaterial,
  onToggleDarkMode,
  onToggleSpeedMode,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'new-chat',
        label: 'New Study Chat',
        hint: 'Start a fresh conversation',
        group: 'Actions',
        icon: <Plus className="w-4 h-4" />,
        onSelect: () => onNewChat(),
      },
      {
        id: 'tool-quiz',
        label: 'Generate Practice Quiz',
        hint: 'Multiple-choice questions',
        group: 'Actions',
        icon: <HelpCircle className="w-4 h-4" />,
        onSelect: () => onLaunchTool('quiz'),
      },
      {
        id: 'tool-flashcards',
        label: 'Create Flashcards',
        hint: 'Active recall cards',
        group: 'Actions',
        icon: <Layers className="w-4 h-4" />,
        onSelect: () => onLaunchTool('flashcards'),
      },
      {
        id: 'tool-timer',
        label: 'Open Focus Timer',
        hint: 'Study & break sessions',
        group: 'Actions',
        icon: <Timer className="w-4 h-4" />,
        onSelect: () => onLaunchTool('timer'),
      },
      {
        id: 'sec-materials',
        label: 'My Materials',
        hint: 'PDFs, images & saved notes',
        group: 'Actions',
        icon: <FolderOpen className="w-4 h-4" />,
        onSelect: () => onSelectSection('materials'),
      },
      {
        id: 'sec-live-studio',
        label: 'Live AI Studio',
        hint: 'Voice tutor, live translate, transcribe & rubric grader',
        group: 'Actions',
        icon: <AudioLines className="w-4 h-4" />,
        onSelect: () => onSelectSection('live-studio'),
      },
      {
        id: 'sec-maps',
        label: 'Study Spots Map',
        hint: 'Explore libraries & cafes on Google Maps',
        group: 'Actions',
        icon: <MapPin className="w-4 h-4" />,
        onSelect: () => onSelectSection('maps'),
      },
      {
        id: 'sec-lab-3d',
        label: '3D Study Lab',
        hint: 'Interactive 3D solar system & Carbon-12 atom',
        group: 'Actions',
        icon: <Box className="w-4 h-4" />,
        onSelect: () => onSelectSection('lab-3d'),
      },
      {
        id: 'sec-google-chat',
        label: 'Google Chat',
        hint: 'Share study notes to spaces',
        group: 'Actions',
        icon: <MessagesSquare className="w-4 h-4" />,
        onSelect: () => onSelectSection('google-chat'),
      },
      {
        id: 'sec-progress',
        label: 'My Progress',
        hint: 'Study time & quiz scores',
        group: 'Actions',
        icon: <BarChart3 className="w-4 h-4" />,
        onSelect: () => onSelectSection('progress'),
      },
      {
        id: 'sec-settings',
        label: 'Settings',
        hint: 'Preferences & study goals',
        group: 'Actions',
        icon: <Settings className="w-4 h-4" />,
        onSelect: () => onSelectSection('settings'),
      },
      {
        id: 'toggle-speed',
        label: speedMode === 'fast' ? 'Switch to Smart Mode' : 'Switch to Fast Mode',
        hint: speedMode === 'fast' ? 'Deeper Gemini 4 reasoning' : 'Instant low-latency replies',
        group: 'Actions',
        icon: speedMode === 'fast' ? <Sparkles className="w-4 h-4" /> : <Zap className="w-4 h-4" />,
        onSelect: () => onToggleSpeedMode(),
      },
      {
        id: 'toggle-theme',
        label: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        hint: 'Change workspace appearance',
        group: 'Actions',
        icon: darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        onSelect: () => onToggleDarkMode(),
      },
    ];

    const chatItems: CommandItem[] = chats.slice(0, 6).map((c) => ({
      id: `chat-${c.id}`,
      label: c.title,
      hint: c.lastMessagePreview || 'Resume chat',
      group: 'Recent Chats',
      icon: <MessageSquare className="w-4 h-4" />,
      onSelect: () => onSelectChat(c.id),
    }));

    const matItems: CommandItem[] = materials.slice(0, 6).map((m) => ({
      id: `mat-${m.id}`,
      label: m.title,
      hint: 'Study this material in chat',
      group: 'Materials',
      icon: <BookOpen className="w-4 h-4" />,
      onSelect: () => onAskMaterial(m),
    }));

    return [...base, ...chatItems, ...matItems];
  }, [
    chats,
    materials,
    darkMode,
    speedMode,
    onNewChat,
    onSelectSection,
    onLaunchTool,
    onSelectChat,
    onAskMaterial,
    onToggleDarkMode,
    onToggleSpeedMode,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const runItem = (item: CommandItem | undefined) => {
    if (!item) return;
    item.onSelect();
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runItem(filtered[activeIndex]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/30 backdrop-blur-[4px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick command menu"
    >
      <div
        className="w-full max-w-[540px] rounded-[22px] liquid-glass overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-zinc-900/[0.07] dark:border-white/[0.08]">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a tool, chat, material, or setting..."
            className="flex-1 bg-transparent text-[14.5px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick menu"
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13.5px] text-zinc-500">
              No matching commands or chats.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runItem(item)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[13px] text-left transition-colors cursor-pointer ${
                    selected
                      ? 'liquid-segment-active text-[#4F46E5] dark:text-[#93A5FF]'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-white/50 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="shrink-0 opacity-85">{item.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13.5px] font-medium truncate">{item.label}</div>
                    <div className="text-[12px] text-zinc-500 dark:text-zinc-400 truncate">
                      {item.hint}
                    </div>
                  </div>
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
