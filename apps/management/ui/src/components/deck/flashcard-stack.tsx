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

const SWIPE_PREVIEW_THRESHOLD = 36;
const SWIPE_COMMIT_THRESHOLD = 95;
const SWIPE_VELOCITY_THRESHOLD = 0.55; // px/ms
const FLIP_HINT_HIDE_DELAY_MS = 3000;

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, pre, code, [data-no-drag="true"]';

interface FlashcardStackProps {
  cardKey: string;
  card: FlashcardItem;
  upcomingCardKeys: string[];
  flipped: boolean;
  hasRevealed: boolean;
  hintShown: boolean;
  showSwipeHint?: boolean;
  activeHighlight: StackRatingOption | null;
  exitingCard: ExitingCardSnapshot | null;
  coachUrl: string;
  onToggleFlip: () => void;
  onToggleHint: () => void;
  onSwipeRate: (
    rating: "again" | "easy",
    dragMeta: { x: number; rotate: number },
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
  activeHighlight,
  exitingCard,
  coachUrl,
  onToggleFlip,
  onToggleHint,
  onSwipeRate,
  onDragPreviewChange,
}: FlashcardStackProps) {
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showFlipNudge, setShowFlipNudge] = useState(false);
  const [isFlipHintTucked, setIsFlipHintTucked] = useState(false);
  const [isFlipHintHovered, setIsFlipHintHovered] = useState(false);

  const pointerRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    dragging: boolean;
  } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const nudgeTimerRef = useRef<number | null>(null);

  // Reset drag state whenever the active card changes
  useEffect(() => {
    setDragX(0);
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

      const now = performance.now();
      pointerRef.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastTime: now,
        velocityX: 0,
        dragging: false,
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

      if (!state.dragging) {
        // Cancel drag tracking if the user is clearly scrolling vertically
        if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.2) {
          pointerRef.current = null;
          return;
        }
        if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy) * 1.1) {
          return;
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
      state.lastX = e.clientX;
      state.lastTime = now;

      // Full elastic swipe once revealed; damped rubber-band tug before flip
      const nextX = hasRevealed
        ? dx * 0.88
        : Math.sign(dx) * Math.min(54, Math.abs(dx) * 0.28);
      setDragX(nextX);

      if (hasRevealed) {
        if (nextX > SWIPE_PREVIEW_THRESHOLD) {
          onDragPreviewChange("easy");
        } else if (nextX < -SWIPE_PREVIEW_THRESHOLD) {
          onDragPreviewChange("again");
        } else {
          onDragPreviewChange(null);
        }
      } else if (Math.abs(dx) > 48) {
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

      const finalX = dragX;
      const finalRotate = Math.max(-14, Math.min(14, (finalX / 220) * 14));
      const velocityX = state.velocityX;

      setIsDragging(false);
      onDragPreviewChange(null);

      if (!cancelled && hasRevealed) {
        if (
          finalX > SWIPE_COMMIT_THRESHOLD ||
          (finalX > 36 && velocityX > SWIPE_VELOCITY_THRESHOLD)
        ) {
          setDragX(0);
          onSwipeRate("easy", { x: finalX, rotate: finalRotate });
          return;
        }
        if (
          finalX < -SWIPE_COMMIT_THRESHOLD ||
          (finalX < -36 && velocityX < -SWIPE_VELOCITY_THRESHOLD)
        ) {
          setDragX(0);
          onSwipeRate("again", { x: finalX, rotate: finalRotate });
          return;
        }
      }

      setDragX(0);
    },
    [dragX, hasRevealed, onDragPreviewChange, onSwipeRate],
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

  const dragRotate = Math.max(-14, Math.min(14, (dragX / 220) * 14));
  const totalX = isDragging ? dragX : restingX;
  const totalY = isDragging ? Math.abs(dragX) * 0.04 : restingY;
  const totalRotate = isDragging ? dragRotate : restingTilt;

  // Live swipe badge opacity (0..1) while dragging a revealed card
  const swipeLeftProgress = hasRevealed
    ? Math.max(0, Math.min(1, (-dragX - 24) / 76))
    : 0;
  const swipeRightProgress = hasRevealed
    ? Math.max(0, Math.min(1, (dragX - 24) / 76))
    : 0;
  const dragLiftProgress = hasRevealed
    ? Math.max(0, Math.min(1, Math.abs(dragX) / 140))
    : 0;

  const visibleBackKeys = upcomingCardKeys.slice(0, MAX_BACK_CARDS);
  const isFlipHintCollapsed = isFlipHintTucked && !isFlipHintHovered;

  return (
    <div className="relative mx-auto w-full max-w-2xl pt-12 pb-2 select-none">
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
              "relative w-full touch-pan-y will-change-transform",
              hasRevealed
                ? isDragging
                  ? "cursor-grabbing"
                  : "cursor-grab"
                : "cursor-pointer",
            )}
          >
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
                    "flashcard-face relative flex min-h-[300px] flex-col justify-center overflow-hidden rounded-3xl border bg-surface p-6 shadow-[0_12px_34px_rgba(0,0,0,0.08)] transition-colors sm:min-h-[340px] sm:p-7 dark:shadow-[0_16px_40px_rgba(0,0,0,0.45)]",
                    swipeLeftProgress > 0.25
                      ? "border-rose-500/60"
                      : swipeRightProgress > 0.25
                        ? "border-sky-500/60"
                        : "border-border-strong/80 hover:border-primary-border/70",
                    flipped && "pointer-events-none",
                  )}
                >
                  {card.hint ? (
                    <div className="pointer-events-none absolute top-5 right-5 z-10 flex items-center justify-end sm:top-6 sm:right-6">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleHint();
                        }}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/70 bg-surface-elevated/70 px-2.5 py-0.5 text-[11px] font-medium text-secondary backdrop-blur-sm transition-colors hover:border-border-hover hover:text-foreground",
                          !flipped
                            ? "pointer-events-auto"
                            : "pointer-events-none",
                        )}
                      >
                        <Lightbulb className="h-3 w-3" aria-hidden="true" />
                        {hintShown ? "Hide hint" : "Hint (H)"}
                      </button>
                    </div>
                  ) : null}

                  <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                    <div className="w-full py-4 text-[18px] leading-relaxed font-medium text-foreground select-text sm:text-[20px]">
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
                          "flex justify-center pb-5 sm:pb-6",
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
                              ? "translate-y-[calc(50%+1.25rem)] opacity-80 sm:translate-y-[calc(50%+1.5rem)]"
                              : "translate-y-0 opacity-100",
                          )}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Click card or press{" "}
                          <kbd className="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 font-mono text-[10.5px] text-foreground">
                            Space
                          </kbd>{" "}
                          to flip
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Back Face (Answer) */}
                <div
                  aria-hidden={!flipped}
                  className={cn(
                    "flashcard-face flashcard-back relative flex min-h-[300px] flex-col justify-center overflow-hidden rounded-3xl border bg-surface p-6 shadow-[0_12px_34px_rgba(0,0,0,0.09)] transition-colors sm:min-h-[340px] sm:p-7 dark:shadow-[0_16px_40px_rgba(0,0,0,0.48)]",
                    swipeLeftProgress > 0.25
                      ? "border-rose-500/70"
                      : swipeRightProgress > 0.25
                        ? "border-sky-500/70"
                        : "border-primary-border/80",
                    !flipped && "pointer-events-none",
                  )}
                >
                  <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                    <div className="w-full py-4 text-[16.5px] leading-relaxed text-foreground select-text sm:text-[18px]">
                      <RichMarkdown text={card.back} />
                    </div>
                  </div>

                  <div className="pointer-events-none absolute inset-x-6 bottom-5 z-10 flex flex-wrap items-center justify-between gap-2 sm:inset-x-7 sm:bottom-6">
                    {showSwipeHint && !isDragging ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border border-primary-border/40 bg-primary-soft/60 px-3 py-1 text-[11.5px] font-medium text-primary-text backdrop-blur-sm",
                          flipped
                            ? "pointer-events-auto"
                            : "pointer-events-none",
                        )}
                      >
                        <ArrowLeft
                          className="h-3 w-3 opacity-70"
                          aria-hidden="true"
                        />
                        Swipe left for Again · right for Easy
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
                "--exit-start-rot": `${exitingCard.startRotate}deg`,
              } as CSSProperties
            }
            className={cn(
              "pointer-events-none absolute inset-0 z-20 rounded-3xl border bg-surface p-6 shadow-lg sm:p-7",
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
  label: string;
  baseClass: string;
  activeClass: string;
}> = [
  {
    rating: "again",
    keyHint: "1",
    label: "Again",
    baseClass:
      "border-rose-500/30 bg-rose-500/8 text-rose-600 hover:bg-rose-500/16 dark:text-rose-400",
    activeClass:
      "ring-2 ring-rose-500/55 bg-rose-500/18 border-rose-500/60 scale-[1.02] shadow-sm",
  },
  {
    rating: "good",
    keyHint: "2",
    label: "Good",
    baseClass:
      "border-primary-border bg-primary-soft text-primary-text hover:bg-primary/20",
    activeClass:
      "ring-2 ring-primary/55 bg-primary/22 border-primary/60 scale-[1.02] shadow-sm",
  },
  {
    rating: "easy",
    keyHint: "3",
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
        className="grid grid-cols-3 gap-2.5"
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
                "flex h-12 cursor-pointer flex-col items-center justify-center rounded-xl border px-3 transition-all duration-150 active:scale-[0.98] disabled:opacity-60",
                item.baseClass,
                isHighlighted && item.activeClass,
              )}
            >
              <span className="flex items-center gap-1.5 text-[13.5px] leading-tight font-semibold">
                <span>{item.label}</span>
                <kbd className="rounded border border-current/25 bg-background/60 px-1 py-0.2 font-mono text-[10px] opacity-80">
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
      <p className="m-0 hidden text-center text-[11px] text-muted-foreground sm:block">
        Swipe left for Again · right for Easy · or press 1, 2, 3
      </p>
    </div>
  );
}
