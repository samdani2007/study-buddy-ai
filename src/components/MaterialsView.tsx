import React, { useRef, useState } from 'react';
import {
  Upload,
  Search,
  FileText,
  Image as ImageIcon,
  StickyNote,
  Plus,
  Trash2,
  MessageSquare,
  HelpCircle,
  Layers,
  Loader2,
  Check,
  Send,
  Download,
} from 'lucide-react';
import { FlashcardDeck, StudyMaterial, StudyToolTab } from '../types';
import { analyzeStudyFile, fileToBase64 } from '../lib/api';
import { exportStudyPackPdf } from '../lib/pdfExport';

interface MaterialsViewProps {
  materials: StudyMaterial[];
  decks: FlashcardDeck[];
  onAddMaterial: (input: Omit<StudyMaterial, 'id' | 'userId' | 'createdAtMs' | 'updatedAtMs'>) => Promise<StudyMaterial>;
  onUpdateMaterial: (id: string, updates: Partial<Pick<StudyMaterial, 'title' | 'notes'>>) => Promise<void>;
  onDeleteMaterial: (id: string) => Promise<void>;
  onAskInChat: (material: StudyMaterial) => void;
  onLaunchToolWithMaterial: (tab: StudyToolTab, material: StudyMaterial) => void;
  onShareMaterialToChat: (material: StudyMaterial) => void;
}

export const MaterialsView: React.FC<MaterialsViewProps> = ({
  materials,
  decks,
  onAddMaterial,
  onUpdateMaterial,
  onDeleteMaterial,
  onAskInChat,
  onLaunchToolWithMaterial,
  onShareMaterialToChat,
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(materials[0]?.id ?? null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creatingNote, setCreatingNote] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteBody, setNewNoteBody] = useState('');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = search.trim()
    ? materials.filter(
        (m) =>
          m.title.toLowerCase().includes(search.toLowerCase()) ||
          m.fileName.toLowerCase().includes(search.toLowerCase()) ||
          m.summary.toLowerCase().includes(search.toLowerCase()) ||
          m.notes.toLowerCase().includes(search.toLowerCase())
      )
    : materials;

  const activeMaterial =
    filtered.find((m) => m.id === selectedId) || filtered[0] || null;

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 18 * 1024 * 1024) {
      setError('File size must be under 18 MB.');
      return;
    }

    setIsUploading(true);
    setError(null);
    try {
      const isImage = file.type.startsWith('image/');
      const isText = file.type.startsWith('text/') || file.name.endsWith('.md') || file.name.endsWith('.txt');
      const lower = file.name.toLowerCase();
      const guessedMime = lower.endsWith('.docx')
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : lower.endsWith('.xlsx')
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : lower.endsWith('.pptx')
        ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        : isImage
        ? 'image/png'
        : isText
        ? 'text/plain'
        : 'application/pdf';
      const mimeType = file.type || guessedMime;

      let analyzed;
      if (isText) {
        const textContent = await file.text();
        analyzed = await analyzeStudyFile({ fileName: file.name, mimeType, textContent });
      } else {
        const base64Data = await fileToBase64(file);
        analyzed = await analyzeStudyFile({ fileName: file.name, mimeType, base64Data });
      }

      const created = await onAddMaterial({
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

      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze document.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteTitle.trim() && !newNoteBody.trim()) return;
    setError(null);
    const created = await onAddMaterial({
      title: newNoteTitle.trim() || 'Untitled Study Note',
      fileName: `${(newNoteTitle.trim() || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
      mimeType: 'text/plain',
      fileSize: newNoteBody.length,
      kind: 'note',
      summary: newNoteBody.slice(0, 500),
      keyPoints: [],
      extractedText: newNoteBody,
      notes: newNoteBody,
    });
    setNewNoteTitle('');
    setNewNoteBody('');
    setCreatingNote(false);
    setSelectedId(created.id);
  };

  const handleSaveNotes = async (mat: StudyMaterial) => {
    const updatedNotes = draftNotes[mat.id] ?? mat.notes;
    await onUpdateMaterial(mat.id, { notes: updatedNotes });
    setSavedNoticeId(mat.id);
    setTimeout(() => setSavedNoticeId(null), 1800);
  };

  const handleExportMaterialPdf = (mat: StudyMaterial) => {
    const linkedDecks = decks.filter((d) => d.materialId === mat.id);
    exportStudyPackPdf({
      documentTitle: mat.title,
      subtitle:
        linkedDecks.length > 0
          ? `${mat.fileName} • Includes ${linkedDecks.reduce((acc, d) => acc + d.cards.length, 0)} linked flashcards`
          : mat.fileName,
      materials: [{ ...mat, overrideNotes: draftNotes[mat.id] ?? mat.notes }],
      decks: linkedDecks,
    });
  };

  const handleExportFullStudyPack = () => {
    exportStudyPackPdf({
      documentTitle: 'Study Buddy AI — Complete Study Pack',
      subtitle: `${materials.length} summary note${materials.length === 1 ? '' : 's'} & ${decks.reduce((acc, d) => acc + d.cards.length, 0)} flashcards`,
      materials: materials.map((m) => ({ ...m, overrideNotes: draftNotes[m.id] ?? m.notes })),
      decks,
      filename: 'study-buddy-complete-notes-and-flashcards.pdf',
    });
  };

  const kindIcon = (kind: StudyMaterial['kind']) => {
    if (kind === 'pdf') return <FileText className="w-4 h-4 text-[#7C5CFC] dark:text-[#C1B0FF]" />;
    if (kind === 'image') return <ImageIcon className="w-4 h-4 text-[#7C5CFC] dark:text-[#C1B0FF]" />;
    return <StickyNote className="w-4 h-4 text-[#7C5CFC] dark:text-[#C1B0FF]" />;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.xlsx,.pptx,.txt,.md,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleUploadFile}
      />

      {/* Header Row */}
      <div className="shrink-0 px-6 sm:px-10 pt-6 pb-5">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
              My Materials
            </h1>
            <p className="mt-1 text-sm text-zinc-600/90 dark:text-zinc-400">
              Upload PDFs, Word/Excel/PowerPoint files, lecture photos, or keep study notes ready for chat and quizzes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {(materials.length > 0 || decks.length > 0) && (
              <button
                type="button"
                onClick={handleExportFullStudyPack}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] liquid-glass-interactive text-[13.5px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-[#4F46E5] dark:text-[#A5B4FC]" />
                <span>Export All PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreatingNote(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] liquid-glass-interactive text-[13.5px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Note</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] liquid-btn-primary text-[13.5px] font-medium disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Upload Docs or Image</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="max-w-5xl mx-auto mt-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents, summaries, and notes..."
              aria-label="Search study materials"
              className="w-full pl-10 pr-4 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none transition-all"
            />
          </div>
        </div>

        {error && (
          <div className="max-w-5xl mx-auto mt-3 rounded-[14px] liquid-glass border-rose-300/60 dark:border-rose-500/30 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 sm:px-10 pb-8">
        <div className="max-w-5xl mx-auto">
          {creatingNote && (
            <form
              onSubmit={handleCreateNote}
              className="mb-6 rounded-[22px] liquid-glass p-6 space-y-3.5"
            >
              <input
                type="text"
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                placeholder="Note title (e.g., Cell Respiration Formulas)"
                className="w-full text-base font-display font-semibold bg-transparent text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
                autoFocus
              />
              <textarea
                rows={5}
                value={newNoteBody}
                onChange={(e) => setNewNoteBody(e.target.value)}
                placeholder="Write or paste your study notes here..."
                className="w-full resize-y rounded-[14px] liquid-input p-3.5 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingNote(false)}
                  className="px-4 py-2 rounded-[12px] text-sm text-zinc-600 dark:text-zinc-400 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-[12px] liquid-btn-primary text-sm font-medium cursor-pointer"
                >
                  Save Note
                </button>
              </div>
            </form>
          )}

          {filtered.length === 0 ? (
            <div className="py-16 px-8 rounded-[26px] liquid-glass text-center max-w-lg mx-auto mt-6">
              <div className="w-12 h-12 rounded-[16px] bg-[#7C5CFC]/12 text-[#7C5CFC] dark:text-[#C1B0FF] flex items-center justify-center mx-auto mb-4">
                <FileText className="w-6 h-6" />
              </div>
              <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {search.trim() ? 'No materials match your search' : 'No study materials yet'}
              </h2>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {search.trim()
                  ? 'Try a different keyword or clear the search bar.'
                  : 'Upload a PDF chapter, a photo of handwritten notes, or create a note to summarize and quiz yourself.'}
              </p>
              {!search.trim() && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload your first PDF</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Materials List */}
              <div className="lg:col-span-4 space-y-2.5">
                {filtered.map((mat) => {
                  const selected = activeMaterial?.id === mat.id;
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => setSelectedId(mat.id)}
                      className={`w-full text-left p-4 rounded-[18px] transition-all cursor-pointer ${
                        selected
                          ? 'liquid-glass ring-1 ring-[#7C5CFC]/45'
                          : 'liquid-glass-interactive opacity-90'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 w-8 h-8 rounded-[10px] bg-white/75 dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                          {kindIcon(mat.kind)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-display text-[14px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {mat.title}
                          </div>
                          <div className="mt-1 text-[12px] text-zinc-500 dark:text-zinc-400 truncate">
                            {mat.kind.toUpperCase()} · {new Date(mat.updatedAtMs).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Material Reader & Notes Workspace */}
              {activeMaterial && (
                <div className="lg:col-span-8 rounded-[24px] liquid-glass p-6 sm:p-7 space-y-6">
                  <div className="flex items-start justify-between gap-4 border-b border-zinc-900/[0.06] dark:border-white/[0.08] pb-4">
                    <div className="min-w-0">
                      <h2 className="font-display text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                        {activeMaterial.title}
                      </h2>
                      <p className="mt-1 text-[13px] text-zinc-500 dark:text-zinc-400">
                        {activeMaterial.fileName} · {(activeMaterial.fileSize / 1024).toFixed(0)} KB
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMaterial(activeMaterial.id)}
                      title="Delete material"
                      aria-label="Delete material"
                      className="p-2 rounded-xl text-zinc-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quick Study Actions */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onAskInChat(activeMaterial)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-[12px] liquid-btn-primary text-[13px] font-medium cursor-pointer whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Ask AI about this</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onLaunchToolWithMaterial('quiz', activeMaterial)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] liquid-glass-interactive text-[13px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-[#7C5CFC] dark:text-[#C1B0FF]" />
                      <span>Generate Quiz</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onLaunchToolWithMaterial('flashcards', activeMaterial)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] liquid-glass-interactive text-[13px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
                    >
                      <Layers className="w-3.5 h-3.5 text-[#7C5CFC] dark:text-[#C1B0FF]" />
                      <span>Create Flashcards</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onShareMaterialToChat(activeMaterial)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] liquid-glass-interactive text-[13px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5 text-[#7C5CFC] dark:text-[#C1B0FF]" />
                      <span>Share to Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportMaterialPdf(activeMaterial)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] liquid-glass-interactive text-[13px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-[#7C5CFC] dark:text-[#C1B0FF]" />
                      <span>Export PDF</span>
                    </button>
                  </div>

                  {activeMaterial.summary && (
                    <div>
                      <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
                        Summary
                      </h3>
                      <p className="text-[14.5px] leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-line">
                        {activeMaterial.summary}
                      </p>
                    </div>
                  )}

                  {activeMaterial.keyPoints.length > 0 && (
                    <div>
                      <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
                        Key Points
                      </h3>
                      <ul className="space-y-1.5 text-[14.5px] text-zinc-700 dark:text-zinc-300 list-disc pl-5">
                        {activeMaterial.keyPoints.map((pt, i) => (
                          <li key={i} className="leading-relaxed">
                            {pt}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Personal Saved Notes Editor */}
                  <div className="pt-3 border-t border-zinc-900/[0.06] dark:border-white/[0.08]">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Personal Study Notes
                      </h3>
                      <button
                        type="button"
                        onClick={() => handleSaveNotes(activeMaterial)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-medium text-[#6743F5] dark:text-[#C5B4FF] hover:bg-[#7C5CFC]/10 transition-colors cursor-pointer"
                      >
                        {savedNoticeId === activeMaterial.id ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Saved</span>
                          </>
                        ) : (
                          <span>Save notes</span>
                        )}
                      </button>
                    </div>
                    <textarea
                      rows={5}
                      value={draftNotes[activeMaterial.id] ?? activeMaterial.notes}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [activeMaterial.id]: e.target.value }))
                      }
                      placeholder="Add your own reminders, formulas, or exam notes..."
                      className="w-full resize-y rounded-[15px] liquid-input p-3.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
