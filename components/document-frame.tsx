"use client";

import { useEffect, type ReactNode } from "react";
import { BackIcon, ChevronIcon, DownloadIcon, MinusIcon, PlusIcon } from "./icons";

/** The bar and the loading and error states that every document viewer shares. */
export function DocumentFrame({
  name, page, pages, onPage, zoom, onZoomOut, onFit, onZoomIn, onDownload, progress, problem, onRetry, children,
}: {
  name: string;
  page: number;
  /** 0 until the document is open. */
  pages: number;
  /** Goes to a page between 1 and pages. */
  onPage: (page: number) => void;
  zoom: number;
  onZoomOut: () => void;
  onFit: () => void;
  onZoomIn: () => void;
  onDownload: () => void;
  /** 0 to 1, or 0 when it is not known. */
  progress: number;
  problem: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  // The left and right arrow keys turn pages wherever you clicked last, except
  // while you type or use a menu.
  useEffect(() => {
    const turn = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.defaultPrevented) return;
      const next = page + ({ ArrowLeft: -1, ArrowRight: 1 }[event.key] ?? 0);
      if (next === page || next < 1 || next > pages) return;
      if ((event.target as HTMLElement).closest?.("input, textarea, [contenteditable], dialog, [popover]")) return;
      event.preventDefault();
      onPage(next);
    };
    window.addEventListener("keydown", turn);
    return () => window.removeEventListener("keydown", turn);
  }, [page, pages, onPage]);

  return (
    <article className="document">
      <header>
        <h1 title={name}>{name}</h1>
        {pages > 0 && (
          <div className="document-tools">
            <button className="icon-button" aria-label="Previous page" title="Previous page (←)" disabled={page <= 1} onClick={() => onPage(page - 1)}>
              <BackIcon size={18} />
            </button>
            <span className="document-count" aria-label={`Page ${page} of ${pages}`}>{page} / {pages}</span>
            <button className="icon-button" aria-label="Next page" title="Next page (→)" disabled={page >= pages} onClick={() => onPage(page + 1)}>
              <ChevronIcon size={18} />
            </button>
            <button className="icon-button" aria-label="Zoom out" title="Zoom out" onClick={onZoomOut}>
              <MinusIcon size={18} />
            </button>
            <button className="document-zoom" title="Fit to screen" onClick={onFit}>{Math.round(zoom * 100)}%</button>
            <button className="icon-button" aria-label="Zoom in" title="Zoom in" onClick={onZoomIn}>
              <PlusIcon size={18} />
            </button>
            <button className="icon-button" aria-label="Download" title="Download" onClick={onDownload}>
              <DownloadIcon size={18} />
            </button>
          </div>
        )}
      </header>
      <div className="document-body">
        {children}
        {!pages && !problem && (
          <div className="document-status" role="status">
            <span>Opening file</span>
            <progress max={1} value={progress || undefined} aria-label="Opening file" />
          </div>
        )}
        {problem && (
          <div className="document-status" role="alert">
            <span>{problem}</span>
            <div className="dialog-actions">
              <button className="button" onClick={onRetry}>Try again</button>
              <button className="button" onClick={onDownload}>Download</button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
