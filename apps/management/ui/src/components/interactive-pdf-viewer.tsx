import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  MessageCircle,
  MessageSquarePlus,
  Minus,
  Plus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  FileAnnotationColor,
  FileAnnotationRecord,
  NormalizedAnnotationRect,
} from "../../../../../packages/contracts/src/index";
import { ANNOTATION_COLOR_META } from "@/components/active-reading-panel";
import type { CreateFileAnnotationInput } from "@/lib/api";
import { cn } from "@/lib/utils";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const COLOR_ORDER: FileAnnotationColor[] = [
  "amber",
  "green",
  "blue",
  "pink",
  "purple",
];

const HIGHLIGHT_INK_BG: Record<FileAnnotationColor, string> = {
  amber: "rgba(251, 191, 36, 0.36)",
  green: "rgba(52, 211, 153, 0.34)",
  blue: "rgba(56, 189, 248, 0.34)",
  pink: "rgba(244, 114, 182, 0.34)",
  purple: "rgba(167, 139, 250, 0.34)",
};

const HIGHLIGHT_ACTIVE_RING: Record<FileAnnotationColor, string> = {
  amber: "rgba(217, 119, 6, 0.85)",
  green: "rgba(5, 150, 105, 0.85)",
  blue: "rgba(2, 132, 199, 0.85)",
  pink: "rgba(219, 39, 119, 0.85)",
  purple: "rgba(124, 58, 237, 0.85)",
};

interface SelectionPopoverState {
  pageNumber: number;
  quote: string;
  rects: NormalizedAnnotationRect[];
  /** Position in scroll-viewport pixel coordinates */
  anchorX: number;
  anchorTopY: number;
  anchorBottomY: number;
  commentMode: boolean;
  color: FileAnnotationColor;
  noteDraft: string;
}

interface InteractivePdfViewerProps {
  blob: Blob;
  title: string;
  annotations: FileAnnotationRecord[];
  activeAnnotationId: string | null;
  jumpRequest: { pageNumber: number; nonce: number } | null;
  onCreateAnnotation: (input: CreateFileAnnotationInput) => Promise<void>;
  onDeleteAnnotation: (annotationId: string) => Promise<void>;
  onSelectAnnotation: (annotation: FileAnnotationRecord) => void;
  onCurrentPageChange?: (pageNumber: number, totalPages: number) => void;
}

/**
 * Merges adjacent/overlapping DOMRects on the same visual line into clean normalized
 * (0..1) page-relative highlight rectangles.
 */
function extractNormalizedRects(
  range: Range,
  pageEl: HTMLElement,
): NormalizedAnnotationRect[] {
  const pageBox = pageEl.getBoundingClientRect();
  if (pageBox.width <= 0 || pageBox.height <= 0) return [];

  const rawRects = Array.from(range.getClientRects()).filter(
    (r) =>
      r.width >= 2 &&
      r.height >= 4 &&
      r.right > pageBox.left &&
      r.left < pageBox.right &&
      r.bottom > pageBox.top &&
      r.top < pageBox.bottom,
  );
  if (rawRects.length === 0) return [];

  const normalized = rawRects.map((r) => {
    const left = Math.max(0, Math.min(1, (r.left - pageBox.left) / pageBox.width));
    const top = Math.max(0, Math.min(1, (r.top - pageBox.top) / pageBox.height));
    const right = Math.max(
      left,
      Math.min(1, (r.right - pageBox.left) / pageBox.width),
    );
    const bottom = Math.max(
      top,
      Math.min(1, (r.bottom - pageBox.top) / pageBox.height),
    );
    return {
      x: left,
      y: top,
      w: Math.max(0.002, right - left),
      h: Math.max(0.004, bottom - top),
    };
  });

  // Sort top-to-bottom, left-to-right and merge fragments on the same text line
  normalized.sort((a, b) => a.y - b.y || a.x - b.x);
  const merged: NormalizedAnnotationRect[] = [];
  for (const r of normalized) {
    const prev = merged[merged.length - 1];
    const sameLine =
      prev &&
      Math.abs(prev.y - r.y) <= Math.max(prev.h, r.h) * 0.45 &&
      r.x <= prev.x + prev.w + 0.015;
    if (sameLine) {
      const minX = Math.min(prev.x, r.x);
      const minY = Math.min(prev.y, r.y);
      const maxX = Math.max(prev.x + prev.w, r.x + r.w);
      const maxY = Math.max(prev.y + prev.h, r.y + r.h);
      prev.x = minX;
      prev.y = minY;
      prev.w = maxX - minX;
      prev.h = maxY - minY;
    } else {
      merged.push({ ...r });
    }
  }

  return merged.slice(0, 60);
}

interface PdfPageViewProps {
  pdf: pdfjs.PDFDocumentProxy;
  pageNumber: number;
  baseWidth: number;
  zoom: number;
  isNearViewport: boolean;
  annotations: FileAnnotationRecord[];
  activeAnnotationId: string | null;
  onSelectAnnotation: (ann: FileAnnotationRecord) => void;
  registerPageEl: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const PdfPageView = memo(function PdfPageView({
  pdf,
  pageNumber,
  baseWidth,
  zoom,
  isNearViewport,
  annotations,
  activeAnnotationId,
  onSelectAnnotation,
  registerPageEl,
}: PdfPageViewProps) {
  const pageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);

  const [aspectRatio, setAspectRatio] = useState(8.5 / 11);
  const [renderedSize, setRenderedSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const targetWidth = Math.max(280, Math.round(baseWidth * (zoom / 100)));
  const estimatedHeight = Math.round(targetWidth / aspectRatio);

  const setRefs = useCallback(
    (el: HTMLDivElement | null) => {
      pageContainerRef.current = el;
      registerPageEl(pageNumber, el);
    },
    [pageNumber, registerPageEl],
  );

  useEffect(() => {
    if (!isNearViewport) return;

    let cancelled = false;
    let renderTask: pdfjs.RenderTask | null = null;
    let textLayerInstance: pdfjs.TextLayer | null = null;

    const renderPage = async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;

        const unscaledViewport = page.getViewport({ scale: 1 });
        if (unscaledViewport.width > 0 && unscaledViewport.height > 0) {
          setAspectRatio(unscaledViewport.width / unscaledViewport.height);
        }

        const scale = targetWidth / unscaledViewport.width;
        const viewport = page.getViewport({ scale });
        if (cancelled) return;

        setRenderedSize({
          width: Math.floor(viewport.width),
          height: Math.floor(viewport.height),
        });

        const canvas = canvasRef.current;
        if (canvas) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;

          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            renderTask = page.render({
              canvasContext: ctx,
              canvas,
              viewport,
            });
            await renderTask.promise;
          }
        }

        if (cancelled) return;

        const textEl = textLayerRef.current;
        if (textEl) {
          textEl.replaceChildren();
          textEl.style.setProperty("--total-scale-factor", String(scale));
          pdfjs.setLayerDimensions(textEl, viewport);
          const textContent = await page.getTextContent();
          if (cancelled) return;
          textLayerInstance = new pdfjs.TextLayer({
            textContentSource: textContent,
            container: textEl,
            viewport,
          });
          await textLayerInstance.render();
        }
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "name" in err &&
          (err as { name?: string }).name === "RenderingCancelledException"
        ) {
          return;
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayerInstance?.cancel();
    };
  }, [pdf, pageNumber, targetWidth, isNearViewport]);

  // Allow clicking directly on an existing painted highlight when not dragging a selection
  const handlePageClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.toString().trim()) {
        return;
      }
      const el = pageContainerRef.current;
      if (!el || annotations.length === 0) return;
      const box = el.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return;
      const nx = (event.clientX - box.left) / box.width;
      const ny = (event.clientY - box.top) / box.height;

      for (const ann of annotations) {
        for (const r of ann.rects) {
          if (nx >= r.x && nx <= r.x + r.w && ny >= r.y && ny <= r.y + r.h) {
            onSelectAnnotation(ann);
            return;
          }
        }
      }
    },
    [annotations, onSelectAnnotation],
  );

  const pageWidth = renderedSize?.width ?? targetWidth;
  const pageHeight = renderedSize?.height ?? estimatedHeight;

  const pageBookmarks = annotations.filter((a) => a.kind === "bookmark");
  const rectAnnotations = annotations.filter((a) => a.rects.length > 0);

  return (
    <div
      ref={setRefs}
      data-page-number={pageNumber}
      onClick={handlePageClick}
      style={{ width: pageWidth, height: pageHeight }}
      className="relative mx-auto shrink-0 rounded-sm bg-white shadow-[0_2px_14px_rgba(0,0,0,0.22)] ring-1 ring-black/10"
    >
      {/* Layer 1: Crisp HiDPI PDF Canvas */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full rounded-sm"
      />

      {/* Layer 2: Persistent Highlight Ink Overlay (multiply keeps black text crisp) */}
      {rectAnnotations.length > 0 ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-sm"
        >
          {rectAnnotations.map((ann) => {
            const isActive = ann.id === activeAnnotationId;
            const bg = HIGHLIGHT_INK_BG[ann.color] ?? HIGHLIGHT_INK_BG.amber;
            const ring =
              HIGHLIGHT_ACTIVE_RING[ann.color] ?? HIGHLIGHT_ACTIVE_RING.amber;
            return ann.rects.map((rect, idx) => (
              <div
                key={`${ann.id}-${idx}`}
                style={{
                  left: `${rect.x * 100}%`,
                  top: `${rect.y * 100}%`,
                  width: `${rect.w * 100}%`,
                  height: `${rect.h * 100}%`,
                  backgroundColor: bg,
                  mixBlendMode: "multiply",
                  boxShadow: isActive ? `0 0 0 2px ${ring}` : undefined,
                }}
                className="absolute rounded-[2px] transition-shadow"
              />
            ));
          })}
        </div>
      ) : null}

      {/* Layer 3: Selectable PDF.js TextLayer */}
      <div
        ref={textLayerRef}
        className="pdf-text-layer z-20"
      />

      {/* Right-margin expanding chat bubble indicators */}
      {rectAnnotations.map((ann) => {
        const firstRect = ann.rects[0];
        if (!firstRect || !ann.note) return null;
        const isActive = ann.id === activeAnnotationId;
        const expandDown = firstRect.y < 0.12;
        const iconColor =
          ann.color === "green"
            ? "text-emerald-400"
            : ann.color === "blue"
              ? "text-sky-400"
              : ann.color === "pink"
                ? "text-pink-400"
                : ann.color === "purple"
                  ? "text-violet-400"
                  : "text-amber-400";
        return (
          <button
            key={`pin-${ann.id}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectAnnotation(ann);
            }}
            style={{
              top: `${Math.max(1, Math.min(94, firstRect.y * 100))}%`,
              transform: expandDown ? undefined : "translateY(calc(-100% + 28px))",
            }}
            aria-label={`View note on page ${pageNumber}: ${ann.note}`}
            className={cn(
              "group/pin absolute -right-3.5 z-30 inline-flex min-h-7 cursor-pointer rounded-[14px] rounded-bl-[4px] border border-border-strong bg-surface-elevated/95 p-0 text-left shadow-[0_6px_20px_rgba(0,0,0,0.32)] backdrop-blur-md transition-[border-color,box-shadow] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] hover:z-40 hover:border-border-hover focus-visible:z-40 focus-visible:outline-none motion-reduce:transition-none",
              expandDown ? "items-start" : "items-end",
              isActive && "border-primary/80 ring-2 ring-primary/35",
            )}
          >
            <span className="grid grid-cols-[0fr] grid-rows-[0fr] opacity-0 transition-[grid-template-columns,grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/pin:grid-cols-[1fr] group-hover/pin:grid-rows-[1fr] group-hover/pin:opacity-100 group-focus-visible/pin:grid-cols-[1fr] group-focus-visible/pin:grid-rows-[1fr] group-focus-visible/pin:opacity-100 motion-reduce:transition-none">
              <span className="min-h-0 min-w-0 overflow-hidden">
                <span className="flex w-max max-w-[230px] flex-col gap-0.5 py-2 pr-1 pl-3">
                  {ann.label ? (
                    <span className="truncate text-[10.5px] font-medium text-muted-foreground">
                      {ann.label}
                    </span>
                  ) : null}
                  <span className="line-clamp-4 text-[12px] leading-[1.45] font-medium text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {ann.note}
                  </span>
                </span>
              </span>
            </span>

            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center">
              <MessageCircle
                className={cn(
                  "h-3.5 w-3.5 fill-current transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/pin:scale-105",
                  iconColor,
                )}
                aria-hidden="true"
              />
            </span>
          </button>
        );
      })}

      {/* Subtle page-bookmark ribbon in top-right corner when bookmarked */}
      {pageBookmarks.length > 0 ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectAnnotation(pageBookmarks[0]);
          }}
          title={pageBookmarks[0].label ?? `Bookmarked page ${pageNumber}`}
          className="absolute top-2 right-2 z-30 inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-500/40 bg-amber-400/90 px-2 py-0.5 text-[10.5px] font-semibold text-zinc-950 shadow-sm hover:bg-amber-300"
        >
          <Bookmark className="h-3 w-3 fill-current" />
          <span>{pageBookmarks[0].label ? pageBookmarks[0].label.slice(0, 24) : `p.${pageNumber}`}</span>
        </button>
      ) : null}

      {/* Page number chip at bottom right */}
      <span className="pointer-events-none absolute right-2 bottom-1.5 z-30 rounded bg-black/55 px-1.5 py-0.5 font-mono text-[10px] text-white/90">
        {pageNumber}
      </span>
    </div>
  );
});

export function InteractivePdfViewer({
  blob,
  title,
  annotations,
  activeAnnotationId,
  jumpRequest,
  onCreateAnnotation,
  onDeleteAnnotation,
  onSelectAnnotation,
  onCurrentPageChange,
}: InteractivePdfViewerProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [containerWidth, setContainerWidth] = useState(760);
  const [visiblePages, setVisiblePages] = useState<Set<number>>(
    () => new Set([1, 2, 3]),
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [popover, setPopover] = useState<SelectionPopoverState | null>(null);
  const [savingPopover, setSavingPopover] = useState(false);
  const [togglingBookmark, setTogglingBookmark] = useState(false);
  const [copiedSelection, setCopiedSelection] = useState(false);

  // Load PDF document from Blob
  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjs.PDFDocumentLoadingTask | null = null;
    let loadedDoc: pdfjs.PDFDocumentProxy | null = null;

    setLoadError(null);
    setPdfDoc(null);
    setNumPages(0);
    setCurrentPage(1);
    setPopover(null);
    setVisiblePages(new Set([1, 2, 3]));

    const load = async () => {
      try {
        const buffer = await blob.arrayBuffer();
        if (cancelled) return;
        loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
        const doc = await loadingTask.promise;
        if (cancelled) {
          await doc.cleanup().catch(() => {});
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        onCurrentPageChange?.(1, doc.numPages);
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Could not render PDF.",
          );
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
      void loadingTask?.destroy().catch(() => {});
      void loadedDoc?.cleanup().catch(() => {});
    };
  }, [blob, onCurrentPageChange]);

  // Responsive page width
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const update = () => {
      const available = Math.max(320, el.clientWidth - 48);
      setContainerWidth(Math.min(available, 820));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Track visible pages for lazy rendering & active page counter
  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root || numPages === 0) return;

    const nearObserver = new IntersectionObserver(
      (entries) => {
        setVisiblePages((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const entry of entries) {
            const pg = Number(
              (entry.target as HTMLElement).dataset.pageNumber,
            );
            if (!Number.isFinite(pg)) continue;
            if (entry.isIntersecting && !next.has(pg)) {
              next.add(pg);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      { root, rootMargin: "700px 0px" },
    );

    const activeObserver = new IntersectionObserver(
      (entries) => {
        let bestPage: number | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const pg = Number(
              (entry.target as HTMLElement).dataset.pageNumber,
            );
            if (Number.isFinite(pg)) {
              bestRatio = entry.intersectionRatio;
              bestPage = pg;
            }
          }
        }
        if (bestPage !== null) {
          setCurrentPage(bestPage);
          onCurrentPageChange?.(bestPage, numPages);
        }
      },
      { root, threshold: [0.15, 0.35, 0.6] },
    );

    for (const el of pageElementsRef.current.values()) {
      nearObserver.observe(el);
      activeObserver.observe(el);
    }

    return () => {
      nearObserver.disconnect();
      activeObserver.disconnect();
    };
  }, [numPages, onCurrentPageChange]);

  const registerPageEl = useCallback(
    (pageNumber: number, el: HTMLDivElement | null) => {
      if (el) {
        pageElementsRef.current.set(pageNumber, el);
      } else {
        pageElementsRef.current.delete(pageNumber);
      }
    },
    [],
  );

  const scrollToPage = useCallback(
    (pageNumber: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, pageNumber));
      setVisiblePages((prev) => {
        const next = new Set(prev);
        for (let p = Math.max(1, clamped - 1); p <= Math.min(numPages, clamped + 1); p++) {
          next.add(p);
        }
        return next;
      });
      const el = pageElementsRef.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        setCurrentPage(clamped);
        onCurrentPageChange?.(clamped, numPages);
      }
    },
    [numPages, onCurrentPageChange],
  );

  // Respond to external page jump requests (e.g. clicking p.4 pill in sidebar)
  useEffect(() => {
    if (!jumpRequest || numPages === 0) return;
    scrollToPage(jumpRequest.pageNumber);
  }, [jumpRequest, numPages, scrollToPage]);

  // Group annotations by pageNumber once
  const annotationsByPage = useMemo(() => {
    const map = new Map<number, FileAnnotationRecord[]>();
    for (const ann of annotations) {
      if (ann.pageNumber === null) continue;
      const list = map.get(ann.pageNumber);
      if (list) list.push(ann);
      else map.set(ann.pageNumber, [ann]);
    }
    return map;
  }, [annotations]);

  const currentPageBookmarks = useMemo(
    () =>
      (annotationsByPage.get(currentPage) ?? []).filter(
        (a) => a.kind === "bookmark",
      ),
    [annotationsByPage, currentPage],
  );
  const currentPageBookmarked = currentPageBookmarks.length > 0;

  // Capture text selection across any PDF page and anchor Google-Docs-style popover
  const handleMouseUp = useCallback(() => {
    const scrollEl = scrollContainerRef.current;
    if (!scrollEl) return;

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      return;
    }

    const quote = selection.toString().replace(/\s+\n/g, "\n").trim();
    if (quote.length < 2 || quote.length > 2000) {
      return;
    }

    const range = selection.getRangeAt(0);
    const anchorNode =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? (range.commonAncestorContainer as HTMLElement)
        : range.commonAncestorContainer.parentElement;
    const pageEl = anchorNode?.closest<HTMLElement>("[data-page-number]");
    if (!pageEl || !scrollEl.contains(pageEl)) return;

    const pageNumber = Number(pageEl.dataset.pageNumber);
    if (!Number.isFinite(pageNumber) || pageNumber < 1) return;

    const rects = extractNormalizedRects(range, pageEl);
    const rangeBox = range.getBoundingClientRect();
    const scrollBox = scrollEl.getBoundingClientRect();

    const anchorX = Math.max(
      140,
      Math.min(
        scrollEl.clientWidth - 140,
        rangeBox.left - scrollBox.left + rangeBox.width / 2,
      ),
    );
    const anchorTopY = rangeBox.top - scrollBox.top + scrollEl.scrollTop;
    const anchorBottomY = rangeBox.bottom - scrollBox.top + scrollEl.scrollTop;

    setPopover({
      pageNumber,
      quote,
      rects,
      anchorX,
      anchorTopY,
      anchorBottomY,
      commentMode: false,
      color: "amber",
      noteDraft: "",
    });
  }, []);

  // Dismiss popover on outside mousedown or Escape
  useEffect(() => {
    if (!popover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPopover(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [popover]);

  useEffect(() => {
    if (popover?.commentMode) {
      requestAnimationFrame(() => commentInputRef.current?.focus());
    }
  }, [popover?.commentMode]);

  const handleInstantHighlight = useCallback(
    async (color: FileAnnotationColor) => {
      if (!popover || savingPopover) return;
      setSavingPopover(true);
      try {
        await onCreateAnnotation({
          kind: "highlight",
          pageNumber: popover.pageNumber,
          quote: popover.quote,
          color,
          rects: popover.rects,
        });
        window.getSelection()?.removeAllRanges();
        setPopover(null);
      } finally {
        setSavingPopover(false);
      }
    },
    [popover, savingPopover, onCreateAnnotation],
  );

  const handleSubmitInlineComment = useCallback(async () => {
    if (!popover || savingPopover) return;
    const trimmedNote = popover.noteDraft.trim();
    if (!trimmedNote) {
      toast.error("Write a short note or pick a color to highlight.");
      return;
    }
    setSavingPopover(true);
    try {
      await onCreateAnnotation({
        kind: "note",
        pageNumber: popover.pageNumber,
        quote: popover.quote,
        note: trimmedNote,
        color: popover.color,
        rects: popover.rects,
      });
      window.getSelection()?.removeAllRanges();
      setPopover(null);
    } finally {
      setSavingPopover(false);
    }
  }, [popover, savingPopover, onCreateAnnotation]);

  const handleToggleCurrentPageBookmark = useCallback(async () => {
    if (togglingBookmark) return;
    setTogglingBookmark(true);
    try {
      if (currentPageBookmarks.length > 0) {
        // Unbookmark (and clean up any historical duplicates on this page)
        await Promise.all(
          currentPageBookmarks.map((b) => onDeleteAnnotation(b.id)),
        );
      } else {
        await onCreateAnnotation({
          kind: "bookmark",
          pageNumber: currentPage,
          label: `Page ${currentPage}`,
          color: "amber",
        });
      }
    } finally {
      setTogglingBookmark(false);
    }
  }, [
    togglingBookmark,
    currentPageBookmarks,
    currentPage,
    onCreateAnnotation,
    onDeleteAnnotation,
  ]);

  const handleCopyQuote = useCallback(async () => {
    if (!popover) return;
    try {
      await navigator.clipboard.writeText(popover.quote);
      setCopiedSelection(true);
      setTimeout(() => setCopiedSelection(false), 1200);
    } catch {
      toast.error("Could not copy text.");
    }
  }, [popover]);

  if (loadError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <p className="m-0 text-[13px] font-medium text-foreground">
          Could not load interactive PDF viewer
        </p>
        <p className="m-0 text-[12px] text-secondary">{loadError}</p>
      </div>
    );
  }

  return (
    <div
      data-testid="interactive-pdf-viewer"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background"
    >
      {/* Compact Interactive PDF Control Bar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface-sub/60 px-3.5 text-[12px]">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => scrollToPage(currentPage - 1)}
            aria-label="Previous page"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[52px] text-center font-mono text-[11.5px] text-secondary tabular-nums">
            {numPages > 0 ? (
              <>
                <span className="text-foreground">{currentPage}</span>
                <span className="mx-1 opacity-50">/</span>
                <span>{numPages}</span>
              </>
            ) : (
              "—"
            )}
          </span>
          <button
            type="button"
            disabled={numPages === 0 || currentPage >= numPages}
            onClick={() => scrollToPage(currentPage + 1)}
            aria-label="Next page"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={togglingBookmark}
            onClick={() => void handleToggleCurrentPageBookmark()}
            title={
              currentPageBookmarked
                ? `Remove bookmark on page ${currentPage}`
                : `Bookmark page ${currentPage}`
            }
            aria-pressed={currentPageBookmarked}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2 text-[11.5px] font-medium transition-colors disabled:opacity-60",
              currentPageBookmarked
                ? "bg-amber-500/12 text-amber-600 hover:bg-amber-500/20 dark:text-amber-300"
                : "bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground",
            )}
          >
            <Bookmark
              className={cn("h-3.5 w-3.5", currentPageBookmarked && "fill-current")}
            />
            <span className="hidden sm:inline">
              {currentPageBookmarked ? "Bookmarked" : "Bookmark"}
            </span>
          </button>

          <span className="h-3.5 w-px bg-border" aria-hidden="true" />

          <div className="inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(60, z - 15))}
              aria-label="Zoom out"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              title="Reset zoom to 100%"
              className="min-w-[44px] cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-1 font-mono text-[11.5px] text-secondary tabular-nums transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(200, z + 15))}
              aria-label="Zoom in"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Page Stack + Anchored Google-Docs Selection Popover */}
      <div
        ref={scrollContainerRef}
        onMouseUp={handleMouseUp}
        onMouseDown={(e) => {
          const target = e.target as HTMLElement | null;
          if (popover && !target?.closest("[data-testid='pdf-selection-popover']")) {
            setPopover(null);
          }
        }}
        aria-label={title}
        className="library-scroll relative min-h-0 flex-1 overflow-auto px-4 py-5 sm:px-6"
      >
        {!pdfDoc ? (
          <div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">
            Rendering PDF…
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 pb-12">
            {Array.from({ length: numPages }, (_, idx) => {
              const pageNum = idx + 1;
              return (
                <PdfPageView
                  key={pageNum}
                  pdf={pdfDoc}
                  pageNumber={pageNum}
                  baseWidth={containerWidth}
                  zoom={zoom}
                  isNearViewport={visiblePages.has(pageNum)}
                  annotations={annotationsByPage.get(pageNum) ?? []}
                  activeAnnotationId={activeAnnotationId}
                  onSelectAnnotation={onSelectAnnotation}
                  registerPageEl={registerPageEl}
                />
              );
            })}
          </div>
        )}

        {/* Google-Docs-Style Floating Selection & Inline Comment Popover */}
        {popover ? (
          <div
            data-testid="pdf-selection-popover"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              left: popover.anchorX,
              top:
                popover.anchorTopY > 84
                  ? popover.anchorTopY - 10
                  : popover.anchorBottomY + 10,
              transform:
                popover.anchorTopY > 84
                  ? "translate(-50%, -100%)"
                  : "translate(-50%, 0)",
            }}
            className="absolute z-40 w-max max-w-[320px] rounded-xl border border-border-strong bg-surface-elevated/98 p-1.5 shadow-2xl backdrop-blur"
          >
            {!popover.commentMode ? (
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1 px-1">
                  {COLOR_ORDER.map((c) => (
                    <button
                      key={c}
                      type="button"
                      disabled={savingPopover}
                      aria-label={`Highlight ${ANNOTATION_COLOR_META[c].label}`}
                      title={`Highlight (${ANNOTATION_COLOR_META[c].label})`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void handleInstantHighlight(c)}
                      className={cn(
                        "h-4.5 w-4.5 cursor-pointer rounded-full border border-black/15 p-0 transition-transform hover:scale-115",
                        ANNOTATION_COLOR_META[c].dot,
                      )}
                    />
                  ))}
                </div>

                <span className="h-4 w-px bg-border" />

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    setPopover((prev) =>
                      prev ? { ...prev, commentMode: true } : null,
                    )
                  }
                  className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-[6px] border-0 bg-transparent px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-surface-hover"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5 text-primary-text" />
                  <span>Comment</span>
                </button>

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleCopyQuote()}
                  title="Copy selected text"
                  aria-label="Copy selected text"
                  className="inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-[6px] border-0 bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  {copiedSelection ? (
                    <Check className="h-3.5 w-3.5 text-primary-text" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            ) : (
              <div className="flex w-[290px] flex-col gap-2 p-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-medium text-secondary">
                    Comment · p.{popover.pageNumber}
                  </span>
                  <div className="flex items-center gap-1">
                    {COLOR_ORDER.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={ANNOTATION_COLOR_META[c].label}
                        onClick={() =>
                          setPopover((prev) =>
                            prev ? { ...prev, color: c } : null,
                          )
                        }
                        className={cn(
                          "h-3.5 w-3.5 cursor-pointer rounded-full border-0 p-0",
                          ANNOTATION_COLOR_META[c].dot,
                          popover.color === c
                            ? "ring-2 ring-foreground/70 ring-offset-1 ring-offset-surface-elevated"
                            : "opacity-60 hover:opacity-100",
                        )}
                      />
                    ))}
                    <button
                      type="button"
                      aria-label="Close comment box"
                      onClick={() => setPopover(null)}
                      className="ml-1 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <p className="m-0 line-clamp-2 rounded-md border border-border/70 bg-background/60 px-2 py-1 text-[11px] italic text-secondary">
                  “{popover.quote}”
                </p>

                <textarea
                  ref={commentInputRef}
                  value={popover.noteDraft}
                  onChange={(e) =>
                    setPopover((prev) =>
                      prev ? { ...prev, noteDraft: e.target.value } : null,
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSubmitInlineComment();
                    }
                  }}
                  rows={2}
                  maxLength={4000}
                  placeholder="Add your note or question… (Enter to save)"
                  className="w-full resize-none rounded-md border border-border-focus bg-background px-2 py-1.5 text-[12px] text-foreground outline-none placeholder:text-muted-foreground"
                />

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={savingPopover}
                    onClick={() => void handleInstantHighlight(popover.color)}
                    className="cursor-pointer border-0 bg-transparent px-1 text-[11px] text-secondary hover:text-foreground"
                  >
                    Highlight only
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPopover(null)}
                      className="h-6.5 cursor-pointer rounded-md border-0 bg-transparent px-2 text-[11.5px] font-medium text-secondary hover:bg-surface-hover hover:text-foreground"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingPopover || !popover.noteDraft.trim()}
                      onClick={() => void handleSubmitInlineComment()}
                      className="h-6.5 cursor-pointer rounded-md border-0 bg-primary px-2.5 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {savingPopover ? "Saving…" : "Comment"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
