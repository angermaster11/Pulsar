import type { JSONContent } from "@tiptap/core";

export const FILE_COLUMNS = "id, folder_id, name, mime, size, created_at";

export const PDF_TYPE = "application/pdf";
export const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const TYPES: Record<string, string> = {
  pdf: PDF_TYPE,
  pptx: PPTX_TYPE,
  ppt: "application/vnd.ms-powerpoint",
};
const AUDIO_TYPES: Record<string, string> = {
  webm: "audio/webm",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  aac: "audio/aac",
  flac: "audio/flac",
};
export const AUDIO_ACCEPT = Object.keys(AUDIO_TYPES).map((ending) => `.${ending}`).join(",");
export const PDF_ACCEPT = ".pdf";
export const PPT_ACCEPT = ".pptx,.ppt";

const ending = (name: string) => /\.(\w+)$/.exec(name)?.[1].toLowerCase() ?? "";
/** The type of a PDF or PowerPoint file by its name, or null for other files. */
export const documentType = (name: string) => TYPES[ending(name)] ?? null;
/** The same for sound. */
export const audioType = (name: string) => AUDIO_TYPES[ending(name)] ?? null;
export const isAudio = (mime: string) => Object.values(AUDIO_TYPES).includes(mime);
export const audioEnding = (mime: string) =>
  Object.keys(AUDIO_TYPES).find((key) => AUDIO_TYPES[key] === mime) ?? "webm";
/** The name for a download. A renamed file may have lost its ending. */
export function downloadName(name: string, mime: string) {
  const usual = Object.keys(TYPES).find((key) => TYPES[key] === mime);
  return !usual || documentType(name) === mime ? name : `${name}.${usual}`;
}
export const isDocument = (mime: string) => Object.values(TYPES).includes(mime);

export const fileUrl = (id: string) => `/api/files/${id}`;
/** Where a PDF or presentation opens inside Pulsar. */
export const viewerPath = (id: string) => `/app/notes/file/${id}`;

/** The file and, when it is known, the length of a voice note. Null for other links. */
export function voiceLink(href: string) {
  const found = /^\/api\/files\/([0-9a-f-]{36})#voice(?:-(\d+))?$/.exec(href);
  return found && { id: found[1], seconds: found[2] ? Number(found[2]) : null };
}

/**
 * How a PDF, presentation or voice note looks inside a note: a line with a link to
 * it. The part after # tells the editor and the style sheet what it is.
 */
export const documentLink = (id: string, name: string, voice?: { label: string; seconds: number }): JSONContent => ({
  type: "paragraph",
  content: [
    {
      type: "text",
      text: voice?.label ?? name,
      marks: [
        { type: "link", attrs: { href: fileUrl(id) + linkEnd(name, voice?.seconds) } },
      ],
    },
  ],
});

function linkEnd(name: string, seconds?: number) {
  if (audioType(name)) return seconds ? `#voice-${seconds}` : "#voice";
  return documentType(name) === PDF_TYPE ? "" : "#ppt";
}

/** Inside a note, or a document in the file tree, where null is the top level. */
export type FilePlace = { note_id: string } | { folder_id: string | null };
