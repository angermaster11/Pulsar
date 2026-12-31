"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { downloadFile } from "@/lib/client";
import { downloadName, PDF_TYPE, PPTX_TYPE } from "@/lib/files";
import { PptIcon } from "./icons";
import { useWorkspace } from "./workspace";

const PdfViewer = dynamic(() => import("./pdf-viewer"), {
  ssr: false,
  loading: () => <div className="note-loading" />,
});

const PptViewer = dynamic(() => import("./ppt-viewer"), {
  ssr: false,
  loading: () => <div className="note-loading" />,
});

type Stored = { name: string; mime: string; size: number };

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** stored is null when no file has this id. */
export function DocumentPage({ id, stored }: { id: string; stored: Stored | null }) {
  // The copy in the file tree knows about a rename or an upload made just now.
  const file = useWorkspace().files.find((item) => item.id === id) ?? stored;
  if (!file) {
    return (
      <div className="empty-state">
        <h1>This file does not exist any more</h1>
        <Link className="button" href="/app/notes">Back to notes</Link>
      </div>
    );
  }
  if (file.mime === PDF_TYPE) return <PdfViewer key={id} id={id} name={file.name} />;
  if (file.mime === PPTX_TYPE) return <PptViewer key={id} id={id} name={file.name} />;
  return <OldPresentation id={id} file={file} />;
}

/** The old .ppt format, which browsers have no way to draw. */
function OldPresentation({ id, file }: { id: string; file: Stored }) {
  const { report } = useWorkspace();
  const [busy, setBusy] = useState(false);
  return (
    <div className="empty-state">
      <span className="file-badge"><PptIcon size={44} /></span>
      <h1>{file.name}</h1>
      <p>
        PowerPoint, {formatSize(file.size)}. Old .ppt files cannot be shown here. Save it as .pptx and upload
        it again to read it in Pulsar.
      </p>
      <button
        className="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await downloadFile(id, downloadName(file.name, file.mime)).catch(report);
          setBusy(false);
        }}
      >
        {busy ? "Downloading…" : "Download"}
      </button>
    </div>
  );
}
