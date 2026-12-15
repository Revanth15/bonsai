import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ExternalLink,
  Eye,
  Lightbulb,
  Sparkles,
} from "lucide-react";
import type {
  FlashcardItem,
  FlashcardRating,
} from "../../../../../../packages/contracts/src/index";
import { CodeBlock, RichMarkdown } from "@/components/quiz/rich-content";
import { cn } from "@/lib/utils";

export type StackRatingOption = "again" | "good" | "easy";

export interface ExitingCardSnapshot {
  uid: string;
  front: string;
  back: string;
  wasFlipped: boolean;
  direction: StackRatingOption;
  startX: number;
  startY?: number;
  startRotate: number;
}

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

function triggerSubtleHaptic(durationMs = 10): void {
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Ignore unsupported vibration environments.
  }
}

interface GestureThresholds {
  previewX: number;
  previewUp: number;
  commitX: number;
  commitUp: number;
  velocityCommit: number;
}

function getGestureThresholds(
  pointerType: string,
  cardWidth: number,
  cardHeight: number,
): GestureThresholds {
  const isTouchLike = pointerType === "touch" || cardWidth < 460;
  if (isTouchLike) {
    return {
      previewX: 26,
      previewUp: 24,
      commitX: Math.max(68, Math.min(90, cardWidth * 0.24)),
      commitUp: Math.max(64, Math.min(84, cardHeight * 0.24)),
      velocityCommit: 0.42,
    };
  }
  return {
    previewX: 36,
    previewUp: 34,
    commitX: 95,
    commitUp: 85,
    velocityCommit: 0.55,
  };
}

function resolveSwipeDirection(
  x: number,
  y: number,
  previewX: number,
  previewUp: number,
): StackRatingOption | null {
  const absX = Math.abs(x);
  const upY = Math.max(0, -y);

  if (upY > previewUp && upY > absX * 1.05) {
    return "good";
  }
  if (x > previewX) {
    return "easy";
  }
  if (x < -previewX) {
    return "again";
  }
  return null;
}

interface FlashcardStackProps {
  cardKey: string;
  card: FlashcardItem;
  upcomingCardKeys: string[];
  flipped: boolean;
  hasRevealed: boolean;
  hintShown: boolean;
  showSwipeHint?: boolean;
  intervals?: Record<FlashcardRating, string>;
  activeHighlight: StackRatingOption | null;
  exitingCard: ExitingCardSnapshot | null;
  coachUrl: string;
  onToggleFlip: () => void;
  onToggleHint: () => void;
  onSwipeRate: (
    rating: StackRatingOption,
    dragMeta: { x: number; y: number; rotate: number },
  ) => void;
  onDragPreviewChange: (rating: StackRatingOption | null) => void;
}

export function FlashcardStack({
  cardKey,
  card,
  upcomingCardKeys,
  flipped,
  hasRevealed,
  hintShown,
  showSwipeHint = false,
  intervals,
  activeHighlight,
  exitingCard,
  coachUrl,
  onToggleFlip,
  onToggleHint,
  onSwipeRate,
  onDragPreviewChange,
}: FlashcardStackProps) {
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [showFlipNudge, setShowFlipNudge] = useState(false);
  const [isFlipHintTucked, setIsFlipHintTucked] = useState(false);
  const [isFlipHintHovered, setIsFlipHintHovered] = useState(false);

  const pointerRef = useRef<{
    id: number;
    pointerType: string;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    velocityX: number;
    velocityY: number;
    cardWidth: number;
    cardHeight: number;
    dragging: boolean;
    crossedCommit: boolean;
  } | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const suppressClickUntilRef = useRef(0);
  const nudgeTimerRef = useRef<number | null>(null);

  // Reset drag state whenever the active card changes
  useEffect(() => {
    dragOffsetRef.current = { x: 0, y: 0 };
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setShowFlipNudge(false);
    pointerRef.current = null;
    onDragPreviewChange(null);
  }, [cardKey, onDragPreviewChange]);

  // Auto-tuck the front flip hint capsule after 3 seconds
  useEffect(() => {
    setIsFlipHintTucked(false);
    setIsFlipHintHovered(false);
    if (!showSwipeHint) return;
    const timer = window.setTimeout(() => {
      setIsFlipHintTucked(true);
    }, FLIP_HINT_HIDE_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [cardKey, showSwipeHint]);

  useEffect(() => {
    if (flipped) {
      setIsFlipHintHovered(false);
    }
  }, [flipped]);

  useEffect(() => {
    return () => {
      if (nudgeTimerRef.current !== null) {
        window.clearTimeout(nudgeTimerRef.current);
      }
    };
  }, []);

  const triggerFlipNudge = useCallback(() => {
    setShowFlipNudge(true);
    if (nudgeTimerRef.current !== null) {
      window.clearTimeout(nudgeTimerRef.current);
    }
    nudgeTimerRef.current = window.setTimeout(() => {
      setShowFlipNudge(false);
    }, 1500);
  }, []);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;

      const rect = e.currentTarget.getBoundingClientRect();
      const now = performance.now();
      pointerRef.current = {
        id: e.pointerId,
        pointerType: e.pointerType || "mouse",
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: now,
        velocityX: 0,
        velocityY: 0,
        cardWidth: rect.width || 360,
        cardHeight: rect.height || 320,
        dragging: false,
        crossedCommit: false,
      };
    },
    [],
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
        if (hasRevealed) {
          // Once revealed, support thumb swipes left (Again), up (Good), and right (Easy).
          // Still allow deliberate downward scrolling if dragging straight down.
          if (dy > 14 && dy > absDx * 1.4) {
            pointerRef.current = null;
            return;
          }
          if (Math.hypot(dx, dy) < 8) {
            return;
          }
        } else {
          // Before flip, keep vertical scrolling natural; only catch horizontal rubber-band tugs.
          if (absDy > 14 && absDy > absDx * 1.2) {
            pointerRef.current = null;
            return;
          }
          if (absDx < 8 || absDx <= absDy * 1.1) {
            return;
          }
        }
        state.dragging = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures on synthetic pointer events
        }
      }

      const now = performance.now();
      const dt = Math.max(1, now - state.lastTime);
      state.velocityX = (e.clientX - state.lastX) / dt;
      state.velocityY = (e.clientY - state.lastY) / dt;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.lastTime = now;

      // Full elastic 3-way swipe once revealed; damped horizontal tug before flip
      const nextX = hasRevealed
        ? dx * 0.88
        : Math.sign(dx) * Math.min(54, absDx * 0.28);
      const nextY = hasRevealed
        ? dy < 0
          ? dy * 0.84
          : Math.min(26, dy * 0.22)
        : 0;

      dragOffsetRef.current = { x: nextX, y: nextY };
      setDragOffset({ x: nextX, y: nextY });

      if (hasRevealed) {
        const thresholds = getGestureThresholds(
          state.pointerType,
          state.cardWidth,
          state.cardHeight,
        );
        const preview = resolveSwipeDirection(
          nextX,
          nextY,
          thresholds.previewX,
          thresholds.previewUp,
        );
        onDragPreviewChange(preview);

        const inCommitZone =
          (preview === "good" && -nextY >= thresholds.commitUp) ||
          (preview === "easy" && nextX >= thresholds.commitX) ||
          (preview === "again" && -nextX >= thresholds.commitX);

        if (inCommitZone && !state.crossedCommit) {
          state.crossedCommit = true;
          if (state.pointerType === "touch") {
            triggerSubtleHaptic(10);
          }
        } else if (!inCommitZone && state.crossedCommit) {
          state.crossedCommit = false;
        }
      } else if (absDx > 48) {
        triggerFlipNudge();
      }
    },
    [hasRevealed, onDragPreviewChange, triggerFlipNudge],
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
      const upY = Math.max(0, -finalY);
      const absX = Math.abs(finalX);
      const finalRotate = Math.max(-14, Math.min(14, (finalX / 220) * 14));
      const { velocityX, velocityY } = state;
      const thresholds = getGestureThresholds(
        state.pointerType,
        state.cardWidth,
        state.cardHeight,
      );

      setIsDragging(false);
      onDragPreviewChange(null);

      if (!cancelled && hasRevealed) {
        const commitGood =
          upY > absX * 1.05 &&
          (upY > thresholds.commitUp ||
            (upY > 32 && -velocityY > thresholds.velocityCommit));
        const commitEasy =
          finalX > thresholds.commitX ||
          (finalX > 34 && velocityX > thresholds.velocityCommit);
        const commitAgain =
          finalX < -thresholds.commitX ||
          (finalX < -34 && velocityX < -thresholds.velocityCommit);

        const committedRating: StackRatingOption | null = commitGood
          ? "good"
          : commitEasy
            ? "easy"
            : commitAgain
              ? "again"
              : null;

        if (committedRating) {
          if (state.pointerType === "touch") {
            triggerSubtleHaptic(14);
          }
          dragOffsetRef.current = { x: 0, y: 0 };
          setDragOffset({ x: 0, y: 0 });
          onSwipeRate(committedRating, {
            x: finalX,
            y: finalY,
            rotate: finalRotate,
          });
          return;
        }
      }

      dragOffsetRef.current = { x: 0, y: 0 };
      setDragOffset({ x: 0, y: 0 });
    },
    [hasRevealed, onDragPreviewChange, onSwipeRate],
  );

  const handleCardClick = useCallback(() => {
    if (performance.now() < suppressClickUntilRef.current) return;
    onToggleFlip();
  }, [onToggleFlip]);

  // Subtle directional lean & offset reflecting hovered/active option (Again = left, Good = up, Easy = right)
  const restingTilt =
    !isDragging && hasRevealed
      ? activeHighlight === "easy"
        ? 3.8
        : activeHighlight === "again"
          ? -3.8
          : 0
      : 0;
  const restingX =
    !isDragging && hasRevealed
      ? activeHighlight === "easy"
        ? 10
        : activeHighlight === "again"
          ? -10
          : 0
      : 0;
  const restingY =
    !isDragging && hasRevealed && activeHighlight === "good" ? -7 : 0;

  const { x: dragX, y: dragY } = dragOffset;
  const dragUp = Math.max(0, -dragY);
  const absDragX = Math.abs(dragX);
  const isUpDominant = dragUp > 24 && dragUp > absDragX * 1.05;

  const dragRotate = Math.max(
    -14,
    Math.min(14, (dragX / 220) * (isUpDominant ? 6 : 14)),
  );
  const totalX = isDragging ? dragX : restingX;
  const totalY = isDragging
    ? dragY + (dragY >= 0 ? Math.abs(dragX) * 0.035 : 0)
    : restingY;
  const totalRotate = isDragging ? dragRotate : restingTilt;

  // Live swipe badge opacity (0..1) while dragging a revealed card
  const swipeLeftProgress =
    hasRevealed && !isUpDominant
      ? Math.max(0, Math.min(1, (-dragX - 20) / 68))
      : 0;
  const swipeRightProgress =
    hasRevealed && !isUpDominant
      ? Math.max(0, Math.min(1, (dragX - 20) / 68))
      : 0;
  const swipeUpProgress =
    hasRevealed && isUpDominant
      ? Math.max(0, Math.min(1, (dragUp - 20) / 64))
      : 0;
  const dragLiftProgress = hasRevealed
    ? Math.max(0, Math.min(1, Math.hypot(dragX, dragUp) / 130))
    : 0;

  const liveBadge: {
    rating: StackRatingOption;
    label: string;
    progress: number;
    interval?: string;
    className: string;
  } | null =
    swipeUpProgress > 0.12
      ? {
          rating: "good",
          label: "Good",
          progress: swipeUpProgress,
          interval: intervals?.good,
          className:
            "border-primary-border bg-primary-soft/95 text-primary-text shadow-sm",
        }
      : swipeLeftProgress > 0.12
        ? {
            rating: "again",
            label: "Again",
            progress: swipeLeftProgress,
            interval: intervals?.again,
            className:
              "border-rose-500/60 bg-rose-500/18 text-rose-600 dark:text-rose-300 shadow-sm",
          }
        : swipeRightProgress > 0.12
          ? {
              rating: "easy",
              label: "Easy",
              progress: swipeRightProgress,
              interval: intervals?.easy,
              className:
                "border-sky-500/60 bg-sky-500/18 text-sky-700 dark:text-sky-300 shadow-sm",
            }
          : null;

  const visibleBackKeys = upcomingCardKeys.slice(0, MAX_BACK_CARDS);
  const isFlipHintCollapsed = isFlipHintTucked && !isFlipHintHovered;

  return (
    <div className="relative mx-auto w-full max-w-2xl pt-10 pb-2 select-none sm:pt-12">
      <div className="relative w-full">
        {/* Stacked Back Cards (up to 5 layers reflecting remaining queue) */}
        {visibleBackKeys.map((backKey, index) => {
          const layer = BACK_CARD_LAYERS[index];
          const liftedScaleX =
            layer.scaleX + dragLiftProgress * (index === 0 ? 0.03 : 0.018);
          const liftedY = layer.y + dragLiftProgress * (index === 0 ? 5 : 3);
          const liftedOpacity = Math.min(
            1,
            layer.opacity + dragLiftProgress * 0.08,
          );

          return (
            <div
              key={backKey}
              aria-hidden="true"
              data-testid={`flashcard-stack-layer-${index}`}
              style={{
                zIndex: layer.zIndex,
                borderRadius: `${layer.radius}px`,
                opacity: liftedOpacity,
                transform: `translate3d(0, ${liftedY}px, 0) scaleX(${liftedScaleX})`,
                transition: isDragging
                  ? "opacity 120ms ease"
                  : "transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease",
              }}
              className={cn(
                "pointer-events-none absolute inset-0 origin-top border shadow-[0_-2px_12px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_16px_rgba(0,0,0,0.34)]",
                index === 0
                  ? "border-border-strong/75 bg-surface-elevated"
                  : index === 1
                    ? "border-border/80 bg-surface-elevated/90"
                    : "border-border/60 bg-surface-sub",
              )}
            />
          );
        })}

        {/* Active Interactive Flashcard */}
        <div
          key={cardKey}
          className="flashcard-stack-enter relative z-10 w-full"
        >
          <div
            data-testid="flashcard-drag-shell"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishPointerDrag(e, false)}
            onPointerCancel={(e) => finishPointerDrag(e, true)}
            style={{
              transform: `translate3d(${totalX}px, ${totalY}px, 0) rotate(${totalRotate}deg)`,
              transition: isDragging
                ? "none"
                : "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
            className={cn(
              "relative w-full will-change-transform",
              hasRevealed ? "touch-none" : "touch-pan-y",
              hasRevealed
                ? isDragging
                  ? "cursor-grabbing"
                  : "cursor-grab"
                : "cursor-pointer",
            )}
          >
            {liveBadge ? (
              <div
                aria-hidden="true"
                data-testid="flashcard-swipe-badge"
                data-rating={liveBadge.rating}
                style={{
                  opacity: Math.min(1, liveBadge.progress * 1.15),
                  transform: `translate3d(-50%, 0, 0) scale(${0.92 + liveBadge.progress * 0.1})`,
                }}
                className={cn(
                  "pointer-events-none absolute top-4 left-1/2 z-30 inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-[12px] font-semibold backdrop-blur-md",
                  liveBadge.className,
                )}
              >
                {liveBadge.rating === "again" ? (
                  <ArrowLeft className="h-3.5 w-3.5" />
                ) : liveBadge.rating === "good" ? (
                  <ArrowUp className="h-3.5 w-3.5" />
                ) : (
                  <ArrowRight className="h-3.5 w-3.5" />
                )}
                <span>{liveBadge.label}</span>
                {liveBadge.interval ? (
                  <span className="opacity-80 tabular-nums">
                    · {liveBadge.interval}
                  </span>
                ) : null}
              </div>
            ) : null}

            {showFlipNudge && !hasRevealed ? (
              <div
                aria-live="polite"
                className="pointer-events-none absolute top-5 left-1/2 z-30 -translate-x-1/2 rounded-full border border-border-strong bg-surface-elevated/95 px-3 py-1 text-[11.5px] font-medium text-foreground shadow-sm backdrop-blur-xs"
              >
                Flip card first to swipe &amp; rate
              </div>
            ) : null}

            <div className="flashcard-scene w-full">
              <div
                role="button"
                tabIndex={0}
                aria-pressed={flipped}
                aria-label={
                  flipped
                    ? "Flashcard back showing answer. Click to flip back to question."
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
                className="flashcard-inner w-full rounded-3xl outline-none select-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {/* Front Face (Question) */}
                <div
                  aria-hidden={flipped}
                  className={cn(
                    "flashcard-face relative flex min-h-[280px] flex-col justify-center overflow-hidden rounded-3xl border bg-surface p-5 shadow-[0_12px_34px_rgba(0,0,0,0.08)] transition-colors sm:min-h-[340px] sm:p-7 dark:shadow-[0_16px_40px_rgba(0,0,0,0.45)]",
                    swipeUpProgress > 0.22
                      ? "border-primary"
                      : swipeLeftProgress > 0.22
                        ? "border-rose-500/70"
                        : swipeRightProgress > 0.22
                          ? "border-sky-500/70"
                          : "border-border-strong/80 hover:border-primary-border/70",
                    flipped && "pointer-events-none",
                  )}
                >
                  {card.hint ? (
                    <div className="pointer-events-none absolute top-4 right-4 z-10 flex items-center justify-end sm:top-6 sm:right-6">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleHint();
                        }}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/70 bg-surface-elevated/70 px-2.5 py-1 text-[11px] font-medium text-secondary backdrop-blur-sm transition-colors hover:border-border-hover hover:text-foreground sm:py-0.5",
                          !flipped
                            ? "pointer-events-auto"
                            : "pointer-events-none",
                        )}
                      >
                        <Lightbulb className="h-3 w-3" aria-hidden="true" />
                        <span className="sm:hidden">
                          {hintShown ? "Hide hint" : "Hint"}
                        </span>
                        <span className="hidden sm:inline">
                          {hintShown ? "Hide hint" : "Hint (H)"}
                        </span>
                      </button>
                    </div>
                  ) : null}

                  <div className="bonsai-text-scale flex flex-1 flex-col items-center justify-center gap-3 text-center">
                    <div className="flashcard-rich-body w-full py-4 text-[17.5px] leading-relaxed font-medium text-foreground select-text sm:text-[20px]">
                      <RichMarkdown text={card.front} />
                    </div>

                    {card.code ? (
                      <div
                        data-no-drag="true"
                        onClick={(e) => e.stopPropagation()}
                        className="w-full rounded-lg text-left select-text"
                      >
                        <CodeBlock
                          content={card.code.content}
                          language={card.code.language}
                          filename={card.code.filename}
                        />
                      </div>
                    ) : null}

                    {hintShown && card.hint ? (
                      <div
                        data-no-drag="true"
                        onClick={(e) => e.stopPropagation()}
                        className="mt-1 w-full rounded-lg border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-left text-[13px] text-foreground select-text"
                      >
                        <span className="mr-1.5 font-semibold text-amber-700 dark:text-amber-400">
                          Hint:
                        </span>
                        <RichMarkdown text={card.hint} inline />
                      </div>
                    ) : null}
                  </div>

                  {showSwipeHint ? (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center">
                      <div
                        onMouseEnter={() => setIsFlipHintHovered(true)}
                        onMouseLeave={() => setIsFlipHintHovered(false)}
                        className={cn(
                          "flex justify-center pb-4 sm:pb-6",
                          !flipped && !isFlipHintCollapsed
                            ? "pointer-events-auto"
                            : "pointer-events-none",
                        )}
                      >
                        <span
                          data-tucked={isFlipHintCollapsed}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-surface-elevated/60 px-3.5 py-1.5 text-[12px] font-medium text-secondary backdrop-blur-md transition-[translate,transform,opacity] duration-400 ease-in-out will-change-transform",
                            !flipped
                              ? "pointer-events-auto"
                              : "pointer-events-none",
                            isFlipHintCollapsed
                              ? "translate-y-[calc(50%+1rem)] opacity-80 sm:translate-y-[calc(50%+1.5rem)]"
                              : "translate-y-0 opacity-100",
                          )}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="sm:hidden">Tap card to flip</span>
                          <span className="hidden items-center gap-1.5 sm:inline-flex">
                            Click card or press{" "}
                            <kbd className="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 font-mono text-[10.5px] text-foreground">
                              Space
                            </kbd>{" "}
                            to flip
                          </span>
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Back Face (Answer) */}
                <div
                  aria-hidden={!flipped}
                  className={cn(
                    "flashcard-face flashcard-back relative flex min-h-[280px] flex-col justify-center overflow-hidden rounded-3xl border bg-surface p-5 shadow-[0_12px_34px_rgba(0,0,0,0.09)] transition-colors sm:min-h-[340px] sm:p-7 dark:shadow-[0_16px_40px_rgba(0,0,0,0.48)]",
                    swipeUpProgress > 0.22
                      ? "border-primary"
                      : swipeLeftProgress > 0.22
                        ? "border-rose-500/75"
                        : swipeRightProgress > 0.22
                          ? "border-sky-500/75"
                          : "border-primary-border/80",
                    !flipped && "pointer-events-none",
                  )}
                >
                  <div className="bonsai-text-scale flex flex-1 flex-col items-center justify-center gap-3 text-center">
                    <div className="flashcard-rich-body w-full py-4 text-[16px] leading-relaxed text-foreground select-text sm:text-[18px]">
                      <RichMarkdown text={card.back} />
                    </div>
                  </div>

                  <div className="pointer-events-none absolute inset-x-4 bottom-4 z-10 flex flex-wrap items-center justify-between gap-2 sm:inset-x-7 sm:bottom-6">
                    {showSwipeHint && !isDragging ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border border-primary-border/40 bg-primary-soft/60 px-2.5 py-1 text-[11px] font-medium text-primary-text backdrop-blur-sm sm:gap-1.5 sm:px-3 sm:text-[11.5px]",
                          flipped
                            ? "pointer-events-auto"
                            : "pointer-events-none",
                        )}
                      >
                        <ArrowLeft
                          className="h-3 w-3 opacity-70"
                          aria-hidden="true"
                        />
                        Again ·{" "}
                        <ArrowUp
                          className="h-3 w-3 opacity-70"
                          aria-hidden="true"
                        />{" "}
                        Good · Easy
                        <ArrowRight
                          className="h-3 w-3 opacity-70"
                          aria-hidden="true"
                        />
                      </span>
                    ) : (
                      <span aria-hidden="true" />
                    )}
                    <a
                      href={coachUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className={cn(
                        "ml-auto inline-flex items-center gap-1 rounded-full border border-border/70 bg-surface-elevated/70 px-2.5 py-1 text-[11px] font-medium text-secondary no-underline backdrop-blur-sm transition-colors hover:border-primary-border hover:text-foreground",
                        flipped ? "pointer-events-auto" : "pointer-events-none",
                      )}
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Explain with AI
                      <ExternalLink
                        className="h-2.5 w-2.5 opacity-70"
                        aria-hidden="true"
                      />
                    </a>
                  </div>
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
                "--exit-start-y": `${exitingCard.startY ?? 0}px`,
                "--exit-start-rot": `${exitingCard.startRotate}deg`,
              } as CSSProperties
            }
            className={cn(
              "pointer-events-none absolute inset-0 z-20 rounded-3xl border bg-surface p-5 shadow-lg sm:p-7",
              exitingCard.direction === "again"
                ? "flashcard-exit-again border-rose-500/60"
                : exitingCard.direction === "easy"
                  ? "flashcard-exit-easy border-sky-500/60"
                  : "flashcard-exit-good border-primary-border",
            )}
          >
            <div className="flex h-full flex-col justify-between">
              <div className="flex items-center justify-end">
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase",
                    exitingCard.direction === "again"
                      ? "border-rose-500/50 bg-rose-500/15 text-rose-600 dark:text-rose-300"
                      : exitingCard.direction === "easy"
                        ? "border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                        : "border-primary-border bg-primary-soft text-primary-text",
                  )}
                >
                  {exitingCard.direction === "again"
                    ? "Again"
                    : exitingCard.direction === "easy"
                      ? "Easy"
                      : "Good"}
                </span>
              </div>
              <div className="line-clamp-4 py-4 text-center text-[17px] leading-relaxed text-foreground opacity-85">
                <RichMarkdown
                  text={
                    exitingCard.wasFlipped
                      ? exitingCard.back
                      : exitingCard.front
                  }
                />
              </div>
              <div className="h-6" />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const RATING_OPTIONS: ReadonlyArray<{
  rating: StackRatingOption;
  keyHint: string;
  swipeGlyph: string;
  label: string;
  baseClass: string;
  activeClass: string;
}> = [
  {
    rating: "again",
    keyHint: "1",
    swipeGlyph: "←",
    label: "Again",
    baseClass:
      "border-rose-500/30 bg-rose-500/8 text-rose-600 hover:bg-rose-500/16 dark:text-rose-400",
    activeClass:
      "ring-2 ring-rose-500/55 bg-rose-500/18 border-rose-500/60 scale-[1.02] shadow-sm",
  },
  {
    rating: "good",
    keyHint: "2",
    swipeGlyph: "↑",
    label: "Good",
    baseClass:
      "border-primary-border bg-primary-soft text-primary-text hover:bg-primary/20",
    activeClass:
      "ring-2 ring-primary/55 bg-primary/22 border-primary/60 scale-[1.02] shadow-sm",
  },
  {
    rating: "easy",
    keyHint: "3",
    swipeGlyph: "→",
    label: "Easy",
    baseClass:
      "border-sky-500/30 bg-sky-500/8 text-sky-700 hover:bg-sky-500/16 dark:text-sky-400",
    activeClass:
      "ring-2 ring-sky-500/55 bg-sky-500/18 border-sky-500/60 scale-[1.02] shadow-sm",
  },
];

interface FlashcardRatingBarProps {
  intervals: Record<FlashcardRating, string>;
  activeHighlight: StackRatingOption | null;
  disabled?: boolean;
  onSelect: (rating: StackRatingOption) => void;
  onHoverChange: (rating: StackRatingOption | null) => void;
}

export function FlashcardRatingBar({
  intervals,
  activeHighlight,
  disabled,
  onSelect,
  onHoverChange,
}: FlashcardRatingBarProps) {
  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="Rate flashcard recall"
        className="grid grid-cols-3 gap-2 sm:gap-2.5"
      >
        {RATING_OPTIONS.map((item) => {
          const isHighlighted = activeHighlight === item.rating;
          return (
            <button
              key={item.rating}
              type="button"
              title={`Next review in ${intervals[item.rating]}`}
              disabled={disabled}
              onClick={() => onSelect(item.rating)}
              onMouseEnter={() => onHoverChange(item.rating)}
              onMouseLeave={() => onHoverChange(null)}
              onFocus={() => onHoverChange(item.rating)}
              onBlur={() => onHoverChange(null)}
              className={cn(
                "flex min-h-[54px] cursor-pointer flex-col items-center justify-center rounded-xl border px-2.5 transition-all duration-150 active:scale-[0.97] disabled:opacity-60 sm:h-12 sm:min-h-0 sm:px-3",
                item.baseClass,
                isHighlighted && item.activeClass,
              )}
            >
              <span className="flex items-center gap-1 text-[13.5px] leading-tight font-semibold sm:gap-1.5">
                <span
                  aria-hidden="true"
                  className="text-[11px] opacity-70 sm:hidden"
                >
                  {item.swipeGlyph}
                </span>
                <span>{item.label}</span>
                <kbd className="hidden rounded border border-current/25 bg-background/60 px-1 py-0.2 font-mono text-[10px] opacity-80 sm:inline">
                  {item.keyHint}
                </kbd>
              </span>
              <span className="text-[10.5px] leading-tight font-medium opacity-75 tabular-nums">
                {intervals[item.rating]}
              </span>
            </button>
          );
        })}
      </div>
      <p className="m-0 text-center text-[11px] text-muted-foreground">
        <span className="sm:hidden">Swipe ← Again · ↑ Good · → Easy</span>
        <span className="hidden sm:inline">
          Swipe ← Again · ↑ Good · → Easy · or press 1, 2, 3
        </span>
      </p>
    </div>
  );
}
