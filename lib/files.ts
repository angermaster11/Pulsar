import type { JSONContent } from "@tiptap/core";

export const FILE_COLUMNS = "id, folder_id, name, mime, size, created_at";

export const PDF_TYPE = "application/pdf";
export const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const TYPES: Record<string, string> = {
  pdf: PDF_TYPE,
  pptx: PPTX_TYPE,
  ppt: "application/vnd.ms-powerpoint",
};
export const PDF_ACCEPT = ".pdf";
export const PPT_ACCEPT = ".pptx,.ppt";

/** The type of a PDF or PowerPoint file by its name, or null for other files. */
export const documentType = (name: string) =>
  TYPES[/\.(\w+)$/.exec(name)?.[1].toLowerCase() ?? ""] ?? null;
/** The name for a download. A renamed file may have lost its ending. */
export function downloadName(name: string, mime: string) {
  const ending = Object.keys(TYPES).find((key) => TYPES[key] === mime);
  return !ending || documentType(name) === mime ? name : `${name}.${ending}`;
}
export const isDocument = (mime: string) => Object.values(TYPES).includes(mime);

export const fileUrl = (id: string) => `/api/files/${id}`;
/** Where a PDF or presentation opens inside Pulsar. */
export const viewerPath = (id: string) => `/app/notes/file/${id}`;

/**
 * How a PDF or presentation looks inside a note: a line with a link to it. The
 * part after # only tells the style sheet which label to show.
 */
export const documentLink = (id: string, name: string): JSONContent => ({
  type: "paragraph",
  content: [
    {
      type: "text",
      text: name,
      marks: [
        { type: "link", attrs: { href: fileUrl(id) + (documentType(name) === PDF_TYPE ? "" : "#ppt") } },
      ],
    },
  ],
});

/** Inside a note, or a document in the file tree, where null is the top level. */
export type FilePlace = { note_id: string } | { folder_id: string | null };
