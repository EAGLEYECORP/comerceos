'use client';

import { cn } from '@commerceos/ui';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Heading3, Italic, List, ListOrdered } from 'lucide-react';
import { useEffect } from 'react';

/** Product description editor: paragraphs, emphasis, lists, subheadings. Outputs HTML. */
export function RichText({ value, onChange, id, placeholder }: { value: string; onChange: (html: string) => void; id?: string; placeholder?: string }) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ heading: { levels: [3] }, code: false, codeBlock: false, blockquote: false, horizontalRule: false, link: false, strike: false, underline: false })],
    content: value || '',
    editorProps: {
      attributes: {
        id: id ?? '',
        'aria-label': placeholder ?? 'Description',
        class: 'prose-editor min-h-40 px-3 py-2 text-sm leading-relaxed outline-none [&_h3]:mt-3 [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:my-2 [&_ul]:list-disc',
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
  });

  // Apply external changes (AI suggestions) without resetting on every keystroke.
  useEffect(() => {
    if (editor && value !== (editor.isEmpty ? '' : editor.getHTML())) editor.commands.setContent(value || '', { emitUpdate: false });
  }, [value, editor]);

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
      h3: e?.isActive('heading', { level: 3 }) ?? false,
      ul: e?.isActive('bulletList') ?? false,
      ol: e?.isActive('orderedList') ?? false,
    }),
  });

  const btn = (label: string, on: boolean | undefined, run: () => void, Icon: typeof Bold) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={!!on}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      className={cn('flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground', on && 'bg-muted text-foreground')}
    >
      <Icon className="size-4" />
    </button>
  );

  return (
    <div className="rounded-control border border-input bg-surface-raised focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
      <div className="flex gap-0.5 border-b border-border p-1" role="toolbar" aria-label="Formatting">
        {btn('Bold', active?.bold, () => editor?.chain().focus().toggleBold().run(), Bold)}
        {btn('Italic', active?.italic, () => editor?.chain().focus().toggleItalic().run(), Italic)}
        {btn('Subheading', active?.h3, () => editor?.chain().focus().toggleHeading({ level: 3 }).run(), Heading3)}
        {btn('Bulleted list', active?.ul, () => editor?.chain().focus().toggleBulletList().run(), List)}
        {btn('Numbered list', active?.ol, () => editor?.chain().focus().toggleOrderedList().run(), ListOrdered)}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
