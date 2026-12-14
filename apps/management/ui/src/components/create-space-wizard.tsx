import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Folder,
  Upload,
  X,
} from "lucide-react";
import {
  SpaceIcon,
  SPACE_BUILTIN_ICONS,
  SPACE_EMOJI_PRESETS,
} from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import { Select, type SelectOption } from "@/components/ui/select";
import { useDismissable } from "@/hooks/use-dismissable";
import { DRIVE_FILE_ACCEPT } from "@/lib/folder-tree";
import { cn, formatBytes } from "@/lib/utils";

export type SpacePresetId =
  | "exam-prep"
  | "coursework"
  | "quantitative"
  | "empty"
  | "custom";

export type StarterFolderId =
  | "past-year-papers"
  | "grading-rubrics"
  | "lecture-notes"
  | "sample-solutions"
  | "formula-sheets";

type DropCategoryId = StarterFolderId | "general";

export interface WizardStagedFile {
  id: string;
  file: File;
  folderName: string | null;
}

interface StarterFolderDef {
  id: StarterFolderId;
  name: string;
  icon: string;
  shortLabel: string;
  pillClass: string;
  iconColorClass: string;
}

const STARTER_FOLDERS: ReadonlyArray<StarterFolderDef> = [
  {
    id: "past-year-papers",
    name: "Past Year Papers",
    icon: "📝",
    shortLabel: "Past Papers",
    pillClass: "bg-[#24324a]/90 text-[#8ab4f8] border-[#33486b]/80",
    iconColorClass: "text-[#8ab4f8]",
  },
  {
    id: "grading-rubrics",
    name: "Grading Rubrics",
    icon: "📋",
    shortLabel: "Rubrics",
    pillClass: "bg-[#1d372b]/90 text-[#6ee7b7] border-[#28503e]/80",
    iconColorClass: "text-[#6ee7b7]",
  },
  {
    id: "lecture-notes",
    name: "Lecture Notes",
    icon: "📚",
    shortLabel: "Notes",
    pillClass: "bg-[#3d3019]/90 text-[#fcd34d] border-[#594622]/80",
    iconColorClass: "text-[#fcd34d]",
  },
  {
    id: "sample-solutions",
    name: "Sample Solutions",
    icon: "✨",
    shortLabel: "Solutions",
    pillClass: "bg-[#312344]/90 text-[#c4b5fd] border-[#483463]/80",
    iconColorClass: "text-[#c4b5fd]",
  },
  {
    id: "formula-sheets",
    name: "Formula Sheets",
    icon: "📐",
    shortLabel: "Formulas",
    pillClass: "bg-[#3f232c]/90 text-[#fda4af] border-[#5d3340]/80",
    iconColorClass: "text-[#fda4af]",
  },
];

const STARTER_FOLDER_MAP = new Map<StarterFolderId, StarterFolderDef>(
  STARTER_FOLDERS.map((item) => [item.id, item]),
);

const SPACE_PRESETS: ReadonlyArray<{
  id: SpacePresetId;
  label: string;
  description: string;
  folders: StarterFolderId[];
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
    id: "empty",
    label: "Start empty",
    description: "No starter folders",
    folders: [],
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

const QUICK_FOLDER_SUGGESTIONS: ReadonlyArray<{ name: string; icon: string }> = [
  { name: "Past Year Papers", icon: "📝" },
  { name: "Grading Rubrics", icon: "📋" },
  { name: "Lecture Notes", icon: "📚" },
  { name: "Sample Solutions", icon: "✨" },
];

function getExtLabel(filename: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0 || dot === filename.length - 1) return "FILE";
  return filename.slice(dot + 1, dot + 5).toUpperCase();
}

export function CompactIconPopover({
  value,
  onChange,
  ariaLabel,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
  ariaLabel: string;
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
        aria-label={ariaLabel}
        aria-expanded={open}
        className="flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-surface-elevated text-foreground transition-colors hover:border-border-hover hover:bg-surface-hover"
      >
        <SpaceIcon
          icon={value}
          className="h-4 w-4"
          emojiClassName="text-[19px] leading-none"
          showFallbackFolder
        />
      </button>

      {open ? (
        <div className="actions-menu-surface absolute top-[calc(100%+6px)] left-0 z-50 w-[264px] rounded-xl border border-border-strong bg-surface-elevated p-2.5 shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="inline-flex rounded-md border border-border bg-surface p-0.5">
              <button
                type="button"
                onClick={() => setTab("emoji")}
                className={cn(
                  "cursor-pointer rounded-[4px] border-0 px-2 py-0.5 text-[11px] font-medium transition-colors",
                  tab === "emoji"
                    ? "bg-surface-active text-foreground"
                    : "bg-transparent text-secondary hover:text-foreground",
                )}
              >
                Emoji
              </button>
              <button
                type="button"
                onClick={() => setTab("icons")}
                className={cn(
                  "cursor-pointer rounded-[4px] border-0 px-2 py-0.5 text-[11px] font-medium transition-colors",
                  tab === "icons"
                    ? "bg-surface-active text-foreground"
                    : "bg-transparent text-secondary hover:text-foreground",
                )}
              >
                Icons
              </button>
            </div>
            {value ? (
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
                className="cursor-pointer border-0 bg-transparent px-1 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            ) : null}
          </div>

          {tab === "emoji" ? (
            <div className="grid grid-cols-6 gap-1">
              {SPACE_EMOJI_PRESETS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`Select ${emoji}`}
                  onClick={() => {
                    onChange(emoji);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex h-8 w-full cursor-pointer items-center justify-center rounded-md border text-[16px] transition-colors",
                    value === emoji
                      ? "border-primary bg-primary-soft"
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
                  aria-label={label}
                  title={label}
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
                  <Component className="h-4 w-4" trigger="parent" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

interface InternalStagedFile {
  id: string;
  file: File;
  category: DropCategoryId;
}

export function LiveCreatePreview({
  mode,
  step,
  name,
  icon,
  parentFolderName,
  selectedFolders,
  files,
}: {
  mode: "space" | "folder";
  step: number;
  name: string;
  icon: string | null;
  parentFolderName?: string;
  selectedFolders: StarterFolderId[];
  files: InternalStagedFile[];
}) {
  const displayName =
    name.trim() || (mode === "space" ? "New Space" : "New Folder");
  const showFiles = files.length > 0;
  const showFolders = mode === "space" && !showFiles && step >= 2;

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
      files.slice(0, 5).map((entry) => {
        const def =
          entry.category !== "general"
            ? STARTER_FOLDER_MAP.get(entry.category)
            : undefined;
        return {
          key: entry.id,
          name: entry.file.name,
          folderLabel: def ? def.shortLabel : mode === "folder" ? displayName : "Root",
          pillClass: def
            ? def.pillClass
            : "bg-[#262629] text-[#a3a3a3] border-[#38383c]",
        };
      }),
    [files, mode, displayName],
  );

  const activeRowCount = showFiles
    ? fileRows.length
    : showFolders
      ? folderRows.length
      : 0;
  const skeletonCount = Math.max(0, 5 - activeRowCount);

  return (
    <div className="relative flex w-full max-w-[396px] flex-col">
      <div className="onboarding-preview-window relative overflow-hidden rounded-2xl border border-white/10 bg-[#171819] text-[#ededed] shadow-[0_28px_64px_-16px_rgba(0,0,0,0.62),0_4px_18px_rgba(0,0,0,0.36)]">
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/90" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/90" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/90" />
            </div>

            <div className="mcp-row-enter flex min-w-0 items-center gap-1.5 rounded-md bg-white/[0.06] px-2 py-0.5 text-[11.5px] font-medium text-white/90">
              <SpaceIcon
                icon={icon}
                className="h-3 w-3 shrink-0"
                emojiClassName="text-[12px] leading-none"
                showFallbackFolder
              />
              <span className="truncate">
                {mode === "folder" && parentFolderName
                  ? `${parentFolderName} / ${displayName}`
                  : displayName}
              </span>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center rounded-md bg-[#2ea06a]/90 px-2.5 py-1 text-[10.5px] font-semibold text-white">
            New
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-2 text-[10.5px] font-medium text-white/40">
          <span>Name</span>
          <span>{showFiles ? "Folder" : "Items"}</span>
        </div>

        <div className="divide-y divide-white/[0.05] px-4 pt-1 pb-3">
          {showFiles
            ? fileRows.map((row, idx) => (
                <div
                  key={row.key}
                  style={{ animationDelay: `${idx * 35}ms` }}
                  className="mcp-row-enter flex items-center justify-between gap-3 py-2.5 text-[11.5px]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText
                      className="h-3.5 w-3.5 shrink-0 text-white/45"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium text-white/90">
                      {row.name}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "inline-flex max-w-[110px] shrink-0 items-center truncate rounded-md border px-2 py-[2px] text-[10px] font-medium leading-tight",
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
                  className="mcp-row-enter flex items-center justify-between gap-3 py-2.5 text-[11.5px]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Folder
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 opacity-85",
                        row.iconColorClass,
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium text-white/90">
                      {row.name}
                    </span>
                  </div>
                  <span className="shrink-0 text-[10.5px] text-white/35 tabular-nums">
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
                className="h-2 rounded-full bg-white/[0.08]"
                style={{ width: `${56 - idx * 6}%` }}
              />
              <div className="h-2 w-10 rounded-full bg-white/[0.06]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface CreateSpaceWizardResult {
  name: string;
  icon: string | null;
  starterFolders?: Array<{ name: string; icon: string | null }>;
  stagedFiles?: WizardStagedFile[];
}

export function CreateSpaceWizardContent({
  mode,
  parentFolderName,
  isPending,
  onCancel,
  onSubmit,
}: {
  mode: "space" | "folder";
  parentFolderName?: string;
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateSpaceWizardResult) => void;
}) {
  const totalSteps = mode === "space" ? 3 : 2;
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const [preset, setPreset] = useState<SpacePresetId>("exam-prep");
  const [selectedFolders, setSelectedFolders] = useState<StarterFolderId[]>([
    "past-year-papers",
    "grading-rubrics",
    "lecture-notes",
  ]);
  const [visitedFoldersStep, setVisitedFoldersStep] = useState(false);
  const [files, setFiles] = useState<InternalStagedFile[]>([]);
  const [draggingFolderId, setDraggingFolderId] =
    useState<DropCategoryId | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeBrowseFolderRef = useRef<DropCategoryId>("general");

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
    Array<{ id: DropCategoryId; name: string; iconColorClass: string }>
  >(() => {
    if (mode === "folder" || selectedFolders.length === 0) {
      return [
        {
          id: "general",
          name:
            name.trim() || (mode === "folder" ? "Folder files" : "Space files"),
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
  }, [mode, selectedFolders, name]);

  const handlePresetChange = (nextPreset: SpacePresetId) => {
    setPreset(nextPreset);
    const found = SPACE_PRESETS.find((p) => p.id === nextPreset);
    if (found && nextPreset !== "custom") {
      setSelectedFolders([...found.folders]);
    }
  };

  const toggleFolder = (folderId: StarterFolderId) => {
    setPreset("custom");
    setSelectedFolders((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId],
    );
  };

  const stageIncomingFiles = useCallback(
    (incoming: FileList | File[], targetFolder: DropCategoryId) => {
      const list = Array.from(incoming).filter((file) => file.size > 0);
      if (list.length === 0) return;
      const nextItems: InternalStagedFile[] = list.map((file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        file,
        category: targetFolder,
      }));
      setFiles((prev) => [...prev, ...nextItems]);
    },
    [],
  );

  const handleDropIntoFolder = (
    event: DragEvent<HTMLDivElement>,
    targetFolder: DropCategoryId,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDraggingFolderId(null);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      stageIncomingFiles(event.dataTransfer.files, targetFolder);
    }
  };

  const triggerBrowseForFolder = (targetFolder: DropCategoryId) => {
    activeBrowseFolderRef.current = targetFolder;
    fileInputRef.current?.click();
  };

  const handleFinalSubmit = (includeStarterFolders: boolean) => {
    const trimmed = name.trim();
    if (!trimmed) return;

    const starterFolders =
      mode === "space" && includeStarterFolders
        ? selectedFolders.map((id) => {
            const def = STARTER_FOLDER_MAP.get(id)!;
            return { name: def.name, icon: def.icon };
          })
        : [];

    const stagedFiles: WizardStagedFile[] = files.map((entry) => ({
      id: entry.id,
      file: entry.file,
      folderName:
        mode === "space" &&
        includeStarterFolders &&
        entry.category !== "general"
          ? (STARTER_FOLDER_MAP.get(entry.category)?.name ?? null)
          : null,
    }));

    onSubmit({
      name: trimmed,
      icon,
      ...(starterFolders.length > 0 ? { starterFolders } : {}),
      ...(stagedFiles.length > 0 ? { stagedFiles } : {}),
    });
  };

  const handleAdvance = () => {
    if (step === 1 && !name.trim()) return;
    if (mode === "space" && step === 1) {
      setVisitedFoldersStep(true);
    }
    setStep((prev) => Math.min(totalSteps, prev + 1));
  };

  const effectiveName =
    name.trim() || (mode === "space" ? "your Space" : "this folder");
  const progressPercent = (step / totalSteps) * 100;
  const suggestions =
    mode === "space" ? QUICK_SPACE_SUGGESTIONS : QUICK_FOLDER_SUGGESTIONS;
  const inputId =
    mode === "space" ? "create-space-name" : "create-subfolder-name";
  const submitId =
    mode === "space" ? "create-space-submit" : "create-subfolder-submit";
  const cancelId =
    mode === "space" ? "create-space-cancel" : "create-subfolder-cancel";
  const createLabel = mode === "space" ? "Create Space" : "Create Folder";

  const isFilesStep =
    (mode === "space" && step === 3) || (mode === "folder" && step === 2);

  return (
    <div className="relative grid grid-cols-1 md:h-[min(560px,calc(100dvh-48px))] md:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)]">
      <button
        type="button"
        aria-label={
          mode === "space" ? "Close create space dialog" : "Close new folder dialog"
        }
        onClick={onCancel}
        className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface-elevated/85 text-secondary backdrop-blur-md transition-colors hover:bg-surface-hover hover:text-foreground md:border-black/10 md:bg-white/55 md:text-neutral-700 md:hover:bg-white/85 md:hover:text-neutral-950"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* LEFT PANEL */}
      <div className="flex min-h-0 flex-col bg-surface px-6 pt-6 pb-5 sm:px-8 sm:pt-7 sm:pb-5">
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Progress bar */}
          <div className="mb-6 flex shrink-0 items-center gap-3 pr-10 md:pr-0">
            <div
              role="progressbar"
              aria-label="Creation progress"
              aria-valuemin={1}
              aria-valuemax={totalSteps}
              aria-valuenow={step}
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-elevated"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* STEP 1: NAME & ICON */}
          {step === 1 ? (
            <div key="step-1" className="onboarding-step-enter space-y-6">
              <div>
                <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
                  {mode === "space" ? "Create a Space" : "New Folder"}
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  {mode === "space" ? (
                    "Name your Space after a class, subject, or exam so all your materials stay in one place."
                  ) : (
                    <>
                      Create a folder inside{" "}
                      <span className="font-medium text-foreground">
                        {parentFolderName ?? "this Space"}
                      </span>{" "}
                      to organize rubrics, past year papers, or notes.
                    </>
                  )}
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <CompactIconPopover
                    value={icon}
                    onChange={setIcon}
                    ariaLabel={
                      mode === "space"
                        ? "Choose space icon"
                        : "Choose folder icon"
                    }
                  />
                  <input
                    id={inputId}
                    data-autofocus
                    autoFocus
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && name.trim()) {
                        event.preventDefault();
                        handleAdvance();
                      }
                    }}
                    placeholder={
                      mode === "space"
                        ? "e.g. Organic Chemistry, Finals..."
                        : "e.g. Past Year Papers, Grading Rubrics..."
                    }
                    maxLength={100}
                    className="h-[42px] min-w-0 flex-1 rounded-lg border border-border-strong bg-surface-elevated px-3 text-[13.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-border-hover focus:border-primary"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((item) => {
                    const active = name.trim() === item.name;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => {
                          setName(item.name);
                          setIcon(item.icon);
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

          {/* STEP 2 (Space only): CHOOSE STARTER FOLDERS */}
          {mode === "space" && step === 2 ? (
            <div key="step-2" className="onboarding-step-enter space-y-6">
              <div>
                <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
                  Choose folders to include
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  Pick a preset or toggle the folders you want ready inside{" "}
                  <span className="font-medium text-foreground">
                    {effectiveName}
                  </span>
                  .
                </p>
              </div>

              <div className="space-y-3.5">
                <Select
                  value={preset}
                  onValueChange={handlePresetChange}
                  options={presetOptions}
                  ariaLabel="Space folder preset"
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

          {/* FINAL STEP: ADD FILES */}
          {isFilesStep ? (
            <div
              key="step-files"
              className="onboarding-step-enter flex min-h-0 flex-1 flex-col gap-3.5"
            >
              <div>
                <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
                  Add files to {effectiveName}
                </h2>
                <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  {dropTargetFolders.length > 1
                    ? "Drop files straight into each folder below, or click a box to browse."
                    : "Drop files here, or click to browse. You can always add more later."}
                </p>
              </div>

              <div className="library-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5 pb-1">
                {dropTargetFolders.map((folder) => {
                  const folderFiles = files.filter(
                    (item) => item.category === folder.id,
                  );
                  const isOver = draggingFolderId === folder.id;

                  return (
                    <div
                      key={folder.id}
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
                          {folderFiles.map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-center gap-2 rounded-lg border border-border/80 bg-surface px-2.5 py-1.5"
                            >
                              <span className="shrink-0 rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-muted-foreground">
                                {getExtLabel(entry.file.name)}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
                                {entry.file.name}
                              </span>
                              <span className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums">
                                {formatBytes(entry.file.size)}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${entry.file.name}`}
                                onClick={() =>
                                  setFiles((prev) =>
                                    prev.filter((item) => item.id !== entry.id),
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

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={DRIVE_FILE_ACCEPT}
                hidden
                onChange={(event) => {
                  if (event.target.files) {
                    stageIncomingFiles(
                      event.target.files,
                      activeBrowseFolderRef.current,
                    );
                  }
                  event.target.value = "";
                }}
              />
            </div>
          ) : null}
        </div>

        {/* BOTTOM NAVIGATION FOOTER */}
        <div className="mt-3 flex shrink-0 items-center justify-between gap-3 border-t border-border/70 pt-3.5">
          {step === 1 ? (
            <Button
              id={cancelId}
              type="button"
              variant="ghost"
              onClick={onCancel}
              className="px-2 text-muted-foreground"
            >
              Cancel
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setStep((prev) => Math.max(1, prev - 1))}
              className="px-2.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </Button>
          )}

          <div className="flex items-center gap-2">
            {step < totalSteps ? (
              <>
                <Button
                  id={submitId}
                  type="button"
                  variant="ghost"
                  disabled={isPending || !name.trim()}
                  onClick={() => handleFinalSubmit(visitedFoldersStep)}
                  className="text-secondary"
                >
                  {isPending ? "Creating…" : createLabel}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={!name.trim()}
                  onClick={handleAdvance}
                  className="h-9 rounded-lg px-4 text-[13px]"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </>
            ) : (
              <Button
                id={submitId}
                type="button"
                variant="primary"
                disabled={isPending || !name.trim()}
                onClick={() => handleFinalSubmit(visitedFoldersStep)}
                className="h-9 rounded-lg px-4 text-[13px]"
              >
                <span>{isPending ? "Creating…" : createLabel}</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Warm atmospheric backdrop + miniature live preview */}
      <div className="onboarding-preview-backdrop relative hidden items-center justify-center overflow-hidden p-8 md:flex">
        <LiveCreatePreview
          mode={mode}
          step={step}
          name={name}
          icon={icon}
          parentFolderName={parentFolderName}
          selectedFolders={selectedFolders}
          files={files}
        />
      </div>
    </div>
  );
}
