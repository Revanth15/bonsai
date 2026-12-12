import {
  createContext,
  useContext,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { Hash, Plus, X } from "lucide-react";
import {
  MAX_TAG_LENGTH,
  MAX_TAGS_PER_DOCUMENT,
} from "../../../../../packages/contracts/src/index";
import { buildAppUrl } from "@/lib/router";
import { cn } from "@/lib/utils";

export function normalizeHashtag(raw: string): string {
  return raw.trim().replace(/^#+/, "").trim();
}

export function formatHashtag(raw: string): string {
  const normalized = normalizeHashtag(raw);
  return normalized ? `#${normalized}` : "";
}

export function dedupeHashtags(tags: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const cleaned = normalizeHashtag(raw);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

export interface HashtagNavigationContextValue {
  onNavigateToTag: (tag: string) => void;
  onOpenTagRepository: (options?: { tags?: string[]; query?: string }) => void;
}

const HashtagNavigationContext =
  createContext<HashtagNavigationContextValue | null>(null);

export function HashtagNavigationProvider({
  onNavigateToTag,
  onOpenTagRepository,
  children,
}: HashtagNavigationContextValue & { children: ReactNode }) {
  const value = useMemo(
    () => ({ onNavigateToTag, onOpenTagRepository }),
    [onNavigateToTag, onOpenTagRepository],
  );
  return (
    <HashtagNavigationContext.Provider value={value}>
      {children}
    </HashtagNavigationContext.Provider>
  );
}

export function useHashtagNavigation(): HashtagNavigationContextValue | null {
  return useContext(HashtagNavigationContext);
}

export type HashtagSize = "xs" | "sm" | "md";

export interface HashtagChipProps {
  tag: string;
  count?: number;
  active?: boolean;
  size?: HashtagSize;
  interactive?: boolean;
  onClick?: (tag: string, event: ReactMouseEvent<HTMLElement>) => void;
  onRemove?: (tag: string) => void;
  title?: string;
  className?: string;
  "data-testid"?: string;
}

const SIZE_CLASSES: Record<HashtagSize, string> = {
  xs: "px-1.5 py-[2px] text-[10.5px] leading-[1.35] gap-1",
  sm: "px-2 py-0.5 text-[11.5px] leading-[1.35] gap-1",
  md: "px-2.5 py-1 text-[12px] leading-[1.35] gap-1.5",
};

const COUNT_CLASSES: Record<HashtagSize, string> = {
  xs: "text-[9.5px] px-1 py-0",
  sm: "text-[10px] px-1.5 py-[1px]",
  md: "text-[10.5px] px-1.5 py-[1px]",
};

export function HashtagChip({
  tag,
  count,
  active = false,
  size = "sm",
  interactive = true,
  onClick,
  onRemove,
  title,
  className,
  "data-testid": testId,
}: HashtagChipProps) {
  const nav = useHashtagNavigation();
  const normalized = normalizeHashtag(tag);
  if (!normalized) return null;

  const href = buildAppUrl({ kind: "tags", tags: [normalized] });
  const label = `#${normalized}`;
  const resolvedTitle =
    title ??
    (onRemove
      ? label
      : onClick
        ? `Filter by ${label}`
        : `View all files tagged ${label}`);

  const baseClass = cn(
    "inline-flex max-w-full shrink-0 items-center rounded-full border font-medium transition-colors select-none",
    SIZE_CLASSES[size],
    active
      ? "border-primary-border bg-primary-soft text-primary-text"
      : "border-border bg-surface text-secondary",
    interactive &&
      !onRemove &&
      (active
        ? "hover:bg-primary-soft/80"
        : "hover:border-primary-border hover:bg-primary-soft hover:text-primary-text"),
    className,
  );

  const content = (
    <>
      <span className="inline-flex min-w-0 items-center truncate">
        <span
          aria-hidden="true"
          className={cn(
            "mr-[1px] font-semibold",
            active ? "text-primary-text" : "text-primary-text/75",
          )}
        >
          #
        </span>
        <span className="truncate">{normalized}</span>
      </span>
      {typeof count === "number" ? (
        <span
          className={cn(
            "inline-flex shrink-0 items-center rounded-full font-mono font-medium tabular-nums",
            COUNT_CLASSES[size],
            active
              ? "bg-primary/20 text-primary-text"
              : "bg-surface-elevated text-muted-foreground",
          )}
        >
          {count}
        </span>
      ) : null}
    </>
  );

  if (onRemove) {
    return (
      <span
        data-testid={testId ?? `hashtag-chip-${normalized}`}
        className={cn(baseClass, "pr-1")}
        title={resolvedTitle}
      >
        {interactive && (onClick || nav) ? (
          <a
            href={href}
            onClick={(event) => {
              event.stopPropagation();
              if (onClick) {
                event.preventDefault();
                onClick(normalized, event);
                return;
              }
              if (
                nav &&
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
              ) {
                event.preventDefault();
                nav.onNavigateToTag(normalized);
              }
            }}
            className="inline-flex min-w-0 items-center text-inherit no-underline hover:underline"
          >
            {content}
          </a>
        ) : (
          content
        )}
        <button
          type="button"
          aria-label={`Remove ${label}`}
          title={`Remove ${label}`}
          onClick={(event) => {
            event.stopPropagation();
            onRemove(normalized);
          }}
          className="ml-0.5 inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <X className="h-2.5 w-2.5" aria-hidden="true" />
        </button>
      </span>
    );
  }

  if (!interactive) {
    return (
      <span
        data-testid={testId ?? `hashtag-chip-${normalized}`}
        className={baseClass}
        title={resolvedTitle}
      >
        {content}
      </span>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId ?? `hashtag-chip-${normalized}`}
        aria-pressed={active}
        title={resolvedTitle}
        onClick={(event) => {
          event.stopPropagation();
          onClick(normalized, event);
        }}
        className={cn(baseClass, "cursor-pointer")}
      >
        {content}
      </button>
    );
  }

  return (
    <a
      href={href}
      data-testid={testId ?? `hashtag-chip-${normalized}`}
      title={resolvedTitle}
      onClick={(event) => {
        event.stopPropagation();
        if (
          nav &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey
        ) {
          event.preventDefault();
          nav.onNavigateToTag(normalized);
        }
      }}
      className={cn(baseClass, "cursor-pointer no-underline")}
    >
      {content}
    </a>
  );
}

export const Hashtag = HashtagChip;

export interface HashtagListProps {
  tags: ReadonlyArray<string>;
  activeTags?: ReadonlyArray<string>;
  size?: HashtagSize;
  maxVisible?: number;
  interactive?: boolean;
  onTagClick?: (tag: string, event: ReactMouseEvent<HTMLElement>) => void;
  onRemoveTag?: (tag: string) => void;
  className?: string;
}

export function HashtagList({
  tags,
  activeTags,
  size = "sm",
  maxVisible,
  interactive = true,
  onTagClick,
  onRemoveTag,
  className,
}: HashtagListProps) {
  const [expanded, setExpanded] = useState(false);

  const cleanTags = useMemo(() => dedupeHashtags(tags), [tags]);
  const activeSet = useMemo(
    () =>
      new Set(
        (activeTags ?? [])
          .map((t) => normalizeHashtag(t).toLowerCase())
          .filter(Boolean),
      ),
    [activeTags],
  );

  if (cleanTags.length === 0) return null;

  const shouldTruncate =
    !expanded && typeof maxVisible === "number" && cleanTags.length > maxVisible;
  const visibleTags = shouldTruncate
    ? cleanTags.slice(0, maxVisible)
    : cleanTags;
  const hiddenCount = cleanTags.length - visibleTags.length;

  return (
    <div
      className={cn("flex flex-wrap items-center gap-1.5", className)}
      onClick={(event) => {
        if (interactive) {
          event.stopPropagation();
        }
      }}
    >
      {visibleTags.map((tag) => (
        <HashtagChip
          key={tag.toLowerCase()}
          tag={tag}
          size={size}
          interactive={interactive}
          active={activeSet.has(tag.toLowerCase())}
          onClick={onTagClick}
          onRemove={onRemoveTag}
        />
      ))}
      {hiddenCount > 0 ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setExpanded(true);
          }}
          title={`Show ${hiddenCount} more ${hiddenCount === 1 ? "hashtag" : "hashtags"}`}
          className={cn(
            "inline-flex cursor-pointer items-center rounded-full border border-border bg-surface-elevated font-medium text-muted-foreground transition-colors hover:border-border-hover hover:text-foreground",
            SIZE_CLASSES[size],
          )}
        >
          +{hiddenCount}
        </button>
      ) : null}
    </div>
  );
}

export interface HashtagEditorProps {
  tags: ReadonlyArray<string>;
  onChange: (nextTags: string[]) => void;
  suggestions?: ReadonlyArray<string>;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  compact?: boolean;
}

export function HashtagEditor({
  tags,
  onChange,
  suggestions = [],
  placeholder = "Add hashtag (e.g. CS2030S, NUS, Java)…",
  disabled = false,
  id,
  className,
  compact = false,
}: HashtagEditorProps) {
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);

  const normalizedTags = useMemo(() => dedupeHashtags(tags), [tags]);
  const existingKeys = useMemo(
    () => new Set(normalizedTags.map((t) => t.toLowerCase())),
    [normalizedTags],
  );

  const addTag = (raw: string) => {
    const cleaned = normalizeHashtag(raw).slice(0, MAX_TAG_LENGTH);
    if (!cleaned) return false;
    if (normalizedTags.length >= MAX_TAGS_PER_DOCUMENT) return false;
    if (existingKeys.has(cleaned.toLowerCase())) {
      setDraft("");
      return false;
    }
    onChange([...normalizedTags, cleaned]);
    setDraft("");
    return true;
  };

  const commitDraftTokens = (raw: string) => {
    const parts = raw
      .split(/[,\n]+/)
      .map((part) => normalizeHashtag(part).slice(0, MAX_TAG_LENGTH))
      .filter(Boolean);
    if (parts.length === 0) {
      setDraft("");
      return;
    }
    const next = [...normalizedTags];
    const seen = new Set(existingKeys);
    for (const part of parts) {
      if (next.length >= MAX_TAGS_PER_DOCUMENT) break;
      const key = part.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        next.push(part);
      }
    }
    if (next.length !== normalizedTags.length) {
      onChange(next);
    }
    setDraft("");
  };

  const removeTag = (tagToRemove: string) => {
    const key = normalizeHashtag(tagToRemove).toLowerCase();
    onChange(normalizedTags.filter((t) => t.toLowerCase() !== key));
  };

  const filteredSuggestions = useMemo(() => {
    const needle = normalizeHashtag(draft).toLowerCase();
    const cleanSuggestions = dedupeHashtags(suggestions).filter(
      (s) => !existingKeys.has(s.toLowerCase()),
    );
    if (!needle) return cleanSuggestions.slice(0, 8);
    return cleanSuggestions
      .filter((s) => s.toLowerCase().includes(needle))
      .slice(0, 8);
  }, [suggestions, existingKeys, draft]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      if (draft.trim()) {
        event.preventDefault();
        commitDraftTokens(draft);
      } else if (event.key === ",") {
        event.preventDefault();
      }
      return;
    }
    if (
      event.key === "Backspace" &&
      !draft &&
      normalizedTags.length > 0 &&
      !disabled
    ) {
      event.preventDefault();
      onChange(normalizedTags.slice(0, -1));
    }
  };

  const atLimit = normalizedTags.length >= MAX_TAGS_PER_DOCUMENT;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 rounded-lg border bg-background transition-colors",
          compact ? "min-h-[34px] px-2 py-1" : "min-h-[40px] px-2.5 py-1.5",
          focused ? "border-border-focus" : "border-border-strong",
          disabled && "opacity-60",
        )}
      >
        {normalizedTags.map((tag) => (
          <HashtagChip
            key={tag.toLowerCase()}
            tag={tag}
            size={compact ? "xs" : "sm"}
            interactive={false}
            onRemove={disabled ? undefined : removeTag}
          />
        ))}
        {!atLimit ? (
          <div className="flex min-w-[120px] flex-1 items-center gap-1">
            <Hash
              className="h-3 w-3 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id={id}
              type="text"
              value={draft}
              disabled={disabled}
              maxLength={MAX_TAG_LENGTH + 2}
              placeholder={
                normalizedTags.length === 0 ? placeholder : "Add another…"
              }
              aria-label="Add hashtag"
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false);
                if (draft.trim()) {
                  commitDraftTokens(draft);
                }
              }}
              onChange={(event) => {
                const value = event.target.value;
                if (value.includes(",")) {
                  commitDraftTokens(value);
                } else {
                  setDraft(value);
                }
              }}
              onKeyDown={handleKeyDown}
              className="w-full min-w-0 border-0 bg-transparent text-[12px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            {draft.trim() ? (
              <button
                type="button"
                aria-label="Add hashtag"
                onMouseDown={(event) => {
                  event.preventDefault();
                  commitDraftTokens(draft);
                }}
                className="inline-flex h-5 shrink-0 cursor-pointer items-center gap-0.5 rounded border border-border bg-surface px-1.5 text-[10.5px] font-medium text-foreground hover:bg-surface-hover"
              >
                <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {filteredSuggestions.length > 0 && !atLimit ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] font-medium text-muted-foreground">
            Existing:
          </span>
          {filteredSuggestions.map((tag) => (
            <button
              key={tag.toLowerCase()}
              type="button"
              disabled={disabled}
              onMouseDown={(event) => {
                event.preventDefault();
                addTag(tag);
              }}
              className="inline-flex cursor-pointer items-center gap-0.5 rounded-full border border-dashed border-border-strong bg-surface px-2 py-0.5 text-[11px] font-medium text-secondary transition-colors hover:border-primary-border hover:bg-primary-soft hover:text-primary-text disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-2.5 w-2.5" aria-hidden="true" />
              <span>#{tag}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
