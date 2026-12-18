import { Fragment, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import {
  SettingsCardList,
  SettingsCardSection,
} from "@/components/settings-card";
import { Input } from "@/components/ui/input";
import {
  KEYBOARD_SHORTCUT_GROUPS,
  detectShortcutPlatform,
  formatKeyToken,
  type ShortcutBinding,
  type ShortcutPlatform,
} from "@/lib/keyboard-shortcuts";
import { cn } from "@/lib/utils";

function KeyChord({
  binding,
  platform,
}: {
  binding: ShortcutBinding;
  platform: ShortcutPlatform;
}) {
  const showPlus = platform === "windows";
  return (
    <span className="inline-flex items-center gap-1">
      {binding.keys.map((token, idx) => {
        const formatted = formatKeyToken(token, platform);
        return (
          <Fragment key={`${token}-${idx}`}>
            {showPlus && idx > 0 ? (
              <span
                aria-hidden="true"
                className="text-[10.5px] font-medium text-muted-foreground select-none"
              >
                +
              </span>
            ) : null}
            <kbd
              aria-label={formatted.ariaLabel}
              className={cn(
                "inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border-strong bg-background px-1.5 font-mono text-[11px] font-medium text-foreground shadow-[0_1px_0_var(--border)] select-none",
                formatted.label.length > 2 ? "px-2" : "",
              )}
            >
              {formatted.label}
            </kbd>
          </Fragment>
        );
      })}
    </span>
  );
}

export function KeyboardShortcutsPanel() {
  const platform = useMemo(() => detectShortcutPlatform(), []);
  const [query, setQuery] = useState("");

  const filteredGroups = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return KEYBOARD_SHORTCUT_GROUPS;

    return KEYBOARD_SHORTCUT_GROUPS.map((group) => {
      const groupMatches = group.title.toLowerCase().includes(trimmed);
      const items = groupMatches
        ? group.items
        : group.items.filter((item) => {
            if (item.label.toLowerCase().includes(trimmed)) return true;
            if (item.description?.toLowerCase().includes(trimmed)) return true;
            if (item.keywords?.some((kw) => kw.toLowerCase().includes(trimmed))) {
              return true;
            }
            return item.bindings.some((binding) =>
              binding.keys.some((token) => {
                const formatted = formatKeyToken(token, platform);
                return (
                  formatted.label.toLowerCase().includes(trimmed) ||
                  formatted.ariaLabel.toLowerCase().includes(trimmed)
                );
              }),
            );
          });
      return { ...group, items };
    }).filter((group) => group.items.length > 0);
  }, [query, platform]);

  return (
    <div id="keyboard-shortcuts-panel" className="flex flex-col gap-6">
      <div className="relative w-full sm:ml-auto sm:max-w-[280px]">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id="shortcuts-filter-input"
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter shortcuts…"
          aria-label="Filter keyboard shortcuts"
          className="h-9 rounded-lg pr-7 pl-8 text-[12.5px]"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear shortcut filter"
            onClick={() => setQuery("")}
            className="absolute top-1/2 right-2 flex h-4 w-4 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {filteredGroups.length === 0 ? (
        <div className="rounded-3xl border border-border bg-surface-sub px-5 py-8 text-center text-[13px] text-muted-foreground">
          No keyboard shortcuts match &ldquo;{query.trim()}&rdquo;.
        </div>
      ) : (
        filteredGroups.map((group) => (
          <SettingsCardSection
            key={group.id}
            id={`shortcuts-group-${group.id}`}
            title={group.title}
            caption={group.caption}
            noPadding
          >
            <SettingsCardList as="dl" className="text-[13px]">
              {group.items.map((item) => {
                const separator = item.separator ?? "or";
                return (
                  <div
                    key={item.id}
                    data-shortcut-id={item.id}
                    className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
                  >
                    <dt className="min-w-0">
                      <div className="font-medium text-foreground">
                        {item.label}
                      </div>
                      {item.description ? (
                        <div className="mt-0.5 text-[12px] text-muted-foreground">
                          {item.description}
                        </div>
                      ) : null}
                    </dt>
                    <dd className="m-0 flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                      {item.bindings.map((binding, idx) => (
                        <Fragment key={`${item.id}-binding-${idx}`}>
                          {idx > 0 ? (
                            <span className="px-0.5 text-[11px] text-muted-foreground select-none">
                              {separator}
                            </span>
                          ) : null}
                          <KeyChord binding={binding} platform={platform} />
                        </Fragment>
                      ))}
                    </dd>
                  </div>
                );
              })}
            </SettingsCardList>
          </SettingsCardSection>
        ))
      )}
    </div>
  );
}
