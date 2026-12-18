import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownLeft,
  ExternalLink,
  FileText,
  Folder,
  HelpCircle,
  Home,
  Layers,
  LoaderCircle,
  Lock,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Terminal,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  AiProviderId,
  OAuthConnectedTokenSummary,
  StudyMethodId,
} from "../../../../../packages/contracts/src/index";
import {
  SpaceIcon,
  SPACE_BUILTIN_ICONS,
  SPACE_EMOJI_PRESETS,
} from "@/components/space-icon";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Dialog } from "@/components/ui/dialog";
import { Select, type SelectOption } from "@/components/ui/select";
import { useDismissable } from "@/hooks/use-dismissable";
import {
  createDocument,
  createFolder,
  documentKeys,
  listConnectedOAuthTokens,
  seedStarterSpace,
  updateAccountSettings,
  uploadFile,
} from "@/lib/api";
import { DRIVE_FILE_ACCEPT } from "@/lib/folder-tree";
import { cn, formatBytes } from "@/lib/utils";

type OnboardingStep = 1 | 2 | 3 | 4 | 5;
const TOTAL_STEPS = 5;

type SpacePresetId = "exam-prep" | "coursework" | "quantitative" | "custom";

type FileCategoryId =
  | "past-year-papers"
  | "grading-rubrics"
  | "lecture-notes"
  | "sample-solutions"
  | "formula-sheets"
  | "general";

type AgentId =
  | "chatgpt"
  | "claude-web"
  | "claude-code"
  | "cursor"
  | "codex"
  | "gemini"
  | "other";

interface StarterFolderDef {
  id: Exclude<FileCategoryId, "general">;
  name: string;
  shortLabel: string;
  pillClass: string;
  iconColorClass: string;
}

interface StagedFile {
  id: string;
  name: string;
  size: number;
  category: FileCategoryId;
  mimeType: string;
  file?: File;
  isSample?: boolean;
}

interface AgentOption {
  id: AgentId;
  label: string;
  badgeText: string;
  icon: ReactNode;
  previewLogo: ReactNode;
  stepTwoLabel: string;
  ctaLabel: string;
  waitingCtaLabel?: string;
  actionKind: "external" | "deeplink" | "copy";
  href?: string;
  copyValue: string;
  commandSnippet?: string;
  setupSteps: ReactNode[];
  toastText: string;
  matchPatterns: string[];
}

const MCP_URL = "https://app.mybonsai.space/mcp";

const STARTER_FOLDERS: ReadonlyArray<StarterFolderDef> = [
  {
    id: "past-year-papers",
    name: "Past Year Papers",
    shortLabel: "Past Papers",
    pillClass: "bg-sky-500/15 text-sky-500 border-sky-500/25",
    iconColorClass: "text-sky-500",
  },
  {
    id: "grading-rubrics",
    name: "Grading Rubrics",
    shortLabel: "Rubrics",
    pillClass: "bg-primary-soft text-primary-text border-primary-border",
    iconColorClass: "text-primary-text",
  },
  {
    id: "lecture-notes",
    name: "Lecture Notes",
    shortLabel: "Notes",
    pillClass: "bg-amber-500/15 text-amber-500 border-amber-500/25",
    iconColorClass: "text-amber-500",
  },
  {
    id: "sample-solutions",
    name: "Sample Solutions",
    shortLabel: "Solutions",
    pillClass: "bg-violet-500/15 text-violet-500 border-violet-500/25",
    iconColorClass: "text-violet-500",
  },
  {
    id: "formula-sheets",
    name: "Formula Sheets",
    shortLabel: "Formulas",
    pillClass: "bg-rose-500/15 text-rose-500 border-rose-500/25",
    iconColorClass: "text-rose-500",
  },
];

const STARTER_FOLDER_MAP = new Map<FileCategoryId, StarterFolderDef>(
  STARTER_FOLDERS.map((item) => [item.id, item]),
);

const SPACE_PRESETS: ReadonlyArray<{
  id: SpacePresetId;
  label: string;
  description: string;
  folders: Array<Exclude<FileCategoryId, "general">>;
}> = [
  {
    id: "exam-prep",
    label: "Exam Prep",
    description: "Past papers, rubrics & notes",
    folders: ["past-year-papers", "grading-rubrics", "lecture-notes"],
  },
  {
    id: "coursework",
    label: "Coursework & Labs",
    description: "Rubrics, notes & solutions",
    folders: ["grading-rubrics", "lecture-notes", "sample-solutions"],
  },
  {
    id: "quantitative",
    label: "STEM & Problem Sets",
    description: "Past papers, formulas & solutions",
    folders: ["past-year-papers", "formula-sheets", "sample-solutions"],
  },
  {
    id: "custom",
    label: "Custom selection",
    description: "Pick your own folders below",
    folders: ["past-year-papers", "grading-rubrics"],
  },
];

const QUICK_SPACE_SUGGESTIONS: ReadonlyArray<{ name: string; icon: string }> = [
  { name: "Organic Chemistry", icon: "🧪" },
  { name: "Linear Algebra", icon: "📐" },
  { name: "Computer Systems", icon: "💻" },
  { name: "Cell Biology", icon: "🧬" },
];

const SAMPLE_FILE_BY_FOLDER: Record<FileCategoryId, Omit<StagedFile, "id">> = {
  "past-year-papers": {
    name: "2024_Final_Exam_Paper.pdf",
    size: 1_842_100,
    category: "past-year-papers",
    mimeType: "application/pdf",
    isSample: true,
  },
  "grading-rubrics": {
    name: "Final_Exam_Grading_Rubric.pdf",
    size: 428_500,
    category: "grading-rubrics",
    mimeType: "application/pdf",
    isSample: true,
  },
  "lecture-notes": {
    name: "Week_09_Lecture_Summary.pdf",
    size: 2_310_400,
    category: "lecture-notes",
    mimeType: "application/pdf",
    isSample: true,
  },
  "sample-solutions": {
    name: "Midterm_Worked_Solutions.pdf",
    size: 1_120_800,
    category: "sample-solutions",
    mimeType: "application/pdf",
    isSample: true,
  },
  "formula-sheets": {
    name: "Exam_Formula_Sheet.pdf",
    size: 312_400,
    category: "formula-sheets",
    mimeType: "application/pdf",
    isSample: true,
  },
  general: {
    name: "Course_Syllabus.pdf",
    size: 524_000,
    category: "general",
    mimeType: "application/pdf",
    isSample: true,
  },
};

interface StudyMethodOption {
  id: StudyMethodId;
  label: string;
  description: string;
  icon: ReactNode;
  iconBgClass: string;
}

const STUDY_METHOD_OPTIONS: ReadonlyArray<StudyMethodOption> = [
  {
    id: "quizzes",
    label: "Doing practice quizzes",
    description: "Test your understanding and spot weak topics",
    icon: <HelpCircle className="h-4 w-4 text-primary-text" aria-hidden="true" />,
    iconBgClass: "border-primary-border/60 bg-primary-soft",
  },
  {
    id: "flashcards",
    label: "Reviewing flashcards",
    description: "Lock in concepts with spaced repetition",
    icon: <Layers className="h-4 w-4 text-violet-500" aria-hidden="true" />,
    iconBgClass: "border-violet-500/25 bg-violet-500/12",
  },
  {
    id: "notes",
    label: "Reading notes & past papers",
    description: "Organize PDFs, rubrics, and lecture slides",
    icon: <FileText className="h-4 w-4 text-sky-500" aria-hidden="true" />,
    iconBgClass: "border-sky-500/25 bg-sky-500/12",
  },
  {
    id: "all",
    label: "All of the above",
    description: "Quizzes, flashcards, and study files together",
    icon: <Sparkles className="h-4 w-4 text-amber-500" aria-hidden="true" />,
    iconBgClass: "border-amber-500/25 bg-amber-500/12",
  },
];

function getStagedFileExtLabel(filename: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0 || dot === filename.length - 1) return "FILE";
  return filename.slice(dot + 1, dot + 5).toUpperCase();
}

function encodeBase64(value: string): string {
  try {
    return btoa(unescape(encodeURIComponent(value)));
  } catch {
    return btoa(value);
  }
}

function ClaudeMascotIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 7h14v7H5V7zm-2 3h2v3H3v-3zm16 0h2v3h-2v-3zM8 9.5v2h2v-2H8zm6 0v2h2v-2h-2zM7 14h2v3H7v-3zm4 0h2v3h-2v-3zm4 0h2v3h-2v-3z" />
    </svg>
  );
}

function StepBadge({ number, done }: { number: number; done?: boolean }) {
  return (
    <span
      data-step-done={done ? "true" : "false"}
      className={cn(
        "mt-[1px] inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md border text-[11px] font-medium tabular-nums transition-colors",
        done
          ? "border-primary-border bg-primary-soft text-primary-text"
          : "border-border-strong bg-surface-elevated text-secondary",
      )}
    >
      {done ? (
        <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
      ) : (
        number
      )}
    </span>
  );
}

function CompactIconPopover({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"emoji" | "icons">("emoji");
  const wrapRef = useRef<HTMLDivElement>(null);

  useDismissable({
    open,
    refs: [wrapRef],
    onClose: () => setOpen(false),
    stopEscapePropagation: true,
  });

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Choose space icon"
        aria-expanded={open}
        title="Choose icon"
        className={cn(
          "flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-lg border bg-surface-elevated text-foreground transition-colors hover:border-border-focus hover:bg-surface-hover",
          open
            ? "border-primary-border ring-2 ring-primary-soft"
            : "border-border-strong",
        )}
      >
        <SpaceIcon
          icon={value}
          className="h-[18px] w-[18px]"
          emojiClassName="text-[18px] leading-none"
          showFallbackFolder
        />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Pick space icon"
          className="actions-menu-surface absolute top-[calc(100%+8px)] left-0 z-50 w-[264px] rounded-2xl border border-border-strong bg-surface-elevated p-2 shadow-xl"
        >
          <div className="mb-2 flex items-center">
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setTab("emoji")}
                className={cn(
                  "cursor-pointer rounded-md border-0 px-2 py-0.5 text-[11px] font-medium transition-colors",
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
                  "cursor-pointer rounded-md border-0 px-2 py-0.5 text-[11px] font-medium transition-colors",
                  tab === "icons"
                    ? "bg-surface-elevated text-foreground shadow-2xs"
                    : "bg-transparent text-secondary hover:text-foreground",
                )}
              >
                Icons
              </button>
            </div>
          </div>

          {tab === "emoji" ? (
            <div className="grid grid-cols-6 gap-1">
              {SPACE_EMOJI_PRESETS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onChange(emoji);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex h-8 w-full cursor-pointer items-center justify-center rounded-md border text-[16px] leading-none transition-colors",
                    value === emoji
                      ? "border-primary-border bg-primary-soft"
                      : "border-transparent bg-transparent hover:bg-surface-hover",
                  )}
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-1">
              {SPACE_BUILTIN_ICONS.map(({ id, label, Component }) => (
                <button
                  key={id}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => {
                    onChange(id);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex h-8 w-full cursor-pointer items-center justify-center rounded-md border transition-colors",
                    value === id
                      ? "border-primary-border bg-primary-soft text-primary-text"
                      : "border-transparent bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  <Component
                    className="h-4 w-4"
                    trigger="parent"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function AgentDropdown({
  value,
  options,
  onChange,
}: {
  value: AgentId;
  options: ReadonlyArray<AgentOption>;
  onChange: (next: AgentId) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useDismissable({
    open,
    refs: [wrapRef],
    onClose: () => setOpen(false),
    stopEscapePropagation: true,
  });

  const selected = options.find((item) => item.id === value) ?? options[0];

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        data-testid="onboarding-agent-select"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-[40px] w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface-elevated px-3.5 text-left text-[13.5px] font-medium text-foreground transition-colors hover:border-border-hover hover:bg-surface-hover focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary-soft focus-visible:outline-none"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center">
            {selected.icon}
          </span>
          <span className="truncate">{selected.label}</span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Choose your AI agent"
          className="actions-menu-surface absolute top-[calc(100%+6px)] right-0 left-0 z-50 max-h-60 overflow-y-auto rounded-xl border border-border-strong bg-surface-elevated p-1 shadow-xl"
        >
          {options.map((opt) => {
            const isSelected = opt.id === value;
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
                  "flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg border-0 px-2.5 py-2 text-left text-[13px] transition-colors",
                  isSelected
                    ? "bg-primary-soft font-medium text-primary-text"
                    : "bg-transparent text-foreground hover:bg-surface-hover",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                    {opt.icon}
                  </span>
                  <span className="truncate">{opt.label}</span>
                  <span className="shrink-0 text-[11px] font-normal text-muted-foreground">
                    {opt.badgeText}
                  </span>
                </span>
                {isSelected ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function categoryMeta(category: FileCategoryId): {
  label: string;
  pillClass: string;
} {
  const found = STARTER_FOLDER_MAP.get(category);
  if (found) {
    return {
      label: found.shortLabel,
      pillClass: found.pillClass,
    };
  }
  return {
    label: "General",
    pillClass: "bg-surface-elevated text-secondary border-border-strong",
  };
}

function matchConnectedTokenForAgent(
  agent: AgentOption,
  tokens: ReadonlyArray<OAuthConnectedTokenSummary>,
): OAuthConnectedTokenSummary | undefined {
  if (tokens.length === 0) return undefined;
  if (agent.matchPatterns.length === 0) {
    return tokens[0];
  }
  return tokens.find((tok) => {
    const normalized = tok.clientName.toLowerCase();
    return agent.matchPatterns.some((pattern) => normalized.includes(pattern));
  });
}

const STARTER_PREVIEW_ITEMS = [
  {
    key: "starter-quiz",
    name: "1-Min Recall Warm-Up",
    badge: "Quiz",
    pillClass: "bg-primary-soft text-primary-text border-primary-border",
    kind: "quiz" as const,
  },
  {
    key: "starter-deck",
    name: "1-Min Starter Deck",
    badge: "Deck",
    pillClass: "bg-violet-500/15 text-violet-500 border-violet-500/25",
    kind: "deck" as const,
  },
] as const;

function LiveWorkspacePreview({
  step,
  spaceName,
  spaceIcon,
  selectedFolders,
  files,
  studyMethod,
  agentConnected,
}: {
  step: OnboardingStep;
  spaceName: string;
  spaceIcon: string;
  selectedFolders: Array<Exclude<FileCategoryId, "general">>;
  files: StagedFile[];
  studyMethod: StudyMethodId;
  agentConnected: boolean;
}) {
  const hasNamedSpace = spaceName.trim().length > 0;
  const displaySpaceName = hasNamedSpace ? spaceName.trim() : "Quick Start";
  const displaySpaceIcon = hasNamedSpace ? spaceIcon : "🌱";
  const showQuizPreview = step === 4 && studyMethod === "quizzes";
  const showDeckPreview = step === 4 && studyMethod === "flashcards";
  const showStarterKit =
    !showQuizPreview &&
    !showDeckPreview &&
    step >= 4 &&
    studyMethod !== "notes";
  const showFiles = !showQuizPreview && !showDeckPreview && !showStarterKit && files.length > 0;
  const showFolders =
    !showQuizPreview && !showDeckPreview && !showStarterKit && !showFiles && step >= 2;

  const folderRows = useMemo(
    () =>
      selectedFolders.slice(0, 5).map((folderId) => {
        const def = STARTER_FOLDER_MAP.get(folderId)!;
        return {
          key: folderId,
          name: def.name,
          iconColorClass: def.iconColorClass,
        };
      }),
    [selectedFolders],
  );

  const fileRows = useMemo(
    () =>
      files.slice(0, 5).map((file) => {
        const meta = categoryMeta(file.category);
        return {
          key: file.id,
          name: file.name,
          size: formatBytes(file.size),
          folderLabel: meta.label,
          pillClass: meta.pillClass,
        };
      }),
    [files],
  );

  const activeRowCount = showStarterKit
    ? STARTER_PREVIEW_ITEMS.length + Math.min(fileRows.length, 3)
    : showFiles
      ? fileRows.length
      : showFolders
        ? folderRows.length
        : 0;
  const skeletonCount = Math.max(0, 5 - activeRowCount);

  return (
    <div className="relative flex w-full max-w-[560px] flex-col pl-4 md:-mr-28 md:pl-6">
      {/* Live miniature of Bonsai's actual 2-pane UI (Sidebar + Space Drive Canvas) */}
      <div className="dia-bleed-window onboarding-preview-window relative overflow-hidden rounded-2xl bg-background text-foreground">
        <div className="grid min-h-[410px] grid-cols-[172px_minmax(0,1fr)]">
          {/* MINI REAL BONSAI SIDEBAR */}
          <aside className="flex flex-col border-r border-border bg-surface">
            <div className="space-y-2 border-b border-border/80 p-2.5">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-4.5 w-4.5 items-center justify-center rounded-[5px] bg-white/95 p-0.5 ring-1 ring-black/10">
                    <BonsaiMark className="h-3.5 w-3.5" />
                  </span>
                  <span className="font-wordmark text-[11.5px] text-foreground">
                    Bonsai
                  </span>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold text-white transition-colors",
                    step === 5 && agentConnected
                      ? "bg-primary"
                      : "bg-primary/95",
                  )}
                >
                  <Plus className="h-2.5 w-2.5" strokeWidth={2.5} />
                  <span>{step === 3 ? "Upload" : "New"}</span>
                </span>
              </div>

              <div className="flex items-center gap-1.5 rounded-md border border-border-strong bg-background px-2 py-1 text-muted-foreground">
                <Search className="h-2.5 w-2.5 shrink-0" />
                <span className="flex-1 truncate text-[9.5px]">
                  Search documents…
                </span>
                <span className="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[8px] leading-none text-muted-foreground">
                  ⌘K
                </span>
              </div>
            </div>

            <div className="flex-1 space-y-2 px-2 py-2">
              <div className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium text-secondary">
                <BarChart3 className="h-3 w-3 shrink-0" />
                <span>Greenhouse</span>
              </div>

              <div className="space-y-1">
                <div className="mcp-row-enter flex items-center gap-1.5 px-2 text-[9px] font-semibold tracking-[0.05em] text-muted-foreground uppercase">
                  <SpaceIcon
                    icon={displaySpaceIcon}
                    className="h-3 w-3 shrink-0"
                    emojiClassName="text-[11px] leading-none"
                    showFallbackFolder
                  />
                  <span className="truncate">{displaySpaceName}</span>
                </div>

                {step >= 2
                  ? folderRows.slice(0, 4).map((row, idx) => (
                      <div
                        key={`side-${row.key}`}
                        style={{ animationDelay: `${idx * 30}ms` }}
                        className={cn(
                          "mcp-row-enter flex items-center justify-between rounded-md px-2 py-1 text-[10px]",
                          idx === 0
                            ? "bg-surface-active font-semibold text-foreground ring-1 ring-border"
                            : "font-medium text-secondary",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Folder
                            className={cn(
                              "h-3 w-3 shrink-0 opacity-90",
                              row.iconColorClass,
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{row.name}</span>
                        </span>
                        <ChevronRight className="h-2.5 w-2.5 shrink-0 text-muted-foreground" />
                      </div>
                    ))
                  : Array.from({ length: 3 }).map((_, idx) => (
                      <div
                        key={`side-skel-${idx}`}
                        className="flex items-center gap-2 px-2 py-1.5"
                        aria-hidden="true"
                      >
                        <span className="h-2.5 w-2.5 rounded bg-foreground/[0.08]" />
                        <span
                          className="h-2 rounded-full bg-foreground/[0.08]"
                          style={{ width: `${72 - idx * 12}%` }}
                        />
                      </div>
                    ))}
              </div>
            </div>

            <div className="border-t border-border p-2">
              <div className="flex items-center gap-1">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-active text-[10px] ring-1 ring-primary-border">
                  <SpaceIcon
                    icon={displaySpaceIcon}
                    className="h-3 w-3"
                    emojiClassName="text-[11px] leading-none"
                    showFallbackFolder
                  />
                </span>
                <span className="ml-auto flex h-6 w-6 items-center justify-center rounded-md border border-dashed border-border-strong text-muted-foreground">
                  <Plus className="h-2.5 w-2.5" />
                </span>
              </div>
            </div>
          </aside>

          {/* MINI REAL BONSAI SPACE DRIVE CANVAS */}
          <div className="flex min-w-0 flex-col bg-background p-3.5">
            {/* Breadcrumb header */}
            <div className="flex items-center justify-between gap-2 border-b border-border/80 pb-2.5">
              <div className="flex min-w-0 items-center gap-1 text-[10px] text-secondary">
                <Home className="h-3 w-3 shrink-0" />
                <span>Spaces</span>
                <ChevronRight className="h-2.5 w-2.5 shrink-0 opacity-50" />
                <span className="mcp-row-enter flex min-w-0 items-center gap-1 font-semibold text-foreground">
                  <SpaceIcon
                    icon={displaySpaceIcon}
                    className="h-3 w-3 shrink-0"
                    emojiClassName="text-[11px] leading-none"
                    showFallbackFolder
                  />
                  <span className="truncate">{displaySpaceName}</span>
                </span>
              </div>
            </div>

            {showQuizPreview ? (
              <div
                key="preview-quiz"
                className="mcp-row-enter mt-3 flex flex-1 flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md border border-primary-border bg-primary-soft px-1.5 py-[1px] text-[9px] font-semibold text-primary-text">
                      Practice
                    </span>
                    <span className="rounded-md border border-border bg-surface px-1.5 py-[1px] text-[9px] font-medium text-muted-foreground">
                      Exam
                    </span>
                  </div>
                  <span className="text-[9px] font-medium text-muted-foreground tabular-nums">
                    Q1 / 4
                  </span>
                </div>

                <div className="rounded-xl border border-border bg-surface p-3">
                  <div className="text-[10.5px] leading-snug font-semibold text-foreground">
                    1-Min Recall Warm-Up
                  </div>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-center gap-2 rounded-lg border border-border/80 bg-background px-2 py-1.5">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-border-strong" />
                      <span className="h-1.5 w-28 rounded-full bg-foreground/15" />
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-primary-border bg-primary-soft px-2 py-1.5">
                      <span className="flex items-center gap-2">
                        <span className="flex h-2.5 w-2.5 shrink-0 items-center justify-center rounded-full bg-primary">
                          <span className="h-1 w-1 rounded-full bg-white" />
                        </span>
                        <span className="h-1.5 w-32 rounded-full bg-primary-text/70" />
                      </span>
                      <Check
                        className="h-2.5 w-2.5 shrink-0 text-primary-text"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-border/80 bg-background px-2 py-1.5">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-border-strong" />
                      <span className="h-1.5 w-24 rounded-full bg-foreground/15" />
                    </div>
                  </div>
                </div>
              </div>
            ) : showDeckPreview ? (
              <div
                key="preview-deck"
                className="mcp-row-enter mt-3 flex flex-1 flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md border border-violet-500/25 bg-violet-500/15 px-1.5 py-[1px] text-[9px] font-semibold text-violet-500">
                    DECK · SM-2
                  </span>
                  <span className="text-[9px] font-medium text-muted-foreground tabular-nums">
                    Card 1 of 4
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between rounded-xl border border-border bg-surface p-3">
                  <div className="space-y-2 py-3">
                    <div className="mx-auto h-2 w-36 rounded-full bg-foreground/20" />
                    <div className="mx-auto h-2 w-28 rounded-full bg-foreground/12" />
                  </div>
                  <div className="grid grid-cols-4 gap-1 pt-2">
                    <span className="rounded-md border border-rose-500/25 bg-rose-500/10 py-1 text-center text-[8.5px] font-medium text-rose-400">
                      Again
                    </span>
                    <span className="rounded-md border border-amber-500/25 bg-amber-500/10 py-1 text-center text-[8.5px] font-medium text-amber-400">
                      Hard
                    </span>
                    <span className="rounded-md border border-primary-border bg-primary-soft py-1 text-center text-[8.5px] font-semibold text-primary-text">
                      Good
                    </span>
                    <span className="rounded-md border border-sky-500/25 bg-sky-500/10 py-1 text-center text-[8.5px] font-medium text-sky-400">
                      Easy
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Section heading */}
                <div className="mt-3 mb-2 flex items-center justify-between text-[8.5px] font-semibold tracking-[0.07em] text-muted-foreground uppercase">
                  <span>
                    {showStarterKit
                      ? `Ready to study (${STARTER_PREVIEW_ITEMS.length + fileRows.length})`
                      : showFiles
                        ? `Files (${fileRows.length})`
                        : showFolders
                          ? `Folders (${folderRows.length})`
                          : "Starter Space"}
                  </span>
                  <span>
                    {showStarterKit
                      ? "Starter"
                      : showFiles
                        ? "Folder"
                        : "Items"}
                  </span>
                </div>

                {/* Live rows */}
                <div className="divide-y divide-border/70 rounded-xl border border-border bg-surface px-3">
                  {showStarterKit
                    ? STARTER_PREVIEW_ITEMS.map((item, idx) => (
                        <div
                          key={item.key}
                          style={{ animationDelay: `${idx * 35}ms` }}
                          className="mcp-row-enter flex items-center justify-between gap-2.5 py-2.5 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {item.kind === "quiz" ? (
                              <HelpCircle
                                className="h-3.5 w-3.5 shrink-0 text-primary-text"
                                aria-hidden="true"
                              />
                            ) : (
                              <Layers
                                className="h-3.5 w-3.5 shrink-0 text-violet-500"
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate font-medium text-foreground">
                              {item.name}
                            </span>
                          </div>
                          <span
                            className={cn(
                              "inline-flex shrink-0 items-center rounded-md border px-1.5 py-[2px] text-[9.5px] leading-tight font-medium",
                              item.pillClass,
                            )}
                          >
                            {item.badge}
                          </span>
                        </div>
                      ))
                    : null}

                  {showFiles || showStarterKit
                    ? fileRows
                        .slice(0, showStarterKit ? 3 : 5)
                        .map((row, idx) => (
                          <div
                            key={row.key}
                            style={{ animationDelay: `${idx * 35}ms` }}
                            className="mcp-row-enter flex items-center justify-between gap-2.5 py-2.5 text-[11px]"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <FileText
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="truncate font-medium text-foreground">
                                {row.name}
                              </span>
                            </div>
                            <span
                              className={cn(
                                "inline-flex shrink-0 items-center rounded-md border px-1.5 py-[2px] text-[9.5px] leading-tight font-medium",
                                row.pillClass,
                              )}
                            >
                              {row.folderLabel}
                            </span>
                          </div>
                        ))
                    : null}

                  {showFolders
                    ? folderRows.map((row, idx) => (
                        <div
                          key={row.key}
                          style={{ animationDelay: `${idx * 35}ms` }}
                          className="mcp-row-enter flex items-center justify-between gap-2.5 py-2.5 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Folder
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 opacity-85",
                                row.iconColorClass,
                              )}
                              aria-hidden="true"
                            />
                            <span className="truncate font-medium text-foreground">
                              {row.name}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                            0 files
                          </span>
                        </div>
                      ))
                    : null}

                  {Array.from({ length: skeletonCount }).map((_, idx) => (
                    <div
                      key={`skeleton-${idx}`}
                      className="flex items-center justify-between gap-3 py-3"
                      aria-hidden="true"
                    >
                      <div
                        className="h-2 rounded-full bg-foreground/[0.08]"
                        style={{ width: `${56 - idx * 6}%` }}
                      />
                      <div className="h-2 w-10 rounded-full bg-foreground/[0.06]" />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function McpConnectorGuidePreview({
  agent,
  spaceName,
  agentConnected,
  isWaitingForOAuth,
  copiedKey,
  onCopyField,
}: {
  agent: AgentOption;
  spaceName: string;
  agentConnected: boolean;
  isWaitingForOAuth: boolean;
  copiedKey: string | null;
  onCopyField: (key: string, value: string, message: string) => void;
}) {
  const displaySpace = spaceName.trim() || "Organic Chemistry";

  const chromeTitle =
    agent.id === "chatgpt"
      ? "chatgpt.com · Apps & Connectors"
      : agent.id === "claude-web"
        ? "claude.ai · Settings → Connectors"
        : agent.id === "gemini"
          ? "gemini.google.com · Apps"
          : agent.id === "claude-code"
            ? "Terminal · Claude Code"
            : agent.id === "codex"
              ? "Terminal · Codex CLI"
              : agent.id === "cursor"
                ? "Cursor · MCP Server"
                : "mcp.json · Streamable HTTP";

  const prettyJson = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            bonsai: {
              type: "http",
              url: MCP_URL,
            },
          },
        },
        null,
        2,
      ),
    [],
  );

  return (
    <div className="relative flex w-full max-w-[448px] flex-col px-4 md:px-6">
      <div
        key={agent.id}
        className={cn(
          "mcp-row-enter relative overflow-hidden rounded-2xl border bg-background text-foreground transition-colors",
          agentConnected
            ? "border-primary-border shadow-[0_28px_72px_-16px_rgba(0,0,0,0.65),0_0_36px_-10px_rgba(46,160,106,0.28)]"
            : isWaitingForOAuth
              ? "border-primary-border/75 shadow-[0_28px_72px_-16px_rgba(0,0,0,0.65),0_0_28px_-12px_rgba(46,160,106,0.2)]"
              : "border-border-strong shadow-[0_28px_72px_-16px_rgba(0,0,0,0.65)] [html[data-theme='light']_&]:shadow-[0_24px_60px_-18px_rgba(15,23,42,0.16)]",
        )}
      >
        {/* Window title bar */}
        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex items-center gap-1" aria-hidden="true">
              <span className="h-2 w-2 rounded-full bg-foreground/15" />
              <span className="h-2 w-2 rounded-full bg-foreground/15" />
              <span className="h-2 w-2 rounded-full bg-foreground/15" />
            </span>
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {agent.icon}
            </span>
            <span className="truncate text-[11px] font-medium text-secondary">
              {chromeTitle}
            </span>
          </div>
          {agentConnected ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary-text">
              <Check className="h-2.5 w-2.5" strokeWidth={3} />
              <span>Connected</span>
            </span>
          ) : (
            <span className="shrink-0 rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {agent.actionKind === "external" ? "What to fill in" : "Preview"}
            </span>
          )}
        </div>

        {/* Connected confirmation view */}
        {agentConnected ? (
          <div className="space-y-4 p-5">
            <div className="flex items-center justify-center gap-2.5 py-1">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border-strong bg-surface-elevated">
                {agent.previewLogo}
              </div>
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-primary-border bg-primary-soft text-primary-text">
                <ArrowLeftRight className="h-3 w-3" strokeWidth={2.25} />
              </span>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f4f7f5] p-1.5 ring-1 ring-black/10 [html[data-theme='light']_&]:bg-white">
                <BonsaiMark className="h-7 w-7" />
              </div>
            </div>

            <div className="text-center">
              <div className="text-[14px] font-semibold text-foreground">
                {agent.label} is connected to Bonsai
              </div>
              <p className="m-0 mt-1 text-[12px] text-secondary">
                Try asking a question about{" "}
                <span className="font-medium text-foreground">
                  {displaySpace}
                </span>
                .
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-surface p-3 text-[11.5px]">
              <div className="flex justify-end">
                <span className="rounded-lg bg-surface-elevated px-2.5 py-1.5 text-foreground">
                  Quiz me on my weak spots in {displaySpace}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-primary-text">
                <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} />
                <span>
                  Connected to <strong>bonsai</strong> · ready to read notes &amp;
                  build quizzes
                </span>
              </div>
            </div>
          </div>
        ) : agent.actionKind === "external" ? (
          /* Visual "Add Custom Connector" form mockup for ChatGPT / Claude.ai / Gemini */
          <div className="p-4">
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-semibold text-foreground">
                {agent.id === "chatgpt"
                  ? "New Connector"
                  : agent.id === "claude-web"
                    ? "Add custom connector"
                    : "Add custom MCP"}
              </span>
              <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                <Lock className="h-2.5 w-2.5 text-primary-text" />
                <span>OAuth 2.1</span>
              </span>
            </div>

            <div className="space-y-3">
              {/* Field: Name */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-secondary">
                  <span>Name</span>
                  <button
                    type="button"
                    onClick={() =>
                      onCopyField(
                        "preview-name",
                        "Bonsai",
                        "Connector name copied.",
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {copiedKey === "preview-name" ? (
                      <>
                        <Check className="h-2.5 w-2.5 text-primary-text" />
                        <span className="text-primary-text">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-2.5 w-2.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-2.5 py-2 text-[12px] font-medium text-foreground">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] bg-white p-[1px] ring-1 ring-black/10">
                    <BonsaiMark className="h-3.5 w-3.5" />
                  </span>
                  <span>Bonsai</span>
                </div>
              </div>

              {/* Field: MCP Server URL */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-secondary">
                  <span>
                    {agent.id === "claude-web"
                      ? "Remote MCP server URL"
                      : "MCP Server URL"}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onCopyField(
                        "preview-url",
                        MCP_URL,
                        "MCP URL copied.",
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[10.5px] font-medium text-primary-text transition-colors hover:underline"
                  >
                    {copiedKey === "preview-url" ? (
                      <>
                        <Check className="h-2.5 w-2.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-2.5 w-2.5" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-primary-border bg-primary-soft/35 px-2.5 py-2 font-mono text-[11px] text-foreground">
                  <span className="truncate">{MCP_URL}</span>
                  <span className="shrink-0 rounded bg-primary-soft px-1.5 py-[1px] font-sans text-[9.5px] font-semibold text-primary-text">
                    Paste
                  </span>
                </div>
              </div>

              {/* Field: Auth (ChatGPT) */}
              {agent.id === "chatgpt" ? (
                <div>
                  <div className="mb-1 text-[11px] font-medium text-secondary">
                    Authentication
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-border-strong bg-surface px-2.5 py-2 text-[12px] text-foreground">
                    <span className="font-medium">OAuth</span>
                    <span className="rounded bg-primary-soft px-1.5 py-[1px] text-[9.5px] font-semibold text-primary-text">
                      No keys needed
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Mock footer buttons */}
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/80 pt-3">
              <span className="text-[11px] text-muted-foreground">
                {agent.id === "claude-web"
                  ? "Then click Connect next to Bonsai"
                  : "Bonsai opens to approve access"}
              </span>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-white",
                  isWaitingForOAuth && "ring-2 ring-primary/40",
                )}
              >
                {agent.id === "chatgpt"
                  ? "Create"
                  : agent.id === "claude-web"
                    ? "Add → Connect"
                    : "Save & sign in"}
              </span>
            </div>

            {isWaitingForOAuth ? (
              <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-primary-text">
                <LoaderCircle className="h-3 w-3 animate-spin" />
                <span>
                  Approve in the new tab — this page updates automatically
                </span>
              </div>
            ) : null}
          </div>
        ) : agent.id === "claude-code" || agent.id === "codex" ? (
          /* Terminal walkthrough for CLI agents */
          <div className="space-y-3 p-4 font-mono text-[11px] leading-[1.6]">
            <div className="flex items-center gap-2 font-sans text-[11px] font-medium text-secondary">
              <Terminal className="h-3.5 w-3.5 text-primary-text" />
              <span>Run in your terminal</span>
            </div>

            <div className="space-y-2.5 rounded-xl border border-border bg-surface p-3.5">
              <div className="break-all text-foreground">
                <span className="mr-1.5 text-primary-text">$</span>
                {agent.commandSnippet}
              </div>
              <div className="text-primary-text">
                ✓ Added HTTP MCP server &quot;bonsai&quot;
              </div>

              {agent.id === "claude-code" ? (
                <div className="border-t border-border/80 pt-2.5">
                  <div className="text-foreground">
                    <span className="mr-1.5 text-muted-foreground">&gt;</span>
                    /mcp
                  </div>
                  <div className="mt-1 flex items-center justify-between rounded-md border border-primary-border/60 bg-primary-soft/50 px-2 py-1 font-sans text-[11px] text-foreground">
                    <span className="font-medium">bonsai</span>
                    <span className="text-[10px] font-semibold text-primary-text">
                      Enter to sign in →
                    </span>
                  </div>
                </div>
              ) : (
                <div className="border-t border-border/80 pt-2.5 font-sans text-[11px] text-secondary">
                  Codex opens your browser to approve Bonsai OAuth access.
                </div>
              )}
            </div>
          </div>
        ) : agent.id === "cursor" ? (
          /* Cursor one-click install mockup */
          <div className="space-y-4 p-5 text-center">
            <div className="flex items-center justify-center gap-2.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border-strong bg-surface-elevated">
                {agent.previewLogo}
              </div>
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-primary-border bg-primary-soft text-primary-text">
                <ArrowLeftRight className="h-3 w-3" strokeWidth={2.25} />
              </span>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f4f7f5] p-1.5 ring-1 ring-black/10 [html[data-theme='light']_&]:bg-white">
                <BonsaiMark className="h-7 w-7" />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 text-left">
              <div className="text-[12.5px] font-semibold text-foreground">
                Install MCP server &quot;bonsai&quot;?
              </div>
              <div className="mt-1.5 truncate rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-[10.5px] text-secondary">
                {MCP_URL}
              </div>
              <div className="mt-3 flex justify-end">
                <span className="inline-flex items-center rounded-lg bg-primary px-3 py-1 text-[11px] font-semibold text-white">
                  Install &amp; Sign in
                </span>
              </div>
            </div>

            <p className="m-0 text-[11.5px] text-muted-foreground">
              Cursor handles the config automatically and opens Bonsai to
              approve.
            </p>
          </div>
        ) : (
          /* Generic Streamable HTTP / mcp.json guide */
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-secondary">
                Streamable HTTP · OAuth 2.1 PKCE
              </span>
              <button
                type="button"
                onClick={() =>
                  onCopyField(
                    "preview-json",
                    prettyJson,
                    "MCP JSON config copied.",
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[11px] font-medium text-primary-text hover:underline"
              >
                {copiedKey === "preview-json" ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>Copied JSON</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy JSON</span>
                  </>
                )}
              </button>
            </div>
            <pre className="m-0 overflow-x-auto rounded-xl border border-border bg-surface p-3.5 font-mono text-[11px] leading-[1.6] text-foreground">
              {prettyJson}
            </pre>
            <p className="m-0 text-[11.5px] text-muted-foreground">
              Paste the URL or JSON into any MCP-compatible client. OAuth sign-in
              starts automatically.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function mapAgentToAiProvider(agentId: AgentId): AiProviderId | undefined {
  if (agentId === "claude-web" || agentId === "claude-code") return "claude";
  if (agentId === "chatgpt" || agentId === "codex") return "chatgpt";
  if (agentId === "gemini") return "gemini";
  return undefined;
}

interface OnboardingDraft {
  step: OnboardingStep;
  spaceName: string;
  spaceIcon: string;
  preset: SpacePresetId;
  selectedFolders: Array<Exclude<FileCategoryId, "general">>;
  studyMethod: StudyMethodId;
  selectedAgentId: AgentId;
}

function getDraftStorageKey(userId?: string | null): string | null {
  return userId ? `bonsai:onboarding-draft:${userId}` : null;
}

function readOnboardingDraft(
  userId?: string | null,
): Partial<OnboardingDraft> | null {
  const key = getDraftStorageKey(userId);
  if (!key) return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeOnboardingDraft(
  userId: string | null | undefined,
  draft: OnboardingDraft,
): void {
  const key = getDraftStorageKey(userId);
  if (!key) return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function clearOnboardingDraft(userId?: string | null): void {
  const key = getDraftStorageKey(userId);
  if (!key) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

export interface OnboardingCompleteResult {
  createdSpaceId?: string | null;
  initialDocumentId?: string | null;
  skipped?: boolean;
}

export interface OnboardingFlowContentProps {
  mode?: "preview" | "live";
  userId?: string | null;
  userName?: string | null;
  progressOffset?: number;
  totalProgressSteps?: number;
  embedded?: boolean;
  onClose: () => void;
  onComplete?: (result: OnboardingCompleteResult) => Promise<void> | void;
  onReplay?: () => void;
}

interface OnboardingDialogProps {
  open: boolean;
  userName?: string | null;
  onOpenChange: (open: boolean) => void;
  onReplay?: () => void;
}

export function OnboardingDialog({
  open,
  userName,
  onOpenChange,
  onReplay,
}: OnboardingDialogProps) {
  return (
    <Dialog
      id="onboarding-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="onboarding-dialog-shell dia-split-shell w-[calc(100%-24px)] max-w-[1000px] overflow-hidden rounded-3xl p-0 sm:w-[calc(100%-40px)]"
    >
      <div aria-hidden="true" className="dia-seam-blur" />
      {open ? (
        <OnboardingFlowContent
          mode="preview"
          userName={userName}
          onClose={() => onOpenChange(false)}
          onReplay={onReplay}
        />
      ) : null}
    </Dialog>
  );
}

export function OnboardingFlowContent({
  mode = "preview",
  userId,
  userName,
  progressOffset = 0,
  totalProgressSteps = TOTAL_STEPS,
  embedded = false,
  onClose,
  onComplete,
  onReplay,
}: OnboardingFlowContentProps) {
  const isLive = mode === "live";
  const firstName = userName?.trim().split(/\s+/)[0] || null;
  const initialDraft = useMemo(
    () => (isLive ? readOnboardingDraft(userId) : null),
    // Only hydrate initial state once on mount per userId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isLive],
  );

  const [step, setStep] = useState<OnboardingStep>(() => {
    const saved = initialDraft?.step;
    return saved && saved >= 1 && saved <= TOTAL_STEPS ? saved : 1;
  });
  const [stepDir, setStepDir] = useState<"forward" | "back">("forward");
  const [spaceName, setSpaceName] = useState(
    () => initialDraft?.spaceName ?? "",
  );
  const [spaceIcon, setSpaceIcon] = useState(
    () => initialDraft?.spaceIcon ?? "📚",
  );
  const [preset, setPreset] = useState<SpacePresetId>(
    () => initialDraft?.preset ?? "exam-prep",
  );
  const [selectedFolders, setSelectedFolders] = useState<
    Array<Exclude<FileCategoryId, "general">>
  >(
    () =>
      initialDraft?.selectedFolders ?? [
        "past-year-papers",
        "grading-rubrics",
        "lecture-notes",
      ],
  );

  const [files, setFiles] = useState<StagedFile[]>([]);
  const [draggingFolderId, setDraggingFolderId] =
    useState<FileCategoryId | null>(null);
  const activeBrowseFolderRef = useRef<FileCategoryId>("general");

  // Step 4 preferred study method (single-select, tailors post-onboarding landing)
  const [studyMethod, setStudyMethod] = useState<StudyMethodId>(
    () => initialDraft?.studyMethod ?? "all",
  );

  // Step 5 agent + real OAuth verification state
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>(
    () => initialDraft?.selectedAgentId ?? "chatgpt",
  );
  const [awaitingAgentId, setAwaitingAgentId] = useState<AgentId | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isLive) return;
    writeOnboardingDraft(userId, {
      step,
      spaceName,
      spaceIcon,
      preset,
      selectedFolders,
      studyMethod,
      selectedAgentId,
    });
  }, [
    isLive,
    userId,
    step,
    spaceName,
    spaceIcon,
    preset,
    selectedFolders,
    studyMethod,
    selectedAgentId,
  ]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const agentOptions = useMemo<AgentOption[]>(() => {
    const cursorConfig = JSON.stringify({ url: MCP_URL });
    const cursorDeepLink = `cursor://anysphere.cursor-deeplink/mcp/install?name=bonsai&config=${encodeURIComponent(encodeBase64(cursorConfig))}`;
    const claudeCmd = `claude mcp add --transport http --scope user bonsai ${MCP_URL}`;
    const codexCmd = `codex mcp add bonsai --url ${MCP_URL}`;

    return [
      {
        id: "chatgpt",
        label: "ChatGPT",
        badgeText: "Connector",
        icon: (
          <img
            src="/logos/openai.svg"
            alt=""
            width={16}
            height={16}
            aria-hidden="true"
            className="h-4 w-4 object-contain [html:not([data-theme='light'])_&]:invert"
          />
        ),
        previewLogo: (
          <img
            src="/logos/openai.svg"
            alt=""
            width={24}
            height={24}
            aria-hidden="true"
            className="h-6 w-6 object-contain [html:not([data-theme='light'])_&]:invert"
          />
        ),
        stepTwoLabel: "Add Bonsai as a custom connector in ChatGPT",
        ctaLabel: "Copy URL & open ChatGPT",
        waitingCtaLabel: "Open ChatGPT Connectors again",
        actionKind: "external",
        href: "https://chatgpt.com/#settings/Connectors",
        copyValue: MCP_URL,
        setupSteps: [
          <>
            Enable <strong className="font-medium text-foreground">Developer mode</strong>{" "}
            (under Advanced) and click <strong className="font-medium text-foreground">Create</strong>.
          </>,
          <>
            Name it <strong className="font-medium text-foreground">Bonsai</strong>, paste the URL above, and pick{" "}
            <strong className="font-medium text-foreground">OAuth</strong>.
          </>,
          <>
            Click <strong className="font-medium text-foreground">Create</strong> and approve Bonsai access.
          </>,
        ],
        toastText: "MCP URL copied — paste it in ChatGPT Connectors.",
        matchPatterns: ["chatgpt", "openai"],
      },
      {
        id: "claude-web",
        label: "Claude.ai",
        badgeText: "Connector",
        icon: (
          <img
            src="/logos/claude.svg"
            alt=""
            width={16}
            height={16}
            aria-hidden="true"
            className="h-4 w-4 object-contain"
          />
        ),
        previewLogo: (
          <img
            src="/logos/claude.svg"
            alt=""
            width={24}
            height={24}
            aria-hidden="true"
            className="h-6 w-6 object-contain"
          />
        ),
        stepTwoLabel: "Add Bonsai as a custom connector in Claude.ai",
        ctaLabel: "Copy URL & open Claude.ai",
        waitingCtaLabel: "Open Claude Connectors again",
        actionKind: "external",
        href: "https://claude.ai/settings/connectors",
        copyValue: MCP_URL,
        setupSteps: [
          <>
            Click <strong className="font-medium text-foreground">Add custom connector</strong> in Claude Connectors.
          </>,
          <>
            Name it <strong className="font-medium text-foreground">Bonsai</strong>, paste the URL above, and click{" "}
            <strong className="font-medium text-foreground">Add</strong>.
          </>,
          <>
            Click <strong className="font-medium text-foreground">Connect</strong> next to Bonsai and approve access.
          </>,
        ],
        toastText: "MCP URL copied — paste it in Claude Connectors.",
        matchPatterns: ["claude.ai", "claude"],
      },
      {
        id: "claude-code",
        label: "Claude Code",
        badgeText: "CLI",
        icon: <ClaudeMascotIcon className="h-4 w-4 text-[#d97757]" />,
        previewLogo: <ClaudeMascotIcon className="h-6 w-6 text-[#d97757]" />,
        stepTwoLabel: "Run this command in your terminal, then type /mcp",
        ctaLabel: "Copy command",
        actionKind: "copy",
        copyValue: claudeCmd,
        commandSnippet: claudeCmd,
        setupSteps: [
          <>Run the command above in your terminal.</>,
          <>
            In Claude Code, run <code className="font-mono text-foreground">/mcp</code>, pick{" "}
            <strong className="font-medium text-foreground">bonsai</strong>, and approve in browser.
          </>,
        ],
        toastText: "Claude Code MCP command copied.",
        matchPatterns: ["claude code", "claude-code", "claude"],
      },
      {
        id: "cursor",
        label: "Cursor",
        badgeText: "One-click",
        icon: (
          <img
            src="/logos/cursor.svg"
            alt=""
            width={16}
            height={16}
            aria-hidden="true"
            className="h-4 w-4 object-contain [html[data-theme='light']_&]:invert"
          />
        ),
        previewLogo: (
          <img
            src="/logos/cursor.svg"
            alt=""
            width={24}
            height={24}
            aria-hidden="true"
            className="h-6 w-6 object-contain [html[data-theme='light']_&]:invert"
          />
        ),
        stepTwoLabel: "Install & sign in to Bonsai in Cursor",
        ctaLabel: "Open in Cursor",
        waitingCtaLabel: "Open in Cursor again",
        actionKind: "deeplink",
        href: cursorDeepLink,
        copyValue: MCP_URL,
        setupSteps: [
          <>Click the button above to open Cursor&apos;s MCP install prompt.</>,
          <>
            Click <strong className="font-medium text-foreground">Install</strong>, then approve Bonsai in your browser.
          </>,
        ],
        toastText: "Opening Cursor to add Bonsai MCP…",
        matchPatterns: ["cursor"],
      },
      {
        id: "codex",
        label: "Codex",
        badgeText: "CLI",
        icon: (
          <img
            src="/logos/codex.svg"
            alt=""
            width={16}
            height={16}
            aria-hidden="true"
            className="h-4 w-4 rounded-[3px] object-cover"
          />
        ),
        previewLogo: (
          <img
            src="/logos/codex.svg"
            alt=""
            width={24}
            height={24}
            aria-hidden="true"
            className="h-6 w-6 rounded-[4px] object-cover"
          />
        ),
        stepTwoLabel: "Run this command in your terminal to sign in",
        ctaLabel: "Copy command",
        actionKind: "copy",
        copyValue: codexCmd,
        commandSnippet: codexCmd,
        setupSteps: [
          <>Run the command above in your terminal.</>,
          <>Approve Bonsai access when Codex opens your browser.</>,
        ],
        toastText: "Codex MCP command copied.",
        matchPatterns: ["codex", "openai"],
      },
      {
        id: "gemini",
        label: "Gemini",
        badgeText: "Connector",
        icon: (
          <img
            src="/logos/gemini.svg"
            alt=""
            width={16}
            height={16}
            aria-hidden="true"
            className="h-4 w-4 object-contain"
          />
        ),
        previewLogo: (
          <img
            src="/logos/gemini.svg"
            alt=""
            width={24}
            height={24}
            aria-hidden="true"
            className="h-6 w-6 object-contain"
          />
        ),
        stepTwoLabel: "Add Bonsai as a custom MCP in Gemini",
        ctaLabel: "Copy URL & open Gemini",
        waitingCtaLabel: "Open Gemini Apps again",
        actionKind: "external",
        href: "https://gemini.google.com/apps",
        copyValue: MCP_URL,
        setupSteps: [
          <>
            Open <strong className="font-medium text-foreground">Apps / Extensions</strong> and choose{" "}
            <strong className="font-medium text-foreground">Add custom MCP</strong>.
          </>,
          <>
            Name it <strong className="font-medium text-foreground">Bonsai</strong> and paste the URL above.
          </>,
          <>Save and complete the Bonsai OAuth sign-in prompt.</>,
        ],
        toastText: "MCP URL copied — paste it in Gemini Connectors.",
        matchPatterns: ["gemini", "google"],
      },
      {
        id: "other",
        label: "Other MCP client",
        badgeText: "HTTP",
        icon: <Plug className="h-4 w-4 text-secondary" aria-hidden="true" />,
        previewLogo: (
          <Plug className="h-5 w-5 text-foreground" aria-hidden="true" />
        ),
        stepTwoLabel: "Paste the Streamable HTTP URL into your MCP client",
        ctaLabel: "Copy MCP URL",
        actionKind: "copy",
        copyValue: MCP_URL,
        commandSnippet: MCP_URL,
        setupSteps: [
          <>Add a Streamable HTTP MCP server using the URL above.</>,
          <>Authenticate via OAuth 2.1 when your client prompts you.</>,
        ],
        toastText: "Bonsai MCP server URL copied.",
        matchPatterns: [],
      },
    ];
  }, []);

  const selectedAgent =
    agentOptions.find((item) => item.id === selectedAgentId) ?? agentOptions[0];

  // Live MCP OAuth verification in Step 5 (never flips optimistically on click!)
  const oauthTokensQuery = useQuery({
    queryKey: documentKeys.oauthTokens(),
    queryFn: ({ signal }) => listConnectedOAuthTokens(signal),
    enabled: isLive && step === 5,
    staleTime: 0,
    refetchInterval: (query) => {
      if (!isLive || step !== 5) return false;
      const tokens = query.state.data?.tokens ?? [];
      if (matchConnectedTokenForAgent(selectedAgent, tokens)) {
        return false;
      }
      return awaitingAgentId === selectedAgent.id ? 3000 : 5000;
    },
  });

  const connectedTokens = oauthTokensQuery.data?.tokens ?? [];
  const matchedAgentToken = useMemo(
    () =>
      isLive
        ? matchConnectedTokenForAgent(selectedAgent, connectedTokens)
        : undefined,
    [isLive, selectedAgent, connectedTokens],
  );
  const otherConnectedToken = useMemo(
    () =>
      isLive && !matchedAgentToken && connectedTokens.length > 0
        ? connectedTokens[0]
        : undefined,
    [isLive, matchedAgentToken, connectedTokens],
  );
  const agentConnected = Boolean(matchedAgentToken);
  const isWaitingForOAuth =
    isLive && !agentConnected && awaitingAgentId === selectedAgent.id;

  // Immediately re-verify OAuth tokens when user returns to this tab after consenting
  useEffect(() => {
    if (!isLive || step !== 5 || agentConnected) return;
    const recheck = () => {
      if (document.visibilityState === "hidden") return;
      void oauthTokensQuery.refetch();
    };
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [isLive, step, agentConnected, oauthTokensQuery.refetch]);

  const presetOptions = useMemo<ReadonlyArray<SelectOption<SpacePresetId>>>(
    () =>
      SPACE_PRESETS.map((p) => ({
        value: p.id,
        label: p.label,
        description: p.description,
      })),
    [],
  );

  const dropTargetFolders = useMemo<
    Array<{
      id: FileCategoryId;
      name: string;
      iconColorClass: string;
    }>
  >(() => {
    if (selectedFolders.length === 0) {
      return [
        {
          id: "general",
          name: spaceName.trim() || "Space files",
          iconColorClass: "text-secondary",
        },
      ];
    }
    return selectedFolders.map((folderId) => {
      const def = STARTER_FOLDER_MAP.get(folderId)!;
      return {
        id: def.id,
        name: def.name,
        iconColorClass: def.iconColorClass,
      };
    });
  }, [selectedFolders, spaceName]);

  const handleReset = useCallback(() => {
    setStep(1);
    setSpaceName("");
    setSpaceIcon("📚");
    setPreset("exam-prep");
    setSelectedFolders([
      "past-year-papers",
      "grading-rubrics",
      "lecture-notes",
    ]);
    setFiles([]);
    setDraggingFolderId(null);
    setStudyMethod("all");
    setSelectedAgentId("chatgpt");
    setAwaitingAgentId(null);
    setCopiedKey(null);
  }, []);

  const handlePresetChange = (nextPreset: SpacePresetId) => {
    setPreset(nextPreset);
    const found = SPACE_PRESETS.find((p) => p.id === nextPreset);
    if (found && nextPreset !== "custom") {
      setSelectedFolders([...found.folders]);
    }
  };

  const toggleFolder = (folderId: Exclude<FileCategoryId, "general">) => {
    setPreset("custom");
    setSelectedFolders((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId],
    );
  };

  const stageIncomingFilesForFolder = useCallback(
    (incoming: FileList | File[], targetFolder: FileCategoryId) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      const nextItems: StagedFile[] = list.map((file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        name: file.name,
        size: file.size,
        category: targetFolder,
        mimeType: file.type || "application/octet-stream",
        file,
      }));

      setFiles((prev) => [...prev, ...nextItems]);
    },
    [],
  );

  const handleDropIntoFolder = (
    event: DragEvent<HTMLDivElement>,
    targetFolder: FileCategoryId,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDraggingFolderId(null);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      stageIncomingFilesForFolder(event.dataTransfer.files, targetFolder);
    }
  };

  const triggerBrowseForFolder = (targetFolder: FileCategoryId) => {
    activeBrowseFolderRef.current = targetFolder;
    fileInputRef.current?.click();
  };

  const handleLoadSamples = () => {
    setFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name));
      const targetIds: FileCategoryId[] =
        selectedFolders.length > 0 ? selectedFolders : ["general"];
      const toAdd = targetIds
        .map((folderId) => SAMPLE_FILE_BY_FOLDER[folderId])
        .filter((sample) => !existingNames.has(sample.name))
        .map((sample, idx) => ({
          ...sample,
          id: `sample-${Date.now()}-${idx}`,
        }));
      return [...prev, ...toAdd];
    });
  };

  const copyValue = async (key: string, value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(message);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      toast.error("Unable to copy to clipboard.");
    }
  };

  const handleAgentPrimaryAction = async () => {
    setAwaitingAgentId(selectedAgent.id);

    if (selectedAgent.actionKind === "copy") {
      await copyValue(
        selectedAgent.id,
        selectedAgent.copyValue,
        selectedAgent.toastText,
      );
    } else if (selectedAgent.actionKind === "deeplink" && selectedAgent.href) {
      toast.success(selectedAgent.toastText);
      window.location.href = selectedAgent.href;
    } else if (selectedAgent.actionKind === "external" && selectedAgent.href) {
      await copyValue(
        selectedAgent.id,
        selectedAgent.copyValue,
        selectedAgent.toastText,
      );
      window.open(selectedAgent.href, "_blank", "noopener,noreferrer");
    }

    if (isLive) {
      void oauthTokensQuery.refetch();
    }
  };

  const handleSkip = useCallback(async () => {
    if (saving) return;
    if (!isLive) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      // Seed the starter Space in parallel with marking onboarding complete.
      const [seededResult] = await Promise.all([
        seedStarterSpace().catch(() => null),
        updateAccountSettings({
          onboardingCompletedAt: new Date().toISOString(),
        }),
      ]);
      clearOnboardingDraft(userId);
      if (onComplete) {
        await onComplete({
          createdSpaceId: seededResult?.spaceId ?? null,
          skipped: true,
        });
      } else {
        onClose();
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not finish onboarding.",
      );
      setSaving(false);
    }
  }, [saving, isLive, onClose, userId, onComplete]);

  const handleFinish = useCallback(async () => {
    if (saving) return;
    if (!isLive) {
      onClose();
      toast.success("Onboarding preview complete — nothing was saved.", {
        duration: 5000,
        action: onReplay
          ? {
              label: "Replay",
              onClick: onReplay,
            }
          : undefined,
      });
      return;
    }

    setSaving(true);
    let createdSpaceId: string | null = null;
    let initialDocumentId: string | null = null;
    try {
      const trimmedSpaceName = spaceName.trim();
      const realFiles = files.filter(
        (item): item is StagedFile & { file: File } =>
          !item.isSample && item.file instanceof File,
      );
      const shouldCreateCustomSpace =
        trimmedSpaceName.length > 0 || realFiles.length > 0;

      if (shouldCreateCustomSpace) {
        const createdSpace = await createFolder({
          name: trimmedSpaceName || "My First Space",
          icon: spaceIcon || null,
        });
        createdSpaceId = createdSpace.id;

        const folderIdByCategory = new Map<FileCategoryId, string>();
        await Promise.all(
          selectedFolders.map(async (folderId) => {
            const def = STARTER_FOLDER_MAP.get(folderId);
            if (!def) return;
            try {
              const sub = await createFolder({
                name: def.name,
                parentId: createdSpace.id,
                icon: null,
              });
              folderIdByCategory.set(folderId, sub.id);
            } catch {
              // Continue creating remaining folders even if one fails.
            }
          }),
        );

        const uploadResults = await Promise.all(
          realFiles.map(async (item) => {
            const targetFolderId =
              folderIdByCategory.get(item.category) ?? createdSpace.id;
            try {
              const lowerName = item.file.name.toLowerCase();
              if (lowerName.endsWith(".html") || lowerName.endsWith(".htm")) {
                const html = await item.file.text();
                await createDocument({
                  title: item.file.name.replace(/\.(html?|HTML?)$/, ""),
                  filename: item.file.name,
                  html,
                  folderId: targetFolderId,
                });
              } else {
                await uploadFile({
                  file: item.file,
                  folderId: targetFolderId,
                });
              }
              return true;
            } catch {
              // Don't block onboarding completion if an individual upload fails.
              return false;
            }
          }),
        );
        const uploadedCount = uploadResults.filter(Boolean).length;

        const preferredProvider = mapAgentToAiProvider(selectedAgentId);
        // Seed starter quiz & deck in parallel with saving account settings.
        const [seeded] = await Promise.all([
          seedStarterSpace({ spaceId: createdSpace.id }).catch(() => null),
          updateAccountSettings({
            onboardingCompletedAt: new Date().toISOString(),
            preferredStudyMethod: studyMethod,
            ...(preferredProvider
              ? { preferredAiProvider: preferredProvider }
              : {}),
          }),
        ]);
        if (seeded) {
          if (studyMethod === "quizzes") initialDocumentId = seeded.quizId;
          else if (studyMethod === "flashcards")
            initialDocumentId = seeded.deckId;
        }

        if (uploadedCount > 0) {
          toast.success(
            `Created ${createdSpace.name} with ${uploadedCount} ${uploadedCount === 1 ? "file" : "files"}.`,
          );
        } else {
          toast.success(`Created your ${createdSpace.name} Space.`);
        }
      } else {
        const preferredProvider = mapAgentToAiProvider(selectedAgentId);
        // User left Space blank — seed Quick Start in parallel with saving account settings.
        const [seeded] = await Promise.all([
          seedStarterSpace(),
          updateAccountSettings({
            onboardingCompletedAt: new Date().toISOString(),
            preferredStudyMethod: studyMethod,
            ...(preferredProvider
              ? { preferredAiProvider: preferredProvider }
              : {}),
          }),
        ]);
        createdSpaceId = seeded.spaceId;
        if (studyMethod === "quizzes") initialDocumentId = seeded.quizId;
        else if (studyMethod === "flashcards")
          initialDocumentId = seeded.deckId;
        toast.success(`Your ${seeded.spaceName} Space is ready.`);
      }

      clearOnboardingDraft(userId);

      if (onComplete) {
        await onComplete({ createdSpaceId, initialDocumentId });
      } else {
        onClose();
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not save your setup.",
      );
      setSaving(false);
    }
  }, [
    saving,
    isLive,
    onClose,
    onReplay,
    spaceName,
    spaceIcon,
    files,
    selectedFolders,
    studyMethod,
    selectedAgentId,
    userId,
    onComplete,
  ]);

  const handleAdvance = useCallback(() => {
    if (saving) return;
    if (step < TOTAL_STEPS) {
      setStepDir("forward");
      setStep((prev) =>
        prev < TOTAL_STEPS ? ((prev + 1) as OnboardingStep) : TOTAL_STEPS,
      );
    } else {
      void handleFinish();
    }
  }, [saving, step, handleFinish]);

  // Enter-key shortcut matching the Dia `↵` CTA cue when not interacting with a button/listbox.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Enter" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-enter-advance="true"]')) {
        event.preventDefault();
        handleAdvance();
        return;
      }
      const tag = target.tagName;
      if (
        tag === "BUTTON" ||
        tag === "A" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.getAttribute("role") === "option" ||
        target.getAttribute("role") === "radio"
      ) {
        return;
      }
      event.preventDefault();
      handleAdvance();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAdvance]);

  const effectiveSpaceName = spaceName.trim() || "your Space";
  const currentProgressStep = progressOffset + step;
  const effectiveTotalSteps = Math.max(totalProgressSteps, currentProgressStep);
  const progressPercent = (currentProgressStep / effectiveTotalSteps) * 100;
  const hasEdits =
    step > 1 ||
    spaceName.trim().length > 0 ||
    files.length > 0 ||
    studyMethod !== "all" ||
    awaitingAgentId !== null;

  return (
    <div
      data-testid="onboarding-modal"
      className={cn(
        "relative z-10 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]",
        embedded
          ? "min-h-[580px] md:h-[min(640px,calc(100dvh-72px))]"
          : "md:h-[min(610px,calc(100dvh-48px))]",
      )}
    >
      {/* Top-right floating close / skip button */}
      {!embedded ? (
        <button
          type="button"
          data-testid="onboarding-close-btn"
          aria-label="Close onboarding"
          onClick={() => void handleSkip()}
          disabled={saving}
          className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/35 text-white/80 backdrop-blur-md transition-colors hover:bg-black/55 hover:text-white disabled:opacity-50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}

      {/* LEFT PANEL: Dia-inspired clean editorial one-focus-per-step flow (seamless green blend) */}
      <div
        data-dir={stepDir}
        className="dia-step-stage dia-left-feather flex min-h-0 flex-col overflow-x-hidden px-7 pt-7 pb-6 text-foreground sm:px-9 sm:pt-8 sm:pb-7"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Glowing warm progress pill (Dia-inspired) */}
          <div
            className={cn(
              "flex shrink-0 items-center justify-between gap-3 pr-10 md:pr-0",
              step === 5 ? "mb-4" : "mb-7",
            )}
          >
            <div className="flex flex-1 items-center gap-3">
              <div
                role="progressbar"
                aria-label="Onboarding progress"
                aria-valuemin={1}
                aria-valuemax={effectiveTotalSteps}
                aria-valuenow={currentProgressStep}
                className="dia-progress-track max-w-[220px] flex-1"
              >
                <div
                  className="dia-progress-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {!isLive && hasEdits ? (
                <button
                  type="button"
                  onClick={handleReset}
                  title="Reset preview"
                  aria-label="Reset preview"
                  className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {step <= 3 ? (
                <button
                  type="button"
                  data-testid="onboarding-skip-btn"
                  onClick={() => void handleSkip()}
                  disabled={saving}
                  className="cursor-pointer border-0 bg-transparent px-1 py-1 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                >
                  Skip for now
                </button>
              ) : null}
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setStepDir("back");
                    setStep((prev) =>
                      prev > 1 ? ((prev - 1) as OnboardingStep) : 1,
                    );
                  }}
                  disabled={saving}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-transparent px-1.5 py-1 text-[12px] font-medium text-secondary transition-colors hover:text-foreground disabled:opacity-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* STEP 1: WELCOME + NAME YOUR FIRST SPACE (direct to value, no referral friction) */}
          {step === 1 ? (
            <div key="step-1" className="space-y-6">
              <div className="dia-stagger-1">
                {firstName ? (
                  <p className="m-0 mb-1.5 text-[12px] font-semibold tracking-[0.04em] text-primary-text uppercase">
                    Welcome, {firstName}
                  </p>
                ) : null}
                <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-balance text-foreground sm:text-[33px]">
                  What are you studying?
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  Name your first Space after a class, subject, or exam so all
                  your materials stay in one place.
                </p>
              </div>

              <div className="dia-stagger-2 space-y-3">
                <div className="flex items-center gap-2">
                  <CompactIconPopover
                    value={spaceIcon}
                    onChange={setSpaceIcon}
                  />
                  <input
                    id="onboarding-space-name"
                    name="spaceName"
                    aria-label="Space name"
                    autoComplete="off"
                    data-autofocus
                    autoFocus
                    type="text"
                    value={spaceName}
                    onChange={(event) => setSpaceName(event.target.value)}
                    placeholder="e.g. Organic Chemistry, Finals…"
                    maxLength={80}
                    className="h-[42px] min-w-0 flex-1 rounded-lg border border-border-strong bg-surface-elevated px-3 text-[13.5px] text-foreground transition-colors outline-none placeholder:text-muted-foreground hover:border-border-hover focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary-soft"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SPACE_SUGGESTIONS.map((item) => {
                    const active = spaceName.trim() === item.name;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        data-enter-advance="true"
                        onClick={() => {
                          setSpaceName(item.name);
                          setSpaceIcon(item.icon);
                        }}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors",
                          active
                            ? "border-primary-border bg-primary-soft text-primary-text"
                            : "border-border bg-surface-sub text-secondary hover:border-border-strong hover:text-foreground",
                        )}
                      >
                        <span aria-hidden="true">{item.icon}</span>
                        <span>{item.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {/* STEP 2: CHOOSE FOLDERS TO INCLUDE */}
          {step === 2 ? (
            <div key="step-2" className="space-y-6">
              <div className="dia-stagger-1">
                <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-balance text-foreground sm:text-[33px]">
                  Choose folders to include
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  Pick a preset or toggle the folders you want ready inside{" "}
                  <span className="font-medium text-foreground">
                    {effectiveSpaceName}
                  </span>
                  .
                </p>
              </div>

              <div className="dia-stagger-2 space-y-3.5">
                <Select
                  value={preset}
                  onValueChange={handlePresetChange}
                  options={presetOptions}
                  ariaLabel="Space folder preset"
                  testId="onboarding-preset-select"
                  className="[&_button]:h-[42px] [&_button]:rounded-lg [&_button]:bg-surface-elevated"
                />

                <div className="flex flex-wrap gap-2">
                  {STARTER_FOLDERS.map((folder) => {
                    const checked = selectedFolders.includes(folder.id);
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        aria-pressed={checked}
                        data-enter-advance="true"
                        onClick={() => toggleFolder(folder.id)}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] font-medium transition-colors",
                          checked
                            ? "border-primary-border bg-primary-soft text-primary-text"
                            : "border-border-strong bg-surface-sub text-secondary hover:border-border-hover hover:text-foreground",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-3.5 w-3.5 items-center justify-center rounded-[4px] border transition-colors",
                            checked
                              ? "border-primary bg-primary text-white"
                              : "border-border-strong bg-transparent",
                          )}
                        >
                          {checked ? (
                            <Check
                              className="h-2.5 w-2.5"
                              strokeWidth={3}
                              aria-hidden="true"
                            />
                          ) : null}
                        </span>
                        <span>{folder.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {/* STEP 3: DIRECT PER-FOLDER DROP BOXES */}
          {step === 3 ? (
            <div key="step-3" className="flex min-h-0 flex-1 flex-col gap-3.5">
              <div className="dia-stagger-1 flex shrink-0 items-start justify-between gap-3">
                <div>
                  <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-balance text-foreground sm:text-[33px]">
                    Add files to {effectiveSpaceName}
                  </h2>
                  <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                    Drop files straight into each folder below, or click a box
                    to browse.
                  </p>
                </div>
              </div>

              <div className="dia-stagger-2 library-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5 pb-1">
                {dropTargetFolders.map((folder) => {
                  const folderFiles = files.filter(
                    (item) => item.category === folder.id,
                  );
                  const isOver = draggingFolderId === folder.id;

                  return (
                    <div
                      key={folder.id}
                      data-testid={`onboarding-folder-dropzone-${folder.id}`}
                      onDragOver={(event) => {
                        event.preventDefault();
                        if (draggingFolderId !== folder.id) {
                          setDraggingFolderId(folder.id);
                        }
                      }}
                      onDragLeave={(event) => {
                        event.preventDefault();
                        if (
                          !event.currentTarget.contains(
                            event.relatedTarget as Node | null,
                          )
                        ) {
                          setDraggingFolderId((curr) =>
                            curr === folder.id ? null : curr,
                          );
                        }
                      }}
                      onDrop={(event) => handleDropIntoFolder(event, folder.id)}
                      className={cn(
                        "rounded-2xl border p-2 transition-colors",
                        isOver
                          ? "border-primary bg-primary-soft/60"
                          : folderFiles.length > 0
                            ? "border-border-strong bg-surface-sub"
                            : "border-dashed border-border-strong bg-surface-sub hover:border-border-hover",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => triggerBrowseForFolder(folder.id)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border-0 bg-surface-elevated/65 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover/80"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface">
                            <Folder
                              className={cn("h-3.5 w-3.5", folder.iconColorClass)}
                              aria-hidden="true"
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[13px] font-medium text-foreground">
                                {folder.name}
                              </span>
                              {folderFiles.length > 0 ? (
                                <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-[1px] text-[10px] font-medium text-primary-text tabular-nums">
                                  {folderFiles.length}
                                </span>
                              ) : null}
                            </div>
                            <p className="m-0 truncate text-[11px] text-muted-foreground">
                              {isOver
                                ? `Release to drop into ${folder.name}`
                                : folderFiles.length > 0
                                  ? "Drop more files or click to add"
                                  : "Drop PDFs, slides, or notes here"}
                            </p>
                          </div>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-strong bg-surface px-2 py-1 text-[11px] font-medium text-secondary">
                          <Upload className="h-3 w-3" aria-hidden="true" />
                          <span>Add</span>
                        </span>
                      </button>

                      {folderFiles.length > 0 ? (
                        <div className="mt-1.5 space-y-1">
                          {folderFiles.map((file) => (
                            <div
                              key={file.id}
                              className="flex items-center gap-2 rounded-lg border border-border/80 bg-surface px-2.5 py-1.5"
                            >
                              <span className="shrink-0 rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-muted-foreground">
                                {getStagedFileExtLabel(file.name)}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
                                {file.name}
                              </span>
                              <span className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums">
                                {formatBytes(file.size)}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${file.name}`}
                                onClick={() =>
                                  setFiles((prev) =>
                                    prev.filter((item) => item.id !== file.id),
                                  )
                                }
                                className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {!isLive && files.length === 0 ? (
                <div className="flex shrink-0 justify-end">
                  <button
                    type="button"
                    data-testid="onboarding-load-samples-btn"
                    onClick={handleLoadSamples}
                    className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent px-1 py-0.5 text-[11.5px] font-medium text-secondary transition-colors hover:text-foreground"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>Fill with sample files</span>
                  </button>
                </div>
              ) : null}

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={DRIVE_FILE_ACCEPT}
                hidden
                onChange={(event) => {
                  if (event.target.files) {
                    stageIncomingFilesForFolder(
                      event.target.files,
                      activeBrowseFolderRef.current,
                    );
                  }
                  event.target.value = "";
                }}
              />
            </div>
          ) : null}

          {/* STEP 4: HOW DO YOU STUDY? (SINGLE-SELECT PREFERENCE) */}
          {step === 4 ? (
            <div key="step-4" className="space-y-5">
              <div className="dia-stagger-1">
                <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-balance text-foreground sm:text-[33px]">
                  How do you study?
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  This helps us tailor your experience.
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="How do you study?"
                className="dia-stagger-2 space-y-2"
              >
                {STUDY_METHOD_OPTIONS.map((opt) => {
                  const selected = studyMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`onboarding-study-method-${opt.id}`}
                      data-enter-advance="true"
                      onClick={() => setStudyMethod(opt.id)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-2 pr-3 text-left transition-colors",
                        selected
                          ? "border-primary-border bg-primary-soft/75"
                          : "border-border-strong bg-surface-elevated/70 hover:border-border-hover hover:bg-surface-hover",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
                            opt.iconBgClass,
                          )}
                        >
                          {opt.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[13.5px] font-semibold text-foreground">
                            {opt.label}
                          </div>
                          <div className="truncate text-[12px] text-secondary">
                            {opt.description}
                          </div>
                        </div>
                      </div>

                      <span
                        aria-hidden="true"
                        className={cn(
                          "mr-1 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          selected
                            ? "border-primary bg-primary text-white"
                            : "border-border-strong bg-surface",
                        )}
                      >
                        {selected ? (
                          <Check
                            className="h-2.5 w-2.5"
                            strokeWidth={3}
                            aria-hidden="true"
                          />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* STEP 5: CONNECT AGENT TO MCP (GUIDED CONNECTOR FLOW + REAL OAUTH VERIFICATION) */}
          {step === 5 ? (
            <div
              key="step-5"
              className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5 [scrollbar-width:thin]"
            >
              <div className="dia-stagger-1 shrink-0">
                <h2 className="font-editorial m-0 text-[26px] leading-[1.12] font-semibold text-balance text-foreground sm:text-[29px]">
                  Let your agent study with you
                </h2>
                <p className="mt-1.5 mb-0 text-[12.5px] leading-[1.45] text-secondary">
                  Connect Bonsai via MCP so your AI can read your notes, build
                  practice quizzes, and grade answers.
                </p>
              </div>

              <div className="dia-stagger-2 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-start gap-2.5">
                    <StepBadge number={1} />
                    <span className="text-[13px] leading-[1.45] font-medium text-foreground">
                      Choose your AI agent
                    </span>
                  </div>

                  <div className="pl-[32px]">
                    <AgentDropdown
                      value={selectedAgentId}
                      options={agentOptions}
                      onChange={(nextId) => {
                        setSelectedAgentId(nextId);
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-start gap-2.5">
                    <StepBadge number={2} done={agentConnected} />
                    <span className="text-[13px] leading-[1.45] font-medium text-foreground">
                      {selectedAgent.stepTwoLabel}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2.5 pl-[32px]">
                    {/* Visible MCP URL or CLI command box right above the CTA */}
                    {!agentConnected &&
                    (selectedAgent.actionKind === "external" ||
                      selectedAgent.commandSnippet) ? (
                      <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-sub px-2.5 py-1">
                        <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-secondary">
                          {selectedAgent.commandSnippet ?? MCP_URL}
                        </code>
                        <button
                          type="button"
                          aria-label={
                            selectedAgent.commandSnippet
                              ? "Copy snippet"
                              : "Copy MCP URL"
                          }
                          onClick={() => {
                            if (selectedAgent.actionKind === "copy") {
                              setAwaitingAgentId(selectedAgent.id);
                            }
                            void copyValue(
                              `inline-${selectedAgent.id}`,
                              selectedAgent.copyValue,
                              selectedAgent.actionKind === "external"
                                ? "MCP URL copied."
                                : selectedAgent.toastText,
                            );
                          }}
                          className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 text-[11px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                        >
                          {copiedKey === `inline-${selectedAgent.id}` ? (
                            <>
                              <Check
                                className="h-3 w-3 text-primary-text"
                                aria-hidden="true"
                              />
                              <span className="text-primary-text">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : null}

                    <button
                      type="button"
                      data-testid="onboarding-agent-cta"
                      onClick={() => void handleAgentPrimaryAction()}
                      className={cn(
                        "flex h-[38px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border text-[13px] font-medium transition-colors",
                        agentConnected
                          ? "border-primary-border bg-primary-soft text-primary-text"
                          : "border-border-strong bg-surface-elevated text-foreground hover:border-border-hover hover:bg-surface-hover",
                      )}
                    >
                      {agentConnected ? (
                        <>
                          <Check className="h-4 w-4" aria-hidden="true" />
                          <span>Connected to {selectedAgent.label}</span>
                        </>
                      ) : copiedKey === selectedAgent.id ? (
                        <>
                          <Check
                            className="h-4 w-4 text-primary-text"
                            aria-hidden="true"
                          />
                          <span>
                            {selectedAgent.actionKind === "external"
                              ? `URL copied — opening ${selectedAgent.label}…`
                              : "Copied to clipboard"}
                          </span>
                        </>
                      ) : (
                        <>
                          <span>
                            {isWaitingForOAuth && selectedAgent.waitingCtaLabel
                              ? selectedAgent.waitingCtaLabel
                              : selectedAgent.ctaLabel}
                          </span>
                          {selectedAgent.actionKind === "external" ||
                          selectedAgent.actionKind === "deeplink" ? (
                            <ExternalLink
                              className="h-3.5 w-3.5 opacity-70"
                              aria-hidden="true"
                            />
                          ) : null}
                        </>
                      )}
                    </button>

                    {/* Explicit micro-checklist so users know what to do in the external connector screen */}
                    {!agentConnected && selectedAgent.setupSteps.length > 0 ? (
                      <ol
                        data-testid="onboarding-agent-steps"
                        className="m-0 list-none space-y-2 px-0.5 pt-0.5 text-[12px] leading-[1.45] text-secondary"
                      >
                        {selectedAgent.setupSteps.map((instruction, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span
                              className={cn(
                                "mt-[1px] inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9.5px] font-semibold tabular-nums transition-colors",
                                isWaitingForOAuth
                                  ? "border-primary-border bg-primary-soft text-primary-text"
                                  : "border-border-strong bg-surface text-muted-foreground",
                              )}
                            >
                              {idx + 1}
                            </span>
                            <span className="min-w-0 flex-1">{instruction}</span>
                          </li>
                        ))}
                      </ol>
                    ) : null}

                    {/* Live OAuth connection verification row */}
                    <div
                      role="status"
                      aria-live="polite"
                      data-testid="onboarding-mcp-status"
                      data-connection-state={
                        !isLive
                          ? "preview"
                          : agentConnected
                            ? "connected"
                            : isWaitingForOAuth
                              ? "waiting"
                              : "disconnected"
                      }
                      className="flex items-center justify-between gap-2 px-0.5 pt-0.5 text-[11.5px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {!isLive ? (
                          <>
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground/45"
                              aria-hidden="true"
                            />
                            <span className="truncate text-muted-foreground">
                              OAuth status is verified live during signup
                            </span>
                          </>
                        ) : agentConnected && matchedAgentToken ? (
                          <>
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-primary"
                              aria-hidden="true"
                            />
                            <span className="truncate font-medium text-primary-text">
                              Verified OAuth · {matchedAgentToken.clientName}
                            </span>
                          </>
                        ) : isWaitingForOAuth ? (
                          <>
                            <LoaderCircle
                              className="h-3.5 w-3.5 shrink-0 animate-spin text-primary-text"
                              aria-hidden="true"
                            />
                            <span className="truncate text-secondary">
                              Waiting for {selectedAgent.label} OAuth
                              confirmation…
                            </span>
                          </>
                        ) : (
                          <>
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground/45"
                              aria-hidden="true"
                            />
                            <span className="truncate text-muted-foreground">
                              {otherConnectedToken
                                ? `${otherConnectedToken.clientName} connected · ${selectedAgent.label} not connected`
                                : "Not connected yet — finish OAuth to verify"}
                            </span>
                          </>
                        )}
                      </div>

                      {isLive && !agentConnected ? (
                        <button
                          type="button"
                          data-testid="onboarding-check-connection-btn"
                          onClick={() => void oauthTokensQuery.refetch()}
                          disabled={oauthTokensQuery.isFetching}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-0.5 text-[11px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
                        >
                          <RefreshCw
                            className={cn(
                              "h-3 w-3",
                              oauthTokensQuery.isFetching && "animate-spin",
                            )}
                            aria-hidden="true"
                          />
                          <span>Check</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* PINNED BOTTOM DIA-STYLE CTA FOOTER */}
        <div
          key={`cta-step-${step}`}
          className={cn(
            "dia-stagger-3 flex shrink-0 flex-col gap-2.5",
            step === 5 ? "mt-3 pt-1" : "mt-5 pt-2",
          )}
        >
          {step === 3 && files.length === 0 ? (
            <div className="flex items-center justify-between text-[12px] text-muted-foreground">
              <span>You can always drag files in later.</span>
              <button
                type="button"
                onClick={() => {
                  setStepDir("forward");
                  setStep(4);
                }}
                disabled={saving}
                className="cursor-pointer border-0 bg-transparent p-0 font-medium text-secondary transition-colors hover:text-foreground"
              >
                Skip upload
              </button>
            </div>
          ) : null}

          {step < TOTAL_STEPS ? (
            <button
              type="button"
              data-testid="onboarding-next-btn"
              onClick={handleAdvance}
              disabled={saving}
              className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>Next</span>
              <CornerDownLeft
                className="h-3.5 w-3.5 opacity-70"
                aria-hidden="true"
              />
            </button>
          ) : (
            <button
              type="button"
              data-testid="onboarding-finish-btn"
              onClick={() => void handleFinish()}
              disabled={saving}
              className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <>
                  <LoaderCircle
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Setting up workspace…</span>
                </>
              ) : (
                <>
                  <span>
                    {agentConnected
                      ? "Finish setup"
                      : "Skip for now — finish setup"}
                  </span>
                  <CornerDownLeft
                    className="h-3.5 w-3.5 opacity-70"
                    aria-hidden="true"
                  />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* RIGHT PANEL: Live workspace preview (Steps 1–4) or guided connector walkthrough (Step 5) */}
      <div className="dia-stage-backdrop relative hidden items-center justify-center overflow-hidden py-8 pr-0 pl-4 md:flex">
        {step === 5 ? (
          <McpConnectorGuidePreview
            agent={selectedAgent}
            spaceName={spaceName}
            agentConnected={agentConnected}
            isWaitingForOAuth={isWaitingForOAuth}
            copiedKey={copiedKey}
            onCopyField={(key, value, message) => {
              void copyValue(key, value, message);
            }}
          />
        ) : (
          <LiveWorkspacePreview
            step={step}
            spaceName={spaceName}
            spaceIcon={spaceIcon}
            selectedFolders={selectedFolders}
            files={files}
            studyMethod={studyMethod}
            agentConnected={agentConnected}
          />
        )}
      </div>
    </div>
  );
}
