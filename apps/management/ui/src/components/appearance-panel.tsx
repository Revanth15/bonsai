import { Check, Minus, Moon, Plus, RotateCcw, Sun } from "lucide-react";
import { SettingsCardSection } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_TEXT_SIZE,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  TEXT_SIZE_PRESETS,
} from "@/hooks/use-text-size";
import type { Theme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

interface AppearancePanelProps {
  textSize: number;
  canIncreaseTextSize: boolean;
  canDecreaseTextSize: boolean;
  onSetTextSize: (size: number) => void;
  onIncreaseTextSize: () => void;
  onDecreaseTextSize: () => void;
  onResetTextSize: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}

export function AppearancePanel({
  textSize,
  canIncreaseTextSize,
  canDecreaseTextSize,
  onSetTextSize,
  onIncreaseTextSize,
  onDecreaseTextSize,
  onResetTextSize,
  theme,
  onToggleTheme,
}: AppearancePanelProps) {
  const isDefaultSize = textSize === DEFAULT_TEXT_SIZE;

  return (
    <div id="appearance-panel" className="flex flex-col gap-6">
      <SettingsCardSection
        id="appearance-text-size-section"
        title="Text size"
        action={
          <div className="flex items-center gap-2">
            <span
              data-testid="settings-text-size-value"
              className="inline-flex items-center rounded-full border border-border bg-surface-sub px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground tabular-nums"
            >
              {textSize}%
            </span>
            {!isDefaultSize ? (
              <Button
                id="settings-text-size-reset"
                type="button"
                variant="ghost"
                size="sm"
                onClick={onResetTextSize}
                className="h-7 gap-1 px-2 text-[11.5px] text-primary-text hover:text-primary-text"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            ) : null}
          </div>
        }
        caption="Scales text across your screen, especially quizzes and flashcard decks. You can also adjust this anytime from the ⋮ menu on any quiz or deck (⌘⇧− / ⌘⇧+)."
      >
        <div className="flex flex-col gap-3.5">
          {/* Quick Presets */}
          <div
            role="radiogroup"
            aria-label="Text size presets"
            className="grid grid-cols-2 gap-2 sm:grid-cols-5"
          >
            {TEXT_SIZE_PRESETS.map((preset) => {
              const active = textSize === preset.value;
              const previewPx = Math.round(14 * (preset.value / 100));
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`text-size-preset-${preset.id}`}
                  onClick={() => onSetTextSize(preset.value)}
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2.5 text-center transition-colors",
                    active
                      ? "border-primary-border bg-primary-soft text-primary-text"
                      : "border-border bg-background text-foreground hover:border-border-hover hover:bg-surface-hover",
                  )}
                >
                  <span
                    aria-hidden="true"
                    style={{ fontSize: `${previewPx}px` }}
                    className="flex h-7 items-center leading-none font-semibold"
                  >
                    Aa
                  </span>
                  <div className="flex flex-col items-center">
                    <span className="text-[12px] font-medium">
                      {preset.label}
                    </span>
                    <span
                      className={cn(
                        "font-mono text-[10.5px] tabular-nums",
                        active ? "text-primary-text/80" : "text-muted-foreground",
                      )}
                    >
                      {preset.value}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Fine-grained Stepper + Slider */}
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-background px-3 py-2.5">
            <button
              id="settings-text-size-decrease"
              type="button"
              disabled={!canDecreaseTextSize}
              aria-label="Decrease text size"
              title="Decrease text size"
              onClick={onDecreaseTextSize}
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <span
              aria-hidden="true"
              className="shrink-0 text-[11px] font-medium text-muted-foreground select-none"
            >
              A
            </span>

            <input
              id="settings-text-size-slider"
              type="range"
              min={MIN_TEXT_SIZE}
              max={MAX_TEXT_SIZE}
              step={5}
              value={textSize}
              aria-label="Text size percentage"
              onChange={(e) => onSetTextSize(Number(e.target.value))}
              className="h-1.5 min-w-0 flex-1 cursor-pointer accent-primary"
            />

            <span
              aria-hidden="true"
              className="shrink-0 text-[16px] leading-none font-semibold text-muted-foreground select-none"
            >
              A
            </span>

            <button
              id="settings-text-size-increase"
              type="button"
              disabled={!canIncreaseTextSize}
              aria-label="Increase text size"
              title="Increase text size"
              onClick={onIncreaseTextSize}
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Live Study Preview */}
          <div className="rounded-lg border border-border bg-background p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Live preview
              </span>
              <span className="text-[11px] text-muted-foreground">
                Flashcards &amp; quizzes at {textSize}%
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Mini Flashcard Preview */}
              <div className="flex flex-col justify-between overflow-hidden rounded-lg border border-border bg-surface p-3.5">
                <div className="mb-2 flex items-center justify-between text-[10.5px] font-medium text-muted-foreground">
                  <span>Flashcard</span>
                  <span className="rounded-full border border-border bg-surface-sub px-2 py-0.5 text-[10px]">
                    Card 1 of 12
                  </span>
                </div>
                <div
                  data-testid="preview-flashcard-sample"
                  className="bonsai-text-scale flex flex-1 flex-col items-center justify-center py-2 text-center"
                >
                  <p className="m-0 text-[15px] leading-snug font-medium text-foreground">
                    What is the time complexity of binary search on a sorted
                    array?
                  </p>
                  <span className="mt-2 inline-flex rounded-md border border-primary-border bg-primary-soft px-2 py-0.5 font-mono text-[12px] font-semibold text-primary-text">
                    O(log n)
                  </span>
                </div>
              </div>

              {/* Mini Quiz Question Preview */}
              <div className="flex flex-col justify-between overflow-hidden rounded-lg border border-border bg-surface p-3.5">
                <div className="mb-2 flex items-center justify-between text-[10.5px] font-medium text-muted-foreground">
                  <span>Quiz question</span>
                  <span className="rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10px] font-medium text-primary-text">
                    Q1 · 2 pts
                  </span>
                </div>
                <div
                  data-testid="preview-quiz-sample"
                  className="bonsai-text-scale flex flex-col gap-2"
                >
                  <p className="m-0 text-[13.5px] leading-snug text-foreground">
                    Which organelle produces most of a cell&apos;s ATP?
                  </p>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2 rounded-md border border-primary-border bg-primary-soft px-2.5 py-1.5 text-[12.5px] text-foreground">
                      <span className="font-mono text-[11px] font-semibold text-primary-text">
                        A.
                      </span>
                      <span>Mitochondria</span>
                    </div>
                    <div className="flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px] text-secondary">
                      <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                        B.
                      </span>
                      <span>Golgi apparatus</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SettingsCardSection>

      <SettingsCardSection
        id="appearance-theme-section"
        title="Theme"
        caption="Choose the color theme for your workspace."
      >
        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              {
                id: "dark" as const,
                label: "Dark",
                description: "Low-glare dark workspace",
                Icon: Moon,
              },
              {
                id: "light" as const,
                label: "Light",
                description: "Bright high-contrast workspace",
                Icon: Sun,
              },
            ] as const
          ).map(({ id, label, description, Icon }) => {
            const active = theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (!active) onToggleTheme();
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors",
                  active
                    ? "border-primary-border bg-primary-soft"
                    : "border-border bg-background hover:border-border-hover hover:bg-surface-hover",
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
                      active
                        ? "border-primary-border bg-surface text-primary-text"
                        : "border-border bg-surface text-secondary",
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-foreground">
                      {label}
                    </div>
                    <div className="truncate text-[11.5px] text-muted-foreground">
                      {description}
                    </div>
                  </div>
                </div>
                {active ? (
                  <Check
                    className="h-4 w-4 shrink-0 text-primary-text"
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </SettingsCardSection>
    </div>
  );
}
