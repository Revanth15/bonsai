import { useState } from "react";
import {
  Atom,
  BookOpen,
  Brain,
  Calculator,
  Code,
  Coffee,
  Compass,
  Flame,
  Flask,
  Folder,
  Globe,
  GraduationCap,
  Heart,
  Leaf,
  Music,
  Palette,
  Rocket,
  Sparkles,
  Star,
  type KubaiIconComponent,
} from "kubai-icons-react";
import { X } from "kubai-icons-react/line";
import { cn } from "@/lib/utils";

interface BuiltinIconDef {
  id: string;
  label: string;
  Component: KubaiIconComponent;
}

export const SPACE_BUILTIN_ICONS: BuiltinIconDef[] = [
  { id: "icon:atom", label: "Atom", Component: Atom },
  { id: "icon:flask", label: "Flask", Component: Flask },
  { id: "icon:book", label: "Book", Component: BookOpen },
  { id: "icon:calculator", label: "Calculator", Component: Calculator },
  { id: "icon:code", label: "Code", Component: Code },
  { id: "icon:brain", label: "Brain", Component: Brain },
  { id: "icon:globe", label: "Globe", Component: Globe },
  { id: "icon:graduation", label: "Graduation", Component: GraduationCap },
  { id: "icon:palette", label: "Palette", Component: Palette },
  { id: "icon:music", label: "Music", Component: Music },
  { id: "icon:sparkles", label: "Sparkles", Component: Sparkles },
  { id: "icon:star", label: "Star", Component: Star },
  { id: "icon:flame", label: "Flame", Component: Flame },
  { id: "icon:heart", label: "Heart", Component: Heart },
  { id: "icon:compass", label: "Compass", Component: Compass },
  { id: "icon:rocket", label: "Rocket", Component: Rocket },
  { id: "icon:leaf", label: "Leaf", Component: Leaf },
  { id: "icon:coffee", label: "Coffee", Component: Coffee },
];

const BUILTIN_ICON_MAP = new Map(
  SPACE_BUILTIN_ICONS.map((item) => [item.id, item]),
);

export const SPACE_EMOJI_PRESETS = [
  "🦁",
  "⚛️",
  "🧪",
  "📚",
  "🧮",
  "💻",
  "🧠",
  "🌍",
  "🎨",
  "🎵",
  "🎓",
  "🔥",
  "⭐",
  "🌿",
  "🚀",
  "📝",
  "🧬",
  "⚡",
];

export function SpaceIcon({
  icon,
  className = "h-3.5 w-3.5",
  emojiClassName = "text-[14px] leading-none",
  showFallbackFolder = false,
}: {
  icon?: string | null;
  className?: string;
  emojiClassName?: string;
  showFallbackFolder?: boolean;
}) {
  const trimmed = icon?.trim() || "";
  if (!trimmed) {
    return showFallbackFolder ? (
      <Folder className={className} trigger="parent" aria-hidden={true} />
    ) : null;
  }

  const builtin = BUILTIN_ICON_MAP.get(trimmed);
  if (builtin) {
    const IconComp = builtin.Component;
    return <IconComp className={className} trigger="parent" aria-hidden={true} />;
  }

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center select-none",
        emojiClassName,
      )}
      aria-hidden="true"
    >
      {trimmed}
    </span>
  );
}

interface SpaceIconPickerProps {
  value: string | null;
  onChange: (next: string | null) => void;
}

export function SpaceIconPicker({ value, onChange }: SpaceIconPickerProps) {
  const isBuiltinSelected = Boolean(value && BUILTIN_ICON_MAP.has(value));
  const [tab, setTab] = useState<"emoji" | "icons">(
    isBuiltinSelected ? "icons" : "emoji",
  );
  const [customEmoji, setCustomEmoji] = useState(
    value && !BUILTIN_ICON_MAP.has(value) ? value : "",
  );

  const handleCustomEmojiChange = (raw: string) => {
    const trimmed = raw.trim();
    // Keep up to the last entered grapheme / short emoji string cleanly.
    const next = trimmed.slice(0, 12);
    setCustomEmoji(next);
    onChange(next || null);
  };

  return (
    <div className="mt-1.5 rounded-lg border border-border bg-surface p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-border bg-background p-0.5">
          <button
            type="button"
            onClick={() => setTab("emoji")}
            className={cn(
              "cursor-pointer rounded-[5px] border-0 px-2 py-0.5 text-[11px] font-medium transition-colors",
              tab === "emoji"
                ? "bg-surface-elevated text-foreground shadow-2xs"
                : "bg-transparent text-secondary hover:text-foreground",
            )}
          >
            Emoji
          </button>
          <button
            type="button"
            onClick={() => setTab("icons")}
            className={cn(
              "cursor-pointer rounded-[5px] border-0 px-2 py-0.5 text-[11px] font-medium transition-colors",
              tab === "icons"
                ? "bg-surface-elevated text-foreground shadow-2xs"
                : "bg-transparent text-secondary hover:text-foreground",
            )}
          >
            Icons
          </button>
        </div>

        {value ? (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-primary-border bg-primary-soft px-1 text-primary-text">
              <SpaceIcon
                icon={value}
                className="h-3.5 w-3.5"
                emojiClassName="text-[13px] leading-none"
              />
            </span>
            <button
              type="button"
              aria-label="Clear icon"
              title="Clear icon"
              onClick={() => {
                setCustomEmoji("");
                onChange(null);
              }}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <X className="h-3 w-3" trigger="parent" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {tab === "emoji" ? (
        <div className="space-y-2">
          <div className="grid grid-cols-9 gap-1">
            {SPACE_EMOJI_PRESETS.map((emoji) => {
              const selected = value === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`Select ${emoji}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setCustomEmoji(emoji);
                    onChange(selected ? null : emoji);
                  }}
                  className={cn(
                    "flex h-7 w-full cursor-pointer items-center justify-center rounded-md border text-[15px] leading-none transition-colors",
                    selected
                      ? "border-primary-border bg-primary-soft"
                      : "border-transparent bg-transparent hover:bg-surface-hover",
                  )}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={customEmoji}
            onChange={(event) => handleCustomEmojiChange(event.target.value)}
            placeholder="Or type / paste any emoji…"
            aria-label="Custom emoji"
            maxLength={12}
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-[12px] text-foreground outline-none placeholder:text-muted-foreground focus:border-border-focus"
          />
        </div>
      ) : (
        <div className="grid grid-cols-9 gap-1">
          {SPACE_BUILTIN_ICONS.map(({ id, label, Component }) => {
            const selected = value === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={selected}
                onClick={() => {
                  setCustomEmoji("");
                  onChange(selected ? null : id);
                }}
                className={cn(
                  "flex h-7 w-full cursor-pointer items-center justify-center rounded-md border transition-colors",
                  selected
                    ? "border-primary-border bg-primary-soft text-primary-text"
                    : "border-transparent bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground",
                )}
              >
                <Component className="h-4 w-4" trigger="parent" aria-hidden={true} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
