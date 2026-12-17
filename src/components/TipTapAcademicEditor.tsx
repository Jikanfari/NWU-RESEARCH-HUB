import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Highlight from '@tiptap/extension-highlight';
import Image from '@tiptap/extension-image';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import {
  Bold,
  Check,
  History,
  Image as ImageIcon,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Quote,
  Redo2,
  Save,
  Sparkles,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ProjectChapter, ProjectChapterVersion } from '../types/nwu';

interface TipTapAcademicEditorProps {
  projectId: number;
  chapter: ProjectChapter;
  versions: ProjectChapterVersion[];
  readOnly?: boolean;
  onChapterSaved: (updated: ProjectChapter, projectWordCount: number) => void;
  onVersionCreated: () => void;
}

interface WritingSuggestion {
  action: string;
  originalText: string;
  suggestedRevision: string;
  explanation: string;
  specificIssues: string[];
  academicIntegrityReminder: string;
}

const AI_ACTIONS = [
  'Grammar and spelling correction',
  'Sentence and clarity improvement',
  'Academic tone refinement',
  'Paragraph organisation',
  'Explain unclear sentences',
  'Identify repetition and improve transitions',
  'Citation and referencing guidance',
];

export function TipTapAcademicEditor({
  projectId,
  chapter,
  versions,
  readOnly = false,
  onChapterSaved,
  onVersionCreated,
}: TipTapAcademicEditorProps) {
  const [chapterTitle, setChapterTitle] = useState(chapter.title);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [wordCount, setWordCount] = useState(chapter.wordCount);
  const [showVersions, setShowVersions] = useState(false);

  // AI Writing Assistant state
  const [selectedAction, setSelectedAction] = useState(AI_ACTIONS[0]);
  const [selectedSnippet, setSelectedSnippet] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<WritingSuggestion | null>(null);
  const [editableRevision, setEditableRevision] = useState('');

  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedHtml = useRef<string>(chapter.contentHtml);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Highlight,
      Image,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: chapter.contentHtml || `<p></p>`,
    editable: !readOnly,
    onUpdate: ({ editor: ed }) => {
      const text = ed.getText().trim();
      const wc = text ? text.split(/\s+/).length : 0;
      setWordCount(wc);
      if (readOnly) return;

      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
      autosaveTimer.current = setTimeout(() => {
        void persistChapter(ed.getHTML(), text, false);
      }, 1500);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to } = ed.state.selection;
      if (to > from) {
        const snippet = ed.state.doc.textBetween(from, to, ' ').trim();
        if (snippet.length >= 10) {
          setSelectedSnippet(snippet);
        }
      }
    },
  });

  useEffect(() => {
    setChapterTitle(chapter.title);
    setWordCount(chapter.wordCount);
    setSuggestion(null);
    lastSavedHtml.current = chapter.contentHtml;
    if (editor && editor.getHTML() !== chapter.contentHtml) {
      editor.commands.setContent(chapter.contentHtml || '<p></p>');
    }
  }, [chapter.id]);

  useEffect(() => {
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, []);

  const persistChapter = async (
    html: string,
    text: string,
    createSnapshot: boolean,
    note?: string,
  ) => {
    if (readOnly) return;
    setSaveState('saving');
    try {
      const res = await apiRequest<{ chapter: ProjectChapter; projectWordCount: number }>(
        `/api/projects/${projectId}/chapters/${chapter.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            title: chapterTitle,
            contentHtml: html,
            contentText: text,
            createVersionSnapshot: createSnapshot,
            versionNote: note,
          }),
        },
        true,
      );
      lastSavedHtml.current = html;
      setSaveState('saved');
      onChapterSaved(res.chapter, res.projectWordCount);
      if (createSnapshot) {
        onVersionCreated();
      }
    } catch {
      setSaveState('error');
    }
  };

  const handleManualSaveSnapshot = () => {
    if (!editor) return;
    void persistChapter(
      editor.getHTML(),
      editor.getText(),
      true,
      `Manual checkpoint (${new Date().toLocaleTimeString()})`,
    );
  };

  const handleInsertImage = () => {
    if (!editor) return;
    const url = window.prompt('Enter an image URL (https://...) to insert into your chapter:');
    if (url && (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('/'))) {
      editor.chain().focus().setImage({ src: url }).run();
    }
  };

  const handleRunAiAssistant = async () => {
    if (!editor) return;
    const textToInspect =
      selectedSnippet.trim().length >= 10
        ? selectedSnippet.trim()
        : editor.getText().trim().slice(0, 1800);

    if (textToInspect.length < 10) {
      setAiError('Write or select at least 10 characters of text to request AI writing support.');
      return;
    }

    setLoadingAi(true);
    setAiError(null);
    try {
      const res = await apiRequest<{ suggestion: WritingSuggestion }>(
        `/api/projects/${projectId}/ai-write`,
        {
          method: 'POST',
          body: JSON.stringify({
            selectedText: textToInspect,
            action: selectedAction,
          }),
        },
        true,
      );
      setSuggestion(res.suggestion);
      setEditableRevision(res.suggestion.suggestedRevision);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI writing assistant failed.');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleAcceptSuggestion = () => {
    if (!editor || !editableRevision.trim()) return;
    const { from, to } = editor.state.selection;
    if (to > from) {
      editor.chain().focus().insertContentAt({ from, to }, editableRevision.trim()).run();
    } else {
      editor.chain().focus().insertContent(`<p>${editableRevision.trim()}</p>`).run();
    }
    setSuggestion(null);
  };

  const chapterVersions = versions.filter((v) => v.chapterId === chapter.id);

  if (!editor) return null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Main Document Editor */}
      <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Chapter Title & Autosave Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
          <input
            type="text"
            value={chapterTitle}
            disabled={readOnly}
            onChange={(e) => setChapterTitle(e.target.value)}
            onBlur={() =>
              void persistChapter(editor.getHTML(), editor.getText(), false)
            }
            className="font-display text-base font-bold text-slate-950 bg-transparent border-b border-transparent focus:border-emerald-800 focus:outline-none flex-1"
          />

          <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
            <span className="tabular-nums font-medium">{wordCount} words</span>
            <span aria-hidden="true">·</span>
            <span>
              {saveState === 'saving'
                ? 'Saving...'
                : saveState === 'saved'
                  ? 'Saved'
                  : saveState === 'error'
                    ? 'Save failed'
                    : 'Autosave active'}
            </span>
            {!readOnly && (
              <button
                type="button"
                onClick={handleManualSaveSnapshot}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-900 text-white rounded-md font-medium hover:bg-emerald-800 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save Version
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowVersions((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 bg-white text-slate-700 rounded-md font-medium hover:bg-slate-50 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              History ({chapterVersions.length})
            </button>
          </div>
        </div>

        {/* Formatting Toolbar */}
        {!readOnly && (
          <div className="px-4 py-2 border-b border-slate-200 flex flex-wrap items-center gap-1 bg-white">
            <button
              type="button"
              onClick={() => editor.chain().focus().undo().run()}
              title="Undo"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().redo().run()}
              title="Redo"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <span className="w-px h-5 bg-slate-200 mx-1" />

            <button
              type="button"
              onClick={() => editor.chain().focus().setParagraph().run()}
              className={`px-2 py-1 text-xs rounded cursor-pointer ${
                editor.isActive('paragraph') ? 'bg-emerald-50 text-emerald-900 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Body
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              className={`px-2 py-1 text-xs rounded cursor-pointer ${
                editor.isActive('heading', { level: 1 }) ? 'bg-emerald-50 text-emerald-900 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              H1
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              className={`px-2 py-1 text-xs rounded cursor-pointer ${
                editor.isActive('heading', { level: 2 }) ? 'bg-emerald-50 text-emerald-900 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              H2
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              className={`px-2 py-1 text-xs rounded cursor-pointer ${
                editor.isActive('heading', { level: 3 }) ? 'bg-emerald-50 text-emerald-900 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              H3
            </button>

            <span className="w-px h-5 bg-slate-200 mx-1" />

            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBold().run()}
              title="Bold"
              className={`p-1.5 rounded cursor-pointer ${
                editor.isActive('bold') ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              title="Italic"
              className={`p-1.5 rounded cursor-pointer ${
                editor.isActive('italic') ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Italic className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              title="Underline"
              className={`p-1.5 rounded cursor-pointer ${
                editor.isActive('underline') ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <UnderlineIcon className="w-4 h-4" />
            </button>

            <span className="w-px h-5 bg-slate-200 mx-1" />

            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              title="Bullet List"
              className={`p-1.5 rounded cursor-pointer ${
                editor.isActive('bulletList') ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              title="Numbered List"
              className={`p-1.5 rounded cursor-pointer ${
                editor.isActive('orderedList') ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              title="Blockquote"
              className={`p-1.5 rounded cursor-pointer ${
                editor.isActive('blockquote') ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Quote className="w-4 h-4" />
            </button>

            <span className="w-px h-5 bg-slate-200 mx-1" />

            <button
              type="button"
              onClick={() =>
                editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }
              title="Insert Table"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer inline-flex items-center gap-1 text-xs"
            >
              <TableIcon className="w-4 h-4" />
              Table
            </button>
            <button
              type="button"
              onClick={handleInsertImage}
              title="Insert Image URL"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer inline-flex items-center gap-1 text-xs"
            >
              <ImageIcon className="w-4 h-4" />
              Image
            </button>
          </div>
        )}

        {/* Version History Drawer */}
        {showVersions && (
          <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800">Saved Chapter Versions</h4>
              <button
                type="button"
                onClick={() => setShowVersions(false)}
                className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
            {chapterVersions.length === 0 ? (
              <p className="text-xs text-slate-500">
                No manual snapshots yet. Click “Save Version” to bookmark milestones.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {chapterVersions.map((ver) => (
                  <div
                    key={ver.id}
                    className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">v{ver.versionNumber}</span>
                      <span className="text-slate-500">
                        {' '}
                        · {ver.note} · {ver.wordCount} words ·{' '}
                        {new Date(ver.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          editor.commands.setContent(ver.contentHtml);
                          void persistChapter(ver.contentHtml, ver.contentText, false);
                          setShowVersions(false);
                        }}
                        className="text-emerald-900 font-semibold hover:underline cursor-pointer"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Rich Text Surface */}
        <div className="p-6 nwu-editor-content">
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* AI Academic Writing Assistant Sidebar */}
      <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-950 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-800" />
            AI Writing Assistant
          </h3>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Highlight a paragraph in your chapter or inspect the current draft. Suggestions preserve
            your meaning and never overwrite text without your approval.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Selected / Active Excerpt
            </label>
            <textarea
              rows={3}
              value={selectedSnippet}
              onChange={(e) => setSelectedSnippet(e.target.value)}
              placeholder="Highlight text in the editor or paste a sentence here..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Assistance Type
            </label>
            <select
              value={selectedAction}
              onChange={(e) => setSelectedAction(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {AI_ACTIONS.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={loadingAi || readOnly}
            onClick={handleRunAiAssistant}
            className="w-full py-2 px-4 bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            {loadingAi ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Reviewing Writing...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                Get Writing Suggestion
              </>
            )}
          </button>
        </div>

        {aiError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
            {aiError}
          </p>
        )}

        {suggestion && (
          <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-3.5 space-y-3">
            <div>
              <p className="text-xs font-bold text-emerald-950">
                Suggested Revision ({suggestion.action})
              </p>
              <textarea
                rows={4}
                value={editableRevision}
                onChange={(e) => setEditableRevision(e.target.value)}
                className="w-full mt-1.5 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
              />
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">{suggestion.explanation}</p>

            {suggestion.specificIssues.length > 0 && (
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-600">
                {suggestion.specificIssues.map((iss, idx) => (
                  <li key={idx}>{iss}</li>
                ))}
              </ul>
            )}

            <p className="text-[11px] text-slate-500 italic">
              {suggestion.academicIntegrityReminder}
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleAcceptSuggestion}
                className="flex-1 py-1.5 bg-emerald-900 text-white text-xs font-semibold rounded-md hover:bg-emerald-800 cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                Accept & Insert
              </button>
              <button
                type="button"
                onClick={() => setSuggestion(null)}
                className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-medium rounded-md hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                Reject
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
