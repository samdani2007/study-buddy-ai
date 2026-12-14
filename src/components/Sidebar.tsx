import React from 'react';
import {
  Plus,
  Search,
  FolderOpen,
  Layers,
  BarChart3,
  Settings,
  PanelLeftClose,
  MessageSquare,
  MessagesSquare,
  Trash2,
  LogOut,
  AudioLines,
  MapPin,
  Box,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { ChatSession, NavSection } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  chats: ChatSession[];
  activeChatId: string | null;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function StudyBuddyMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sbLiquidBg" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="50%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#3730A3" />
        </linearGradient>
        <linearGradient id="sbSpecular" x1="16" y1="1" x2="16" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9.5" fill="url(#sbLiquidBg)" />
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8.75" stroke="white" strokeOpacity="0.34" strokeWidth="1.2" />
      <rect x="2" y="1.5" width="28" height="13" rx="7" fill="url(#sbSpecular)" />
      <path
        d="M9.5 11.4C9.5 10.35 10.35 9.5 11.4 9.5H14.8C16.45 9.5 17.8 10.85 17.8 12.5V22.2C17.8 21.3 17.08 20.6 16.2 20.6H11.4C10.35 20.6 9.5 19.75 9.5 18.7V11.4Z"
        fill="white"
        fillOpacity="0.96"
      />
      <path
        d="M22.5 11.4C22.5 10.35 21.65 9.5 20.6 9.5H19.4C18.52 9.5 17.8 10.22 17.8 11.1V20.9C17.8 20.73 17.93 20.6 18.1 20.6H20.6C21.65 20.6 22.5 19.75 22.5 18.7V11.4Z"
        fill="white"
        fillOpacity="0.62"
      />
    </svg>
  );
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onToggle,
  activeSection,
  onSelectSection,
  chats,
  activeChatId,
  onNewChat,
  onSelectChat,
  onDeleteChat,
  searchQuery,
  onSearchChange,
  user,
  authReady,
  onSignIn,
  onSignOut,
}) => {
  const filteredChats = searchQuery.trim()
    ? chats.filter(
        (c) =>
          c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.lastMessagePreview.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : chats;

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'materials', label: 'My Materials', icon: <FolderOpen className="w-[17px] h-[17px]" /> },
    { id: 'tools', label: 'Study Tools', icon: <Layers className="w-[17px] h-[17px]" /> },
    { id: 'live-studio', label: 'Live AI Studio', icon: <AudioLines className="w-[17px] h-[17px]" /> },
    { id: 'maps', label: 'Study Spots Map', icon: <MapPin className="w-[17px] h-[17px]" /> },
    { id: 'lab-3d', label: '3D Study Lab', icon: <Box className="w-[17px] h-[17px]" /> },
    { id: 'google-chat', label: 'Google Chat', icon: <MessagesSquare className="w-[17px] h-[17px]" /> },
    { id: 'progress', label: 'My Progress', icon: <BarChart3 className="w-[17px] h-[17px]" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-[17px] h-[17px]" /> },
  ];

  const initials = (user?.displayName || user?.email || 'S')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/20 backdrop-blur-[2px] md:hidden"
          onClick={onToggle}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary sidebar"
        className={`fixed md:static inset-y-0 left-0 z-40 shrink-0 transition-all duration-200 ease-out ${
          isOpen
            ? 'w-[276px] md:w-[284px] p-3 translate-x-0'
            : 'w-0 p-0 -translate-x-full md:translate-x-0 overflow-hidden'
        }`}
      >
        <div
          className={`w-[252px] md:w-[260px] h-full flex flex-col rounded-[24px] liquid-glass-sidebar overflow-hidden transition-opacity duration-150 ${
            isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Top Brand + Collapse */}
          <div className="flex items-center justify-between px-4 pt-4 pb-3">
            <button
              type="button"
              onClick={onNewChat}
              className="flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFC]/50 rounded-xl"
            >
              <StudyBuddyMark className="w-8 h-8 shrink-0 drop-shadow-[0_4px_10px_rgba(124,92,252,0.28)]" />
              <span className="font-display text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                Study Buddy AI
              </span>
            </button>
            <button
              type="button"
              onClick={onToggle}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-[17px] h-[17px]" />
            </button>
          </div>

          {/* New Chat Button */}
          <div className="px-3 pb-2.5">
            <button
              type="button"
              onClick={onNewChat}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[14px] liquid-glass-interactive text-[13.5px] font-medium text-zinc-900 dark:text-zinc-100 cursor-pointer"
            >
              <span className="w-5 h-5 rounded-lg bg-indigo-500/14 dark:bg-indigo-400/20 flex items-center justify-center shrink-0">
                <Plus className="w-3.5 h-3.5 text-[#4F46E5] dark:text-[#A5B4FC]" />
              </span>
              <span className="whitespace-nowrap">New Chat</span>
            </button>
          </div>

          {/* Search Chats */}
          <div className="px-3 pb-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search chats"
                aria-label="Search chats"
                className="w-full pl-8.5 pr-3 py-2 rounded-[13px] liquid-input text-[13px] text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-500 focus:outline-none transition-all"
              />
            </div>
          </div>

          {/* Workspace Navigation */}
          <nav className="px-3 pb-3 space-y-0.5 border-b border-zinc-900/[0.06] dark:border-white/[0.08]">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[13px] text-[13.5px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'liquid-segment-active text-[#4F46E5] dark:text-[#A5B4FC]'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/55 dark:hover:bg-white/[0.07] hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="whitespace-nowrap truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Chat History */}
          <div className="flex-1 min-h-0 flex flex-col px-3 pt-3">
            <div className="px-3 pb-2 text-[11.5px] font-medium text-zinc-500 dark:text-zinc-500">
              Chat History
            </div>
            <div className="flex-1 overflow-y-auto space-y-0.5 pr-0.5">
              {filteredChats.length === 0 ? (
                <p className="px-3 py-4 text-[12.5px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
                  {searchQuery.trim()
                    ? 'No matching conversations.'
                    : 'Your study conversations will appear here.'}
                </p>
              ) : (
                filteredChats.map((chat) => {
                  const selected = activeSection === 'chat' && activeChatId === chat.id;
                  return (
                    <div
                      key={chat.id}
                      className={`group flex items-center gap-2 px-3 py-2 rounded-[12px] text-[13px] transition-all ${
                        selected
                          ? 'liquid-segment-active text-zinc-900 dark:text-zinc-100 font-medium'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectChat(chat.id)}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-60" />
                        <span className="truncate">{chat.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteChat(chat.id);
                        }}
                        title="Delete chat"
                        aria-label={`Delete ${chat.title}`}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* User Profile Footer */}
          <div className="p-3 border-t border-zinc-900/[0.06] dark:border-white/[0.08]">
            {!authReady ? (
              <div className="h-11 rounded-[14px] bg-white/50 dark:bg-white/5 animate-pulse" />
            ) : user ? (
              <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-[15px] bg-white/45 dark:bg-white/[0.04] border border-white/60 dark:border-white/[0.07]">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Student profile'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-white/80 dark:ring-white/20"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#7C5CFC]/15 text-[#6946F5] dark:text-[#C5B4FF] flex items-center justify-center text-xs font-semibold shrink-0">
                    {initials || 'S'}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {user.displayName || 'Student'}
                  </div>
                  <div className="text-[11.5px] text-zinc-500 dark:text-zinc-400 truncate">
                    {user.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <GoogleSignInButton onClick={onSignIn} fullWidth />
            )}
          </div>
        </div>
      </aside>
    </>
  );
};
