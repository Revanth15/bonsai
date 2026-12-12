"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  Copy,
  Flame,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import {
  SYLLABUS_PRESETS,
  TARGET_PRESETS,
  calculateQuickFinalGrade,
  calculateWeightedFinalGrade,
  clampNumber,
  formatPercent,
  getLetterGrade,
  projectCourseGrade,
  roundTo,
  type GradeCategory,
  type ReachabilityTone,
  type SyllabusPreset,
} from "@/lib/grade-calculator";

type CalculatorMode = "syllabus" | "quick";

const FINAL_WEIGHT_CHIPS = [15, 20, 25, 30, 40, 50] as const;

function makeInitialCategories(preset: SyllabusPreset): GradeCategory[] {
  return preset.categories.map((cat, idx) => ({
    ...cat,
    id: `${preset.id}-${idx + 1}`,
  }));
}

function getToneCopy(tone: ReachabilityTone): {
  badge: string;
  summary: string;
  badgeClass: string;
  barClass: string;
} {
  switch (tone) {
    case "locked":
      return {
        badge: "Already secured",
        summary: "Even a 0% on the final keeps you at or above your target.",
        badgeClass:
          "border-accent/30 bg-accent-soft text-accent-text",
        barClass: "bg-accent",
      };
    case "comfortable":
      return {
        badge: "Comfortable range",
        summary: "Steady review and a practice run should lock this in.",
        badgeClass:
          "border-accent/30 bg-accent-soft text-accent-text",
        barClass: "bg-accent",
      };
    case "achievable":
      return {
        badge: "Solid push needed",
        summary: "Very doable—focus your study time on weak topics first.",
        badgeClass:
          "border-amber-600/30 bg-amber-500/12 text-amber-800 dark:text-amber-300",
        barClass: "bg-amber-500",
      };
    case "stretch":
      return {
        badge: "High-stakes final",
        summary: "You need a near-peak performance. Drill missed concepts hard.",
        badgeClass:
          "border-hanko/35 bg-hanko/12 text-hanko",
        barClass: "bg-hanko",
      };
    case "extra-credit":
      return {
        badge: "Over 100% needed",
        summary:
          "Requires extra credit, a curve, or adjusting your target grade.",
        badgeClass:
          "border-hanko/40 bg-hanko/15 text-hanko",
        barClass: "bg-hanko",
      };
    case "invalid":
    default:
      return {
        badge: "Enter final weight",
        summary: "Set a final exam weight greater than 0% to calculate.",
        badgeClass: "border-border bg-surface-sub text-muted",
        barClass: "bg-muted",
      };
  }
}

export function GradeCalculatorTool() {
  const defaultPreset = SYLLABUS_PRESETS[0];

  const [mode, setMode] = useState<CalculatorMode>("syllabus");
  const [courseName, setCourseName] = useState("");
  const [categories, setCategories] = useState<GradeCategory[]>(() =>
    makeInitialCategories(defaultPreset),
  );
  const [nextId, setNextId] = useState(100);
  const [finalWeight, setFinalWeight] = useState<number>(
    defaultPreset.finalWeight,
  );
  const [targetGrade, setTargetGrade] = useState<number>(
    defaultPreset.targetGrade,
  );
  const [quickCurrentGrade, setQuickCurrentGrade] = useState<number>(87.5);
  const [simulatedFinal, setSimulatedFinal] = useState<number>(85);
  const [copied, setCopied] = useState(false);

  const result = useMemo(() => {
    if (mode === "quick") {
      return calculateQuickFinalGrade({
        currentGrade: quickCurrentGrade,
        finalWeight,
        targetGrade,
      });
    }
    return calculateWeightedFinalGrade({
      categories,
      finalWeight,
      targetGrade,
    });
  }, [mode, categories, quickCurrentGrade, finalWeight, targetGrade]);

  const projectedGrade = useMemo(
    () => projectCourseGrade(result, simulatedFinal),
    [result, simulatedFinal],
  );

  const toneMeta = getToneCopy(result.tone);

  const applyPreset = useCallback((preset: SyllabusPreset) => {
    setMode("syllabus");
    setCategories(makeInitialCategories(preset));
    setFinalWeight(preset.finalWeight);
    setTargetGrade(preset.targetGrade);
  }, []);

  const handleReset = useCallback(() => {
    setCourseName("");
    applyPreset(SYLLABUS_PRESETS[0]);
    setQuickCurrentGrade(87.5);
    setSimulatedFinal(85);
  }, [applyPreset]);

  const addCategory = useCallback(() => {
    setNextId((prev) => prev + 1);
    setCategories((prev) => [
      ...prev,
      {
        id: `cat-${nextId}`,
        name: `Category ${prev.length + 1}`,
        score: 85,
        weight: 10,
      },
    ]);
  }, [nextId]);

  const updateCategory = useCallback(
    (id: string, patch: Partial<Omit<GradeCategory, "id">>) => {
      setCategories((prev) =>
        prev.map((cat) => (cat.id === id ? { ...cat, ...patch } : cat)),
      );
    },
    [],
  );

  const removeCategory = useCallback((id: string) => {
    setCategories((prev) => prev.filter((cat) => cat.id !== id));
  }, []);

  const suggestedFinalWeight = useMemo(() => {
    const remaining = roundTo(100 - result.courseworkWeight, 1);
    return remaining > 0 && remaining <= 100 ? remaining : null;
  }, [result.courseworkWeight]);

  const handleCopySummary = useCallback(async () => {
    const heading = courseName.trim()
      ? `${courseName.trim()} — Final Grade Plan`
      : "Weighted Final Grade Plan";
    const lines = [
      heading,
      `Current standing: ${formatPercent(result.currentAverage)} (${result.currentLetter ?? "—"})`,
      `Final exam weight: ${result.finalWeight}%`,
      `Target course grade: ${formatPercent(targetGrade)} (${getLetterGrade(targetGrade)})`,
      `Required final exam score: ${
        result.requiredFinalScore !== null
          ? result.requiredFinalScore <= 0
            ? "0.0% (already secured)"
            : formatPercent(result.requiredFinalScore)
          : "—"
      }`,
      `Max possible grade (100% final): ${formatPercent(result.maxPossibleGrade)}`,
      "",
      "Calculated with Bonsai · https://mybonsai.space/tools/grade-calculator",
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }, [courseName, result, targetGrade]);

  const progressFillPercent = useMemo(() => {
    if (result.requiredFinalScore === null) return 0;
    return clampNumber(result.requiredFinalScore, 0, 100);
  }, [result.requiredFinalScore]);

  const ctaHeadline = useMemo(() => {
    const label = courseName.trim() ? `for ${courseName.trim()}` : "on your final";
    if (
      result.requiredFinalScore !== null &&
      result.requiredFinalScore > 0 &&
      result.requiredFinalScore <= 100
    ) {
      return `Need ${formatPercent(result.requiredFinalScore)} ${label}? Turn that target into a study plan.`;
    }
    if (result.requiredFinalScore !== null && result.requiredFinalScore > 100) {
      return `Aiming high ${label}? Close weak topics fast inside a Bonsai Space.`;
    }
    return "Track exam readiness and fix weak topics inside a Bonsai Space.";
  }, [courseName, result.requiredFinalScore]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[12px] font-medium text-secondary">
            <Calculator className="h-3.5 w-3.5 text-accent-text" />
            <span>Zero-signup utility · Free forever</span>
          </div>
          <h1 className="m-0 leading-[1.03] text-foreground">
            <span className="editorial-sans text-[clamp(30px,4.4vw,46px)]">
              Weighted Exam &amp;{" "}
            </span>
            <span className="editorial-serif text-[clamp(34px,4.8vw,52px)] text-accent-text">
              Final Grade Calculator
            </span>
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-secondary">
            Plug in your current grades and syllabus weights to find the exact
            final exam score you need — and preview every letter grade scenario
            instantly.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-sub"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-accent-text" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-secondary" />
                <span>Copy summary</span>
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
      <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        {/* LEFT: Inputs */}
        <div className="space-y-5">
          {/* Mode toggle + course name */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Calculator input mode"
              className="inline-flex rounded-xl border border-border bg-surface p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "syllabus"}
                onClick={() => setMode("syllabus")}
                className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  mode === "syllabus"
                    ? "bg-foreground text-background shadow-xs"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                Syllabus breakdown
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "quick"}
                onClick={() => setMode("quick")}
                className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  mode === "quick"
                    ? "bg-foreground text-background shadow-xs"
                    : "text-secondary hover:text-foreground"
                }`}
              >
                Quick current grade
              </button>
            </div>

            <input
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="Course name (optional, e.g. BIO 201)"
              aria-label="Course name"
              className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-[13px] text-foreground placeholder:text-muted focus:border-accent focus:outline-none sm:w-64"
            />
          </div>

          {mode === "syllabus" ? (
            <>
              {/* Syllabus Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[12px] font-medium text-muted">
                  Templates:
                </span>
                {SYLLABUS_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    title={preset.description}
                    className="cursor-pointer rounded-lg border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-secondary transition-colors hover:border-border-strong hover:bg-surface-sub hover:text-foreground"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Coursework Categories Card (rounded-3xl p-4 -> inner rounded-lg) */}
              <div className="rounded-3xl border border-border bg-surface p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                  <div>
                    <h2 className="m-0 text-[15px] font-semibold text-foreground">
                      Current grades &amp; syllabus weights
                    </h2>
                    <p className="mt-0.5 text-[12.5px] text-muted">
                      Add graded categories from your syllabus. Leave score blank
                      if ungraded.
                    </p>
                  </div>
                  <span
                    className={`rounded-lg border px-2.5 py-1 font-mono text-[12px] font-medium ${
                      Math.abs(result.weightDeltaFrom100) < 0.01
                        ? "border-accent/30 bg-accent-soft text-accent-text"
                        : "border-amber-600/30 bg-amber-500/12 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    {result.courseworkWeight}% + {result.finalWeight}% final ={" "}
                    {result.totalSyllabusWeight}%
                  </span>
                </div>

                {/* Column labels on desktop */}
                <div className="mb-1.5 hidden grid-cols-[1fr_92px_92px_72px_32px] gap-2 px-3 text-[11px] font-medium tracking-wide text-muted uppercase sm:grid">
                  <span>Category</span>
                  <span>Score (%)</span>
                  <span>Weight (%)</span>
                  <span className="text-right">Earned</span>
                  <span className="sr-only">Remove</span>
                </div>

                <div className="space-y-2">
                  {categories.map((cat) => {
                    const earnedPts =
                      cat.score !== null && Number.isFinite(cat.score)
                        ? (cat.score * cat.weight) / 100
                        : null;
                    return (
                      <div
                        key={cat.id}
                        className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-background p-2.5 sm:grid-cols-[1fr_92px_92px_72px_32px] sm:items-center sm:p-2 sm:pl-3"
                      >
                        <input
                          type="text"
                          value={cat.name}
                          onChange={(e) =>
                            updateCategory(cat.id, { name: e.target.value })
                          }
                          placeholder="e.g. Midterm 1"
                          aria-label="Category name"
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
                                value={cat.score === null ? "" : cat.score}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  if (raw === "") {
                                    updateCategory(cat.id, { score: null });
                                  } else {
                                    const num = Number(raw);
                                    if (Number.isFinite(num)) {
                                      updateCategory(cat.id, {
                                        score: clampNumber(num, 0, 150),
                                      });
                                    }
                                  }
                                }}
                                placeholder="—"
                                aria-label={`${cat.name || "Category"} score percentage`}
                                className="h-9 w-full rounded-md border border-border-strong bg-surface pr-6 pl-2.5 font-mono text-[13px] text-foreground focus:border-accent focus:outline-none"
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
                                value={cat.weight}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  const num = raw === "" ? 0 : Number(raw);
                                  if (Number.isFinite(num)) {
                                    updateCategory(cat.id, {
                                      weight: clampNumber(num, 0, 100),
                                    });
                                  }
                                }}
                                aria-label={`${cat.name || "Category"} weight percentage`}
                                className="h-9 w-full rounded-md border border-border-strong bg-surface pr-6 pl-2.5 font-mono text-[13px] text-foreground focus:border-accent focus:outline-none"
                              />
                              <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11.5px] text-muted">
                                %
                              </span>
                            </div>
                          </label>
                        </div>

                        <div className="flex items-center justify-between sm:contents">
                          <span className="font-mono text-[12px] text-secondary sm:text-right">
                            {earnedPts !== null
                              ? `+${earnedPts.toFixed(1)}`
                              : "ungraded"}
                          </span>

                          <button
                            type="button"
                            onClick={() => removeCategory(cat.id)}
                            disabled={categories.length <= 1}
                            aria-label={`Remove ${cat.name || "category"}`}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-sub hover:text-hanko disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Add category + weight warning */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={addCategory}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-background px-3.5 text-[12.5px] font-medium text-foreground transition-colors hover:border-accent hover:text-accent-text"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add syllabus category</span>
                  </button>

                  {Math.abs(result.weightDeltaFrom100) >= 0.01 ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-600/25 bg-amber-500/10 px-3 py-1.5 text-[12px] text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {result.weightDeltaFrom100 > 0
                          ? `Weights total ${result.totalSyllabusWeight}% (${result.weightDeltaFrom100}% unaccounted).`
                          : `Weights total ${result.totalSyllabusWeight}% (${Math.abs(result.weightDeltaFrom100)}% over 100%).`}
                      </span>
                      {suggestedFinalWeight !== null ? (
                        <button
                          type="button"
                          onClick={() => setFinalWeight(suggestedFinalWeight)}
                          className="cursor-pointer rounded-md bg-amber-600/15 px-2 py-0.5 font-semibold underline decoration-dotted underline-offset-2 hover:bg-amber-600/25"
                        >
                          Set final to {suggestedFinalWeight}%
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
              <div className="mb-3 px-1">
                <h2 className="m-0 text-[15px] font-semibold text-foreground">
                  Current overall grade
                </h2>
                <p className="mt-0.5 text-[12.5px] text-muted">
                  Already know your current average from Canvas or Blackboard?
                  Enter it directly.
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background p-4">
                <label
                  htmlFor="quick-current-grade"
                  className="block text-[12px] font-medium text-secondary"
                >
                  Current grade before the final (%)
                </label>
                <div className="mt-2 flex items-center gap-3">
                  <div className="relative w-36">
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
                      className="h-11 w-full rounded-lg border border-border-strong bg-surface pr-7 pl-3 font-mono text-[18px] font-semibold text-foreground focus:border-accent focus:outline-none"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-[14px] text-muted">
                      %
                    </span>
                  </div>
                  <span className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-[13px] font-semibold text-secondary">
                    {getLetterGrade(quickCurrentGrade)} standing ·{" "}
                    {Math.max(0, roundTo(100 - finalWeight, 1))}% of course
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Final Exam Weight & Target Grade Card (rounded-3xl p-4 -> inner rounded-lg) */}
          <div className="rounded-3xl border border-border bg-surface p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Final Exam Weight */}
              <div className="rounded-lg border border-border bg-background p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="final-exam-weight"
                    className="text-[12.5px] font-semibold text-foreground"
                  >
                    Final exam weight
                  </label>
                  <span className="font-mono text-[12px] text-muted">
                    of course
                  </span>
                </div>
                <div className="relative mt-2">
                  <input
                    id="final-exam-weight"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step="any"
                    value={finalWeight}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const num = raw === "" ? 0 : Number(raw);
                      if (Number.isFinite(num)) {
                        setFinalWeight(clampNumber(num, 0, 100));
                      }
                    }}
                    className="h-10 w-full rounded-md border border-border-strong bg-surface pr-7 pl-3 font-mono text-[16px] font-semibold text-foreground focus:border-accent focus:outline-none"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-[13px] text-muted">
                    %
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {FINAL_WEIGHT_CHIPS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setFinalWeight(w)}
                      className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11.5px] font-medium transition-colors ${
                        finalWeight === w
                          ? "border-accent bg-accent-soft text-accent-text"
                          : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      {w}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Course Grade */}
              <div className="rounded-lg border border-border bg-background p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="target-course-grade"
                    className="text-[12.5px] font-semibold text-foreground"
                  >
                    Target course grade
                  </label>
                  <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[11.5px] font-semibold text-accent-text">
                    {getLetterGrade(targetGrade)}
                  </span>
                </div>
                <div className="relative mt-2">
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
                    className="h-10 w-full rounded-md border border-border-strong bg-surface pr-7 pl-3 font-mono text-[16px] font-semibold text-foreground focus:border-accent focus:outline-none"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-[13px] text-muted">
                    %
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {TARGET_PRESETS.map((preset) => (
                    <button
                      key={preset.letter}
                      type="button"
                      onClick={() => setTargetGrade(preset.percent)}
                      className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11.5px] font-medium transition-colors ${
                        targetGrade === preset.percent
                          ? "border-accent bg-accent-soft text-accent-text"
                          : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      {preset.letter} ({preset.percent}%)
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Live Results, Simulator & Letter Matrix */}
        <div className="space-y-5 lg:sticky lg:top-20">
          {/* Primary Result Card */}
          <div className="rounded-3xl border border-border bg-surface p-4">
            <div className="rounded-lg border border-border bg-background p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-semibold tracking-wide text-muted uppercase">
                  Required final exam score
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold ${toneMeta.badgeClass}`}
                >
                  {toneMeta.badge}
                </span>
              </div>

              <div className="mt-3 flex items-baseline gap-3">
                <span className="editorial-sans font-mono text-[clamp(40px,6vw,54px)] leading-none tracking-tight text-foreground">
                  {result.requiredFinalScore !== null
                    ? result.requiredFinalScore <= 0
                      ? "0.0%"
                      : formatPercent(result.requiredFinalScore)
                    : "—"}
                </span>
                <span className="text-[13.5px] text-secondary">
                  for a{" "}
                  <strong className="font-semibold text-foreground">
                    {formatPercent(targetGrade)} ({getLetterGrade(targetGrade)})
                  </strong>
                </span>
              </div>

              {/* Visual scale bar */}
              <div className="mt-4">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-sub">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${toneMeta.barClass}`}
                    style={{ width: `${progressFillPercent}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between font-mono text-[10.5px] text-muted">
                  <span>0%</span>
                  <span>50%</span>
                  <span>75%</span>
                  <span>90%</span>
                  <span>100%</span>
                </div>
              </div>

              <p className="mt-3 mb-0 text-[13px] leading-relaxed text-secondary">
                {toneMeta.summary}
              </p>
            </div>

            {/* 3 Mini Metrics */}
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted">
                  Current standing
                </div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-foreground">
                  {formatPercent(result.currentAverage)}
                </div>
                <div className="text-[11px] text-secondary">
                  {result.currentLetter ?? "No scores"}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted">
                  Max possible
                </div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-accent-text">
                  {formatPercent(result.maxPossibleGrade)}
                </div>
                <div className="text-[11px] text-secondary">
                  {result.maxPossibleGrade !== null
                    ? `${getLetterGrade(result.maxPossibleGrade)} at 100%`
                    : "—"}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted">
                  Floor (0% final)
                </div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-foreground">
                  {formatPercent(result.minPossibleGrade)}
                </div>
                <div className="text-[11px] text-secondary">
                  {result.minPossibleGrade !== null
                    ? getLetterGrade(result.minPossibleGrade)
                    : "—"}
                </div>
              </div>
            </div>
          </div>

          {/* What-if Simulator Card */}
          <div className="rounded-3xl border border-border bg-surface p-4">
            <div className="rounded-lg border border-border bg-background p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="what-if-final-slider"
                  className="text-[13px] font-semibold text-foreground"
                >
                  What-if final exam simulator
                </label>
                <span className="font-mono text-[13px] font-semibold text-accent-text">
                  {simulatedFinal}% on final
                </span>
              </div>

              <input
                id="what-if-final-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={simulatedFinal}
                onChange={(e) => setSimulatedFinal(Number(e.target.value))}
                className="mt-3 w-full cursor-pointer accent-accent"
              />

              <div className="mt-2.5 flex items-center justify-between rounded-md bg-surface-sub px-3 py-2 text-[13px]">
                <span className="text-secondary">Projected course grade</span>
                <span className="font-mono font-semibold text-foreground">
                  {formatPercent(projectedGrade)}{" "}
                  <span className="ml-1 text-accent-text">
                    ({projectedGrade !== null ? getLetterGrade(projectedGrade) : "—"})
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* Letter Grade Matrix Card */}
          <div className="rounded-3xl border border-border bg-surface p-4">
            <div className="mb-2.5 flex items-center justify-between px-1">
              <h3 className="m-0 text-[14px] font-semibold text-foreground">
                Every letter grade scenario
              </h3>
              <span className="text-[11.5px] text-muted">
                Click a row to set target
              </span>
            </div>
            <div className="overflow-hidden rounded-lg border border-border bg-background">
              <div className="divide-y divide-border">
                {result.letterMatrix.map((row) => {
                  const isActive =
                    Math.abs(targetGrade - row.targetPercent) < 0.05;
                  const reqDisplay =
                    row.requiredFinal === null
                      ? "—"
                      : row.requiredFinal <= 0
                        ? "Secured"
                        : row.requiredFinal > 100
                          ? `${formatPercent(row.requiredFinal)} (extra credit)`
                          : formatPercent(row.requiredFinal);
                  return (
                    <button
                      key={row.letter}
                      type="button"
                      onClick={() => setTargetGrade(row.targetPercent)}
                      className={`flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-[12.5px] transition-colors hover:bg-surface-sub ${
                        isActive ? "bg-accent-soft/70" : ""
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`inline-flex w-7 justify-center rounded font-mono text-[12px] font-semibold ${
                            isActive
                              ? "bg-accent text-white"
                              : "bg-surface-sub text-foreground"
                          }`}
                        >
                          {row.letter}
                        </span>
                        <span className="font-mono text-muted">
                          {row.targetPercent}%+
                        </span>
                      </span>
                      <span
                        className={`font-mono font-medium ${
                          row.tone === "extra-credit"
                            ? "text-hanko"
                            : row.tone === "locked" || row.tone === "comfortable"
                              ? "text-accent-text"
                              : "text-foreground"
                        }`}
                      >
                        {reqDisplay}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Contextual Bonsai Space CTA (forest-band rounded-3xl p-4 -> inner rounded-lg) */}
      <section className="forest-band relative overflow-hidden rounded-3xl border border-white/10 p-4 shadow-[var(--shadow-window)]">
        <div className="relative rounded-lg border border-white/10 bg-white/[0.03] p-5 sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full opacity-35 blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(143,212,176,0.45) 0%, transparent 70%)",
            }}
          />

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#8fd4b0]/25 bg-[#8fd4b0]/10 px-3 py-1 text-[12px] font-medium text-[#9be0bc]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Bonsai Space · Exam Readiness</span>
              </div>
              <h2 className="m-0 leading-[1.1] text-[#f3f1eb]">
                <span className="editorial-sans text-[clamp(24px,3.2vw,34px)]">
                  {ctaHeadline}
                </span>
              </h2>
              <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-[#f3f1eb]/75">
                Knowing the score you need is step one. Open a{" "}
                <strong className="font-semibold text-white">
                  Bonsai Space
                </strong>{" "}
                for your class to track exam readiness across practice tests,
                automatically log missed concepts in your Mistake Bank, and
                drill weak topics until finals day.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <a
                  href={APP_URLS.signup}
                  className="group inline-flex h-11 items-center gap-2 rounded-full bg-[#2ea06a] px-6 text-[14px] font-semibold text-white no-underline transition-all hover:bg-[#38b57a]"
                >
                  <span>Track readiness in a Bonsai Space</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </a>
                <Link
                  href="/"
                  className="inline-flex h-11 items-center rounded-full border border-white/15 bg-white/[0.06] px-5 text-[13.5px] font-medium text-[#f3f1eb] no-underline transition-colors hover:bg-white/[0.12]"
                >
                  See how Bonsai works
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:w-[340px] lg:grid-cols-1">
              <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-3">
                <Target className="mt-0.5 h-4 w-4 shrink-0 text-[#8fd4b0]" />
                <div>
                  <div className="text-[13px] font-semibold text-white">
                    Timed exam simulations
                  </div>
                  <div className="text-[12px] text-[#f3f1eb]/65">
                    Measure readiness before test day with unlimited practice.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-3">
                <Flame className="mt-0.5 h-4 w-4 shrink-0 text-[#d9bf86]" />
                <div>
                  <div className="text-[13px] font-semibold text-white">
                    Weak-topic Mistake Bank
                  </div>
                  <div className="text-[12px] text-[#f3f1eb]/65">
                    Auto-group missed questions into targeted retry drills.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-3">
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#8fd4b0]" />
                <div>
                  <div className="text-[13px] font-semibold text-white">
                    Bring your own AI (MCP)
                  </div>
                  <div className="text-[12px] text-[#f3f1eb]/65">
                    Connect Claude or ChatGPT to your class PDFs &amp; weak spots.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Transparent Formula Reference */}
      <section className="rounded-3xl border border-border bg-surface p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-border bg-background p-4">
            <h3 className="m-0 text-[14px] font-semibold text-foreground">
              How weighted final grades are calculated
            </h3>
            <p className="mt-2 mb-0 text-[13px] leading-relaxed text-secondary">
              Each graded category contributes{" "}
              <code className="rounded bg-surface-sub px-1.5 py-0.5 font-mono text-[12px] text-foreground">
                score × (weight / 100)
              </code>{" "}
              points toward your final course percentage. The score required on
              your final exam is:
            </p>
            <div className="mt-3 rounded-md border border-border bg-surface px-3 py-2 font-mono text-[12px] text-foreground">
              Required Final = (Target − Current Weighted Points) ÷ Final Weight
            </div>
          </div>

          <div className="rounded-lg border border-border bg-background p-4">
            <h3 className="m-0 text-[14px] font-semibold text-foreground">
              Live calculation breakdown
            </h3>
            <dl className="mt-2 mb-0 space-y-1.5 text-[13px]">
              <div className="flex justify-between gap-2">
                <dt className="text-secondary">Weighted points earned so far</dt>
                <dd className="m-0 font-mono font-medium text-foreground">
                  {result.weightedPointsEarned.toFixed(2)} pts
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-secondary">Graded weight counted</dt>
                <dd className="m-0 font-mono font-medium text-foreground">
                  {result.gradedWeight}%
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-secondary">Final exam weight</dt>
                <dd className="m-0 font-mono font-medium text-foreground">
                  {result.finalWeight}%
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-t border-border pt-1.5">
                <dt className="font-medium text-foreground">
                  Score needed for {formatPercent(targetGrade)}
                </dt>
                <dd className="m-0 font-mono font-semibold text-accent-text">
                  {result.requiredFinalScore !== null
                    ? result.requiredFinalScore <= 0
                      ? "0.0% (secured)"
                      : formatPercent(result.requiredFinalScore)
                    : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
}
