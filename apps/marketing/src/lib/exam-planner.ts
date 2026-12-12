export type PlannerIntensity = "relaxed" | "balanced" | "intensive";

export type SessionPhase = "learn" | "review" | "final";

export interface ExamPlannerInput {
  examTitle: string;
  examDate: string; // YYYY-MM-DD
  startDate: string; // YYYY-MM-DD
  topicCount: number;
  topicNames?: ReadonlyArray<string>;
  intensity: PlannerIntensity;
  finalBufferDays: 0 | 1 | 2;
}

export interface ScheduledSession {
  id: string;
  topicIndex: number; // 1-based
  topicName: string;
  passNumber: number; // 1 = First Study, 2 = 1st Recall, ...
  totalTopicPasses: number;
  phase: SessionPhase;
  intervalDays: number; // days since previous pass (0 for First Study)
  estimatedMinutes: number;
}

export interface StudyDayPlan {
  date: string; // YYYY-MM-DD
  dayNumber: number; // 1-based from startDate
  daysUntilExam: number; // 0 = exam day
  isExamDay: boolean;
  isBufferDay: boolean;
  sessions: ScheduledSession[];
  newCount: number;
  reviewCount: number;
  finalCount: number;
  estimatedMinutes: number;
}

export interface TopicScheduleSummary {
  topicIndex: number; // 1-based
  topicName: string;
  learnDate: string;
  reviewDates: string[];
  allDates: string[];
  totalPasses: number;
}

export interface ExamScheduleSummary {
  totalDaysUntilExam: number;
  studyDays: number;
  activeStudyDays: number;
  topicCount: number;
  totalSessions: number;
  newSessions: number;
  reviewSessions: number;
  avgSessionsPerDay: number;
  peakDaySessions: number;
  avgMinutesPerDay: number;
  avgPassesPerTopic: number;
  introEndsOn: string;
  isTightWindow: boolean;
}

export interface GeneratedExamSchedule {
  input: {
    examTitle: string;
    examDate: string;
    startDate: string;
    topicCount: number;
    intensity: PlannerIntensity;
    finalBufferDays: 0 | 1 | 2;
  };
  days: StudyDayPlan[];
  topics: TopicScheduleSummary[];
  summary: ExamScheduleSummary;
}

export const INTENSITY_PRESETS: Record<
  PlannerIntensity,
  {
    label: string;
    shortLabel: string;
    description: string;
    offsets: readonly number[];
    extensionFactor: number;
    learnMinutes: number;
    reviewMinutes: number;
  }
> = {
  relaxed: {
    label: "Light",
    shortLabel: "4 passes",
    description: "Gentle spacing for steady courses (Days 0, 2, 6, 14).",
    offsets: [2, 6, 14],
    extensionFactor: 2.1,
    learnMinutes: 25,
    reviewMinutes: 10,
  },
  balanced: {
    label: "SM-2 Classic",
    shortLabel: "5 passes",
    description: "Proven expanding intervals (Days 0, 1, 3, 7, 14).",
    offsets: [1, 3, 7, 14],
    extensionFactor: 1.9,
    learnMinutes: 30,
    reviewMinutes: 12,
  },
  intensive: {
    label: "Intensive",
    shortLabel: "6 passes",
    description: "High-retention cadence for dense exams (Days 0, 1, 2, 5, 10, 21).",
    offsets: [1, 2, 5, 10, 21],
    extensionFactor: 1.75,
    learnMinutes: 35,
    reviewMinutes: 15,
  },
};

export const MIN_TOPIC_COUNT = 1;
export const MAX_TOPIC_COUNT = 60;
const MS_PER_DAY = 86_400_000;

export function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysIso(iso: string, days: number): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  return formatIsoDate(new Date(parsed.getTime() + days * MS_PER_DAY));
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const from = parseIsoDate(fromIso);
  const to = parseIsoDate(toIso);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

export function formatDisplayDate(
  iso: string,
  options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
  },
): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  }).format(parsed);
}

export function formatCompactDate(iso: string): string {
  return formatDisplayDate(iso, { month: "short", day: "numeric" });
}

export function clampTopicCount(value: number): number {
  if (!Number.isFinite(value)) return 12;
  return Math.max(MIN_TOPIC_COUNT, Math.min(MAX_TOPIC_COUNT, Math.round(value)));
}

export function resolveTopicNames(
  topicCount: number,
  customNames?: ReadonlyArray<string>,
): string[] {
  const count = clampTopicCount(topicCount);
  const result: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = customNames?.[i]?.trim() ?? "";
    result.push(raw.length > 0 ? raw.slice(0, 120) : `Topic ${i + 1}`);
  }
  return result;
}

/**
 * Computes expanding spaced-repetition review day offsets (relative to learnDay)
 * that fit cleanly within `remainingWindow` days before the exam.
 */
function computeReviewOffsets(
  remainingWindow: number,
  presetOffsets: readonly number[],
  extensionFactor: number,
): number[] {
  if (remainingWindow <= 0) return [];

  const maxPreset = presetOffsets[presetOffsets.length - 1] ?? 14;
  const rawOffsets: number[] = [];

  if (remainingWindow >= maxPreset) {
    rawOffsets.push(...presetOffsets);
    // Extend with expanding intervals for longer countdowns (e.g. 30–90 days)
    let cursor = maxPreset;
    while (true) {
      const next = Math.round(cursor * extensionFactor);
      if (next <= cursor || next > remainingWindow) break;
      rawOffsets.push(next);
      cursor = next;
    }
    // Add a final retention check near the end of the window if the last review is far from the exam
    const last = rawOffsets[rawOffsets.length - 1] ?? 0;
    if (remainingWindow - last >= 4) {
      rawOffsets.push(remainingWindow);
    }
  } else {
    // Compress the spaced-repetition cadence proportionally to fit the shorter window
    const scale = remainingWindow / maxPreset;
    let prev = 0;
    for (const baseOffset of presetOffsets) {
      const scaled = Math.max(prev + 1, Math.round(baseOffset * scale));
      if (scaled <= remainingWindow) {
        rawOffsets.push(scaled);
        prev = scaled;
      }
    }
    // Always include a pre-exam recall pass if there's room and the last pass isn't already at the end
    const last = rawOffsets[rawOffsets.length - 1] ?? 0;
    if (last < remainingWindow && remainingWindow >= 1) {
      rawOffsets.push(remainingWindow);
    }
  }

  // Deduplicate and guarantee strictly increasing within [1, remainingWindow]
  const unique = Array.from(
    new Set(rawOffsets.filter((offset) => offset >= 1 && offset <= remainingWindow)),
  ).sort((a, b) => a - b);

  return unique;
}

export function generateExamSchedule(
  rawInput: ExamPlannerInput,
): GeneratedExamSchedule {
  const startDate = parseIsoDate(rawInput.startDate)
    ? rawInput.startDate
    : getTodayIsoDate();
  const rawExamDate = parseIsoDate(rawInput.examDate)
    ? rawInput.examDate
    : addDaysIso(startDate, 21);

  const rawDiff = diffDaysIso(startDate, rawExamDate);
  // Clamp to at least 1 day between startDate and examDate (exam tomorrow = 1 study day today)
  const totalDaysUntilExam = Math.max(1, Math.min(180, rawDiff));
  const examDate =
    rawDiff >= 1 && rawDiff <= 180
      ? rawExamDate
      : addDaysIso(startDate, totalDaysUntilExam);

  const topicCount = clampTopicCount(rawInput.topicCount);
  const topicNames = resolveTopicNames(topicCount, rawInput.topicNames);
  const examTitle = rawInput.examTitle.trim() || "Upcoming Exam";
  const intensity: PlannerIntensity =
    rawInput.intensity in INTENSITY_PRESETS ? rawInput.intensity : "balanced";
  const preset = INTENSITY_PRESETS[intensity];

  // Number of study days before exam day (days 0 .. totalDaysUntilExam - 1)
  const studyDays = totalDaysUntilExam;
  const effectiveBufferDays: 0 | 1 | 2 =
    studyDays >= 5
      ? rawInput.finalBufferDays
      : studyDays >= 3 && rawInput.finalBufferDays > 0
        ? 1
        : 0;

  // Regular study days end before the buffer days; buffer days still hold final recall sweeps
  const regularStudyDays = Math.max(1, studyDays - effectiveBufferDays);
  const lastStudyDayOffset = studyDays - 1;

  // Introduce all topics in the first ~60% of regular study days so later topics still get spaced reviews
  const introWindowDays =
    regularStudyDays <= 2
      ? regularStudyDays
      : Math.max(
          1,
          Math.min(
            regularStudyDays - 1,
            Math.max(
              Math.ceil(regularStudyDays * 0.58),
              Math.min(regularStudyDays - 1, Math.ceil(topicCount / 4)),
            ),
          ),
        );

  const sessionsByDayOffset = new Map<number, ScheduledSession[]>();
  for (let offset = 0; offset <= totalDaysUntilExam; offset += 1) {
    sessionsByDayOffset.set(offset, []);
  }

  const topicSummaries: TopicScheduleSummary[] = [];
  let maxLearnOffset = 0;

  for (let i = 0; i < topicCount; i += 1) {
    const topicIndex = i + 1;
    const topicName = topicNames[i];
    const learnOffset =
      topicCount === 1
        ? 0
        : Math.min(
            introWindowDays - 1,
            Math.floor((i * introWindowDays) / topicCount),
          );
    if (learnOffset > maxLearnOffset) maxLearnOffset = learnOffset;

    const remainingWindow = Math.max(0, lastStudyDayOffset - learnOffset);
    const reviewOffsets = computeReviewOffsets(
      remainingWindow,
      preset.offsets,
      preset.extensionFactor,
    );

    const allOffsets = [learnOffset, ...reviewOffsets.map((r) => learnOffset + r)];
    const totalTopicPasses = allOffsets.length;

    let prevOffset = learnOffset;
    allOffsets.forEach((dayOffset, passIdx) => {
      const isLearn = passIdx === 0;
      const isBufferReview =
        !isLearn &&
        effectiveBufferDays > 0 &&
        dayOffset >= studyDays - effectiveBufferDays;
      const phase: SessionPhase = isLearn
        ? "learn"
        : isBufferReview
          ? "final"
          : "review";
      const intervalDays = isLearn ? 0 : dayOffset - prevOffset;
      prevOffset = dayOffset;

      const list = sessionsByDayOffset.get(dayOffset);
      if (list) {
        list.push({
          id: `t${topicIndex}-p${passIdx + 1}`,
          topicIndex,
          topicName,
          passNumber: passIdx + 1,
          totalTopicPasses,
          phase,
          intervalDays,
          estimatedMinutes: isLearn
            ? preset.learnMinutes
            : phase === "final"
              ? Math.max(8, Math.round(preset.reviewMinutes * 0.8))
              : preset.reviewMinutes,
        });
      }
    });

    const allDates = allOffsets.map((offset) => addDaysIso(startDate, offset));
    topicSummaries.push({
      topicIndex,
      topicName,
      learnDate: allDates[0],
      reviewDates: allDates.slice(1),
      allDates,
      totalPasses: totalTopicPasses,
    });
  }

  const days: StudyDayPlan[] = [];
  let totalSessions = 0;
  let newSessions = 0;
  let reviewSessions = 0;
  let totalMinutes = 0;
  let peakDaySessions = 0;
  let activeStudyDays = 0;

  for (let offset = 0; offset <= totalDaysUntilExam; offset += 1) {
    const isExamDay = offset === totalDaysUntilExam;
    const isBufferDay =
      !isExamDay &&
      effectiveBufferDays > 0 &&
      offset >= studyDays - effectiveBufferDays;
    const sessions = (sessionsByDayOffset.get(offset) ?? []).sort((a, b) => {
      const order: Record<SessionPhase, number> = { learn: 0, review: 1, final: 2 };
      if (order[a.phase] !== order[b.phase]) {
        return order[a.phase] - order[b.phase];
      }
      return a.topicIndex - b.topicIndex;
    });

    const newCount = sessions.filter((s) => s.phase === "learn").length;
    const reviewCount = sessions.filter((s) => s.phase === "review").length;
    const finalCount = sessions.filter((s) => s.phase === "final").length;
    const estimatedMinutes = sessions.reduce(
      (sum, s) => sum + s.estimatedMinutes,
      0,
    );

    if (!isExamDay) {
      totalSessions += sessions.length;
      newSessions += newCount;
      reviewSessions += reviewCount + finalCount;
      totalMinutes += estimatedMinutes;
      if (sessions.length > peakDaySessions) {
        peakDaySessions = sessions.length;
      }
      if (sessions.length > 0) {
        activeStudyDays += 1;
      }
    }

    days.push({
      date: addDaysIso(startDate, offset),
      dayNumber: offset + 1,
      daysUntilExam: totalDaysUntilExam - offset,
      isExamDay,
      isBufferDay,
      sessions,
      newCount,
      reviewCount,
      finalCount,
      estimatedMinutes,
    });
  }

  const totalTopicPassesSum = topicSummaries.reduce(
    (sum, t) => sum + t.totalPasses,
    0,
  );

  return {
    input: {
      examTitle,
      examDate,
      startDate,
      topicCount,
      intensity,
      finalBufferDays: effectiveBufferDays,
    },
    days,
    topics: topicSummaries,
    summary: {
      totalDaysUntilExam,
      studyDays,
      activeStudyDays,
      topicCount,
      totalSessions,
      newSessions,
      reviewSessions,
      avgSessionsPerDay:
        studyDays > 0 ? Math.round((totalSessions / studyDays) * 10) / 10 : 0,
      peakDaySessions,
      avgMinutesPerDay:
        studyDays > 0 ? Math.round(totalMinutes / studyDays) : 0,
      avgPassesPerTopic:
        topicCount > 0
          ? Math.round((totalTopicPassesSum / topicCount) * 10) / 10
          : 0,
      introEndsOn: addDaysIso(startDate, maxLearnOffset),
      isTightWindow: totalDaysUntilExam < 5 || topicCount / studyDays > 3,
    },
  };
}

export function buildBonsaiSpaceImportUrl(
  appOrigin: string,
  schedule: GeneratedExamSchedule,
  customTopicNames?: ReadonlyArray<string>,
): string {
  const params = new URLSearchParams();
  params.set("t", schedule.input.examTitle.slice(0, 120));
  params.set("d", schedule.input.examDate);
  params.set("s", schedule.input.startDate);
  params.set("n", String(schedule.input.topicCount));
  params.set("m", schedule.input.intensity);
  params.set("b", String(schedule.input.finalBufferDays));

  // Only serialize custom topic names if the user actually customized any of them
  const hasCustomNames =
    customTopicNames?.some((name, idx) => {
      const trimmed = name.trim();
      return trimmed.length > 0 && trimmed !== `Topic ${idx + 1}`;
    }) ?? false;

  if (hasCustomNames && customTopicNames) {
    const serialized = schedule.topics
      .map((t) => t.topicName.replace(/\|/g, "/").trim())
      .join("|");
    // Keep URL well within safe browser limits
    if (serialized.length <= 1200) {
      params.set("names", serialized);
    }
  }

  const base = appOrigin.replace(/\/+$/, "");
  return `${base}/import/exam-plan?${params.toString()}`;
}

export function formatScheduleAsMarkdown(
  schedule: GeneratedExamSchedule,
): string {
  const lines: string[] = [
    `# ${schedule.input.examTitle} — Spaced-Repetition Study Plan`,
    "",
    `- **Exam date:** ${formatDisplayDate(schedule.input.examDate, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}`,
    `- **Countdown:** ${schedule.summary.totalDaysUntilExam} ${schedule.summary.totalDaysUntilExam === 1 ? "day" : "days"}`,
    `- **Topics:** ${schedule.summary.topicCount} (${schedule.summary.avgPassesPerTopic} passes/topic)`,
    `- **Cadence:** ${INTENSITY_PRESETS[schedule.input.intensity].label}`,
    `- **Total study sessions:** ${schedule.summary.totalSessions} (~${schedule.summary.avgMinutesPerDay} min/day)`,
    "",
    "## Day-by-Day Schedule",
    "",
  ];

  for (const day of schedule.days) {
    if (day.isExamDay) {
      lines.push(
        `### ${formatDisplayDate(day.date)} — Exam Day (${schedule.input.examTitle})`,
        "",
        "- [ ] Rest well, quick formula/concept glance only — you've got this!",
        "",
      );
      continue;
    }

    if (day.sessions.length === 0) continue;

    const countdownLabel = `D-${day.daysUntilExam}`;
    const suffix = day.isBufferDay ? " · Final Recall" : "";
    lines.push(
      `### ${formatDisplayDate(day.date)} (${countdownLabel}${suffix}) — ~${day.estimatedMinutes} min`,
    );
    for (const session of day.sessions) {
      const tag =
        session.phase === "learn"
          ? "First Study"
          : session.phase === "final"
            ? "Final Recall"
            : `Review #${session.passNumber - 1} (+${session.intervalDays}d)`;
      lines.push(`- [ ] **${session.topicName}** — ${tag}`);
    }
    lines.push("");
  }

  lines.push(
    "---",
    "Generated with Bonsai Spaced-Repetition Exam Planner (https://mybonsai.space/tools/exam-planner)",
  );

  return lines.join("\n");
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function toIcsDate(iso: string): string {
  return iso.replace(/-/g, "");
}

export function formatScheduleAsIcs(schedule: GeneratedExamSchedule): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");

  const events: string[] = [];

  for (const day of schedule.days) {
    if (!day.isExamDay && day.sessions.length === 0) continue;

    const dtStart = toIcsDate(day.date);
    const dtEnd = toIcsDate(addDaysIso(day.date, 1));
    const uid = `bonsai-exam-${day.date}-${day.dayNumber}@mybonsai.space`;

    if (day.isExamDay) {
      events.push(
        [
          "BEGIN:VEVENT",
          `UID:${uid}`,
          `DTSTAMP:${stamp}`,
          `DTSTART;VALUE=DATE:${dtStart}`,
          `DTEND;VALUE=DATE:${dtEnd}`,
          `SUMMARY:${escapeIcsText(`Exam Day: ${schedule.input.examTitle}`)}`,
          `DESCRIPTION:${escapeIcsText(`Spaced-repetition countdown complete for ${schedule.input.examTitle}.`)}`,
          "END:VEVENT",
        ].join("\r\n"),
      );
      continue;
    }

    const summary = `${schedule.input.examTitle} (D-${day.daysUntilExam}): ${day.sessions.length} ${day.sessions.length === 1 ? "session" : "sessions"} (~${day.estimatedMinutes}m)`;
    const descriptionLines = day.sessions.map((s) => {
      const label =
        s.phase === "learn"
          ? "First Study"
          : s.phase === "final"
            ? "Final Recall"
            : `Review #${s.passNumber - 1}`;
      return `• ${s.topicName} (${label})`;
    });

    events.push(
      [
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${dtStart}`,
        `DTEND;VALUE=DATE:${dtEnd}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        `DESCRIPTION:${escapeIcsText(descriptionLines.join("\n"))}`,
        "END:VEVENT",
      ].join("\r\n"),
    );
  }

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bonsai//Exam Countdown Planner//EN",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");
}
