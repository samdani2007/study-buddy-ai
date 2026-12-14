import React, { useState } from 'react';
import { Check, Copy, Download, LogOut, Moon, Sun } from 'lucide-react';
import { User } from 'firebase/auth';
import { ExplanationStyle, UserPreferences } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SettingsViewProps {
  preferences: UserPreferences;
  onSavePreferences: (prefs: UserPreferences) => Promise<void>;
  darkMode: boolean;
  onToggleDarkMode: (dark: boolean) => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  onSavePreferences,
  darkMode,
  onToggleDarkMode,
  user,
  onSignIn,
  onSignOut,
}) => {
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [saved, setSaved] = useState(false);
  const [copiedGit, setCopiedGit] = useState(false);

  const gitCommands = `git init
git add .
git commit -m "Release v1.0.0: Study Buddy AI (Python FastAPI)"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
git tag -a v1.0.0 -m "Study Buddy AI v1.0.0"
git push origin v1.0.0`;

  const handleCopyGit = async () => {
    try {
      await navigator.clipboard.writeText(gitCommands);
      setCopiedGit(true);
      setTimeout(() => setCopiedGit(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSavePreferences(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  const styles: Array<{ id: ExplanationStyle; title: string; desc: string }> = [
    {
      id: 'simple',
      title: 'Simple English',
      desc: 'Clear, beginner-friendly explanations with everyday analogies.',
    },
    {
      id: 'step-by-step',
      title: 'Step-by-step',
      desc: 'Numbered breakdown of each concept and solution step.',
    },
    {
      id: 'detailed',
      title: 'Detailed Academic',
      desc: 'Thorough explanations with formal definitions and examples.',
    },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 sm:px-10 py-6">
      <div className="max-w-2xl mx-auto space-y-5 pb-8">
        <div>
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
            Settings
          </h1>
          <p className="mt-1 text-sm text-zinc-600/90 dark:text-zinc-400">
            Customize how Study Buddy AI explains topics and tracks your study sessions.
          </p>
        </div>

        {/* Account Sync */}
        <div className="rounded-[24px] liquid-glass p-6 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Account & Cloud Sync
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
              {user
                ? `Signed in as ${user.displayName || user.email}. Your chats, materials, and progress are synced.`
                : 'Sign in with Google to save your chat history, uploaded PDFs, flashcards, and progress.'}
            </p>
          </div>
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[13px] liquid-glass-interactive text-sm font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign out</span>
            </button>
          ) : (
            <GoogleSignInButton onClick={onSignIn} />
          )}
        </div>

        {/* Appearance */}
        <div className="rounded-[24px] liquid-glass p-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Appearance
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
              Choose between luminous Liquid Light and Obsidian Dark glass.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1.5 rounded-[14px] liquid-segment-track">
            <button
              type="button"
              onClick={() => onToggleDarkMode(false)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[10px] text-xs font-medium cursor-pointer transition-all ${
                !darkMode
                  ? 'liquid-segment-active text-zinc-900'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleDarkMode(true)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[10px] text-xs font-medium cursor-pointer transition-all ${
                darkMode
                  ? 'liquid-segment-active text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        {/* Preferences Form */}
        <form onSubmit={handleSave} className="rounded-[24px] liquid-glass p-6 space-y-6">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 mb-3">
              AI Explanation Style
            </h2>
            <div className="space-y-2.5">
              {styles.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, explanationStyle: s.id }))}
                  className={`w-full text-left p-4 rounded-[16px] border transition-all cursor-pointer ${
                    draft.explanationStyle === s.id
                      ? 'border-[#7C5CFC]/65 bg-[#7C5CFC]/10 dark:bg-[#7C5CFC]/18'
                      : 'border-white/70 dark:border-white/10 bg-white/45 dark:bg-white/[0.03] hover:border-[#7C5CFC]/35'
                  }`}
                >
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{s.title}</div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">{s.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-zinc-900/[0.06] dark:border-white/[0.08]">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Focus Session (min)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={draft.focusDuration}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, focusDuration: Number(e.target.value) || 25 }))
                }
                className="w-full px-3.5 py-2.5 rounded-[13px] liquid-input text-sm font-mono tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Break Session (min)
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={draft.breakDuration}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, breakDuration: Number(e.target.value) || 5 }))
                }
                className="w-full px-3.5 py-2.5 rounded-[13px] liquid-input text-sm font-mono tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Daily Goal (min)
              </label>
              <input
                type="number"
                min={5}
                max={600}
                value={draft.dailyGoalMinutes}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, dailyGoalMinutes: Number(e.target.value) || 60 }))
                }
                className="w-full px-3.5 py-2.5 rounded-[13px] liquid-input text-sm font-mono tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer"
            >
              {saved ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Preferences Saved</span>
                </>
              ) : (
                <span>Save Preferences</span>
              )}
            </button>
          </div>
        </form>

        {/* GitHub Releases Kit — Public v1.0.0 Distribution */}
        <div className="rounded-[24px] liquid-glass p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
                GitHub Releases Kit — v1.0.0 (Python Edition)
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                Download the release-ready repository archive including CHANGELOG.md, RELEASE_NOTES.md,
                GitHub Actions CI, and an automated Release publisher workflow so anyone can download and run it.
              </p>
            </div>
            <a
              href="/api/export/python-repo"
              download="study-buddy-ai-python-v1.0.0-release.zip"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[13px] liquid-btn-primary text-sm font-medium whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Download v1.0.0 Release (.zip)</span>
            </a>
          </div>

          <div className="rounded-[15px] bg-white/55 dark:bg-white/[0.04] border border-white/75 dark:border-white/10 p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Push to GitHub &amp; auto-publish Release v1.0.0
              </span>
              <button
                type="button"
                onClick={handleCopyGit}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-white/10 cursor-pointer"
              >
                {copiedGit ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy commands</span>
                  </>
                )}
              </button>
            </div>
            <pre className="text-xs font-mono text-zinc-700 dark:text-zinc-300 overflow-x-auto leading-relaxed">
              {gitCommands}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
