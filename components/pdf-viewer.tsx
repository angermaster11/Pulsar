"use client";

import "./pdf-viewer.css";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PDFViewer } from "pdfjs-dist/legacy/web/pdf_viewer.mjs";
import { useEffect, useRef, useState } from "react";
import { downloadFile } from "@/lib/client";
import { downloadName, fileUrl, PDF_TYPE } from "@/lib/files";
import { DocumentFrame } from "./document-frame";
import { useWorkspace } from "./workspace";

const ASSETS = "/pdfjs";
/** As wide as the space allows, but never so large that text looks blown up. */
const FIT = "auto";

export default function PdfViewer({ id, name }: { id: string; name: string }) {
  const { report } = useWorkspace();
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<PDFViewer>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [loaded, setLoaded] = useState(0);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const closed = new AbortController();
    let stop = () => {};
    setProblem("");
    setLoaded(0);
    setPage(1);

    async function open() {
      const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
      // This one looks for the library above, so it has to load second.
      const { EventBus, PDFLinkService, PDFViewer } = await import("pdfjs-dist/legacy/web/pdf_viewer.mjs");
      if (closed.signal.aborted) return;
      lib.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;

      const eventBus = new EventBus();
      const linkService = new PDFLinkService({ eventBus, externalLinkTarget: 2 });
      // abortSignal is missing from the library's types.
      const options = {
        container: container.current!,
        eventBus,
        linkService,
        annotationEditorMode: lib.AnnotationEditorType.DISABLE,
        // Form fields are drawn as part of the page.
        annotationMode: lib.AnnotationMode.ENABLE,
        abortSignal: closed.signal,
      };
      const view = new PDFViewer(options);
      linkService.setViewer(view);
      viewer.current = view;
      const fit = () => {
        // Null while the page is hidden. The observer below runs again when it shows.
        if (view.pagesCount && container.current?.offsetParent) view.currentScaleValue = FIT;
      };
      eventBus.on("pagesinit", fit);
      eventBus.on("pagechanging", ({ pageNumber }: { pageNumber: number }) => setPage(pageNumber));
      eventBus.on("scalechanging", ({ scale }: { scale: number }) => setZoom(scale));

      const task = lib.getDocument({
        url: fileUrl(id),
        // Storage is on another origin, where partial requests are not dependable.
        disableRange: true,
        cMapUrl: `${ASSETS}/cmaps/`,
        standardFontDataUrl: `${ASSETS}/standard_fonts/`,
        wasmUrl: `${ASSETS}/wasm/`,
        iccUrl: `${ASSETS}/iccs/`,
      });
      const resized = new ResizeObserver(() => {
        if (!view.currentScaleValue || view.currentScaleValue === FIT) fit();
      });
      stop = () => {
        resized.disconnect();
        viewer.current = null;
        setPdf(null);
        view.setDocument(null as unknown as PDFDocumentProxy);
        void task.destroy();
      };
      task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
        if (total) setLoaded(Math.min(1, loaded / total));
      };
      const document = await task.promise;
      if (closed.signal.aborted) return;
      view.setDocument(document);
      linkService.setDocument(document);
      resized.observe(container.current!);
      setPdf(document);
    }

    open().catch((error: Error) => {
      if (closed.signal.aborted) return;
      console.error("Could not open the PDF", error);
      setProblem(
        error.name === "PasswordException"
          ? "This PDF is locked with a password"
          : error.name === "InvalidPDFException"
            ? "This file is damaged or is not a PDF"
            : "This PDF could not be loaded",
      );
    });
    return () => {
      closed.abort();
      stop();
    };
  }, [id, attempt]);

  return (
    <DocumentFrame
      name={name}
      page={page}
      pages={pdf?.numPages ?? 0}
      onPage={(next) => viewer.current && (viewer.current.currentPageNumber = next)}
      zoom={zoom}
      onZoomOut={() => viewer.current?.decreaseScale()}
      onFit={() => viewer.current && (viewer.current.currentScaleValue = FIT)}
      onZoomIn={() => viewer.current?.increaseScale()}
      onDownload={() => downloadFile(id, downloadName(name, PDF_TYPE)).catch(report)}
      progress={loaded}
      problem={problem}
      onRetry={() => setAttempt(attempt + 1)}
    >
      <div ref={container} className="document-scroll" tabIndex={0} aria-label={name}>
        <div className="pdfViewer" />
      </div>
    </DocumentFrame>
  );
}
