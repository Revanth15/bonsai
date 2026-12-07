import type { DragEvent as ReactDragEvent } from "react";
import { cn } from "@/lib/utils";

export interface DragPreviewOptions {
  title: string;
  badgeLabel?: string;
  badgeClassName?: string;
  iconText?: string | null;
}

/**
 * Sets an isolated, self-contained HTML5 drag preview chip via
 * `dataTransfer.setDragImage`.
 *
 * Avoids Chromium/WebKit's native drag-snapshot bug where dragging a card
 * inside a CSS Grid with `overflow: hidden`, `border-radius`, `backdrop-filter`,
 * or scaled `<iframe>` previews captures adjacent sibling cards (typically the
 * card to the left).
 */
export function setDragPreview(
  event: ReactDragEvent<HTMLElement> | DragEvent,
  options: DragPreviewOptions,
): void {
  if (typeof document === "undefined") return;
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer || typeof dataTransfer.setDragImage !== "function") return;

  const ghost = document.createElement("div");
  ghost.setAttribute("data-drag-preview-ghost", "true");
  ghost.style.position = "fixed";
  ghost.style.top = "-1000px";
  ghost.style.left = "-1000px";
  ghost.style.zIndex = "99999";
  ghost.style.pointerEvents = "none";
  ghost.style.display = "inline-flex";
  ghost.style.alignItems = "center";
  ghost.style.gap = "8px";
  ghost.style.maxWidth = "260px";
  ghost.style.padding = "8px 12px";
  ghost.style.borderRadius = "10px";
  ghost.style.border = "1px solid var(--border-strong, #383838)";
  ghost.style.background = "var(--surface-elevated, #1d1d1d)";
  ghost.style.color = "var(--text, #ededed)";
  ghost.style.fontFamily =
    'Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ghost.style.fontSize = "12.5px";
  ghost.style.fontWeight = "500";
  ghost.style.lineHeight = "1.25";
  ghost.style.boxShadow = "0 10px 28px rgba(0, 0, 0, 0.28)";

  if (options.badgeLabel) {
    const badge = document.createElement("span");
    badge.textContent = options.badgeLabel;
    badge.className = cn(
      "shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold",
      options.badgeClassName,
    );
    ghost.appendChild(badge);
  } else if (options.iconText) {
    const icon = document.createElement("span");
    icon.textContent = options.iconText;
    icon.style.flexShrink = "0";
    icon.style.fontSize = "14px";
    icon.style.lineHeight = "1";
    ghost.appendChild(icon);
  }

  const label = document.createElement("span");
  label.textContent = options.title;
  label.style.minWidth = "0";
  label.style.overflow = "hidden";
  label.style.textOverflow = "ellipsis";
  label.style.whiteSpace = "nowrap";
  ghost.appendChild(label);

  document.body.appendChild(ghost);
  dataTransfer.setDragImage(ghost, 20, 20);

  const cleanup = () => {
    if (ghost.parentNode) {
      ghost.parentNode.removeChild(ghost);
    }
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(cleanup);
  } else {
    setTimeout(cleanup, 0);
  }
}
