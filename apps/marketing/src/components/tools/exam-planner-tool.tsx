"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Calendar,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Layers,
  ListChecks,
  RotateCcw,
  Sparkles,
  Table2,
} from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import {
  INTENSITY_PRESETS,
  MAX_TOPIC_COUNT,
  MIN_TOPIC_COUNT,
  addDaysIso,
  buildBonsaiSpaceImportUrl,
  clampTopicCount,
  diffDaysIso,
  formatCompactDate,
  formatDisplayDate,
  formatScheduleAsIcs,
  formatScheduleAsMarkdown,
  generateExamSchedule,
  getTodayIsoDate,
  type PlannerIntensity,
  type SessionPhase,
} from "@/lib/exam-planner";

type ScheduleViewMode = "timeline" | "topics";

const COUNTDOWN_PRESETS = [
  { label: "7d", days: 7 },
  { label: "14d", days: 14 },
  { label: "21d", days: 21 },
  { label: "30d", days: 30 },
  { label: "60d", days: 60 },
] as const;

const TOPIC_COUNT_PRESETS = [6, 12, 20, 30] as const;

const INTENSITY_ORDER: ReadonlyArray<PlannerIntensity> = [
  "relaxed",
  "balanced",
  "intensive",
];

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

function phaseBadgeStyle(phase: SessionPhase): {
  label: string;
  chipClass: string;
  dotClass: string;
} {
  switch (phase) {
    case "learn":
      return {
        label: "First study",
        chipClass:
          "border-accent/25 bg-accent-soft text-accent-text",
        dotClass: "bg-accent",
      };
    case "final":
      return {
        label: "Final recall",
        chipClass:
          "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
        dotClass: "bg-amber-500",
      };
    default:
      return {
        label: "Recall",
        chipClass:
          "border-border-strong bg-surface-sub text-foreground",
        dotClass: "bg-secondary",
      };
  }
}

export function ExamPlannerTool() {
  // Use a deterministic SSR-safe default, then sync to client's local "today" on mount
  const [todayIso, setTodayIso] = useState<string>("2026-12-12");
  const [startDate, setStartDate] = useState<string>("2026-12-12");
  const [examDate, setExamDate] = useState<string>("2027-01-02");
  const [examTitle, setExamTitle] = useState<string>("Organic Chemistry Midterm");
  const [topicCount, setTopicCount] = useState<number>(12);
  const [intensity, setIntensity] = useState<PlannerIntensity>("balanced");
  const [finalBufferDays, setFinalBufferDays] = useState<0 | 1 | 2>(1);
  const [customTopicsOpen, setCustomTopicsOpen] = useState<boolean>(false);
  const [customTopicsText, setCustomTopicsText] = useState<string>("");
  const [viewMode, setViewMode] = useState<ScheduleViewMode>("timeline");
  const [showAllDays, setShowAllDays] = useState<boolean>(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState<boolean>(false);

  useEffect(() => {
    const localToday = getTodayIsoDate();
    setTodayIso(localToday);
    setStartDate(localToday);
    setExamDate(addDaysIso(localToday, 21));
  }, []);

  const customTopicNames = useMemo(() => {
    if (!customTopicsText.trim()) return undefined;
    return customTopicsText.split(/\r?\n/);
  }, [customTopicsText]);

  const schedule = useMemo(
    () =>
      generateExamSchedule({
        examTitle,
        examDate,
        startDate,
        topicCount,
        topicNames: customTopicNames,
        intensity,
        finalBufferDays,
      }),
    [
      examTitle,
      examDate,
      startDate,
      topicCount,
      customTopicNames,
      intensity,
      finalBufferDays,
    ],
  );

  const bonsaiImportUrl = useMemo(
    () => buildBonsaiSpaceImportUrl(APP_URLS.app, schedule, customTopicNames),
    [schedule, customTopicNames],
  );

  const activeCountdownDays = diffDaysIso(startDate, examDate);
  const studyDaysOnly = useMemo(
    () => schedule.days.filter((d) => !d.isExamDay),
    [schedule.days],
  );
  const maxSessionsInDay = Math.max(1, schedule.summary.peakDaySessions);

  const visibleTimelineDays = useMemo(() => {
    const nonEmptyOrExam = schedule.days.filter(
      (d) => d.isExamDay || d.sessions.length > 0,
    );
    if (showAllDays || nonEmptyOrExam.length <= 18) return nonEmptyOrExam;
    return nonEmptyOrExam.slice(0, 14);
  }, [schedule.days, showAllDays]);

  const totalVisibleCandidates = useMemo(
    () => schedule.days.filter((d) => d.isExamDay || d.sessions.length > 0).length,
    [schedule.days],
  );

  const handleApplyCountdownPreset = (days: number) => {
    setExamDate(addDaysIso(startDate, days));
  };

  const handleCopyMarkdown = async () => {
    const md = formatScheduleAsMarkdown(schedule);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMarkdown(true);
      window.setTimeout(() => setCopiedMarkdown(false), 2000);
    } catch {
      // Fallback for restricted clipboard environments
      const textarea = document.createElement("textarea");
      textarea.value = md;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopiedMarkdown(true);
      window.setTimeout(() => setCopiedMarkdown(false), 2000);
    }
  };

  const handleDownloadIcs = () => {
    const ics = formatScheduleAsIcs(schedule);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const slug = (schedule.input.examTitle || "exam-plan")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slug || "exam-plan"}-spaced-repetition.ics`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    setExamTitle("Organic Chemistry Midterm");
    setStartDate(todayIso);
    setExamDate(addDaysIso(todayIso, 21));
    setTopicCount(12);
    setIntensity("balanced");
    setFinalBufferDays(1);
    setCustomTopicsText("");
    setCustomTopicsOpen(false);
    setShowAllDays(false);
  };

  return (
    <div className="space-y-8">
      {/* Hero Header */}
      <section className="flex flex-col justify-between gap-4 border-b border-border pb-6 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-medium text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Zero-signup study utility · SM-2 expanding intervals
          </div>
          <h1 className="editorial-sans mt-3 text-[28px] leading-[1.1] tracking-tight text-foreground sm:text-[36px]">
            Spaced-Repetition Exam Countdown Planner
          </h1>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-secondary">
            Enter your exam date and how many topics you need to cover. We build
            an expanding-interval review calendar so every topic is recalled
            multiple times before test day—then load it straight into a Bonsai
            Space in one click.
          </p>
        </div>

        {/* Live Countdown Pill */}
        <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <div className="font-mono text-[18px] leading-none font-bold text-foreground">
              {schedule.summary.totalDaysUntilExam}{" "}
              <span className="font-sans text-[12.5px] font-medium text-secondary">
                {schedule.summary.totalDaysUntilExam === 1
                  ? "day left"
                  : "days left"}
              </span>
            </div>
            <div className="mt-1 text-[11.5px] text-muted">
              {formatDisplayDate(schedule.input.examDate)} ·{" "}
              {schedule.summary.topicCount} topics
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
        {/* LEFT COLUMN: Controls Card (outer rounded-3xl = 24px, p-4 = 16px -> inner rounded-lg = 8px) */}
        <aside className="rounded-3xl border border-border bg-surface p-4 lg:sticky lg:top-[76px]">
          <div className="flex items-center justify-between px-1 pb-3">
            <h2 className="text-[14px] font-semibold text-foreground">
              Exam details
            </h2>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-medium text-muted transition-colors hover:bg-surface-sub hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          <div className="space-y-3">
            {/* Exam / Course Name */}
            <div className="rounded-lg border border-border bg-background/60 p-3">
              <label
                htmlFor="exam-title"
                className="block text-[11.5px] font-medium text-secondary"
              >
                Exam or course name
              </label>
              <input
                id="exam-title"
                type="text"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                maxLength={120}
                placeholder="e.g. Organic Chemistry Midterm"
                className="mt-1.5 h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-[13.5px] text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            {/* Exam Date & Quick Countdown Presets */}
            <div className="rounded-lg border border-border bg-background/60 p-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="exam-date"
                  className="text-[11.5px] font-medium text-secondary"
                >
                  Exam date
                </label>
                <span className="font-mono text-[11px] text-accent-text">
                  D-{schedule.summary.totalDaysUntilExam}
                </span>
              </div>
              <input
                id="exam-date"
                type="date"
                value={examDate}
                min={addDaysIso(startDate, 1)}
                max={addDaysIso(startDate, 180)}
                onChange={(e) => {
                  if (e.target.value) setExamDate(e.target.value);
                }}
                className="mt-1.5 h-9 w-full rounded-lg border border-border-strong bg-surface px-3 font-mono text-[13px] text-foreground focus:border-accent focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {COUNTDOWN_PRESETS.map((preset) => {
                  const active = activeCountdownDays === preset.days;
                  return (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => handleApplyCountdownPreset(preset.days)}
                      className={`cursor-pointer rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                        active
                          ? "border-accent bg-accent-soft text-accent-text"
                          : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      +{preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Start Date */}
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                <label
                  htmlFor="start-date"
                  className="text-[11.5px] text-muted"
                >
                  Start studying on
                </label>
                <input
                  id="start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    if (!nextStart) return;
                    setStartDate(nextStart);
                    if (diffDaysIso(nextStart, examDate) < 1) {
                      setExamDate(addDaysIso(nextStart, 14));
                    }
                  }}
                  className="h-7 rounded-md border border-border bg-surface px-2 font-mono text-[11.5px] text-foreground focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {/* Topic Count */}
            <div className="rounded-lg border border-border bg-background/60 p-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="topic-count"
                  className="text-[11.5px] font-medium text-secondary"
                >
                  Number of topics / chapters
                </label>
                <span className="font-mono text-[13px] font-semibold text-foreground">
                  {topicCount}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Decrease topics"
                  disabled={topicCount <= MIN_TOPIC_COUNT}
                  onClick={() => setTopicCount(clampTopicCount(topicCount - 1))}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-surface text-sm font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                >
                  −
                </button>
                <input
                  id="topic-count"
                  type="range"
                  min={MIN_TOPIC_COUNT}
                  max={MAX_TOPIC_COUNT}
                  value={topicCount}
                  onChange={(e) =>
                    setTopicCount(clampTopicCount(Number(e.target.value)))
                  }
                  className="h-1.5 flex-1 cursor-pointer accent-[var(--accent)]"
                />
                <button
                  type="button"
                  aria-label="Increase topics"
                  disabled={topicCount >= MAX_TOPIC_COUNT}
                  onClick={() => setTopicCount(clampTopicCount(topicCount + 1))}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-surface text-sm font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                >
                  +
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap gap-1.5">
                  {TOPIC_COUNT_PRESETS.map((count) => {
                    const active = topicCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setTopicCount(count)}
                        className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                          active
                            ? "border-accent bg-accent-soft text-accent-text"
                            : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
                        }`}
                      >
                        {count}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setCustomTopicsOpen((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-accent-text hover:underline"
                >
                  Name topics
                  {customTopicsOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {customTopicsOpen ? (
                <div className="mt-2.5 border-t border-border pt-2.5">
                  <label
                    htmlFor="custom-topic-names"
                    className="block text-[11px] text-muted"
                  >
                    Optional: paste one topic per line (blanks default to Topic
                    1, Topic 2…)
                  </label>
                  <textarea
                    id="custom-topic-names"
                    rows={5}
                    value={customTopicsText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomTopicsText(val);
                      const nonEmptyLines = val
                        .split(/\r?\n/)
                        .map((l) => l.trim())
                        .filter(Boolean);
                      if (
                        nonEmptyLines.length > topicCount &&
                        nonEmptyLines.length <= MAX_TOPIC_COUNT
                      ) {
                        setTopicCount(nonEmptyLines.length);
                      }
                    }}
                    placeholder={`Alkene reactions\nStereochemistry\nNucleophilic substitution\nIR & NMR spectroscopy`}
                    className="mt-1.5 w-full resize-y rounded-lg border border-border-strong bg-surface p-2.5 text-[12.5px] leading-relaxed text-foreground placeholder:text-muted/70 focus:border-accent focus:outline-none"
                  />
                </div>
              ) : null}
            </div>

            {/* Review Cadence */}
            <div className="rounded-lg border border-border bg-background/60 p-3">
              <span className="block text-[11.5px] font-medium text-secondary">
                Spaced-repetition cadence
              </span>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {INTENSITY_ORDER.map((id) => {
                  const preset = INTENSITY_PRESETS[id];
                  const active = intensity === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setIntensity(id)}
                      className={`cursor-pointer rounded-lg border px-2 py-2 text-left transition-colors ${
                        active
                          ? "border-accent bg-accent-soft text-accent-text"
                          : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      <div className="text-[12px] font-semibold">
                        {preset.label}
                      </div>
                      <div className="mt-0.5 font-mono text-[10.5px] opacity-80">
                        {preset.shortLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                {INTENSITY_PRESETS[intensity].description}
              </p>

              {/* Final recall buffer */}
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                <span className="text-[11.5px] text-secondary">
                  Final recall buffer
                </span>
                <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
                  {([0, 1, 2] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setFinalBufferDays(days)}
                      className={`cursor-pointer rounded-md px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                        finalBufferDays === days
                          ? "bg-accent text-white"
                          : "text-secondary hover:text-foreground"
                      }`}
                    >
                      {days === 0 ? "Off" : `${days}d`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* RIGHT COLUMN: CTA Banner + Stats + Schedule */}
        <div className="space-y-5">
          {/* One-Click Bonsai Space CTA Card (outer rounded-3xl = 24px, p-4 = 16px -> inner rounded-lg = 8px) */}
          <section className="forest-band overflow-hidden rounded-3xl border border-white/10 p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#8fd4b0]">
                  <Sparkles className="h-3 w-3" />
                  One-click Bonsai Space import
                </div>
                <h2 className="editorial-sans mt-2 text-[19px] leading-snug text-white sm:text-[21px]">
                  Load this schedule into a Bonsai Space
                </h2>
                <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-white/70">
                  Creates your{" "}
                  <span className="font-medium text-white">
                    {schedule.input.examTitle}
                  </span>{" "}
                  exam countdown, tracks all {schedule.summary.topicCount}{" "}
                  syllabus topics, and saves an interactive day-by-day checklist
                  in your Space.
                </p>
              </div>

              <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                <a
                  href={bonsaiImportUrl}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#2ea06a] px-4 text-[13.5px] font-semibold text-white no-underline shadow-sm transition-colors hover:bg-[#38b57a]"
                >
                  <span>Load into Bonsai Space</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyMarkdown}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 text-[11.5px] font-medium text-white/85 transition-colors hover:bg-white/12 hover:text-white"
                  >
                    {copiedMarkdown ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#8fd4b0]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Markdown
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadIcs}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 text-[11.5px] font-medium text-white/85 transition-colors hover:bg-white/12 hover:text-white"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Export .ics
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Summary KPI Strip + Workload Distribution */}
          <section className="rounded-3xl border border-border bg-surface p-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] font-medium text-muted">
                  Total sessions
                </div>
                <div className="mt-1 font-mono text-[20px] font-bold text-foreground">
                  {schedule.summary.totalSessions}
                </div>
                <div className="mt-0.5 text-[11px] text-secondary">
                  {schedule.summary.newSessions} new ·{" "}
                  {schedule.summary.reviewSessions} reviews
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] font-medium text-muted">
                  Daily pace
                </div>
                <div className="mt-1 font-mono text-[20px] font-bold text-foreground">
                  ~{formatDuration(schedule.summary.avgMinutesPerDay)}
                </div>
                <div className="mt-0.5 text-[11px] text-secondary">
                  {schedule.summary.avgSessionsPerDay} sessions/day avg
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] font-medium text-muted">
                  Retention passes
                </div>
                <div className="mt-1 font-mono text-[20px] font-bold text-foreground">
                  {schedule.summary.avgPassesPerTopic}×
                </div>
                <div className="mt-0.5 text-[11px] text-secondary">
                  per topic before exam
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] font-medium text-muted">
                  All topics learned by
                </div>
                <div className="mt-1 font-mono text-[17px] leading-[1.35] font-bold text-foreground">
                  {formatCompactDate(schedule.summary.introEndsOn)}
                </div>
                <div className="mt-0.5 text-[11px] text-secondary">
                  Peak: {schedule.summary.peakDaySessions} sessions/day
                </div>
              </div>
            </div>

            {schedule.summary.isTightWindow ? (
              <div className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200">
                Tight countdown window—intervals have been compressed so every
                topic still gets at least one active recall pass before exam
                day.
              </div>
            ) : null}

            {/* Daily Workload Bar Chart */}
            <div className="mt-4 rounded-lg border border-border bg-background/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-secondary">
                  Daily workload distribution ({studyDaysOnly.length} study{" "}
                  {studyDaysOnly.length === 1 ? "day" : "days"})
                </span>
                <div className="flex items-center gap-3 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-accent" />
                    First study
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-secondary/45" />
                    Spaced recall
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-amber-500/80" />
                    Final sweep
                  </span>
                </div>
              </div>

              <div
                className="mt-3 flex h-20 items-end gap-[3px] overflow-x-auto pb-1"
                role="img"
                aria-label="Daily spaced-repetition session distribution chart"
              >
                {studyDaysOnly.map((day) => {
                  const total = day.sessions.length;
                  const heightPct =
                    total === 0
                      ? 4
                      : Math.max(12, Math.round((total / maxSessionsInDay) * 100));
                  const newPct =
                    total > 0 ? Math.round((day.newCount / total) * 100) : 0;
                  const finalPct =
                    total > 0 ? Math.round((day.finalCount / total) * 100) : 0;
                  const reviewPct = Math.max(0, 100 - newPct - finalPct);

                  return (
                    <div
                      key={day.date}
                      title={`${formatDisplayDate(day.date)} (D-${day.daysUntilExam}): ${total} sessions (${day.newCount} new, ${day.reviewCount + day.finalCount} recall)`}
                      className="flex h-full min-w-[6px] flex-1 flex-col justify-end"
                    >
                      <div
                        className="flex w-full flex-col overflow-hidden rounded-xs"
                        style={{ height: `${heightPct}%` }}
                      >
                        {total === 0 ? (
                          <div className="h-full w-full bg-border" />
                        ) : (
                          <>
                            {finalPct > 0 ? (
                              <div
                                className="w-full bg-amber-500/80"
                                style={{ height: `${finalPct}%` }}
                              />
                            ) : null}
                            {reviewPct > 0 ? (
                              <div
                                className="w-full bg-secondary/45"
                                style={{ height: `${reviewPct}%` }}
                              />
                            ) : null}
                            {newPct > 0 ? (
                              <div
                                className="w-full bg-accent"
                                style={{ height: `${newPct}%` }}
                              />
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[10.5px] text-muted">
                <span>{formatCompactDate(schedule.input.startDate)}</span>
                <span>Exam: {formatCompactDate(schedule.input.examDate)}</span>
              </div>
            </div>
          </section>

          {/* Schedule Detail Section (Tabs: Day-by-Day Timeline | By Topic Matrix) */}
          <section className="rounded-3xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
              <div className="inline-flex rounded-lg border border-border bg-background/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("timeline")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                    viewMode === "timeline"
                      ? "bg-surface text-foreground shadow-xs"
                      : "text-secondary hover:text-foreground"
                  }`}
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  Day-by-day schedule
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("topics")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                    viewMode === "topics"
                      ? "bg-surface text-foreground shadow-xs"
                      : "text-secondary hover:text-foreground"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  By topic ({schedule.topics.length})
                </button>
              </div>

              <span className="text-[11.5px] text-muted">
                {schedule.summary.activeStudyDays} active study{" "}
                {schedule.summary.activeStudyDays === 1 ? "day" : "days"}
              </span>
            </div>

            {viewMode === "timeline" ? (
              <div className="space-y-2.5">
                {visibleTimelineDays.map((day) => {
                  if (day.isExamDay) {
                    return (
                      <div
                        key={day.date}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent-soft px-3.5 py-3"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex rounded-md bg-accent px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                            EXAM DAY
                          </span>
                          <div>
                            <div className="text-[13.5px] font-semibold text-foreground">
                              {formatDisplayDate(day.date, {
                                weekday: "long",
                                month: "short",
                                day: "numeric",
                              })}
                            </div>
                            <div className="text-[12px] text-secondary">
                              {schedule.input.examTitle} — light warm-up only,
                              trust your spaced reviews.
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={day.date}
                      className="rounded-lg border border-border bg-background/60 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-accent-text">
                            D-{day.daysUntilExam}
                          </span>
                          <span className="text-[13px] font-semibold text-foreground">
                            {formatDisplayDate(day.date)}
                          </span>
                          {day.isBufferDay ? (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-medium text-amber-800 dark:text-amber-300">
                              Final recall sweep
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 text-[11.5px] text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Layers className="h-3 w-3" />
                            {day.sessions.length}{" "}
                            {day.sessions.length === 1 ? "session" : "sessions"}
                          </span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Clock className="h-3 w-3" />~
                            {formatDuration(day.estimatedMinutes)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {day.sessions.map((session) => {
                          const style = phaseBadgeStyle(session.phase);
                          const passLabel =
                            session.phase === "learn"
                              ? "Learn"
                              : session.phase === "final"
                                ? "Final"
                                : `R${session.passNumber - 1} (+${session.intervalDays}d)`;

                          return (
                            <span
                              key={session.id}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] ${style.chipClass}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dotClass}`}
                              />
                              <span className="max-w-[200px] truncate font-medium">
                                {session.topicName}
                              </span>
                              <span className="font-mono text-[10.5px] opacity-75">
                                {passLabel}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {!showAllDays && totalVisibleCandidates > visibleTimelineDays.length ? (
                  <button
                    type="button"
                    onClick={() => setShowAllDays(true)}
                    className="w-full cursor-pointer rounded-lg border border-border bg-background/60 py-2.5 text-[12.5px] font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground"
                  >
                    Show all {totalVisibleCandidates} scheduled days (
                    {totalVisibleCandidates - visibleTimelineDays.length} more)
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border bg-background/60">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-medium text-muted">
                      <th className="px-3 py-2.5">Topic</th>
                      <th className="px-3 py-2.5">First study</th>
                      <th className="px-3 py-2.5">Spaced review dates</th>
                      <th className="px-3 py-2.5 text-right">Passes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {schedule.topics.map((topic) => (
                      <tr
                        key={topic.topicIndex}
                        className="transition-colors hover:bg-surface/80"
                      >
                        <td className="px-3 py-2.5 font-medium text-foreground">
                          <span className="mr-2 font-mono text-[11px] text-muted">
                            {String(topic.topicIndex).padStart(2, "0")}
                          </span>
                          {topic.topicName}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className="inline-flex rounded-md border border-accent/25 bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent-text">
                            {formatCompactDate(topic.learnDate)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {topic.reviewDates.length > 0 ? (
                              topic.reviewDates.map((date, idx) => (
                                <span
                                  key={`${topic.topicIndex}-${date}`}
                                  className="inline-flex rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-secondary"
                                >
                                  R{idx + 1} · {formatCompactDate(date)}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11.5px] text-muted">
                                Same-day sprint
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12px] font-semibold text-foreground">
                          {topic.totalPasses}×
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
