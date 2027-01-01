"use client";

import type { JSONContent } from "@tiptap/core";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Image } from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, ReactNodeViewRenderer, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useImperativeHandle, useRef, type Ref } from "react";
import { IMAGE_TYPES, uploadAudio, uploadImage } from "@/lib/client";
import { AUDIO_ACCEPT, documentLink, fileUrl, PDF_ACCEPT, PPT_ACCEPT, viewerPath, voiceLink } from "@/lib/files";
import { takesVoiceNotes, voiceNote } from "@/lib/voice-note";
import { CodeBlockView } from "./code-block";
import { SlashCommands } from "./slash-commands";
import { VoicePlayers } from "./voice-player";
import { useWorkspace } from "./workspace";

export type EditorHandle = {
  focusStart: () => void;
  /** Records a voice note for the end of the note. */
  recordVoice: () => void;
};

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
  const audioInput = useRef<HTMLInputElement>(null);
  /** Where the voice note goes that is being recorded. Null is the end. */
  const voiceAt = useRef<number | null>(null);

  const editor = useEditor({
    content,
    extensions: [
      StarterKit.configure({ codeBlock: false, heading: { levels: [1, 2, 3] } }),
      CodeBlockLowlight.extend({
        addNodeView: () => ReactNodeViewRenderer(CodeBlockView),
      }).configure({ lowlight, defaultLanguage: "plaintext", enableTabIndentation: true }),
      Image,
      VoicePlayers,
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === "heading"
            ? `Heading ${node.attrs.level}`
            : node.type.name === "paragraph"
              ? "Write, or type / for commands"
              : "",
      }),
      SlashCommands.configure({
        onPick(kind, at) {
          if (kind === "voice") return record(at);
          if (kind === "audio") return audioInput.current?.click();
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
        if (voiceLink(link.getAttribute("href")!)) {
          link.parentElement?.querySelector(`a[href="${link.getAttribute("href")}"] ~ .voice-player`)?.dispatchEvent(new Event("toggle-voice"));
          return true;
        }
        router.push(viewerPath(link.getAttribute("href")!.split(/[/#]/)[3]));
        return true;
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
    onTransaction({ transaction }) {
      if (voiceAt.current !== null) voiceAt.current = transaction.mapping.map(voiceAt.current);
    },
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
      recordVoice: () => record(null),
    }),
    [editor],
  );

  function record(at: number | null) {
    voiceNote.start(noteId).then(() => (voiceAt.current = at), onError);
  }

  const insertVoice = useEffectEvent((content: JSONContent[]) => {
    editor.commands.insertContentAt(voiceAt.current ?? editor.state.doc.content.size, content);
    voiceAt.current = null;
  });
  useEffect(() => takesVoiceNotes(noteId, (content) => insertVoice(content)), [noteId]);

  async function insertAudio(file: File) {
    try {
      const { id, name } = await uploadAudio(file, noteId);
      if (editor.isDestroyed) return;
      editor.chain().focus().insertContent([documentLink(id, name), { type: "paragraph" }]).run();
    } catch (error) {
      onError(error);
    }
  }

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
        ref={audioInput}
        type="file"
        accept={AUDIO_ACCEPT}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void insertAudio(file);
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
