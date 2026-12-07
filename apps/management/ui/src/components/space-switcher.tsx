import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus } from "kubai-icons-react/line";
import type { FolderRecord } from "../../../../../packages/contracts/src/index";
import { SpaceIcon } from "@/components/space-icon";
import { cn } from "@/lib/utils";

export interface SpaceItem {
  id: string | null;
  name: string;
  icon: string | null;
}

interface SpaceSwitcherProps {
  spaces: FolderRecord[];
  activeSpaceId: string | null;
  activeIds?: boolean;
  isDraggingDocument?: boolean;
  onSelectSpace: (spaceId: string | null) => void;
  onPrefetchSpace?: (spaceId: string | null) => void;
  onCreateSpace: () => void;
  onDropDocumentOnSpace?: (
    documentId: string,
    targetSpaceId: string | null,
  ) => void;
}

interface TooltipState {
  label: string;
  x: number;
  y: number;
  highlight?: boolean;
}

export function SpaceSwitcher({
  spaces,
  activeSpaceId,
  activeIds = false,
  isDraggingDocument = false,
  onSelectSpace,
  onPrefetchSpace,
  onCreateSpace,
  onDropDocumentOnSpace,
}: SpaceSwitcherProps) {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const tooltipTargetRef = useRef<HTMLElement | null>(null);
  const itemsRef = useRef<Array<HTMLButtonElement | null>>([]);

  const allItems: SpaceItem[] = [
    { id: null, name: "All Documents", icon: null },
    ...spaces.map((f) => ({ id: f.id, name: f.name, icon: f.icon ?? null })),
  ];

  const showTooltipFor = useCallback(
    (el: HTMLElement, label: string, highlight = false) => {
      tooltipTargetRef.current = el;
      const rect = el.getBoundingClientRect();
      setTooltip({
        label,
        x: rect.left + rect.width / 2,
        y: rect.top - 8,
        highlight,
      });
    },
    [],
  );

  const hideTooltip = useCallback(() => {
    tooltipTargetRef.current = null;
    setTooltip(null);
  }, []);

  useLayoutEffect(() => {
    if (!tooltip || !tooltipTargetRef.current) return;
    const reposition = () => {
      const el = tooltipTargetRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setTooltip((prev) =>
        prev
          ? {
              ...prev,
              x: rect.left + rect.width / 2,
              y: rect.top - 8,
            }
          : null,
      );
    };
    window.addEventListener("resize", reposition);
    return () => window.removeEventListener("resize", reposition);
  }, [tooltip !== null]);

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const nextIndex = (index + 1) % allItems.length;
      onSelectSpace(allItems[nextIndex].id);
      itemsRef.current[nextIndex]?.focus();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const prevIndex = (index - 1 + allItems.length) % allItems.length;
      onSelectSpace(allItems[prevIndex].id);
      itemsRef.current[prevIndex]?.focus();
    }
  };

  return (
    <div
      id={activeIds ? "space-switcher" : undefined}
      data-testid={activeIds ? "space-switcher" : undefined}
      className="flex items-center justify-center gap-1 border-b border-border/60 px-2 pt-1 pb-2"
    >
      <div
        role="tablist"
        aria-label="Spaces"
        className="flex min-w-0 items-center justify-center gap-0.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {allItems.map((item, index) => {
          const itemKey = item.id ?? "__all__";
          const activeKey = activeSpaceId ?? "__all__";
          const highlightedKey =
            dragOverKey ?? hoveredKey ?? focusedKey ?? activeKey;
          const isActive = item.id === activeSpaceId;
          const isDragOver = dragOverKey === itemKey;
          const isHighlighted = highlightedKey === itemKey;
          const showIcon = Boolean(item.icon) && !isDragOver && isHighlighted;
          const dropHint =
            item.id === null ? "Remove from space" : `Move to ${item.name}`;

          return (
            <button
              key={itemKey}
              ref={(el) => {
                itemsRef.current[index] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={item.name}
              data-testid={
                activeIds
                  ? item.id === null
                    ? "space-dot-all"
                    : `space-dot-${item.id}`
                  : undefined
              }
              onClick={() => onSelectSpace(item.id)}
              onPointerDown={() => {
                if (!isActive) onPrefetchSpace?.(item.id);
              }}
              onKeyDown={(event) => handleKeyDown(event, index)}
              onMouseEnter={(event) => {
                setHoveredKey(itemKey);
                showTooltipFor(event.currentTarget, item.name);
                if (!isActive) onPrefetchSpace?.(item.id);
              }}
              onMouseLeave={() => {
                setHoveredKey((prev) => (prev === itemKey ? null : prev));
                hideTooltip();
              }}
              onFocus={(event) => {
                setFocusedKey(itemKey);
                showTooltipFor(event.currentTarget, item.name);
              }}
              onBlur={() => {
                setFocusedKey((prev) => (prev === itemKey ? null : prev));
                hideTooltip();
              }}
              onDragOver={(event) => {
                if (!onDropDocumentOnSpace) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (dragOverKey !== itemKey) {
                  setDragOverKey(itemKey);
                  showTooltipFor(event.currentTarget, dropHint, true);
                }
              }}
              onDragLeave={() => {
                if (dragOverKey === itemKey) {
                  setDragOverKey(null);
                  hideTooltip();
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragOverKey(null);
                hideTooltip();
                const docId =
                  event.dataTransfer.getData("application/x-bonsai-doc-id") ||
                  event.dataTransfer.getData("text/plain");
                if (docId && onDropDocumentOnSpace) {
                  onDropDocumentOnSpace(docId, item.id);
                }
              }}
              className={cn(
                "group relative flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                isDraggingDocument && "w-6",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none block h-[9px] w-[9px] rounded-full transition-[transform,opacity,background-color,box-shadow] duration-150 ease-out will-change-transform",
                  isDragOver
                    ? "scale-[1.33] bg-primary opacity-100 ring-2 ring-primary/35 ring-offset-1 ring-offset-surface"
                    : showIcon
                      ? "scale-[0.45] bg-muted-foreground/45 opacity-0"
                      : isHighlighted
                        ? "scale-100 bg-foreground opacity-100 shadow-[0_0_0_1px_color-mix(in_srgb,var(--foreground)_15%,transparent)]"
                        : "scale-[0.61] bg-muted-foreground/45 opacity-100",
                )}
              />
              {item.icon ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-0 flex items-center justify-center text-foreground transition-[transform,opacity] duration-150 ease-out will-change-transform",
                    showIcon ? "scale-100 opacity-100" : "scale-50 opacity-0",
                  )}
                >
                  <SpaceIcon
                    icon={item.icon}
                    className="h-3.5 w-3.5"
                    emojiClassName="text-[14px] leading-none"
                  />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <button
        id={activeIds ? "create-space-btn" : undefined}
        data-testid={activeIds ? "create-space-btn" : undefined}
        type="button"
        aria-label="New Space"
        onClick={onCreateSpace}
        onMouseEnter={(event) =>
          showTooltipFor(event.currentTarget, "New Space")
        }
        onMouseLeave={hideTooltip}
        onFocus={(event) => showTooltipFor(event.currentTarget, "New Space")}
        onBlur={hideTooltip}
        className="ml-0.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover/80 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        <Plus className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
      </button>

      {tooltip
        ? createPortal(
            <div
              role="tooltip"
              style={{
                left: Math.max(12, Math.min(tooltip.x, window.innerWidth - 12)),
                top: tooltip.y,
                transform: "translate(-50%, -100%)",
              }}
              className={cn(
                "pointer-events-none fixed z-[100] max-w-[200px] truncate rounded-md border px-2 py-1 text-[11px] font-medium shadow-md",
                tooltip.highlight
                  ? "border-primary-border bg-primary text-white"
                  : "border-border-strong bg-surface-elevated text-foreground",
              )}
            >
              {tooltip.label}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
