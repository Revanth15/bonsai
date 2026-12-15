"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  COURSE_PRESETS,
  GRADING_SYSTEMS,
  calculateQuickGrade,
  calculateSegmentsGrade,
  clampNumber,
  formatGpaValue,
  formatGradeBadge,
  formatPercent,
  getGradeTier,
  getGradingSystem,
  projectCourseGrade,
  roundTo,
  type CoursePreset,
  type GradeSegment,
  type GradingSystemId,
  type ReachabilityTone,
} from "@/lib/grade-calculator";

type CalculatorMode = "segments" | "quick";

const REMAINING_WEIGHT_CHIPS = [0, 15, 20, 25, 30, 40, 50] as const;

function makeInitialSegments(preset: CoursePreset): GradeSegment[] {
  return preset.segments.map((seg, idx) => ({
    ...seg,
    id: `${preset.id}-${idx + 1}`,
  }));
}

function getToneMeta(tone: ReachabilityTone): {
  badge: string;
  badgeClass: string;
  barClass: string;
} {
  switch (tone) {
    case "locked":
      return {
        badge: "Secured",
        badgeClass: "border-accent/30 bg-accent-soft text-accent-text",
        barClass: "bg-accent",
      };
    case "comfortable":
      return {
        badge: "Comfortable",
        badgeClass: "border-accent/30 bg-accent-soft text-accent-text",
        barClass: "bg-accent",
      };
    case "achievable":
      return {
        badge: "Doable",
        badgeClass:
          "border-amber-600/30 bg-amber-500/12 text-amber-800 dark:text-amber-300",
        barClass: "bg-amber-500",
      };
    case "stretch":
      return {
        badge: "Tough",
        badgeClass: "border-hanko/35 bg-hanko/12 text-hanko",
        barClass: "bg-hanko",
      };
    case "extra-credit":
      return {
        badge: "Over 100%",
        badgeClass: "border-hanko/40 bg-hanko/15 text-hanko",
        barClass: "bg-hanko",
      };
    case "complete":
    default:
      return {
        badge: "Final",
        badgeClass: "border-accent/30 bg-accent-soft text-accent-text",
        barClass: "bg-accent",
      };
  }
}

export function GradeCalculatorTool() {
  const defaultPreset = COURSE_PRESETS[0];

  const [mode, setMode] = useState<CalculatorMode>("segments");
  const [systemId, setSystemId] = useState<GradingSystemId>("us-4.0");
  const [courseName, setCourseName] = useState("");
  const [segments, setSegments] = useState<GradeSegment[]>(() =>
    makeInitialSegments(defaultPreset),
  );
  const [nextId, setNextId] = useState(100);
  const [targetGrade, setTargetGrade] = useState<number>(90);
  const [quickCurrentGrade, setQuickCurrentGrade] = useState<number>(87.5);
  const [quickRemainingWeight, setQuickRemainingWeight] = useState<number>(30);
  const [simulatedScore, setSimulatedScore] = useState<number>(85);
  const [copied, setCopied] = useState(false);

  const system = useMemo(() => getGradingSystem(systemId), [systemId]);

  const result = useMemo(() => {
    if (mode === "quick") {
      return calculateQuickGrade({
        currentGrade: quickCurrentGrade,
        remainingWeight: quickRemainingWeight,
        targetGrade,
        system,
      });
    }
    return calculateSegmentsGrade({
      segments,
      targetGrade,
      system,
    });
  }, [
    mode,
    segments,
    quickCurrentGrade,
    quickRemainingWeight,
    targetGrade,
    system,
  ]);

  const hasRemaining = result.remainingWeight > 0;

  const remainingLabel = useMemo(() => {
    if (result.remainingNames.length === 1) {
      return result.remainingNames[0];
    }
    return `remaining (${result.remainingWeight}%)`;
  }, [result.remainingNames, result.remainingWeight]);

  const projectedGrade = useMemo(
    () => projectCourseGrade(result, simulatedScore),
    [result, simulatedScore],
  );

  const toneMeta = getToneMeta(result.tone);
  const targetTier = useMemo(
    () => getGradeTier(targetGrade, system),
    [targetGrade, system],
  );

  const handleSystemChange = useCallback((nextIdValue: GradingSystemId) => {
    setSystemId(nextIdValue);
    const nextSystem = getGradingSystem(nextIdValue);
    setTargetGrade(nextSystem.defaultTarget);
  }, []);

  const applyPreset = useCallback((preset: CoursePreset) => {
    setMode("segments");
    setSegments(makeInitialSegments(preset));
  }, []);

  const handleReset = useCallback(() => {
    setCourseName("");
    setMode("segments");
    setSystemId("us-4.0");
    setSegments(makeInitialSegments(COURSE_PRESETS[0]));
    setTargetGrade(90);
    setQuickCurrentGrade(87.5);
    setQuickRemainingWeight(30);
    setSimulatedScore(85);
  }, []);

  const addSegment = useCallback(
    (weight = 10, name?: string) => {
      setNextId((prev) => prev + 1);
      setSegments((prev) => [
        ...prev,
        {
          id: `seg-${nextId}`,
          name: name ?? `Segment ${prev.length + 1}`,
          score: null,
          weight,
        },
      ]);
    },
    [nextId],
  );

  const updateSegment = useCallback(
    (id: string, patch: Partial<Omit<GradeSegment, "id">>) => {
      setSegments((prev) =>
        prev.map((seg) => (seg.id === id ? { ...seg, ...patch } : seg)),
      );
    },
    [],
  );

  const removeSegment = useCallback((id: string) => {
    setSegments((prev) => prev.filter((seg) => seg.id !== id));
  }, []);

  const handleCopySummary = useCallback(async () => {
    const title = courseName.trim()
      ? `${courseName.trim()} (${system.shortName})`
      : `Grade Summary (${system.shortName})`;
    const lines = [title];
    if (hasRemaining) {
      lines.push(
        `Current: ${formatPercent(result.currentAverage)} (${formatGradeBadge(result.currentAverage, system)})`,
        `Target: ${formatPercent(targetGrade)} (${formatGradeBadge(targetGrade, system)})`,
        `Need on ${remainingLabel}: ${
          result.requiredScore !== null
            ? result.requiredScore <= 0
              ? "0.0% (secured)"
              : formatPercent(result.requiredScore)
            : "—"
        }`,
      );
    } else {
      lines.push(
        `Final grade: ${formatPercent(result.currentAverage)} (${formatGradeBadge(result.currentAverage, system)})`,
      );
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }, [courseName, hasRemaining, remainingLabel, result, system, targetGrade]);

  const progressFillPercent = useMemo(() => {
    if (result.requiredScore === null) return 0;
    return clampNumber(result.requiredScore, 0, 100);
  }, [result.requiredScore]);

  const targetPresets = useMemo(
    () =>
      system.targetPresetPercents.map((percent) => ({
        percent,
        tier: getGradeTier(percent, system),
      })),
    [system],
  );

  const finalGpaText = useMemo(() => {
    if (!result.currentTier) return null;
    return formatGpaValue(result.currentTier, system);
  }, [result.currentTier, system]);

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="m-0 leading-[1.05] text-foreground">
            <span className="editorial-sans text-[clamp(26px,3.8vw,38px)]">
              Grade{" "}
            </span>
            <span className="editorial-serif text-[clamp(28px,4.1vw,42px)] text-accent-text">
              Calculator
            </span>
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-sub"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-accent-text" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-secondary" />
                <span>Copy</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      {/* Main 2-column workspace */}
      <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        {/* LEFT: Inputs */}
        <div className="space-y-4">
          {/* Controls Bar: Mode + GPA System + Course Name */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="tablist"
              aria-label="Calculator mode"
              className="inline-flex rounded-xl border border-border bg-surface p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "segments"}
                onClick={() => setMode("segments")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  mode === "segments"
                    ? "bg-foreground text-background shadow-xs"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                Segments
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "quick"}
                onClick={() => setMode("quick")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  mode === "quick"
                    ? "bg-foreground text-background shadow-xs"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                Quick
              </button>
            </div>

            <Select
              value={systemId}
              onValueChange={(val) =>
                handleSystemChange(val as GradingSystemId)
              }
            >
              <SelectTrigger
                aria-label="Grading system"
                className="min-w-[180px]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GRADING_SYSTEMS.map((sys) => (
                  <SelectItem key={sys.id} value={sys.id}>
                    {sys.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <input
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="Course (optional)"
              aria-label="Course name"
              className="h-9 min-w-[140px] flex-1 rounded-lg border border-border bg-surface px-3 text-[12.5px] text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          {mode === "segments" ? (
            <>
              {/* Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                {COURSE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="cursor-pointer rounded-lg border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-secondary transition-colors hover:border-border-strong hover:bg-surface-sub hover:text-foreground"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Segments Card (rounded-3xl p-4 -> inner rounded-lg) */}
              <div className="rounded-3xl border border-border bg-surface p-4">
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <div>
                    <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                      Segments
                    </h2>
                    <p className="mt-0.5 text-[12px] text-muted">
                      Leave score blank for upcoming exams or assignments.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-[12px] font-medium ${
                      Math.abs(result.weightDeltaFrom100) < 0.01
                        ? "border-accent/30 bg-accent-soft text-accent-text"
                        : "border-amber-600/30 bg-amber-500/12 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    {result.totalWeight}%
                  </span>
                </div>

                {/* Column labels */}
                <div className="mb-1.5 hidden grid-cols-[1fr_96px_96px_32px] gap-2 px-3 text-[11px] font-medium tracking-wide text-muted uppercase sm:grid">
                  <span>Segment</span>
                  <span>Score</span>
                  <span>Weight</span>
                  <span className="sr-only">Remove</span>
                </div>

                <div className="space-y-2">
                  {segments.map((seg) => {
                    const isUngraded = seg.score === null;
                    return (
                      <div
                        key={seg.id}
                        className={`grid grid-cols-1 gap-2 rounded-lg border p-2.5 sm:grid-cols-[1fr_96px_96px_32px] sm:items-center sm:p-2 sm:pl-3 ${
                          isUngraded
                            ? "border-dashed border-border-strong bg-background/70"
                            : "border-border bg-background"
                        }`}
                      >
                        <input
                          type="text"
                          value={seg.name}
                          onChange={(e) =>
                            updateSegment(seg.id, { name: e.target.value })
                          }
                          placeholder="e.g. Midterm, Final"
                          aria-label="Segment name"
                          className="h-9 w-full rounded-md border border-transparent bg-transparent px-1.5 text-[13.5px] font-medium text-foreground placeholder:text-muted focus:border-border-strong focus:bg-surface focus:outline-none"
                        />

                        <div className="grid grid-cols-2 gap-2 sm:contents">
                          <label className="flex flex-col gap-1 sm:block">
                            <span className="text-[11px] font-medium text-muted sm:hidden">
                              Score (%)
                            </span>
                            <div className="relative">
                              <input
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={150}
                                step="any"
                                value={seg.score === null ? "" : seg.score}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  if (raw === "") {
                                    updateSegment(seg.id, { score: null });
                                  } else {
                                    const num = Number(raw);
                                    if (Number.isFinite(num)) {
                                      updateSegment(seg.id, {
                                        score: clampNumber(num, 0, 150),
                                      });
                                    }
                                  }
                                }}
                                placeholder="TBD"
                                aria-label={`${seg.name || "Segment"} score`}
                                className="h-9 w-full rounded-md border border-border-strong bg-surface pr-6 pl-2.5 font-mono text-[13px] text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
                              />
                              <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11.5px] text-muted">
                                %
                              </span>
                            </div>
                          </label>

                          <label className="flex flex-col gap-1 sm:block">
                            <span className="text-[11px] font-medium text-muted sm:hidden">
                              Weight (%)
                            </span>
                            <div className="relative">
                              <input
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={100}
                                step="any"
                                value={seg.weight}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  const num = raw === "" ? 0 : Number(raw);
                                  if (Number.isFinite(num)) {
                                    updateSegment(seg.id, {
                                      weight: clampNumber(num, 0, 100),
                                    });
                                  }
                                }}
                                aria-label={`${seg.name || "Segment"} weight`}
                                className="h-9 w-full rounded-md border border-border-strong bg-surface pr-6 pl-2.5 font-mono text-[13px] text-foreground focus:border-accent focus:outline-none"
                              />
                              <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11.5px] text-muted">
                                %
                              </span>
                            </div>
                          </label>
                        </div>

                        <div className="flex justify-end sm:contents">
                          <button
                            type="button"
                            onClick={() => removeSegment(seg.id)}
                            disabled={segments.length <= 1}
                            aria-label={`Remove ${seg.name || "segment"}`}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-sub hover:text-hanko disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Add segment + weight notice */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => addSegment()}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-background px-3 text-[12.5px] font-medium text-foreground transition-colors hover:border-accent hover:text-accent-text"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add segment</span>
                  </button>

                  {Math.abs(result.weightDeltaFrom100) >= 0.01 ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-600/25 bg-amber-500/10 px-2.5 py-1.5 text-[12px] text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {result.weightDeltaFrom100 > 0
                          ? `${result.weightDeltaFrom100}% unaccounted`
                          : `${Math.abs(result.weightDeltaFrom100)}% over 100%`}
                      </span>
                      {result.weightDeltaFrom100 > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            addSegment(result.weightDeltaFrom100, "Remaining")
                          }
                          className="cursor-pointer rounded-md bg-amber-600/15 px-2 py-0.5 font-semibold hover:bg-amber-600/25"
                        >
                          + Add {result.weightDeltaFrom100}%
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            /* Quick Mode Card */
            <div className="rounded-3xl border border-border bg-surface p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-background p-3.5">
                  <label
                    htmlFor="quick-current-grade"
                    className="block text-[12.5px] font-semibold text-foreground"
                  >
                    Current grade
                  </label>
                  <div className="relative mt-2">
                    <input
                      id="quick-current-grade"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={150}
                      step="any"
                      value={quickCurrentGrade}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (Number.isFinite(num)) {
                          setQuickCurrentGrade(clampNumber(num, 0, 150));
                        }
                      }}
                      className="h-10 w-full rounded-md border border-border-strong bg-surface pr-7 pl-3 font-mono text-[16px] font-semibold text-foreground focus:border-accent focus:outline-none"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-[13px] text-muted">
                      %
                    </span>
                  </div>
                  <div className="mt-2 font-mono text-[12px] text-secondary">
                    {formatGradeBadge(quickCurrentGrade, system)} ·{" "}
                    {Math.max(0, roundTo(100 - quickRemainingWeight, 1))}% done
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-background p-3.5">
                  <label
                    htmlFor="quick-remaining-weight"
                    className="block text-[12.5px] font-semibold text-foreground"
                  >
                    Remaining weight
                  </label>
                  <div className="relative mt-2">
                    <input
                      id="quick-remaining-weight"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step="any"
                      value={quickRemainingWeight}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const num = raw === "" ? 0 : Number(raw);
                        if (Number.isFinite(num)) {
                          setQuickRemainingWeight(clampNumber(num, 0, 100));
                        }
                      }}
                      className="h-10 w-full rounded-md border border-border-strong bg-surface pr-7 pl-3 font-mono text-[16px] font-semibold text-foreground focus:border-accent focus:outline-none"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-[13px] text-muted">
                      %
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {REMAINING_WEIGHT_CHIPS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setQuickRemainingWeight(w)}
                        className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                          quickRemainingWeight === w
                            ? "border-accent bg-accent-soft text-accent-text"
                            : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
                        }`}
                      >
                        {w}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Target Grade Card (only relevant when ungraded weight remains) */}
          {hasRemaining ? (
            <div className="rounded-3xl border border-border bg-surface p-5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="target-course-grade"
                  className="text-[13px] font-semibold text-foreground"
                >
                  Target grade
                </label>
                <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[11.5px] font-semibold text-accent-text">
                  {system.id === "percent"
                    ? formatPercent(targetGrade, 0)
                    : formatGradeBadge(targetGrade, system)}
                </span>
              </div>

              <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative w-full sm:w-28">
                  <input
                    id="target-course-grade"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={120}
                    step="any"
                    value={targetGrade}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const num = raw === "" ? 0 : Number(raw);
                      if (Number.isFinite(num)) {
                        setTargetGrade(clampNumber(num, 0, 120));
                      }
                    }}
                    className="h-9 w-full rounded-md border border-border-strong bg-background pr-7 pl-2.5 font-mono text-[15px] font-semibold text-foreground focus:border-accent focus:outline-none"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-[12.5px] text-muted">
                    %
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {targetPresets.map(({ percent, tier }) => (
                    <button
                      key={percent}
                      type="button"
                      onClick={() => setTargetGrade(percent)}
                      className={`cursor-pointer rounded-md border px-2 py-1 font-mono text-[11.5px] font-medium transition-colors ${
                        targetGrade === percent
                          ? "border-accent bg-accent-soft text-accent-text"
                          : "border-border bg-background text-secondary hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      {system.id === "percent"
                        ? `${percent}%`
                        : `${tier.label} (${percent}%)`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* RIGHT: Live Results */}
        <div className="space-y-4 lg:sticky lg:top-20">
          {/* Primary Result Card */}
          <div className="rounded-3xl border border-border bg-surface p-4">
            {hasRemaining ? (
              <>
                <div className="rounded-lg border border-border bg-background p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold tracking-wide text-muted uppercase">
                      Need on {remainingLabel}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${toneMeta.badgeClass}`}
                    >
                      {toneMeta.badge}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-baseline gap-2.5">
                    <span className="editorial-sans font-mono text-[clamp(36px,5.5vw,50px)] leading-none tracking-tight text-foreground">
                      {result.requiredScore !== null
                        ? result.requiredScore <= 0
                          ? "0.0%"
                          : formatPercent(result.requiredScore)
                        : "—"}
                    </span>
                    <span className="text-[13px] text-secondary">
                      for{" "}
                      <strong className="font-semibold text-foreground">
                        {system.id === "percent"
                          ? formatPercent(targetGrade, 0)
                          : `${targetTier.label} (${targetGrade}%)`}
                      </strong>
                    </span>
                  </div>

                  <div className="mt-3.5">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-sub">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${toneMeta.barClass}`}
                        style={{ width: `${progressFillPercent}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* 3 Mini Metrics */}
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] font-medium text-muted">
                      Current
                    </div>
                    <div className="mt-0.5 font-mono text-[14.5px] font-semibold text-foreground">
                      {formatPercent(result.currentAverage)}
                    </div>
                    <div className="font-mono text-[11px] text-secondary">
                      {formatGradeBadge(result.currentAverage, system)}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] font-medium text-muted">
                      Max
                    </div>
                    <div className="mt-0.5 font-mono text-[14.5px] font-semibold text-accent-text">
                      {formatPercent(result.maxPossibleGrade)}
                    </div>
                    <div className="font-mono text-[11px] text-secondary">
                      {formatGradeBadge(result.maxPossibleGrade, system)}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] font-medium text-muted">
                      Min
                    </div>
                    <div className="mt-0.5 font-mono text-[14.5px] font-semibold text-foreground">
                      {formatPercent(result.minPossibleGrade)}
                    </div>
                    <div className="font-mono text-[11px] text-secondary">
                      {formatGradeBadge(result.minPossibleGrade, system)}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* All segments graded (no finals / complete course) */
              <>
                <div className="rounded-lg border border-border bg-background p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold tracking-wide text-muted uppercase">
                      Final grade
                    </span>
                    <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-soft px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-accent-text">
                      {formatGradeBadge(result.currentAverage, system)}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-baseline gap-3">
                    <span className="editorial-sans font-mono text-[clamp(38px,5.8vw,52px)] leading-none tracking-tight text-foreground">
                      {formatPercent(result.currentAverage)}
                    </span>
                    {finalGpaText ? (
                      <span className="font-mono text-[14px] font-medium text-secondary">
                        {finalGpaText}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] font-medium text-muted">
                      Grade
                    </div>
                    <div className="mt-0.5 font-mono text-[14.5px] font-semibold text-accent-text">
                      {result.currentTier ? result.currentTier.label : "—"}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] font-medium text-muted">
                      {system.maxGpa !== null || system.inverted
                        ? "GPA"
                        : "Scale"}
                    </div>
                    <div className="mt-0.5 font-mono text-[14.5px] font-semibold text-foreground">
                      {finalGpaText ?? system.shortName}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="text-[11px] font-medium text-muted">
                      Graded
                    </div>
                    <div className="mt-0.5 font-mono text-[14.5px] font-semibold text-foreground">
                      {result.gradedWeight}%
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* What-if Simulator (only when remaining work exists) */}
          {hasRemaining ? (
            <div className="rounded-3xl border border-border bg-surface p-5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="what-if-slider"
                  className="text-[13px] font-semibold text-foreground"
                >
                  What if I score
                </label>
                <span className="font-mono text-[13px] font-semibold text-accent-text">
                  {simulatedScore}%
                </span>
              </div>

              <input
                id="what-if-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={simulatedScore}
                onChange={(e) => setSimulatedScore(Number(e.target.value))}
                className="mt-2.5 w-full cursor-pointer accent-accent"
              />

              <div className="mt-2.5 flex items-center justify-between rounded-lg bg-background px-3 py-2 text-[12.5px]">
                <span className="text-secondary">Course grade</span>
                <span className="font-mono font-semibold text-foreground">
                  {formatPercent(projectedGrade)}{" "}
                  <span className="ml-1 text-accent-text">
                    ({formatGradeBadge(projectedGrade, system)})
                  </span>
                </span>
              </div>
            </div>
          ) : null}

          {/* Grade Targets / Scale Reference */}
          <div className="rounded-3xl border border-border bg-surface p-4">
            <div className="mb-2 flex items-center justify-between px-1">
              <h3 className="m-0 text-[13.5px] font-semibold text-foreground">
                {hasRemaining ? "Targets" : system.shortName}
              </h3>
              <span className="font-mono text-[11px] text-muted">
                {hasRemaining ? "Needed" : "Min %"}
              </span>
            </div>
            <div className="overflow-hidden rounded-lg border border-border bg-background">
              <div className="divide-y divide-border">
                {result.tierMatrix.map((row) => {
                  const isActive = hasRemaining
                    ? Math.abs(targetGrade - row.minPercent) < 0.05
                    : result.currentTier?.label === row.label;

                  const rightText = hasRemaining
                    ? row.requiredScore === null
                      ? "—"
                      : row.requiredScore <= 0
                        ? "Secured"
                        : formatPercent(row.requiredScore)
                    : `${row.minPercent}%+`;

                  return (
                    <button
                      key={`${row.label}-${row.minPercent}`}
                      type="button"
                      disabled={!hasRemaining}
                      onClick={() => hasRemaining && setTargetGrade(row.minPercent)}
                      className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-[12.5px] transition-colors ${
                        hasRemaining
                          ? "cursor-pointer hover:bg-surface-sub"
                          : "cursor-default"
                      } ${isActive ? "bg-accent-soft/70" : ""}`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`inline-flex min-w-8 justify-center rounded px-1.5 py-0.5 font-mono text-[11.5px] font-semibold ${
                            isActive
                              ? "bg-accent text-white"
                              : "bg-surface-sub text-foreground"
                          }`}
                        >
                          {row.label}
                        </span>
                        {hasRemaining ? (
                          <span className="font-mono text-[11.5px] text-muted">
                            {row.minPercent}%+
                          </span>
                        ) : null}
                        {row.gpa !== null && !system.inverted ? (
                          <span className="font-mono text-[11.5px] text-muted">
                            {row.gpa.toFixed(1)}
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={`font-mono font-medium ${
                          hasRemaining && row.tone === "extra-credit"
                            ? "text-hanko"
                            : hasRemaining &&
                                (row.tone === "locked" ||
                                  row.tone === "comfortable")
                              ? "text-accent-text"
                              : "text-foreground"
                        }`}
                      >
                        {rightText}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Compact Bonsai CTA */}
      <section className="forest-band flex flex-col items-start justify-between gap-4 overflow-hidden rounded-3xl border border-white/10 px-6 py-5 sm:flex-row sm:items-center">
        <div>
          <p className="m-0 text-[15px] font-semibold text-[#f3f1eb]">
            Want to hit your target grade?
          </p>
          <p className="mt-0.5 mb-0 text-[13px] text-[#f3f1eb]/70">
            Practice exams, flashcards, and weak-topic drills in a Bonsai Space.
          </p>
        </div>
        <a
          href={APP_URLS.signup}
          className="group inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#2ea06a] px-4 text-[13px] font-semibold text-white no-underline transition-colors hover:bg-[#38b57a]"
        >
          <span>Try Bonsai free</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </a>
      </section>
    </div>
  );
}
