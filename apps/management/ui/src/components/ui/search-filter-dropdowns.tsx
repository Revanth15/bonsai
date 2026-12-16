import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { FileCode, FileText, Layers, Quiz } from "kubai-icons-react";
import { Folder, LayoutGrid } from "kubai-icons-react/line";
import type {
  DocumentKind,
  FolderRecord,
} from "../../../../../../packages/contracts/src/index";
import { SpaceIcon } from "@/components/space-icon";
import { useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { useDismissable } from "@/hooks/use-dismissable";
import { cn } from "@/lib/utils";

export const FILE_TYPE_FILTER_OPTIONS = [
  {
    id: "file" as const,
    label: "Files",
    Icon: FileText,
    iconClass: "text-sky-500",
  },
  {
    id: "quiz" as const,
    label: "Quizzes",
    Icon: Quiz,
    iconClass: "text-primary-text",
  },
  {
    id: "deck" as const,
    label: "Decks",
    Icon: Layers,
    iconClass: "text-amber-500",
  },
  {
    id: "html" as const,
    label: "HTML",
    Icon: FileCode,
    iconClass: "text-violet-500",
  },
] as const;

export interface SpaceFilterDropdownProps {
  spaces: ReadonlyArray<FolderRecord>;
  value?: string;
  onChange: (spaceId: string | undefined) => void;
  className?: string;
  triggerClassName?: string;
  "data-testid"?: string;
}

export function SpaceFilterDropdown({
  spaces,
  value,
  onChange,
  className,
  triggerClassName,
  "data-testid": dataTestId = "hashtag-repo-space-filter",
}: SpaceFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const popoverStyle = useAnchoredPopover({
    open,
    triggerRef,
    popoverRef,
    align: "start",
  });

  useDismissable({
    open,
    refs: [triggerRef, popoverRef],
    onClose: () => setOpen(false),
    restoreFocus: () => triggerRef.current?.focus(),
  });

  const showSearch = spaces.length > 6;

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    if (!showSearch) return;
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, showSearch]);

  const selectedSpace = useMemo(
    () => (value ? spaces.find((s) => s.id === value) : undefined),
    [spaces, value],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredSpaces = useMemo(() => {
    if (!normalizedQuery) return spaces;
    return spaces.filter((space) =>
      space.name.toLowerCase().includes(normalizedQuery),
    );
  }, [spaces, normalizedQuery]);

  return (
    <div className={cn("relative", className)} data-testid={dataTestId}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter by Space"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex h-9 cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-3 text-[12.5px] font-medium transition-colors select-none",
          selectedSpace
            ? "border-primary-border bg-primary-soft/60 text-primary-text hover:bg-primary-soft"
            : "border-border bg-surface text-foreground hover:border-border-hover hover:bg-surface-hover",
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {selectedSpace ? (
            <>
              <SpaceIcon
                icon={selectedSpace.icon}
                className="h-3.5 w-3.5 shrink-0"
                emojiClassName="text-[13px] leading-none"
                showFallbackFolder
              />
              <span className="truncate md:max-w-[140px]">
                {selectedSpace.name}
              </span>
            </>
          ) : (
            <>
              <Folder
                className="h-3.5 w-3.5 shrink-0 opacity-80"
                aria-hidden="true"
              />
              <span className="truncate">Spaces</span>
            </>
          )}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-150",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Filter by space"
          style={popoverStyle}
          className="z-50 w-[240px] rounded-2xl border border-border-strong bg-surface-elevated p-2 text-foreground shadow-[var(--menu-shadow)]"
        >
          {showSearch ? (
            <div className="relative mb-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search spaces…"
                aria-label="Search spaces"
                className="h-8 w-full rounded-lg border border-border bg-background pr-7 pl-8 text-[12px] text-foreground placeholder:text-muted-foreground focus:border-border-focus focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear space search"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}

          <div
            role="listbox"
            aria-label="Spaces"
            className="max-h-[240px] space-y-0.5 overflow-y-auto pr-0.5"
          >
            {!normalizedQuery ? (
              <>
                <button
                  type="button"
                  role="option"
                  aria-selected={!value}
                  onClick={() => {
                    onChange(undefined);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors",
                    !value
                      ? "bg-primary-soft/55 font-medium text-foreground"
                      : "text-secondary hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Folder
                      className="h-3.5 w-3.5 shrink-0 opacity-80"
                      aria-hidden="true"
                    />
                    <span className="truncate">All Spaces</span>
                  </span>
                  {!value ? (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-primary-text"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
                {spaces.length > 0 ? (
                  <div role="separator" className="my-1 h-px bg-border" />
                ) : null}
              </>
            ) : null}

            {filteredSpaces.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-[12px] text-muted-foreground">
                {spaces.length === 0
                  ? "No spaces yet"
                  : `No spaces matching "${query.trim()}"`}
              </div>
            ) : (
              filteredSpaces.map((space) => {
                const isSelected = value === space.id;
                return (
                  <button
                    key={space.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(space.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors",
                      isSelected
                        ? "bg-primary-soft/55 font-medium text-foreground"
                        : "text-secondary hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <SpaceIcon
                        icon={space.icon}
                        className="h-3.5 w-3.5 shrink-0"
                        emojiClassName="text-[13px] leading-none"
                        showFallbackFolder
                      />
                      <span className="truncate">{space.name}</span>
                    </span>
                    {isSelected ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-primary-text"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export interface FileTypeFilterDropdownProps {
  value?: DocumentKind;
  onChange: (kind: DocumentKind | undefined) => void;
  className?: string;
  triggerClassName?: string;
  "data-testid"?: string;
}

export function FileTypeFilterDropdown({
  value,
  onChange,
  className,
  triggerClassName,
  "data-testid": dataTestId = "hashtag-repo-type-filter",
}: FileTypeFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const popoverStyle = useAnchoredPopover({
    open,
    triggerRef,
    popoverRef,
    align: "end",
  });

  useDismissable({
    open,
    refs: [triggerRef, popoverRef],
    onClose: () => setOpen(false),
    restoreFocus: () => triggerRef.current?.focus(),
  });

  const activeOption = FILE_TYPE_FILTER_OPTIONS.find((opt) => opt.id === value);

  return (
    <div className={cn("relative", className)} data-testid={dataTestId}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter by file type"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex h-9 cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-3 text-[12.5px] font-medium transition-colors select-none",
          activeOption
            ? "border-primary-border bg-primary-soft/60 text-primary-text hover:bg-primary-soft"
            : "border-border bg-surface text-foreground hover:border-border-hover hover:bg-surface-hover",
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {activeOption ? (
            <>
              <activeOption.Icon
                className={cn("h-3.5 w-3.5 shrink-0", activeOption.iconClass)}
                aria-hidden="true"
              />
              <span className="truncate">{activeOption.label}</span>
            </>
          ) : (
            <>
              <LayoutGrid
                className="h-3.5 w-3.5 shrink-0 opacity-80"
                aria-hidden="true"
              />
              <span className="truncate">Type</span>
            </>
          )}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-150",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          ref={popoverRef}
          role="listbox"
          aria-label="Filter files by type"
          style={popoverStyle}
          className="z-50 w-[200px] rounded-2xl border border-border-strong bg-surface-elevated p-2 text-foreground shadow-[var(--menu-shadow)]"
        >
          <button
            type="button"
            role="option"
            aria-selected={!value}
            onClick={() => {
              onChange(undefined);
              setOpen(false);
            }}
            className={cn(
              "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors",
              !value
                ? "bg-primary-soft/55 font-medium text-foreground"
                : "text-secondary hover:bg-surface-hover hover:text-foreground",
            )}
          >
            <span className="flex items-center gap-2">
              <LayoutGrid
                className="h-3.5 w-3.5 shrink-0 opacity-80"
                aria-hidden="true"
              />
              <span>All types</span>
            </span>
            {!value ? (
              <Check
                className="h-3.5 w-3.5 shrink-0 text-primary-text"
                aria-hidden="true"
              />
            ) : null}
          </button>

          <div role="separator" className="my-1 h-px bg-border" />

          {FILE_TYPE_FILTER_OPTIONS.map((opt) => {
            const isSelected = value === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors",
                  isSelected
                    ? "bg-primary-soft/55 font-medium text-foreground"
                    : "text-secondary hover:bg-surface-hover hover:text-foreground",
                )}
              >
                <span className="flex items-center gap-2">
                  <opt.Icon
                    className={cn("h-3.5 w-3.5 shrink-0", opt.iconClass)}
                    aria-hidden="true"
                  />
                  <span>{opt.label}</span>
                </span>
                {isSelected ? (
                  <Check
                    className="h-3.5 w-3.5 shrink-0 text-primary-text"
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
