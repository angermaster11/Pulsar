import { audioType, documentType, fileUrl, type FilePlace } from "./files";
import { phone } from "./phone";
import { supabaseBrowser } from "./supabase-browser";
import type { StoredFile } from "./types";

export class ApiError extends Error {
  /** status is 0 when the request never reached the server. */
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Calls one of Pulsar's own API routes and returns the parsed response. */
export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  const json = body === undefined ? undefined : JSON.stringify(body);
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      body: json,
      headers: {
        "Content-Type": "application/json",
        "X-Timezone": Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      // Lets a small save finish after the tab closes. Browsers cap this at
      // 64 KB, and count bytes rather than characters.
      keepalive: json !== undefined && json.length < 15_000,
    });
  } catch {
    throw new ApiError(0, "No connection");
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.error ?? "Something went wrong");
  }
  return data as T;
}

export const IMAGE_TYPES = "image/png,image/jpeg,image/webp,image/gif,image/avif";
const MB = 1024 * 1024;

/** Uploads an image to storage, records it against the note, returns its id. */
export async function uploadImage(file: File, noteId: string): Promise<string> {
  if (!IMAGE_TYPES.split(",").includes(file.type)) {
    throw new Error("Use a PNG, JPEG, WebP, GIF or AVIF image");
  }
  if (file.size > 10 * MB) throw new Error("Images can be up to 10 MB");
  return (await upload(file, file.type, { note_id: noteId })).id;
}

/** Uploads a PDF or presentation into a note, or into a folder of the file tree. */
export async function uploadDocument(file: File, place: FilePlace): Promise<StoredFile> {
  // Not every computer knows the type of a PowerPoint file, so the name decides.
  const type = documentType(file.name);
  if (!type) throw new Error("Use a PDF or PowerPoint file");
  if (file.size > 50 * MB) throw new Error("Files can be up to 50 MB");
  return upload(file, type, place);
}

/** Uploads a recording or another sound file into a note. */
export async function uploadAudio(file: File, noteId: string): Promise<StoredFile> {
  const type = audioType(file.name);
  if (!type) throw new Error("Use an MP3, M4A, WAV, OGG, WebM, AAC or FLAC file");
  if (file.size > 50 * MB) throw new Error("Sound files can be up to 50 MB");
  return upload(file, type, { note_id: noteId });
}

async function upload(file: File, type: string, place: FilePlace) {
  const supabase = supabaseBrowser();
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("You are signed out. Log in again");

  const id = crypto.randomUUID();
  const { error } = await supabase.storage
    .from("files")
    .upload(`${data.session.user.id}/${id}`, new Blob([file], { type }), { contentType: type });
  if (error && type.startsWith("audio/") && /mime type/i.test(error.message)) {
    throw new Error("Run supabase/migrations/0012_voice_notes.sql in the Supabase SQL Editor, then try again");
  }
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return api<StoredFile>("POST", "/api/files", { id, name: file.name.slice(-300), ...place });
}

/** Saves a stored file on this computer or phone. */
export async function downloadFile(id: string, name: string) {
  // The app has no downloads of its own, so Android does it.
  const app = phone();
  if (app) return app.download({ path: fileUrl(id), name });
  const response = await fetch(fileUrl(id));
  if (!response.ok) throw new Error("Could not download the file");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
