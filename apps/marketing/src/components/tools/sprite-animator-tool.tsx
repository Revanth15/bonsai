"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import {
  Check,
  Code2,
  Copy,
  Grid3X3,
  ImagePlus,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  SpriteAnimator,
  clampSpriteConfig,
  type SpriteFrameOrder,
  type SpriteLoopMode,
  type SpritePlaybackPhase,
} from "@/components/tools/sprite-animator";
import { createDemoBonsaiSpriteSheet } from "@/components/tools/demo-sprite";

type StageBackdrop = "checker" | "dark" | "light";
type StageScale = null | 1 | 2 | 4;

interface LoadedSprite {
  src: string;
  name: string;
  isObjectUrl: boolean;
  naturalWidth: number | null;
  naturalHeight: number | null;
}

const GRID_PRESETS: ReadonlyArray<{ label: string; cols: number; rows: number }> =
  [
    { label: "6 × 4", cols: 6, rows: 4 },
    { label: "4 × 6", cols: 4, rows: 6 },
    { label: "8 × 3", cols: 8, rows: 3 },
    { label: "24 × 1", cols: 24, rows: 1 },
    { label: "4 × 4", cols: 4, rows: 4 },
    { label: "5 × 5", cols: 5, rows: 5 },
  ];

const FPS_PRESETS = [6, 12, 16, 24, 30] as const;

const LOOP_MODE_OPTIONS: ReadonlyArray<{
  id: SpriteLoopMode;
  label: string;
  hint: string;
}> = [
  {
    id: "intro-then-loop",
    label: "Intro → Loop",
    hint: "Play intro once, loop tail",
  },
  {
    id: "loop",
    label: "Loop All",
    hint: "Repeat every frame",
  },
  {
    id: "once",
    label: "Play Once",
    hint: "Stop on final frame",
  },
  {
    id: "ping-pong",
    label: "Ping-Pong",
    hint: "Forward then reverse",
  },
];

const CHECKER_STYLE: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.14) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.14) 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
};

function formatSeconds(frames: number, fps: number): string {
  const sec = frames / Math.max(1, fps);
  return `${sec.toFixed(sec >= 10 ? 1 : 2)}s`;
}

function defaultLoopStartFor(totalFrames: number): number {
  if (totalFrames === 24) return 21;
  if (totalFrames <= 4) return 1;
  return Math.max(1, totalFrames - Math.max(2, Math.round(totalFrames / 6)) + 1);
}

interface NumberStepperProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  suffix?: string;
}

function NumberStepper({
  id,
  label,
  value,
  min,
  max,
  onChange,
  suffix,
}: NumberStepperProps) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      onChange(clamped);
      setDraft(String(clamped));
    } else {
      setDraft(String(value));
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[11.5px] font-medium text-secondary">
        {label}
      </label>
      <div className="flex items-center rounded-lg border border-border-strong bg-background p-0.5 focus-within:border-accent">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-sm font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          −
        </button>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={draft}
          onFocus={(event) => {
            setFocused(true);
            event.currentTarget.select();
          }}
          onBlur={() => {
            setFocused(false);
            commit(draft);
          }}
          onChange={(event) => {
            const next = event.target.value.replace(/[^\d]/g, "");
            setDraft(next);
            const parsed = Number.parseInt(next, 10);
            if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
              onChange(parsed);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              commit(draft);
              event.currentTarget.blur();
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              onChange(Math.min(max, value + 1));
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              onChange(Math.max(min, value - 1));
            }
          }}
          className="w-full min-w-0 border-0 bg-transparent text-center font-mono text-[13px] font-medium text-foreground tabular-nums outline-none"
        />
        {suffix ? (
          <span className="pr-1 text-[11px] text-muted">{suffix}</span>
        ) : null}
        <button
          type="button"
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-sm font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}

export function SpriteAnimatorTool() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sprite, setSprite] = useState<LoadedSprite | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);

  // Grid & frame configuration
  const [columns, setColumns] = useState(6);
  const [rows, setRows] = useState(4);
  const [customTotalFrames, setCustomTotalFrames] = useState<number | null>(
    null,
  );
  const [frameOrder, setFrameOrder] = useState<SpriteFrameOrder>("row-major");

  // Playback & loop configuration
  const [fps, setFps] = useState(12);
  const [loopMode, setLoopMode] = useState<SpriteLoopMode>("intro-then-loop");
  const [loopStartFrame, setLoopStartFrame] = useState(21);
  const [loopEndFrame, setLoopEndFrame] = useState(24);
  const [playing, setPlaying] = useState(true);

  // Visual inspection controls
  const [backdrop, setBackdrop] = useState<StageBackdrop>("checker");
  const [scale, setScale] = useState<StageScale>(null);
  const [pixelated, setPixelated] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showFrameNumbers, setShowFrameNumbers] = useState(true);
  const [codeExpanded, setCodeExpanded] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Live playback feedback from SpriteAnimator
  const [currentFrame, setCurrentFrame] = useState(1);
  const [phase, setPhase] = useState<SpritePlaybackPhase>("intro");
  const [replayKey, setReplayKey] = useState(0);
  const [seekState, setSeekState] = useState<{ frame: number; nonce: number }>({
    frame: 1,
    nonce: 0,
  });

  const flashNotice = useCallback((kind: "info" | "error", text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const maxCells = columns * rows;
  const totalFrames = Math.max(
    1,
    Math.min(maxCells, customTotalFrames ?? maxCells),
  );

  const clampedConfig = useMemo(
    () =>
      clampSpriteConfig({
        columns,
        rows,
        totalFrames,
        loopMode,
        loopStartFrame,
        loopEndFrame,
        frameOrder,
      }),
    [
      columns,
      rows,
      totalFrames,
      loopMode,
      loopStartFrame,
      loopEndFrame,
      frameOrder,
    ],
  );

  const updateGridDimensions = useCallback(
    (nextCols: number, nextRows: number) => {
      const safeCols = Math.max(1, Math.min(64, Math.floor(nextCols)));
      const safeRows = Math.max(1, Math.min(64, Math.floor(nextRows)));
      const prevMax = columns * rows;
      const nextMax = safeCols * safeRows;
      const nextTotal =
        customTotalFrames === null
          ? nextMax
          : Math.max(1, Math.min(nextMax, customTotalFrames));

      setColumns(safeCols);
      setRows(safeRows);

      const wasEndPinned = loopEndFrame >= (customTotalFrames ?? prevMax);
      const nextEnd = wasEndPinned
        ? nextTotal
        : Math.max(1, Math.min(nextTotal, loopEndFrame));
      const nextStart =
        loopStartFrame > nextEnd
          ? defaultLoopStartFor(nextTotal)
          : Math.max(1, Math.min(nextEnd, loopStartFrame));

      setLoopStartFrame(Math.min(nextStart, nextEnd));
      setLoopEndFrame(nextEnd);
    },
    [columns, rows, customTotalFrames, loopStartFrame, loopEndFrame],
  );

  const handleTotalFramesChange = useCallback(
    (nextTotal: number) => {
      const clamped = Math.max(1, Math.min(maxCells, Math.floor(nextTotal)));
      setCustomTotalFrames(clamped === maxCells ? null : clamped);
      setLoopEndFrame((prevEnd) => {
        const wasPinned = prevEnd >= totalFrames;
        const nextEnd = wasPinned ? clamped : Math.min(prevEnd, clamped);
        setLoopStartFrame((prevStart) => Math.min(prevStart, nextEnd));
        return nextEnd;
      });
    },
    [maxCells, totalFrames],
  );

  const spriteRef = useRef<LoadedSprite | null>(null);
  spriteRef.current = sprite;

  useEffect(() => {
    return () => {
      if (spriteRef.current?.isObjectUrl) {
        URL.revokeObjectURL(spriteRef.current.src);
      }
    };
  }, []);

  const loadImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        flashNotice(
          "error",
          "Please select an image file (PNG, WebP, JPG, GIF, or SVG).",
        );
        return;
      }
      const url = URL.createObjectURL(file);
      setSprite((prev) => {
        if (prev?.isObjectUrl) {
          URL.revokeObjectURL(prev.src);
        }
        return {
          src: url,
          name: file.name || "sprite-sheet.png",
          isObjectUrl: true,
          naturalWidth: null,
          naturalHeight: null,
        };
      });
      setCurrentFrame(1);
      setReplayKey((k) => k + 1);
      setPlaying(true);
    },
    [flashNotice],
  );

  const handleLoadDemo = useCallback(() => {
    const demo = createDemoBonsaiSpriteSheet();
    if (!demo.dataUrl) {
      flashNotice("error", "Could not generate sample sprite in this browser.");
      return;
    }
    setSprite((prev) => {
      if (prev?.isObjectUrl) {
        URL.revokeObjectURL(prev.src);
      }
      return {
        src: demo.dataUrl,
        name: demo.name,
        isObjectUrl: false,
        naturalWidth: null,
        naturalHeight: null,
      };
    });
    setColumns(demo.columns);
    setRows(demo.rows);
    setCustomTotalFrames(null);
    setFrameOrder("row-major");
    setFps(demo.fps);
    setLoopMode("intro-then-loop");
    setLoopStartFrame(demo.loopStartFrame);
    setLoopEndFrame(demo.loopEndFrame);
    setPixelated(false);
    setCurrentFrame(1);
    setReplayKey((k) => k + 1);
    setPlaying(true);
  }, [flashNotice]);

  const handleClearImage = useCallback(() => {
    setSprite((prev) => {
      if (prev?.isObjectUrl) {
        URL.revokeObjectURL(prev.src);
      }
      return null;
    });
    setCurrentFrame(1);
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            loadImageFile(file);
            flashNotice("info", "Loaded sprite sheet from clipboard.");
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [loadImageFile, flashNotice]);

  const handleSeek = useCallback(
    (frame: number, pause = false) => {
      const clamped = Math.max(1, Math.min(clampedConfig.totalFrames, frame));
      if (pause) setPlaying(false);
      setCurrentFrame(clamped);
      setSeekState((prev) => ({ frame: clamped, nonce: prev.nonce + 1 }));
    },
    [clampedConfig.totalFrames],
  );

  const handleReplay = useCallback(() => {
    setCurrentFrame(1);
    setReplayKey((k) => k + 1);
    setPlaying(true);
  }, []);

  useEffect(() => {
    if (!sprite) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.code === "Space") {
        event.preventDefault();
        setPlaying((prev) => !prev);
      } else if (event.key.toLowerCase() === "r") {
        event.preventDefault();
        handleReplay();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        handleSeek(
          currentFrame <= 1 ? clampedConfig.totalFrames : currentFrame - 1,
          true,
        );
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        handleSeek(
          currentFrame >= clampedConfig.totalFrames ? 1 : currentFrame + 1,
          true,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sprite, currentFrame, clampedConfig.totalFrames, handleReplay, handleSeek]);

  const handleDropZoneDragOver = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    if (!dragActive) setDragActive(true);
  };

  const handleDropZoneDragLeave = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setDragActive(false);
  };

  const handleDropZoneDrop = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      loadImageFile(file);
    }
  };

  const cellWidth =
    sprite?.naturalWidth != null ? sprite.naturalWidth / columns : null;
  const cellHeight =
    sprite?.naturalHeight != null ? sprite.naturalHeight / rows : null;
  const isCleanDivision =
    sprite?.naturalWidth != null &&
    sprite?.naturalHeight != null &&
    sprite.naturalWidth % columns === 0 &&
    sprite.naturalHeight % rows === 0;

  const gridCells = useMemo(() => {
    const list: Array<{
      index: number;
      col: number;
      row: number;
      active: boolean;
      inLoop: boolean;
      isLoopStart: boolean;
      isIntro: boolean;
      excluded: boolean;
    }> = [];

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < columns; c += 1) {
        const frameNum =
          frameOrder === "col-major" ? c * rows + r + 1 : r * columns + c + 1;
        const excluded = frameNum > clampedConfig.totalFrames;
        const inLoop =
          !excluded &&
          clampedConfig.loopMode === "intro-then-loop" &&
          frameNum >= clampedConfig.loopStartFrame &&
          frameNum <= clampedConfig.loopEndFrame;
        const isIntro =
          !excluded &&
          clampedConfig.loopMode === "intro-then-loop" &&
          frameNum < clampedConfig.loopStartFrame;
        list.push({
          index: frameNum,
          col: c,
          row: r,
          active: !excluded && frameNum === currentFrame,
          inLoop,
          isLoopStart: inLoop && frameNum === clampedConfig.loopStartFrame,
          isIntro,
          excluded,
        });
      }
    }
    return list;
  }, [rows, columns, frameOrder, clampedConfig, currentFrame]);

  const phaseLabel = useMemo(() => {
    if (!playing) return "Paused";
    if (clampedConfig.loopMode === "intro-then-loop") {
      return phase === "intro" ? "Playing intro" : "Looping";
    }
    if (clampedConfig.loopMode === "once") {
      return phase === "done" ? "Finished" : "Playing once";
    }
    if (clampedConfig.loopMode === "ping-pong") {
      return "Ping-pong";
    }
    return "Looping";
  }, [playing, clampedConfig.loopMode, phase]);

  const jsxSnippet = useMemo(() => {
    const lines = [
      `<SpriteAnimator`,
      `  src="/sprites/${sprite?.name ?? "sprite-sheet.png"}"`,
      `  columns={${clampedConfig.columns}}`,
      `  rows={${clampedConfig.rows}}`,
    ];
    if (clampedConfig.totalFrames !== clampedConfig.columns * clampedConfig.rows) {
      lines.push(`  totalFrames={${clampedConfig.totalFrames}}`);
    }
    lines.push(`  fps={${fps}}`);
    lines.push(`  loopMode="${clampedConfig.loopMode}"`);
    if (clampedConfig.loopMode === "intro-then-loop") {
      lines.push(`  loopStartFrame={${clampedConfig.loopStartFrame}}`);
      lines.push(`  loopEndFrame={${clampedConfig.loopEndFrame}}`);
    }
    if (clampedConfig.frameOrder !== "row-major") {
      lines.push(`  frameOrder="${clampedConfig.frameOrder}"`);
    }
    if (pixelated) {
      lines.push(`  pixelated`);
    }
    lines.push(`/>`);
    return lines.join("\n");
  }, [sprite?.name, clampedConfig, fps, pixelated]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(jsxSnippet);
      setCopiedCode(true);
      flashNotice("info", "Copied SpriteAnimator snippet.");
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      flashNotice("error", "Could not copy to clipboard.");
    }
  };

  const introFrameCount =
    clampedConfig.loopMode === "intro-then-loop"
      ? Math.max(0, clampedConfig.loopStartFrame - 1)
      : 0;
  const loopFrameCount =
    clampedConfig.loopMode === "intro-then-loop"
      ? clampedConfig.loopEndFrame - clampedConfig.loopStartFrame + 1
      : clampedConfig.totalFrames;

  return (
    <div
      className="flex flex-col gap-6"
      onDragOver={handleDropZoneDragOver}
      onDragLeave={handleDropZoneDragLeave}
      onDrop={handleDropZoneDrop}
    >
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent-text uppercase">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Bonsai Tools
            </span>
            <span className="text-[12px] text-muted">
              100% client-side · No upload to server
            </span>
          </div>
          <h1 className="editorial-sans m-0 text-[clamp(26px,4vw,38px)] leading-[1.08] text-foreground">
            Sprite Sheet Animator
          </h1>
          <p className="m-0 max-w-[640px] text-[14.5px] leading-relaxed text-secondary">
            Drop a single sprite sheet, set the number of rows and columns, and
            preview it as a programmable animation with intro + continuous loop
            playback, FPS timing, and live frame slicing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLoadDemo}
            data-testid="sprite-load-demo"
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-sub"
          >
            <Sparkles className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
            <span>Try 24-frame demo</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            data-testid="sprite-upload-btn"
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sprite ? "Replace sprite sheet" : "Upload image"}</span>
          </button>
        </div>
      </div>

      {notice ? (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2 text-[12.5px] font-medium ${
            notice.kind === "error"
              ? "border-hanko/35 bg-hanko/10 text-hanko"
              : "border-accent/35 bg-accent-soft text-accent-text"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="sprite-file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) loadImageFile(file);
        }}
      />

      {/* Empty State Dropzone (rounded-3xl + p-4 -> rounded-lg inner) */}
      {!sprite ? (
        <div className="rounded-3xl border border-border bg-surface p-4 shadow-xs">
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex min-h-[360px] cursor-pointer flex-col items-center justify-center gap-4 rounded-lg border border-dashed px-6 py-12 text-center transition-colors ${
              dragActive
                ? "border-accent bg-accent-soft"
                : "border-border-strong bg-background/70 hover:border-accent/50 hover:bg-surface-sub/60"
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-accent/30 bg-accent-soft text-accent-text">
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
            </div>

            <div className="flex max-w-[460px] flex-col gap-1.5">
              <p className="m-0 text-[16px] font-semibold text-foreground">
                Drop your sprite sheet image here
              </p>
              <p className="m-0 text-[13.5px] leading-relaxed text-secondary">
                Upload a PNG, WebP, JPG, GIF, or SVG — or paste straight from
                your clipboard (
                <kbd className="rounded border border-border-strong bg-surface px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                  ⌘V
                </kbd>
                ). Everything renders locally in your browser.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-semibold text-white transition-colors hover:bg-accent-hover"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Choose sprite sheet</span>
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  handleLoadDemo();
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sub"
              >
                <Sparkles className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                <span>Load 24-frame Bonsai demo (1–20 once, 21–24 loop)</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Studio Workspace */
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_370px]">
          {/* Left Column: Live Animation Stage + Live Sprite Sheet Preview */}
          <div className="flex min-w-0 flex-col gap-5">
            {/* 1. Live Animation Preview Card */}
            <section className="flex flex-col gap-3 rounded-3xl border border-border bg-surface p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                    Live Animation
                  </h2>
                  <span
                    data-testid="sprite-phase-badge"
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                      !playing
                        ? "border-border-strong bg-surface-sub text-secondary"
                        : phase === "loop"
                          ? "border-accent/35 bg-accent-soft text-accent-text"
                          : phase === "done"
                            ? "border-border-strong bg-surface-sub text-foreground"
                            : "border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        !playing
                          ? "bg-muted"
                          : phase === "loop"
                            ? "animate-pulse bg-accent"
                            : phase === "done"
                              ? "bg-foreground"
                              : "animate-pulse bg-amber-500"
                      }`}
                    />
                    {phaseLabel} · Frame {currentFrame} /{" "}
                    {clampedConfig.totalFrames}
                  </span>
                </div>

                {/* Stage View Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    className="inline-flex items-center rounded-xl border border-border bg-background p-1"
                    role="group"
                    aria-label="Preview backdrop"
                  >
                    {(
                      [
                        { id: "checker", label: "Checker" },
                        { id: "dark", label: "Dark" },
                        { id: "light", label: "Light" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBackdrop(opt.id)}
                        className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                          backdrop === opt.id
                            ? "bg-surface text-foreground shadow-2xs"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div
                    className="inline-flex items-center rounded-xl border border-border bg-background p-1"
                    role="group"
                    aria-label="Preview scale"
                  >
                    {(
                      [
                        { value: null, label: "Fit" },
                        { value: 1, label: "1×" },
                        { value: 2, label: "2×" },
                        { value: 4, label: "4×" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setScale(opt.value)}
                        className={`cursor-pointer rounded-lg px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                          scale === opt.value
                            ? "bg-surface text-foreground shadow-2xs"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    aria-pressed={pixelated}
                    onClick={() => setPixelated((p) => !p)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      pixelated
                        ? "border-accent/35 bg-accent-soft text-accent-text"
                        : "border-border bg-background text-secondary hover:text-foreground"
                    }`}
                  >
                    Pixel crisp
                  </button>
                </div>
              </div>

              {/* Viewport Stage (inner radius = 24 - 16 = 8px -> rounded-lg) */}
              <div
                style={backdrop === "checker" ? CHECKER_STYLE : undefined}
                className={`relative flex h-[320px] w-full items-center justify-center overflow-hidden rounded-lg border border-border p-4 sm:h-[360px] ${
                  backdrop === "dark"
                    ? "bg-[#0d120f]"
                    : backdrop === "light"
                      ? "bg-[#faf8f4]"
                      : "bg-background"
                }`}
              >
                <SpriteAnimator
                  src={sprite.src}
                  columns={clampedConfig.columns}
                  rows={clampedConfig.rows}
                  totalFrames={clampedConfig.totalFrames}
                  fps={fps}
                  playing={playing}
                  loopMode={clampedConfig.loopMode}
                  loopStartFrame={clampedConfig.loopStartFrame}
                  loopEndFrame={clampedConfig.loopEndFrame}
                  frameOrder={clampedConfig.frameOrder}
                  pixelated={pixelated}
                  scale={scale}
                  seekFrame={seekState.frame}
                  seekNonce={seekState.nonce}
                  replayKey={replayKey}
                  onFrameChange={(frame, nextPhase) => {
                    setCurrentFrame(frame);
                    setPhase(nextPhase);
                  }}
                  onImageLoad={({ width, height }) => {
                    setSprite((prev) =>
                      prev
                        ? {
                            ...prev,
                            naturalWidth: width,
                            naturalHeight: height,
                          }
                        : prev,
                    );
                  }}
                  onComplete={() => setPlaying(false)}
                />
              </div>

              {/* Transport & Timeline Scrubber */}
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPlaying((p) => !p)}
                      data-testid="sprite-play-pause"
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-accent px-3 text-[12px] font-semibold text-white transition-colors hover:bg-accent-hover"
                    >
                      {playing ? (
                        <>
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Play</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleReplay}
                      title="Replay from Frame 1 (R)"
                      data-testid="sprite-replay"
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Replay from 1</span>
                    </button>

                    <button
                      type="button"
                      aria-label="Previous frame"
                      title="Previous frame (←)"
                      onClick={() =>
                        handleSeek(
                          currentFrame <= 1
                            ? clampedConfig.totalFrames
                            : currentFrame - 1,
                          true,
                        )
                      }
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-secondary transition-colors hover:bg-surface-sub hover:text-foreground"
                    >
                      <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      aria-label="Next frame"
                      title="Next frame (→)"
                      onClick={() =>
                        handleSeek(
                          currentFrame >= clampedConfig.totalFrames
                            ? 1
                            : currentFrame + 1,
                          true,
                        )
                      }
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-secondary transition-colors hover:bg-surface-sub hover:text-foreground"
                    >
                      <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-[11.5px] text-muted">
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {fps} fps
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {formatSeconds(clampedConfig.totalFrames, fps)} total
                    </span>
                  </div>
                </div>

                {/* Segmented Frame Scrubber */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex h-6 w-full items-center gap-[2px] overflow-hidden rounded-md bg-surface-sub p-1">
                    {Array.from(
                      { length: Math.min(clampedConfig.totalFrames, 64) },
                      (_, idx) => {
                        const f = idx + 1;
                        const isCurrent = f === currentFrame;
                        const isInLoop =
                          clampedConfig.loopMode === "intro-then-loop" &&
                          f >= clampedConfig.loopStartFrame &&
                          f <= clampedConfig.loopEndFrame;
                        const isIntro =
                          clampedConfig.loopMode === "intro-then-loop" &&
                          f < clampedConfig.loopStartFrame;

                        return (
                          <button
                            key={f}
                            type="button"
                            title={`Jump to frame ${f}${isInLoop ? " (loop)" : isIntro ? " (intro)" : ""}`}
                            onClick={() => handleSeek(f, true)}
                            className={`h-full min-w-[3px] flex-1 cursor-pointer rounded-[2px] transition-colors ${
                              isCurrent
                                ? "bg-accent ring-1 ring-foreground/40"
                                : isInLoop
                                  ? "bg-accent/40 hover:bg-accent/65"
                                  : isIntro
                                    ? "bg-amber-500/35 hover:bg-amber-500/55"
                                    : "bg-border-strong/60 hover:bg-border-strong"
                            }`}
                          />
                        );
                      },
                    )}
                  </div>

                  {clampedConfig.totalFrames > 64 ? (
                    <input
                      type="range"
                      min={1}
                      max={clampedConfig.totalFrames}
                      value={currentFrame}
                      onChange={(event) =>
                        handleSeek(Number(event.target.value), true)
                      }
                      aria-label="Scrub frame"
                      className="w-full accent-[var(--accent)]"
                    />
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                    <div className="flex items-center gap-3">
                      {clampedConfig.loopMode === "intro-then-loop" ? (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-xs bg-amber-500/60" />
                            Intro:{" "}
                            {introFrameCount > 0
                              ? `1–${clampedConfig.loopStartFrame - 1}`
                              : "None"}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-xs bg-accent/70" />
                            Loop: {clampedConfig.loopStartFrame}–
                            {clampedConfig.loopEndFrame}
                          </span>
                        </>
                      ) : (
                        <span>Frames 1–{clampedConfig.totalFrames}</span>
                      )}
                    </div>
                    <span>Space: Play/Pause · R: Replay · ←/→: Step</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Live Sprite Sheet Preview with Grid Overlay */}
            <section className="flex flex-col gap-3 rounded-3xl border border-border bg-surface p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                    Sprite Sheet Preview
                  </h2>
                  <span className="max-w-[200px] truncate rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-secondary">
                    {sprite.name}
                  </span>
                  {sprite.naturalWidth && sprite.naturalHeight ? (
                    <span className="font-mono text-[11px] text-muted tabular-nums">
                      {sprite.naturalWidth}×{sprite.naturalHeight}px
                      {cellWidth && cellHeight
                        ? ` · cell ${Math.round(cellWidth)}×${Math.round(cellHeight)}px`
                        : ""}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={showGrid}
                    onClick={() => setShowGrid((g) => !g)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      showGrid
                        ? "border-accent/35 bg-accent-soft text-accent-text"
                        : "border-border bg-background text-secondary hover:text-foreground"
                    }`}
                  >
                    <Grid3X3 className="h-3 w-3" aria-hidden="true" />
                    <span>Grid</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={showFrameNumbers}
                    disabled={!showGrid}
                    onClick={() => setShowFrameNumbers((n) => !n)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${
                      showFrameNumbers && showGrid
                        ? "border-border-strong bg-surface-sub text-foreground"
                        : "border-border bg-background text-secondary hover:text-foreground"
                    }`}
                  >
                    Frame #
                  </button>

                  <button
                    type="button"
                    aria-label="Remove image"
                    title="Remove image"
                    onClick={handleClearImage}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-sub hover:text-foreground"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {sprite.naturalWidth &&
              sprite.naturalHeight &&
              !isCleanDivision ? (
                <p className="m-0 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-800 dark:text-amber-300">
                  Heads up: {sprite.naturalWidth}×{sprite.naturalHeight}px does
                  not divide evenly by {columns}×{rows} (cell size{" "}
                  {cellWidth?.toFixed(1)}×{cellHeight?.toFixed(1)}px). Frames
                  still slice cleanly, or tweak rows/columns to match your
                  sheet.
                </p>
              ) : null}

              <div
                style={backdrop === "checker" ? CHECKER_STYLE : undefined}
                className={`relative flex max-h-[520px] items-center justify-center overflow-auto rounded-lg border p-3 transition-colors ${
                  dragActive
                    ? "border-accent bg-accent-soft/40"
                    : "border-border"
                } ${
                  backdrop === "dark"
                    ? "bg-[#0d120f]"
                    : backdrop === "light"
                      ? "bg-[#faf8f4]"
                      : "bg-background"
                }`}
              >
                <div className="relative inline-block max-w-full">
                  <img
                    src={sprite.src}
                    alt={sprite.name}
                    className={`block max-h-[460px] max-w-full select-none object-contain ${
                      pixelated ? "[image-rendering:pixelated]" : ""
                    }`}
                  />

                  {showGrid ? (
                    <div
                      data-testid="sprite-sheet-grid"
                      className="absolute inset-0 grid"
                      style={{
                        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                      }}
                    >
                      {gridCells.map((cell) => (
                        <button
                          key={`${cell.row}-${cell.col}`}
                          type="button"
                          disabled={cell.excluded}
                          title={
                            cell.excluded
                              ? `Cell ${cell.index} (excluded)`
                              : `Frame ${cell.index}${cell.inLoop ? " · Loop" : cell.isIntro ? " · Intro" : ""}`
                          }
                          onClick={() => handleSeek(cell.index, true)}
                          className={`group relative flex items-start justify-start border border-foreground/20 p-0.5 text-left transition-colors focus:outline-none ${
                            cell.excluded
                              ? "cursor-not-allowed bg-black/55 opacity-60"
                              : "cursor-pointer hover:bg-accent/10"
                          } ${
                            cell.inLoop && !cell.active
                              ? "border-accent/50 bg-accent/14"
                              : ""
                          } ${
                            cell.active
                              ? "z-10 bg-accent/25 ring-2 ring-inset ring-accent"
                              : ""
                          }`}
                        >
                          {showFrameNumbers && maxCells <= 100 ? (
                            <span
                              className={`inline-flex items-center gap-0.5 rounded px-1 py-[1px] font-mono text-[10px] leading-tight font-semibold tabular-nums ${
                                cell.active
                                  ? "bg-accent text-white"
                                  : cell.inLoop
                                    ? "bg-accent/85 text-white"
                                    : "bg-black/65 text-white/95"
                              }`}
                            >
                              {cell.index}
                              {cell.isLoopStart ? " ∞" : ""}
                            </span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>

              <p className="m-0 text-[11.5px] text-muted">
                Click any frame cell on the grid to inspect it, or drag a new
                sprite sheet anywhere onto the page to swap.
              </p>
            </section>
          </div>

          {/* Right Column: Editable Grid, FPS, Loop, and Code Controls */}
          <aside className="flex flex-col gap-5">
            {/* Card 1: Grid Dimensions */}
            <section className="flex flex-col gap-3.5 rounded-3xl border border-border bg-surface p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                  Grid Layout
                </h2>
                <span className="font-mono text-[11.5px] text-muted tabular-nums">
                  {columns} × {rows} = {maxCells} cells
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <NumberStepper
                  id="sprite-columns"
                  label="Columns"
                  value={columns}
                  min={1}
                  max={64}
                  onChange={(nextCols) => updateGridDimensions(nextCols, rows)}
                />
                <NumberStepper
                  id="sprite-rows"
                  label="Rows"
                  value={rows}
                  min={1}
                  max={64}
                  onChange={(nextRows) => updateGridDimensions(columns, nextRows)}
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {GRID_PRESETS.map((preset) => {
                  const active =
                    columns === preset.cols && rows === preset.rows;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        updateGridDimensions(preset.cols, preset.rows)
                      }
                      className={`cursor-pointer rounded-lg border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                        active
                          ? "border-accent/35 bg-accent-soft text-accent-text"
                          : "border-border bg-background text-secondary hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <NumberStepper
                  id="sprite-total-frames"
                  label="Active frames"
                  value={clampedConfig.totalFrames}
                  min={1}
                  max={maxCells}
                  onChange={handleTotalFramesChange}
                />

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11.5px] font-medium text-secondary">
                    Frame order
                  </span>
                  <div className="grid h-[34px] grid-cols-2 rounded-lg border border-border-strong bg-background p-0.5">
                    <button
                      type="button"
                      onClick={() => setFrameOrder("row-major")}
                      className={`cursor-pointer rounded-md text-[11px] font-medium transition-colors ${
                        frameOrder === "row-major"
                          ? "bg-surface text-foreground shadow-2xs"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      Row →
                    </button>
                    <button
                      type="button"
                      onClick={() => setFrameOrder("col-major")}
                      className={`cursor-pointer rounded-md text-[11px] font-medium transition-colors ${
                        frameOrder === "col-major"
                          ? "bg-surface text-foreground shadow-2xs"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      Col ↓
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Card 2: Playback, FPS & Loop Rules */}
            <section className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                  Playback &amp; Loops
                </h2>
                <span className="inline-flex items-center gap-1 font-mono text-[11.5px] font-medium text-accent-text tabular-nums">
                  <Repeat className="h-3 w-3" aria-hidden="true" />
                  {fps} FPS
                </span>
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sprite-fps-range"
                    className="text-[12px] font-medium text-secondary"
                  >
                    Frame rate (FPS)
                  </label>
                  <span className="font-mono text-[12px] font-semibold text-foreground tabular-nums">
                    {fps} fps ({Math.round(1000 / fps)} ms/frame)
                  </span>
                </div>
                <input
                  id="sprite-fps-range"
                  type="range"
                  min={1}
                  max={60}
                  value={fps}
                  onChange={(event) => setFps(Number(event.target.value))}
                  className="w-full cursor-pointer accent-[var(--accent)]"
                />
                <div className="flex items-center gap-1.5">
                  {FPS_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFps(preset)}
                      className={`flex-1 cursor-pointer rounded-md border py-1 font-mono text-[11px] font-medium transition-colors ${
                        fps === preset
                          ? "border-accent/35 bg-accent-soft text-accent-text"
                          : "border-border bg-surface text-secondary hover:text-foreground"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[11.5px] font-medium text-secondary">
                  Loop mode
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {LOOP_MODE_OPTIONS.map((opt) => {
                    const active = loopMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setLoopMode(opt.id);
                          if (opt.id === "intro-then-loop") {
                            setReplayKey((k) => k + 1);
                            setPlaying(true);
                          }
                        }}
                        className={`flex cursor-pointer flex-col gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          active
                            ? "border-accent/35 bg-accent-soft text-accent-text"
                            : "border-border bg-background text-secondary hover:border-border-strong hover:text-foreground"
                        }`}
                      >
                        <span className="text-[12px] font-semibold">
                          {opt.label}
                        </span>
                        <span className="text-[10.5px] opacity-80">
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {loopMode === "intro-then-loop" ? (
                <div className="flex flex-col gap-3 rounded-lg border border-accent/35 bg-background p-3">
                  <div className="grid grid-cols-2 gap-3">
                    <NumberStepper
                      id="sprite-loop-start"
                      label="Loop start frame"
                      value={clampedConfig.loopStartFrame}
                      min={1}
                      max={clampedConfig.loopEndFrame}
                      onChange={(val) => setLoopStartFrame(val)}
                    />
                    <NumberStepper
                      id="sprite-loop-end"
                      label="Loop end frame"
                      value={clampedConfig.loopEndFrame}
                      min={clampedConfig.loopStartFrame}
                      max={clampedConfig.totalFrames}
                      onChange={(val) => setLoopEndFrame(val)}
                    />
                  </div>

                  <div className="rounded-md bg-surface-sub px-2.5 py-2 text-[11.5px] leading-[1.5] text-secondary">
                    {introFrameCount > 0 ? (
                      <>
                        Plays frames{" "}
                        <strong className="font-mono text-foreground">
                          1–{clampedConfig.loopStartFrame - 1}
                        </strong>{" "}
                        once ({formatSeconds(introFrameCount, fps)}), then loops{" "}
                        <strong className="font-mono text-accent-text">
                          {clampedConfig.loopStartFrame}–
                          {clampedConfig.loopEndFrame}
                        </strong>{" "}
                        continuously ({formatSeconds(loopFrameCount, fps)}
                        /cycle).
                      </>
                    ) : (
                      <>
                        Loops frames{" "}
                        <strong className="font-mono text-accent-text">
                          1–{clampedConfig.loopEndFrame}
                        </strong>{" "}
                        continuously ({formatSeconds(loopFrameCount, fps)}
                        /cycle).
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleReplay}
                    className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Preview intro → loop from Frame 1</span>
                  </button>
                </div>
              ) : null}
            </section>

            {/* Card 3: Reusable Component Snippet */}
            <section className="flex flex-col gap-2.5 rounded-3xl border border-border bg-surface p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setCodeExpanded((e) => !e)}
                  className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[13px] font-semibold text-foreground"
                >
                  <Code2 className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                  <span>Component Snippet</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCodeExpanded((e) => !e)}
                    className="cursor-pointer rounded-md px-2 py-1 text-[11.5px] font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground"
                  >
                    {codeExpanded ? "Hide" : "Show"}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-strong bg-background px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:bg-surface-sub"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3 w-3 text-accent-text" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {codeExpanded ? (
                <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-[11.5px] leading-[1.55] text-secondary">
                  <code>{jsxSnippet}</code>
                </pre>
              ) : null}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
