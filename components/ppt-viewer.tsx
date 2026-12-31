"use client";

import type { PptxViewer } from "@aiden0z/pptx-renderer";
import { useEffect, useRef, useState } from "react";
import { downloadFile } from "@/lib/client";
import { downloadName, fileUrl, PPTX_TYPE } from "@/lib/files";
import { DocumentFrame } from "./document-frame";
import { useWorkspace } from "./workspace";

const STEP = 1.2;

/** Draws the slides in the browser. The file is not sent to any other service. */
export default function PptViewer({ id, name }: { id: string; name: string }) {
  const { report } = useWorkspace();
  const scroller = useRef<HTMLDivElement>(null);
  const viewer = useRef<PptxViewer>(null);
  const [slides, setSlides] = useState(0);
  const [slide, setSlide] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const closed = new AbortController();
    // The library fills this and may still be busy with it after a quick close.
    const canvas = document.createElement("div");
    canvas.className = "slides";
    scroller.current!.replaceChildren(canvas);
    let view: PptxViewer | undefined;
    setProblem("");
    setSlides(0);
    setSlide(1);
    setZoom(1);

    async function open() {
      const [lib, response] = await Promise.all([
        import("@aiden0z/pptx-renderer"),
        fetch(fileUrl(id), { signal: closed.signal }),
      ]);
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const data = await response.arrayBuffer();
      if (closed.signal.aborted) return;
      view = new lib.PptxViewer(canvas, {
        scrollContainer: scroller.current!,
        zipLimits: lib.RECOMMENDED_ZIP_LIMITS,
        // A presentation may point at pictures on other sites. Opening it should not contact them.
        externalMedia: "block",
        pdfjs: false,
        onSlideChange: (index) => setSlide(index + 1),
        onSlideError: (index, error) => console.warn(`Could not draw slide ${index + 1}`, error),
      });
      viewer.current = view;
      await view.open(data, {
        signal: closed.signal,
        lazyMedia: true,
        lazySlides: true,
        listOptions: { windowed: true, initialSlides: 3 },
      });
      if (!closed.signal.aborted) setSlides(view.slideCount);
    }

    open().catch((error) => {
      if (closed.signal.aborted) return;
      console.error("Could not open the presentation", error);
      setProblem("This presentation could not be shown");
    });
    return () => {
      closed.abort();
      viewer.current = null;
      view?.destroy();
    };
  }, [id, attempt]);

  function zoomTo(value: number) {
    const next = Math.min(4, Math.max(0.25, value));
    setZoom(next);
    viewer.current?.setZoom(next * 100).catch(report);
  }

  return (
    <DocumentFrame
      name={name}
      page={slide}
      pages={slides}
      onPage={(next) => {
        setSlide(next);
        viewer.current?.goToSlide(next - 1, { behavior: "instant", block: "start" }).catch(report);
      }}
      zoom={zoom}
      onZoomOut={() => zoomTo(zoom / STEP)}
      onFit={() => zoomTo(1)}
      onZoomIn={() => zoomTo(zoom * STEP)}
      onDownload={() => downloadFile(id, downloadName(name, PPTX_TYPE)).catch(report)}
      progress={0}
      problem={problem}
      onRetry={() => setAttempt(attempt + 1)}
    >
      <div ref={scroller} className="document-scroll" tabIndex={0} aria-label={name} />
    </DocumentFrame>
  );
}
