import {
  useLayoutEffect,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";

interface UseAnchoredPopoverOptions {
  open: boolean;
  triggerRef: RefObject<HTMLElement | null>;
  popoverRef: RefObject<HTMLElement | null>;
  /** Preferred horizontal alignment relative to the trigger. Defaults to "end". */
  align?: "start" | "end";
  /** Gap between trigger and popover in px. Defaults to 8. */
  gap?: number;
  /** Minimum margin from viewport edges in px. Defaults to 12. */
  viewportPadding?: number;
  /** Match trigger width (or at least `minWidth` px) via measured triggerRect inside layout effect. */
  matchTriggerWidth?: "exact" | "min";
  /** Optional minimum width when `matchTriggerWidth` is set. */
  minWidth?: number;
}

/**
 * Computes viewport-clamped `position: fixed` coordinates for a dropdown popover
 * so it never clips outside the left, right, top, or bottom edges of the viewport.
 */
export function useAnchoredPopover({
  open,
  triggerRef,
  popoverRef,
  align = "end",
  gap = 8,
  viewportPadding = 12,
  matchTriggerWidth,
  minWidth,
}: UseAnchoredPopoverOptions): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({
    position: "fixed",
    visibility: "hidden",
  });

  useLayoutEffect(() => {
    if (!open) {
      setStyle({ position: "fixed", visibility: "hidden" });
      return;
    }

    const updatePosition = () => {
      const trigger = triggerRef.current;
      const popover = popoverRef.current;
      if (!trigger || !popover) return;

      const triggerRect = trigger.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const maxPopoverW = Math.max(160, viewportW - viewportPadding * 2);

      const targetW = matchTriggerWidth
        ? Math.min(
            Math.max(triggerRect.width, minWidth ?? 0),
            maxPopoverW,
          )
        : null;

      // Measure popover dimensions (constrained to viewport width)
      const measuredW = Math.min(
        targetW ?? popover.offsetWidth ?? 240,
        maxPopoverW,
      );
      const measuredH = popover.offsetHeight || 240;

      // Horizontal: start from preferred alignment, then clamp strictly inside viewport
      const preferredLeft =
        align === "end"
          ? triggerRect.right - measuredW
          : triggerRect.left;
      const maxLeft = Math.max(
        viewportPadding,
        viewportW - measuredW - viewportPadding,
      );
      const left = Math.min(Math.max(preferredLeft, viewportPadding), maxLeft);

      // Vertical: open below by default; flip above if bottom overflows and above has more room
      const spaceBelow = viewportH - triggerRect.bottom - gap - viewportPadding;
      const spaceAbove = triggerRect.top - gap - viewportPadding;
      const openAbove = spaceBelow < measuredH && spaceAbove > spaceBelow;

      let top: number;
      if (openAbove) {
        top = Math.max(viewportPadding, triggerRect.top - gap - measuredH);
      } else {
        top = Math.min(
          triggerRect.bottom + gap,
          Math.max(viewportPadding, viewportH - measuredH - viewportPadding),
        );
      }

      const nextStyle: CSSProperties = {
        position: "fixed",
        top: Math.round(top),
        left: Math.round(left),
        maxWidth: `calc(100vw - ${viewportPadding * 2}px)`,
        visibility: "visible",
      };
      if (targetW !== null) {
        if (matchTriggerWidth === "exact") {
          nextStyle.width = `${Math.round(targetW)}px`;
        } else {
          nextStyle.minWidth = `${Math.round(targetW)}px`;
        }
      }

      setStyle(nextStyle);
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [
    open,
    triggerRef,
    popoverRef,
    align,
    gap,
    viewportPadding,
    matchTriggerWidth,
    minWidth,
  ]);

  return style;
}
