import React from 'react';
import { FlashcardDeck, QuizAttempt, StudySessionLog } from '../types';

interface ProgressViewProps {
  sessions: StudySessionLog[];
  quizzes: QuizAttempt[];
  decks: FlashcardDeck[];
  dailyGoalMinutes: number;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  sessions,
  quizzes,
  decks,
  dailyGoalMinutes,
}) => {
  const totalMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const completedQuizzes = quizzes.filter((q) => q.status === 'completed');
  const avgScore =
    completedQuizzes.length > 0
      ? Math.round(completedQuizzes.reduce((sum, q) => sum + q.score, 0) / completedQuizzes.length)
      : null;
  const totalMastered = decks.reduce((sum, d) => sum + d.masteredCount, 0);
  const completedActivities = sessions.length + completedQuizzes.length;

  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const key = `${y}-${m}-${day}`;
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    const mins = sessions
      .filter((s) => s.dayKey === key)
      .reduce((sum, s) => sum + s.durationMinutes, 0);
    return { key, label, mins };
  });

  const maxBar = Math.max(dailyGoalMinutes, ...last7Days.map((d) => d.mins), 30);

  const formatHours = (mins: number) => {
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem ? `${h}h ${rem}m` : `${h}h`;
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-6 sm:px-10 py-6">
      <div className="max-w-4xl mx-auto space-y-7 pb-6">
        <div>
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
            My Progress
          </h1>
          <p className="mt-1 text-sm text-zinc-600/90 dark:text-zinc-400">
            A clear snapshot of your study time, quiz scores, and weekly consistency.
          </p>
        </div>

        {/* Clean 4-column Liquid Glass Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-[22px] liquid-glass p-5">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Study Time</div>
            <div className="mt-2 font-mono tabular-nums text-[26px] font-semibold text-zinc-900 dark:text-zinc-50">
              {formatHours(totalMinutes)}
            </div>
            <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Goal: {dailyGoalMinutes}m / day
            </div>
          </div>

          <div className="rounded-[22px] liquid-glass p-5">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Average Quiz Score</div>
            <div className="mt-2 font-mono tabular-nums text-[26px] font-semibold text-zinc-900 dark:text-zinc-50">
              {avgScore !== null ? `${avgScore}%` : '—'}
            </div>
            <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {completedQuizzes.length} {completedQuizzes.length === 1 ? 'quiz' : 'quizzes'} graded
            </div>
          </div>

          <div className="rounded-[22px] liquid-glass p-5">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Completed Activities</div>
            <div className="mt-2 font-mono tabular-nums text-[26px] font-semibold text-zinc-900 dark:text-zinc-50">
              {completedActivities}
            </div>
            <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Timers, summaries & quizzes
            </div>
          </div>

          <div className="rounded-[22px] liquid-glass p-5">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Cards Mastered</div>
            <div className="mt-2 font-mono tabular-nums text-[26px] font-semibold text-zinc-900 dark:text-zinc-50">
              {totalMastered}
            </div>
            <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Across {decks.length} {decks.length === 1 ? 'deck' : 'decks'}
            </div>
          </div>
        </div>

        {/* Weekly Progress */}
        <div className="rounded-[24px] liquid-glass p-6 sm:p-7">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Weekly Progress
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">Minutes studied over the past 7 days</p>
            </div>
            <span className="text-xs font-mono tabular-nums text-zinc-500">
              Daily goal: {dailyGoalMinutes}m
            </span>
          </div>

          <div className="grid grid-cols-7 gap-3 items-end h-44">
            {last7Days.map((day) => {
              const pct = Math.max(8, Math.round((day.mins / maxBar) * 100));
              const reachedGoal = day.mins >= dailyGoalMinutes;
              return (
                <div key={day.key} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                    {day.mins > 0 ? `${day.mins}m` : ''}
                  </span>
                  <div className="w-full max-w-[46px] flex-1 flex items-end">
                    <div
                      className={`w-full rounded-[10px] transition-all ${
                        day.mins === 0
                          ? 'bg-zinc-900/[0.06] dark:bg-white/[0.06]'
                          : reachedGoal
                          ? 'bg-gradient-to-t from-[#6D4AF6] to-[#987CFF] shadow-[0_6px_16px_-4px_rgba(124,92,252,0.45)]'
                          : 'bg-[#7C5CFC]/50'
                      }`}
                      style={{ height: `${day.mins === 0 ? 10 : pct}%` }}
                    />
                  </div>
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">{day.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent Quiz Scores & Activity Log */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-[24px] liquid-glass p-6">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 mb-4">
              Quiz Scores
            </h2>
            {completedQuizzes.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Complete a quiz in Study Tools to see your scores here.
              </p>
            ) : (
              <div className="divide-y divide-zinc-900/[0.06] dark:divide-white/[0.08]">
                {completedQuizzes.slice(0, 6).map((q) => (
                  <div key={q.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {q.title}
                      </div>
                      <div className="text-xs text-zinc-500 mt-0.5">
                        {q.correctCount}/{q.totalQuestions} correct · {new Date(q.updatedAtMs).toLocaleDateString()}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-sm font-semibold text-[#6D4AF6] dark:text-[#C5B4FF] shrink-0">
                      {q.score}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-[24px] liquid-glass p-6">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 mb-4">
              Recent Study Activity
            </h2>
            {sessions.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Your focus sessions, summaries, and practice milestones will appear here.
              </p>
            ) : (
              <div className="divide-y divide-zinc-900/[0.06] dark:divide-white/[0.08]">
                {sessions.slice(0, 6).map((s) => (
                  <div key={s.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {s.label}
                      </div>
                      <div className="text-xs text-zinc-500 mt-0.5">
                        {s.activityType} · {s.dayKey}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-zinc-600 dark:text-zinc-400 shrink-0">
                      {s.durationMinutes}m
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
