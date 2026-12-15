"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Calendar as CalendarIcon,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ListChecks,
  RotateCcw,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { APP_URLS } from "@/lib/constants";
import {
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

const PACE_OPTIONS: ReadonlyArray<{
  id: PlannerIntensity;
  label: string;
  passes: string;
}> = [
  { id: "relaxed", label: "Light", passes: "4×" },
  { id: "balanced", label: "Balanced", passes: "5×" },
  { id: "intensive", label: "Intensive", passes: "6×" },
];

function isoToLocalDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function localDateToIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

function phaseBadgeStyle(phase: SessionPhase): {
  chipClass: string;
  dotClass: string;
} {
  switch (phase) {
    case "learn":
      return {
        chipClass: "border-accent/25 bg-accent-soft text-accent-text",
        dotClass: "bg-accent",
      };
    case "final":
      return {
        chipClass:
          "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
        dotClass: "bg-amber-500",
      };
    default:
      return {
        chipClass: "border-border-strong bg-surface-sub text-foreground",
        dotClass: "bg-secondary",
      };
  }
}

export function ExamPlannerTool() {
  // Deterministic SSR-safe defaults; synced to local "today" on mount
  const [todayIso, setTodayIso] = useState<string>("2026-12-12");
  const [startDate, setStartDate] = useState<string>("2026-12-12");
  const [examDate, setExamDate] = useState<string>("2027-01-02");
  const [examTitle, setExamTitle] = useState<string>("Organic Chemistry Midterm");
  const [topicCount, setTopicCount] = useState<number>(12);
  const [intensity, setIntensity] = useState<PlannerIntensity>("balanced");
  const [finalBufferDays, setFinalBufferDays] = useState<0 | 1 | 2>(1);
  const [customTopicsOpen, setCustomTopicsOpen] = useState<boolean>(false);
  const [customTopicsText, setCustomTopicsText] = useState<string>("");
  const [examDateOpen, setExamDateOpen] = useState<boolean>(false);
  const [startDateOpen, setStartDateOpen] = useState<boolean>(false);
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false);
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
    anchor.download = `${slug || "exam-plan"}-schedule.ics`;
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
    setOptionsOpen(false);
    setShowAllDays(false);
  };

  const startLabel =
    startDate === todayIso ? "Today" : formatCompactDate(startDate);
  const bufferLabel = finalBufferDays === 0 ? "No buffer" : `${finalBufferDays}d buffer`;

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="m-0 leading-[1.1] tracking-tight">
            <span className="editorial-sans text-[clamp(26px,3.6vw,38px)] text-foreground">
              Exam{" "}
            </span>
            <span className="editorial-serif text-[clamp(28px,4vw,42px)] text-accent-text">
              Planner
            </span>
          </h1>
          <span className="inline-flex items-center rounded-full border border-accent/25 bg-accent-soft px-2.5 py-0.5 font-mono text-[12px] font-semibold text-accent-text">
            {schedule.summary.totalDaysUntilExam}{" "}
            {schedule.summary.totalDaysUntilExam === 1 ? "day left" : "days left"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-sub"
          >
            {copiedMarkdown ? (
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
            onClick={handleDownloadIcs}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-sub"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-secondary" />
            <span>.ics</span>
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

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        {/* LEFT COLUMN: Inputs (outer rounded-3xl = 24px, p-4 = 16px -> inner rounded-lg = 8px) */}
        <aside className="rounded-3xl border border-border bg-surface p-4 lg:sticky lg:top-[76px]">
          <div className="space-y-3">
            {/* Exam Name */}
            <div className="rounded-lg border border-border bg-background/60 p-3">
              <label
                htmlFor="exam-title"
                className="block text-[11.5px] font-medium text-secondary"
              >
                Exam
              </label>
              <input
                id="exam-title"
                type="text"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                maxLength={120}
                placeholder="e.g. Organic Chemistry"
                className="mt-1.5 h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-[13.5px] text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            {/* Exam Date */}
            <div className="rounded-lg border border-border bg-background/60 p-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="exam-date"
                  className="text-[11.5px] font-medium text-secondary"
                >
                  Exam date
                </label>
                <span className="font-mono text-[11px] font-medium text-accent-text">
                  D-{schedule.summary.totalDaysUntilExam}
                </span>
              </div>
              <Popover open={examDateOpen} onOpenChange={setExamDateOpen}>
                <PopoverTrigger asChild>
                  <button
                    id="exam-date"
                    type="button"
                    className="mt-1.5 flex h-9 w-full cursor-pointer items-center justify-between rounded-lg border border-border-strong bg-surface px-3 font-mono text-[13px] text-foreground transition-colors hover:border-accent/60 focus:border-accent focus:outline-none"
                  >
                    <span>{formatDisplayDate(examDate)}</span>
                    <CalendarIcon className="h-3.5 w-3.5 text-muted" />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={isoToLocalDate(examDate)}
                    defaultMonth={isoToLocalDate(examDate)}
                    disabled={{
                      before: isoToLocalDate(addDaysIso(startDate, 1)),
                      after: isoToLocalDate(addDaysIso(startDate, 180)),
                    }}
                    onSelect={(date) => {
                      if (!date) return;
                      setExamDate(localDateToIso(date));
                      setExamDateOpen(false);
                    }}
                  />
                </PopoverContent>
              </Popover>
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
            </div>

            {/* Topic Count */}
            <div className="rounded-lg border border-border bg-background/60 p-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="topic-count"
                  className="text-[11.5px] font-medium text-secondary"
                >
                  Topics
                </label>
                <span className="font-mono text-[13px] font-semibold text-foreground">
                  {topicCount}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-2">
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
                  <textarea
                    id="custom-topic-names"
                    aria-label="Custom topic names"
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
                    placeholder={`One topic per line\nAlkene reactions\nStereochemistry\nIR & NMR spectroscopy`}
                    className="w-full resize-y rounded-lg border border-border-strong bg-surface p-2.5 text-[12.5px] leading-relaxed text-foreground placeholder:text-muted/70 focus:border-accent focus:outline-none"
                  />
                </div>
              ) : null}
            </div>

            {/* Study Pace */}
            <div className="rounded-lg border border-border bg-background/60 p-3">
              <span className="block text-[11.5px] font-medium text-secondary">
                Pace
              </span>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {PACE_OPTIONS.map((option) => {
                  const active = intensity === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setIntensity(option.id)}
                      className={`cursor-pointer rounded-lg border px-2 py-2 text-left transition-colors ${
                        active
                          ? "border-accent bg-accent-soft text-accent-text"
                          : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
                      }`}
                    >
                      <div className="text-[12px] font-semibold">
                        {option.label}
                      </div>
                      <div className="mt-0.5 font-mono text-[10.5px] opacity-75">
                        {option.passes} reviews
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Start Date & Buffer */}
            <div className="rounded-lg border border-border bg-background/60">
              <button
                type="button"
                onClick={() => setOptionsOpen((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-[11.5px] text-secondary transition-colors hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-muted" />
                  Start &amp; buffer
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted">
                  <span>
                    {startLabel} · {bufferLabel}
                  </span>
                  {optionsOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </span>
              </button>

              {optionsOpen ? (
                <div className="space-y-2.5 border-t border-border px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="start-date"
                      className="text-[11.5px] text-secondary"
                    >
                      Start date
                    </label>
                    <Popover open={startDateOpen} onOpenChange={setStartDateOpen}>
                      <PopoverTrigger asChild>
                        <button
                          id="start-date"
                          type="button"
                          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-2 font-mono text-[11.5px] text-foreground transition-colors hover:border-border-strong focus:border-accent focus:outline-none"
                        >
                          <span>{formatCompactDate(startDate)}</span>
                          <CalendarIcon className="h-3 w-3 text-muted" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="end">
                        <Calendar
                          mode="single"
                          selected={isoToLocalDate(startDate)}
                          defaultMonth={isoToLocalDate(startDate)}
                          onSelect={(date) => {
                            if (!date) return;
                            const nextStart = localDateToIso(date);
                            setStartDate(nextStart);
                            if (diffDaysIso(nextStart, examDate) < 1) {
                              setExamDate(addDaysIso(nextStart, 14));
                            }
                            setStartDateOpen(false);
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-secondary">
                      Final review buffer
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
              ) : null}
            </div>
          </div>
        </aside>

        {/* RIGHT COLUMN: Stats + Workload + Schedule */}
        <div className="space-y-5">
          {/* Summary KPIs + Daily Workload Chart */}
          <section className="rounded-3xl border border-border bg-surface p-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] font-medium text-muted">
                  Daily pace
                </div>
                <div className="mt-1 font-mono text-[20px] font-bold text-foreground">
                  ~{formatDuration(schedule.summary.avgMinutesPerDay)}
                </div>
                <div className="mt-0.5 text-[11px] text-secondary">
                  {schedule.summary.avgSessionsPerDay}/day avg
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] font-medium text-muted">
                  Sessions
                </div>
                <div className="mt-1 font-mono text-[20px] font-bold text-foreground">
                  {schedule.summary.totalSessions}
                </div>
                <div className="mt-0.5 text-[11px] text-secondary">
                  {schedule.summary.newSessions} new ·{" "}
                  {schedule.summary.reviewSessions} review
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] font-medium text-muted">
                  Reviews
                </div>
                <div className="mt-1 font-mono text-[20px] font-bold text-foreground">
                  {schedule.summary.avgPassesPerTopic}×
                </div>
                <div className="mt-0.5 text-[11px] text-secondary">
                  per topic
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] font-medium text-muted">
                  Done learning
                </div>
                <div className="mt-1 font-mono text-[17px] leading-[1.35] font-bold text-foreground">
                  {formatCompactDate(schedule.summary.introEndsOn)}
                </div>
                <div className="mt-0.5 text-[11px] text-secondary">
                  Peak {schedule.summary.peakDaySessions}/day
                </div>
              </div>
            </div>

            {schedule.summary.isTightWindow ? (
              <div className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200">
                Short window — reviews compressed to fit before exam day.
              </div>
            ) : null}

            {/* Daily Workload Bar Chart */}
            <div className="mt-3 rounded-lg border border-border bg-background/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-secondary">
                  Daily workload
                </span>
                <div className="flex items-center gap-3 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-accent" />
                    Learn
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-secondary/45" />
                    Review
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-amber-500/80" />
                    Final
                  </span>
                </div>
              </div>

              <div
                className="mt-3 flex h-20 items-end gap-[3px] overflow-x-auto pb-1"
                role="img"
                aria-label="Daily study workload chart"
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
                      title={`${formatDisplayDate(day.date)} (D-${day.daysUntilExam}): ${total} sessions (${day.newCount} learn, ${day.reviewCount + day.finalCount} review)`}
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
                <span>Exam · {formatCompactDate(schedule.input.examDate)}</span>
              </div>
            </div>
          </section>

          {/* Schedule Detail Section */}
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
                  By day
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
                {schedule.summary.activeStudyDays} study{" "}
                {schedule.summary.activeStudyDays === 1 ? "day" : "days"}
              </span>
            </div>

            {viewMode === "timeline" ? (
              <div className="space-y-2">
                {visibleTimelineDays.map((day) => {
                  if (day.isExamDay) {
                    return (
                      <div
                        key={day.date}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/30 bg-accent-soft px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex rounded-md bg-accent px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                            EXAM DAY
                          </span>
                          <span className="text-[13px] font-semibold text-foreground">
                            {formatDisplayDate(day.date)}
                          </span>
                        </div>
                        <span className="text-[12px] font-medium text-accent-text">
                          {schedule.input.examTitle}
                        </span>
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
                              Final review
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px] text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />~
                            {formatDuration(day.estimatedMinutes)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {day.sessions.map((session) => {
                          const style = phaseBadgeStyle(session.phase);
                          const passLabel =
                            session.phase === "learn"
                              ? "Learn"
                              : session.phase === "final"
                                ? "Final"
                                : `R${session.passNumber - 1}`;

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

                {!showAllDays &&
                totalVisibleCandidates > visibleTimelineDays.length ? (
                  <button
                    type="button"
                    onClick={() => setShowAllDays(true)}
                    className="w-full cursor-pointer rounded-lg border border-border bg-background/60 py-2 text-[12.5px] font-medium text-secondary transition-colors hover:bg-surface-sub hover:text-foreground"
                  >
                    Show all {totalVisibleCandidates} days
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border bg-background/60">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-medium text-muted">
                      <th className="px-3 py-2.5">Topic</th>
                      <th className="px-3 py-2.5">Learn</th>
                      <th className="px-3 py-2.5">Reviews</th>
                      <th className="px-3 py-2.5 text-right">Total</th>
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
                              topic.reviewDates.map((date) => (
                                <span
                                  key={`${topic.topicIndex}-${date}`}
                                  className="inline-flex rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-secondary"
                                >
                                  {formatCompactDate(date)}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11.5px] text-muted">—</span>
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

      {/* Compact Bonsai CTA */}
      <section className="forest-band flex flex-col items-start justify-between gap-4 overflow-hidden rounded-3xl border border-white/10 px-6 py-5 sm:flex-row sm:items-center">
        <div>
          <p className="m-0 text-[15px] font-semibold text-[#f3f1eb]">
            Track {schedule.input.examTitle} in Bonsai
          </p>
          <p className="mt-0.5 mb-0 text-[13px] text-[#f3f1eb]/70">
            Save your countdown and daily topic checklist to a Space in one click.
          </p>
        </div>
        <a
          href={bonsaiImportUrl}
          className="group inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#2ea06a] px-4 text-[13px] font-semibold text-white no-underline transition-colors hover:bg-[#38b57a]"
        >
          <span>Open in Bonsai</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </a>
      </section>
    </div>
  );
}
