import type { CSSProperties } from "react";
import { Check, Flag, Gauge, Minus, Moon, Plus, RotateCcw, Sun } from "lucide-react";
import {
  SettingsCardList,
  SettingsCardSection,
} from "@/components/settings-card";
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
  quizShowFlag: boolean;
  onToggleQuizShowFlag: () => void;
  quizShowConfidence: boolean;
  onToggleQuizShowConfidence: () => void;
}

const THEME_OPTIONS = [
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
] as const;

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
  quizShowFlag,
  onToggleQuizShowFlag,
  quizShowConfidence,
  onToggleQuizShowConfidence,
}: AppearancePanelProps) {
  const isDefaultSize = textSize === DEFAULT_TEXT_SIZE;
  const sliderProgress =
    ((textSize - MIN_TEXT_SIZE) / (MAX_TEXT_SIZE - MIN_TEXT_SIZE)) * 100;

  return (
    <div id="appearance-panel" className="flex flex-col gap-6">
      <SettingsCardSection
        id="appearance-text-size-section"
        title="Text size"
        noPadding
        action={
          <div className="flex items-center gap-2">
            {!isDefaultSize ? (
              <Button
                id="settings-text-size-reset"
                type="button"
                variant="ghost"
                size="sm"
                onClick={onResetTextSize}
                className="h-6 gap-1 px-2 text-[11.5px] text-primary-text hover:text-primary-text"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            ) : null}
            <span
              data-testid="settings-text-size-value"
              className="inline-flex items-center rounded-full border border-border bg-surface-sub px-2.5 py-0.5 font-mono text-[11px] font-medium text-foreground tabular-nums"
            >
              {textSize}%
            </span>
          </div>
        }
        caption="Scales text across quizzes, flashcards, and workspaces. Also available from any ⋮ menu (⌘⇧− / ⌘⇧+)."
      >
        <SettingsCardList>
          {/* Presets + Fine-grained Slider */}
          <div className="flex flex-col gap-4 px-4 py-4 sm:px-5">
            <div
              role="radiogroup"
              aria-label="Text size presets"
              className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-background p-1 sm:grid-cols-5"
            >
              {TEXT_SIZE_PRESETS.map((preset) => {
                const active = textSize === preset.value;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`text-size-preset-${preset.id}`}
                    onClick={() => onSetTextSize(preset.value)}
                    className={cn(
                      "flex cursor-pointer flex-col items-center justify-center rounded-[5px] px-2 py-2 text-center transition-colors",
                      active
                        ? "bg-primary-soft text-primary-text shadow-[inset_0_0_0_1px_var(--accent-border)]"
                        : "bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    <span className="text-[12.5px] leading-tight font-medium">
                      {preset.label}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 font-mono text-[10.5px] leading-none tabular-nums",
                        active
                          ? "text-primary-text/80"
                          : "text-muted-foreground",
                      )}
                    >
                      {preset.value}%
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 px-0.5">
              <button
                id="settings-text-size-decrease"
                type="button"
                disabled={!canDecreaseTextSize}
                aria-label="Decrease text size"
                title="Decrease text size"
                onClick={onDecreaseTextSize}
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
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
                style={
                  {
                    "--range-progress": `${sliderProgress}%`,
                  } as CSSProperties
                }
                className="bonsai-range-slider min-w-0 flex-1 cursor-pointer"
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
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Live Preview */}
          <div className="grid grid-cols-1 divide-y divide-border bg-background/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              {/* Flashcard Preview */}
              <div className="flex flex-col justify-between overflow-hidden px-4 py-4 sm:px-5">
                <div className="mb-3 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="font-medium">Flashcard preview</span>
                  <span className="font-mono text-[10.5px] text-muted-foreground/75 tabular-nums">
                    1 / 12
                  </span>
                </div>
                <div
                  data-testid="preview-flashcard-sample"
                  className="bonsai-text-scale flex flex-1 flex-col items-center justify-center py-2 text-center"
                >
                  <p className="m-0 max-w-[26ch] text-[14.5px] leading-snug font-medium text-foreground">
                    What is the time complexity of binary search on a sorted
                    array?
                  </p>
                  <span className="mt-2.5 inline-flex rounded-md bg-primary-soft px-2 py-0.5 font-mono text-[12px] font-semibold text-primary-text">
                    O(log n)
                  </span>
                </div>
              </div>

              {/* Quiz Question Preview */}
              <div className="flex flex-col justify-between overflow-hidden px-4 py-4 sm:px-5">
                <div className="mb-3 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="font-medium">Quiz preview</span>
                  <span className="text-[10.5px] font-medium text-primary-text">
                    Q1 · 2 pts
                  </span>
                </div>
                <div
                  data-testid="preview-quiz-sample"
                  className="bonsai-text-scale flex flex-col gap-2.5"
                >
                  <p className="m-0 text-[13.5px] leading-snug font-medium text-foreground">
                    Which organelle produces most of a cell&apos;s ATP?
                  </p>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 rounded-md bg-primary-soft px-2.5 py-1.5 text-[12.5px] text-foreground shadow-[inset_0_0_0_1px_var(--accent-border)]">
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-primary-text">
                          A.
                        </span>
                        <span>Mitochondria</span>
                      </span>
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-primary-text"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="flex items-center gap-2 rounded-md bg-surface-sub px-2.5 py-1.5 text-[12.5px] text-secondary shadow-[inset_0_0_0_1px_var(--border)]">
                      <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                        B.
                      </span>
                      <span>Golgi apparatus</span>
                    </div>
                  </div>
                </div>
              </div>
          </div>
        </SettingsCardList>
      </SettingsCardSection>

      <SettingsCardSection
        id="appearance-theme-section"
        title="Theme"
        noPadding
        caption="Choose the color theme for your workspace."
      >
        <div
          role="radiogroup"
          aria-label="Theme"
          className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0"
        >
          {THEME_OPTIONS.map(({ id, label, description, Icon }) => {
            const active = theme === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  if (!active) onToggleTheme();
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 px-4 py-4 text-left transition-colors sm:px-5",
                  active
                    ? "bg-primary-soft/50"
                    : "bg-transparent hover:bg-surface-hover",
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      active ? "text-primary-text" : "text-muted-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-foreground">
                      {label}
                    </div>
                    <div className="truncate text-[12px] text-muted-foreground">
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

      <SettingsCardSection
        id="appearance-quiz-section"
        title="Quiz controls"
        noPadding
        caption="Show or hide optional question buttons while taking quizzes. Also available from any quiz’s ⋮ menu."
      >
        <SettingsCardList>
          <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <Flag
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-[13.5px] font-medium text-foreground">
                  Flag button
                </div>
                <div className="mt-0.5 text-[12px] text-muted-foreground">
                  Show the Flag button on quiz questions to mark items for review.
                </div>
              </div>
            </div>
            <button
              id="settings-quiz-show-flag"
              type="button"
              role="switch"
              aria-checked={quizShowFlag}
              aria-label="Show Flag button on quiz questions"
              data-testid="settings-quiz-show-flag"
              onClick={onToggleQuizShowFlag}
              className={cn(
                "relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:outline-none",
                quizShowFlag
                  ? "border-primary bg-primary"
                  : "border-border-strong bg-surface-elevated",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none inline-block h-4 w-4 rounded-full bg-background shadow-sm transition-transform",
                  quizShowFlag ? "translate-x-5" : "translate-x-1",
                )}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <Gauge
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-[13.5px] font-medium text-foreground">
                  Confidence ratings
                </div>
                <div className="mt-0.5 text-[12px] text-muted-foreground">
                  Show Sure, Unsure, and Guessed buttons in Practice mode.
                </div>
              </div>
            </div>
            <button
              id="settings-quiz-show-confidence"
              type="button"
              role="switch"
              aria-checked={quizShowConfidence}
              aria-label="Show Confidence rating buttons on quiz questions"
              data-testid="settings-quiz-show-confidence"
              onClick={onToggleQuizShowConfidence}
              className={cn(
                "relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:outline-none",
                quizShowConfidence
                  ? "border-primary bg-primary"
                  : "border-border-strong bg-surface-elevated",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none inline-block h-4 w-4 rounded-full bg-background shadow-sm transition-transform",
                  quizShowConfidence ? "translate-x-5" : "translate-x-1",
                )}
              />
            </button>
          </div>
        </SettingsCardList>
      </SettingsCardSection>
    </div>
  );
}
