"use client";

import type { JSONContent } from "@tiptap/core";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Image } from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, ReactNodeViewRenderer, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { useRouter } from "next/navigation";
import { useImperativeHandle, useRef, type Ref } from "react";
import { IMAGE_TYPES, uploadImage } from "@/lib/client";
import { documentLink, fileUrl, PDF_ACCEPT, PPT_ACCEPT, viewerPath } from "@/lib/files";
import { CodeBlockView } from "./code-block";
import { SlashCommands } from "./slash-commands";
import { useWorkspace } from "./workspace";

export type EditorHandle = { focusStart: () => void };

const lowlight = createLowlight(common);

export default function NoteEditor({
  ref, noteId, content, onChange, onError,
}: {
  ref: Ref<EditorHandle>;
  noteId: string;
  content: JSONContent;
  onChange: (content: JSONContent) => void;
  onError: (error: unknown) => void;
}) {
  const { addDocument } = useWorkspace();
  const router = useRouter();
  const imageInput = useRef<HTMLInputElement>(null);
  const documentInput = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    content,
    extensions: [
      StarterKit.configure({ codeBlock: false, heading: { levels: [1, 2, 3] } }),
      CodeBlockLowlight.extend({
        addNodeView: () => ReactNodeViewRenderer(CodeBlockView),
      }).configure({ lowlight, defaultLanguage: "plaintext", enableTabIndentation: true }),
      Image,
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === "heading"
            ? `Heading ${node.attrs.level}`
            : node.type.name === "paragraph"
              ? "Write, or type / for commands"
              : "",
      }),
      SlashCommands.configure({
        onPick(kind) {
          const input = (kind === "image" ? imageInput : documentInput).current;
          if (!input) return;
          if (kind !== "image") input.accept = kind === "pdf" ? PDF_ACCEPT : PPT_ACCEPT;
          input.click();
        },
      }),
    ],
    editorProps: {
      attributes: { class: "prose", "aria-label": "Note text" },
      // A PDF or presentation opens in Pulsar. Every other link opens in a new tab.
      handleClick(_view, _pos, event) {
        const link = (event.target as HTMLElement).closest('a[href^="/api/files/"]');
        if (!link || event.button !== 0) return false;
        router.push(viewerPath(link.getAttribute("href")!.split(/[/#]/)[3]));
        return true;
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
  });

  useImperativeHandle(
    ref,
    () => ({
      focusStart() {
        // The focus command waits a frame, and fast typing would still land in
        // the title until then. Focusing the element works at once.
        editor.view.dom.focus();
        editor.commands.focus("start");
      },
    }),
    [editor],
  );

  async function insertImage(file: File) {
    try {
      const id = await uploadImage(file, noteId);
      if (editor.isDestroyed) return;
      editor.chain().focus().setImage({ src: fileUrl(id), alt: file.name }).createParagraphNear().run();
    } catch (error) {
      onError(error);
    }
  }

  async function insertDocument(file: File) {
    try {
      const { id, name } = await addDocument(file, { note_id: noteId });
      if (editor.isDestroyed) return;
      editor.chain().focus().insertContent([documentLink(id, name), { type: "paragraph" }]).run();
    } catch (error) {
      onError(error);
    }
  }

  return (
    <>
      <EditorContent editor={editor} />
      <input
        ref={imageInput}
        type="file"
        accept={IMAGE_TYPES}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void insertImage(file);
        }}
      />
      <input
        ref={documentInput}
        type="file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void insertDocument(file);
        }}
      />
    </>
  );
}
