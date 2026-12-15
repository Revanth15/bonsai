"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  RotateCcw,
} from "lucide-react";
import { sanitizeAnkiHtml, type ParsedAnkiCard } from "@/lib/anki-parser";

const MAX_BACK_CARDS = 5;

const BACK_CARD_LAYERS = [
  { scaleX: 0.95, y: -10, radius: 23, opacity: 0.95, zIndex: 5 },
  { scaleX: 0.9, y: -20, radius: 22, opacity: 0.78, zIndex: 4 },
  { scaleX: 0.85, y: -30, radius: 21, opacity: 0.6, zIndex: 3 },
  { scaleX: 0.8, y: -40, radius: 20, opacity: 0.42, zIndex: 2 },
  { scaleX: 0.75, y: -50, radius: 19, opacity: 0.26, zIndex: 1 },
] as const;

const FLIP_HINT_HIDE_DELAY_MS = 3000;

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, pre, code, [data-no-drag="true"]';

interface ExitingCardSnapshot {
  uid: string;
  html: string;
  direction: "left" | "right";
  startX: number;
  startY: number;
  startRotate: number;
}

interface AnkiFlashcardStackProps {
  cards: ReadonlyArray<ParsedAnkiCard>;
  index: number;
  flipped: boolean;
  mediaUrlMap: Readonly<Record<string, string>>;
  onToggleFlip: () => void;
  onNavigate: (nextIndex: number) => void;
}

export function AnkiFlashcardStack({
  cards,
  index,
  flipped,
  mediaUrlMap,
  onToggleFlip,
  onNavigate,
}: AnkiFlashcardStackProps) {
  const card = cards[index] ?? null;
  const total = cards.length;
  const cardKey = card ? `${card.id}-${index}` : "empty";

  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [isFlipHintTucked, setIsFlipHintTucked] = useState(false);
  const [isFlipHintHovered, setIsFlipHintHovered] = useState(false);
  const [exitingCard, setExitingCard] = useState<ExitingCardSnapshot | null>(
    null,
  );

  const pointerRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    cardWidth: number;
    dragging: boolean;
  } | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const suppressClickUntilRef = useRef(0);
  const exitTimerRef = useRef<number | null>(null);

  const frontHtml = useMemo(
    () =>
      card
        ? sanitizeAnkiHtml(card.frontHtml || card.frontText, mediaUrlMap)
        : "",
    [card, mediaUrlMap],
  );

  const backHtml = useMemo(
    () =>
      card
        ? sanitizeAnkiHtml(card.backHtml || card.backText, mediaUrlMap)
        : "",
    [card, mediaUrlMap],
  );

  useEffect(() => {
    dragOffsetRef.current = { x: 0, y: 0 };
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    pointerRef.current = null;
  }, [cardKey]);

  // Auto-tuck the front flip hint capsule after 3 seconds on the first card
  const showFlipHint = index === 0;
  useEffect(() => {
    setIsFlipHintTucked(false);
    setIsFlipHintHovered(false);
    if (!showFlipHint) return;
    const timer = window.setTimeout(() => {
      setIsFlipHintTucked(true);
    }, FLIP_HINT_HIDE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [cardKey, showFlipHint]);

  useEffect(() => {
    if (flipped) {
      setIsFlipHintHovered(false);
    }
  }, [flipped]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  const triggerStep = useCallback(
    (
      direction: "next" | "prev",
      dragMeta?: { x: number; y: number; rotate: number },
    ) => {
      if (!card || total <= 1) return;

      const exitDir: "left" | "right" = direction === "next" ? "left" : "right";
      setExitingCard({
        uid: `${card.id}-${index}-${Date.now()}`,
        html: flipped ? backHtml : frontHtml,
        direction: exitDir,
        startX: dragMeta?.x ?? 0,
        startY: dragMeta?.y ?? 0,
        startRotate: dragMeta?.rotate ?? 0,
      });

      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      exitTimerRef.current = window.setTimeout(() => {
        setExitingCard(null);
      }, 330);

      const nextIndex =
        direction === "next"
          ? (index + 1) % total
          : index === 0
            ? total - 1
            : index - 1;
      onNavigate(nextIndex);
    },
    [card, total, index, flipped, backHtml, frontHtml, onNavigate],
  );

  // Keyboard navigation
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        onToggleFlip();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        triggerStep("next");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        triggerStep("prev");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, onToggleFlip, triggerStep]);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || total <= 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;

      const rect = e.currentTarget.getBoundingClientRect();
      pointerRef.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastTime: performance.now(),
        velocityX: 0,
        cardWidth: rect.width || 360,
        dragging: false,
      };
    },
    [total],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const state = pointerRef.current;
      if (!state || state.id !== e.pointerId) return;

      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (!state.dragging) {
        if (absDy > 14 && absDy > absDx * 1.2) {
          pointerRef.current = null;
          return;
        }
        if (absDx < 8 || absDx <= absDy * 1.1) {
          return;
        }
        state.dragging = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures on synthetic events
        }
      }

      const now = performance.now();
      const dt = Math.max(1, now - state.lastTime);
      state.velocityX = (e.clientX - state.lastX) / dt;
      state.lastX = e.clientX;
      state.lastTime = now;

      const nextX = dx * 0.88;
      const nextY = Math.min(20, Math.abs(nextX) * 0.04);
      dragOffsetRef.current = { x: nextX, y: nextY };
      setDragOffset({ x: nextX, y: nextY });
    },
    [],
  );

  const finishPointerDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const state = pointerRef.current;
      if (!state || state.id !== e.pointerId) return;
      pointerRef.current = null;

      if (!state.dragging) return;

      suppressClickUntilRef.current = performance.now() + 260;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore release failures
        }
      }

      const { x: finalX, y: finalY } = dragOffsetRef.current;
      const finalRotate = Math.max(-12, Math.min(12, (finalX / 220) * 12));
      const commitThreshold = Math.max(72, Math.min(96, state.cardWidth * 0.24));

      setIsDragging(false);
      dragOffsetRef.current = { x: 0, y: 0 };
      setDragOffset({ x: 0, y: 0 });

      if (!cancelled) {
        if (finalX < -commitThreshold || (finalX < -36 && state.velocityX < -0.45)) {
          triggerStep("next", { x: finalX, y: finalY, rotate: finalRotate });
          return;
        }
        if (finalX > commitThreshold || (finalX > 36 && state.velocityX > 0.45)) {
          triggerStep("prev", { x: finalX, y: finalY, rotate: finalRotate });
          return;
        }
      }
    },
    [triggerStep],
  );

  const handleCardClick = useCallback(() => {
    if (performance.now() < suppressClickUntilRef.current) return;
    onToggleFlip();
  }, [onToggleFlip]);

  if (!card) return null;

  const progressPct = total > 0 ? Math.round(((index + 1) / total) * 100) : 100;
  const remainingCount = Math.max(0, total - index - 1);
  const visibleBackLayers = Math.min(MAX_BACK_CARDS, remainingCount);
  const isLastCard = index === total - 1;

  const dragX = dragOffset.x;
  const dragY = dragOffset.y;
  const dragRotate = Math.max(-12, Math.min(12, (dragX / 220) * 12));
  const dragLiftProgress = Math.max(0, Math.min(1, Math.abs(dragX) / 130));
  const swipeNextProgress = Math.max(0, Math.min(1, (-dragX - 24) / 68));
  const swipePrevProgress = Math.max(0, Math.min(1, (dragX - 24) / 68));
  const isFlipHintCollapsed = isFlipHintTucked && !isFlipHintHovered;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 py-2">
      {/* Progress Header (matching app.mybonsai DeckPlayer) */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3 text-[12px] text-secondary tabular-nums">
          <span className="font-medium text-foreground">
            Card {index + 1} of {total.toLocaleString()}
          </span>
          <span
            title={card.deckName}
            className="max-w-[260px] truncate rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] text-secondary"
          >
            {card.deckName}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sub">
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Stacked 3D Flashcard Stage (matching app.mybonsai FlashcardStack) */}
      <div className="relative mx-auto w-full pt-8 pb-2 select-none sm:pt-11">
        <div className="relative w-full">
          {/* Stacked Back Cards (up to 5 layers reflecting remaining cards) */}
          {BACK_CARD_LAYERS.slice(0, visibleBackLayers).map((layer, layerIdx) => {
            const liftedScaleX =
              layer.scaleX + dragLiftProgress * (layerIdx === 0 ? 0.03 : 0.018);
            const liftedY = layer.y + dragLiftProgress * (layerIdx === 0 ? 5 : 3);
            const liftedOpacity = Math.min(
              1,
              layer.opacity + dragLiftProgress * 0.08,
            );

            return (
              <div
                key={`stack-layer-${layerIdx}`}
                aria-hidden="true"
                style={{
                  zIndex: layer.zIndex,
                  borderRadius: `${layer.radius}px`,
                  opacity: liftedOpacity,
                  transform: `translate3d(0, ${liftedY}px, 0) scaleX(${liftedScaleX})`,
                  transition: isDragging
                    ? "opacity 120ms ease"
                    : "transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease",
                }}
                className={`pointer-events-none absolute inset-0 origin-top border shadow-[0_-2px_12px_rgba(16,32,24,0.05)] dark:shadow-[0_-4px_16px_rgba(0,0,0,0.34)] ${
                  layerIdx === 0
                    ? "border-border-strong/75 bg-surface"
                    : layerIdx === 1
                      ? "border-border/80 bg-surface/90"
                      : "border-border/60 bg-surface-sub"
                }`}
              />
            );
          })}

          {/* Active Card */}
          <div
            key={cardKey}
            className="flashcard-stack-enter relative z-10 w-full"
          >
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={(e) => finishPointerDrag(e, false)}
              onPointerCancel={(e) => finishPointerDrag(e, true)}
              style={{
                transform: `translate3d(${dragX}px, ${dragY}px, 0) rotate(${dragRotate}deg)`,
                transition: isDragging
                  ? "none"
                  : "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
              className={`relative w-full will-change-transform touch-pan-y ${
                total > 1
                  ? isDragging
                    ? "cursor-grabbing"
                    : "cursor-pointer"
                  : "cursor-pointer"
              }`}
            >
              {/* Live Swipe Indicator Pill */}
              {swipeNextProgress > 0.12 || swipePrevProgress > 0.12 ? (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: Math.min(
                      1,
                      Math.max(swipeNextProgress, swipePrevProgress) * 1.15,
                    ),
                    transform: `translate3d(-50%, 0, 0) scale(${0.92 + Math.max(swipeNextProgress, swipePrevProgress) * 0.08})`,
                  }}
                  className="pointer-events-none absolute top-4 left-1/2 z-30 inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-soft/95 px-3.5 py-1 text-[12px] font-semibold text-accent-text shadow-sm backdrop-blur-md"
                >
                  {swipeNextProgress > swipePrevProgress ? (
                    <>
                      <span>Next</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Previous</span>
                    </>
                  )}
                </div>
              ) : null}

              <div className="flashcard-scene w-full">
                <div
                  role="button"
                  tabIndex={0}
                  aria-pressed={flipped}
                  aria-label={
                    flipped
                      ? "Flashcard back showing answer. Click to flip back to front."
                      : "Flashcard front showing question. Click to flip to answer."
                  }
                  data-flipped={flipped}
                  onClick={handleCardClick}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      onToggleFlip();
                    }
                  }}
                  className="flashcard-inner w-full rounded-3xl outline-none select-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  {/* Front Face */}
                  <div
                    aria-hidden={flipped}
                    className={`flashcard-face relative flex min-h-[280px] flex-col justify-center overflow-hidden rounded-3xl border bg-surface p-6 shadow-[0_12px_34px_rgba(16,32,24,0.08)] transition-colors sm:min-h-[340px] sm:p-8 dark:shadow-[0_16px_40px_rgba(0,0,0,0.45)] ${
                      swipeNextProgress > 0.2 || swipePrevProgress > 0.2
                        ? "border-accent-border"
                        : "border-border-strong/80 hover:border-accent-border/80"
                    } ${flipped ? "pointer-events-none" : ""}`}
                  >
                    <div className="flex flex-1 flex-col items-center justify-center text-center">
                      <div
                        className="anki-card-content anki-card-content-centered w-full py-4 text-[17.5px] leading-relaxed font-medium text-foreground select-text sm:text-[20px]"
                        dangerouslySetInnerHTML={{ __html: frontHtml }}
                      />
                    </div>

                    {showFlipHint ? (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center">
                        <div
                          onMouseEnter={() => setIsFlipHintHovered(true)}
                          onMouseLeave={() => setIsFlipHintHovered(false)}
                          className={`flex justify-center pb-4 sm:pb-6 ${
                            !flipped && !isFlipHintCollapsed
                              ? "pointer-events-auto"
                              : "pointer-events-none"
                          }`}
                        >
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-surface-sub/80 px-3.5 py-1.5 text-[12px] font-medium text-secondary backdrop-blur-md transition-[translate,transform,opacity] duration-400 ease-in-out will-change-transform ${
                              !flipped
                                ? "pointer-events-auto"
                                : "pointer-events-none"
                            } ${
                              isFlipHintCollapsed
                                ? "translate-y-[calc(50%+1rem)] opacity-80 sm:translate-y-[calc(50%+1.5rem)]"
                                : "translate-y-0 opacity-100"
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="sm:hidden">Tap card to flip</span>
                            <span className="hidden items-center gap-1.5 sm:inline-flex">
                              Click card or press{" "}
                              <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-foreground">
                                Space
                              </kbd>{" "}
                              to flip
                            </span>
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Back Face */}
                  <div
                    aria-hidden={!flipped}
                    className={`flashcard-face flashcard-back relative flex min-h-[280px] flex-col justify-center overflow-hidden rounded-3xl border border-accent-border bg-surface p-6 shadow-[0_12px_34px_rgba(16,32,24,0.09)] transition-colors sm:min-h-[340px] sm:p-8 dark:shadow-[0_16px_40px_rgba(0,0,0,0.48)] ${
                      !flipped ? "pointer-events-none" : ""
                    }`}
                  >
                    <div className="flex flex-1 flex-col items-center justify-center text-center">
                      <div
                        className="anki-card-content anki-card-content-centered w-full py-4 text-[16px] leading-relaxed text-foreground select-text sm:text-[18px]"
                        dangerouslySetInnerHTML={{ __html: backHtml }}
                      />
                    </div>

                    {card.tags.length > 0 ? (
                      <div className="pointer-events-none absolute inset-x-6 bottom-4 flex flex-wrap items-center justify-center gap-1.5 sm:inset-x-8 sm:bottom-5">
                        {card.tags.slice(0, 4).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-border bg-background/80 px-2.5 py-0.5 text-[11px] text-muted"
                          >
                            #{tag}
                          </span>
                        ))}
                        {card.tags.length > 4 ? (
                          <span className="text-[11px] text-muted">
                            +{card.tags.length - 4}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Exiting Card Fly-Off Overlay */}
          {exitingCard ? (
            <div
              key={exitingCard.uid}
              aria-hidden="true"
              style={
                {
                  "--exit-start-x": `${exitingCard.startX}px`,
                  "--exit-start-y": `${exitingCard.startY}px`,
                  "--exit-start-rot": `${exitingCard.startRotate}deg`,
                } as CSSProperties
              }
              className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-center rounded-3xl border border-accent-border bg-surface p-6 shadow-lg sm:p-8 ${
                exitingCard.direction === "left"
                  ? "flashcard-exit-left"
                  : "flashcard-exit-right"
              }`}
            >
              <div
                className="anki-card-content anki-card-content-centered line-clamp-4 py-4 text-center text-[17px] leading-relaxed text-foreground opacity-85"
                dangerouslySetInnerHTML={{ __html: exitingCard.html }}
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Bottom Action Bar (matching app.mybonsai proportions) */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={total <= 1}
            onClick={() => triggerStep("prev")}
            aria-label="Previous card"
            className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-4 text-[13.5px] font-medium text-foreground transition-colors hover:bg-surface-sub disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          {!flipped ? (
            <>
              <button
                type="button"
                onClick={onToggleFlip}
                className="inline-flex h-12 flex-1 cursor-pointer items-center justify-center rounded-xl bg-accent px-5 text-[14px] font-semibold text-white transition-colors hover:bg-accent-hover active:scale-[0.99]"
              >
                Reveal answer
              </button>
              <button
                type="button"
                disabled={total <= 1}
                onClick={() => triggerStep("next")}
                aria-label="Next card"
                className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-4 text-[13.5px] font-medium text-foreground transition-colors hover:bg-surface-sub disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleFlip}
                className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border-strong bg-surface px-4 text-[13.5px] font-medium text-foreground transition-colors hover:bg-surface-sub"
              >
                Show front
              </button>
              <button
                type="button"
                disabled={total <= 1}
                onClick={() => triggerStep("next")}
                className="inline-flex h-12 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-accent px-5 text-[14px] font-semibold text-white transition-colors hover:bg-accent-hover active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLastCard && total > 1 ? (
                  <>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Start over</span>
                  </>
                ) : (
                  <>
                    <span>Next card</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </>
          )}
        </div>

        <p className="m-0 text-center text-[11.5px] text-muted">
          <span className="sm:hidden">Tap card to flip · Swipe to browse</span>
          <span className="hidden sm:inline">
            Space to flip · ← → to navigate
          </span>
        </p>
      </div>
    </div>
  );
}
