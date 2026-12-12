export type ExamPlanIntensity = "relaxed" | "balanced" | "intensive";

export interface ExamPlanImportParams {
  examTitle: string;
  examDate: string; // YYYY-MM-DD
  startDate: string; // YYYY-MM-DD
  topicCount: number;
  intensity: ExamPlanIntensity;
  finalBufferDays: 0 | 1 | 2;
  topicNames?: string[];
}

export interface ImportedStudySession {
  id: string;
  topicIndex: number;
  topicName: string;
  passNumber: number;
  phase: "learn" | "review" | "final";
  intervalDays: number;
  estimatedMinutes: number;
}

export interface ImportedStudyDay {
  date: string;
  dayNumber: number;
  daysUntilExam: number;
  isExamDay: boolean;
  isBufferDay: boolean;
  sessions: ImportedStudySession[];
  estimatedMinutes: number;
}

export interface ImportedExamPlan {
  params: ExamPlanImportParams;
  topics: Array<{
    index: number;
    title: string;
    learnDate: string;
    reviewDates: string[];
  }>;
  days: ImportedStudyDay[];
  totalDaysUntilExam: number;
  totalSessions: number;
  avgMinutesPerDay: number;
}

const MS_PER_DAY = 86_400_000;

const INTENSITY_CONFIG: Record<
  ExamPlanIntensity,
  {
    label: string;
    offsets: readonly number[];
    extensionFactor: number;
    learnMinutes: number;
    reviewMinutes: number;
  }
> = {
  relaxed: {
    label: "Light (4 passes)",
    offsets: [2, 6, 14],
    extensionFactor: 2.1,
    learnMinutes: 25,
    reviewMinutes: 10,
  },
  balanced: {
    label: "SM-2 Classic (5 passes)",
    offsets: [1, 3, 7, 14],
    extensionFactor: 1.9,
    learnMinutes: 30,
    reviewMinutes: 12,
  },
  intensive: {
    label: "Intensive (6 passes)",
    offsets: [1, 2, 5, 10, 21],
    extensionFactor: 1.75,
    learnMinutes: 35,
    reviewMinutes: 15,
  },
};

function parseIsoDate(iso: string): Date | null {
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

function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysIso(iso: string, days: number): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  return formatIsoDate(new Date(parsed.getTime() + days * MS_PER_DAY));
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const from = parseIsoDate(fromIso);
  const to = parseIsoDate(toIso);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

export function formatShortDisplayDate(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function parseExamPlanSearchParams(
  search: string,
): ExamPlanImportParams {
  const params = new URLSearchParams(search);
  const today = getTodayIso();

  const rawTitle = params.get("t")?.trim() ?? "";
  const examTitle = rawTitle.slice(0, 120) || "Upcoming Exam";

  const rawStart = params.get("s")?.trim() ?? "";
  const startDate = parseIsoDate(rawStart) ? rawStart : today;

  const rawExamDate = params.get("d")?.trim() ?? "";
  const parsedExamDate = parseIsoDate(rawExamDate)
    ? rawExamDate
    : addDaysIso(startDate, 21);
  const diff = diffDaysIso(startDate, parsedExamDate);
  const examDate =
    diff >= 1 && diff <= 180
      ? parsedExamDate
      : addDaysIso(startDate, Math.max(1, Math.min(180, diff || 21)));

  const parsedCount = Number.parseInt(params.get("n") ?? "12", 10);
  const topicCount = Number.isFinite(parsedCount)
    ? Math.max(1, Math.min(60, parsedCount))
    : 12;

  const rawIntensity = params.get("m");
  const intensity: ExamPlanIntensity =
    rawIntensity === "relaxed" ||
    rawIntensity === "balanced" ||
    rawIntensity === "intensive"
      ? rawIntensity
      : "balanced";

  const rawBuffer = Number.parseInt(params.get("b") ?? "1", 10);
  const finalBufferDays: 0 | 1 | 2 =
    rawBuffer === 0 || rawBuffer === 1 || rawBuffer === 2 ? rawBuffer : 1;

  const rawNames = params.get("names");
  const topicNames = rawNames
    ? rawNames
        .split("|")
        .map((n) => n.trim().slice(0, 120))
        .slice(0, 60)
    : undefined;

  return {
    examTitle,
    examDate,
    startDate,
    topicCount,
    intensity,
    finalBufferDays,
    ...(topicNames && topicNames.length > 0 ? { topicNames } : {}),
  };
}

export function serializeExamPlanSearchParams(
  plan: ExamPlanImportParams,
): string {
  const params = new URLSearchParams();
  params.set("t", plan.examTitle);
  params.set("d", plan.examDate);
  params.set("s", plan.startDate);
  params.set("n", String(plan.topicCount));
  params.set("m", plan.intensity);
  params.set("b", String(plan.finalBufferDays));
  if (plan.topicNames && plan.topicNames.length > 0) {
    params.set("names", plan.topicNames.join("|"));
  }
  return params.toString();
}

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
    let cursor = maxPreset;
    while (true) {
      const next = Math.round(cursor * extensionFactor);
      if (next <= cursor || next > remainingWindow) break;
      rawOffsets.push(next);
      cursor = next;
    }
    const last = rawOffsets[rawOffsets.length - 1] ?? 0;
    if (remainingWindow - last >= 4) {
      rawOffsets.push(remainingWindow);
    }
  } else {
    const scale = remainingWindow / maxPreset;
    let prev = 0;
    for (const baseOffset of presetOffsets) {
      const scaled = Math.max(prev + 1, Math.round(baseOffset * scale));
      if (scaled <= remainingWindow) {
        rawOffsets.push(scaled);
        prev = scaled;
      }
    }
    const last = rawOffsets[rawOffsets.length - 1] ?? 0;
    if (last < remainingWindow && remainingWindow >= 1) {
      rawOffsets.push(remainingWindow);
    }
  }

  return Array.from(
    new Set(rawOffsets.filter((o) => o >= 1 && o <= remainingWindow)),
  ).sort((a, b) => a - b);
}

export function buildImportedExamPlan(
  params: ExamPlanImportParams,
): ImportedExamPlan {
  const totalDaysUntilExam = Math.max(
    1,
    Math.min(180, diffDaysIso(params.startDate, params.examDate)),
  );
  const preset = INTENSITY_CONFIG[params.intensity];
  const studyDays = totalDaysUntilExam;
  const effectiveBuffer: 0 | 1 | 2 =
    studyDays >= 5
      ? params.finalBufferDays
      : studyDays >= 3 && params.finalBufferDays > 0
        ? 1
        : 0;
  const regularStudyDays = Math.max(1, studyDays - effectiveBuffer);
  const lastStudyDayOffset = studyDays - 1;

  const introWindowDays =
    regularStudyDays <= 2
      ? regularStudyDays
      : Math.max(
          1,
          Math.min(
            regularStudyDays - 1,
            Math.max(
              Math.ceil(regularStudyDays * 0.58),
              Math.min(regularStudyDays - 1, Math.ceil(params.topicCount / 4)),
            ),
          ),
        );

  const sessionsByOffset = new Map<number, ImportedStudySession[]>();
  for (let offset = 0; offset <= totalDaysUntilExam; offset += 1) {
    sessionsByOffset.set(offset, []);
  }

  const topics: ImportedExamPlan["topics"] = [];

  for (let i = 0; i < params.topicCount; i += 1) {
    const topicIndex = i + 1;
    const customName = params.topicNames?.[i]?.trim();
    const title = customName ? customName.slice(0, 120) : `Topic ${topicIndex}`;
    const learnOffset =
      params.topicCount === 1
        ? 0
        : Math.min(
            introWindowDays - 1,
            Math.floor((i * introWindowDays) / params.topicCount),
          );

    const remainingWindow = Math.max(0, lastStudyDayOffset - learnOffset);
    const reviewOffsets = computeReviewOffsets(
      remainingWindow,
      preset.offsets,
      preset.extensionFactor,
    );
    const allOffsets = [
      learnOffset,
      ...reviewOffsets.map((r) => learnOffset + r),
    ];

    let prevOffset = learnOffset;
    allOffsets.forEach((dayOffset, passIdx) => {
      const isLearn = passIdx === 0;
      const isBuffer =
        !isLearn &&
        effectiveBuffer > 0 &&
        dayOffset >= studyDays - effectiveBuffer;
      const phase = isLearn ? "learn" : isBuffer ? "final" : "review";
      const intervalDays = isLearn ? 0 : dayOffset - prevOffset;
      prevOffset = dayOffset;

      sessionsByOffset.get(dayOffset)?.push({
        id: `t${topicIndex}-p${passIdx + 1}`,
        topicIndex,
        topicName: title,
        passNumber: passIdx + 1,
        phase,
        intervalDays,
        estimatedMinutes: isLearn
          ? preset.learnMinutes
          : phase === "final"
            ? Math.max(8, Math.round(preset.reviewMinutes * 0.8))
            : preset.reviewMinutes,
      });
    });

    const dates = allOffsets.map((o) => addDaysIso(params.startDate, o));
    topics.push({
      index: topicIndex,
      title,
      learnDate: dates[0],
      reviewDates: dates.slice(1),
    });
  }

  const days: ImportedStudyDay[] = [];
  let totalSessions = 0;
  let totalMinutes = 0;

  for (let offset = 0; offset <= totalDaysUntilExam; offset += 1) {
    const isExamDay = offset === totalDaysUntilExam;
    const isBufferDay =
      !isExamDay &&
      effectiveBuffer > 0 &&
      offset >= studyDays - effectiveBuffer;
    const sessions = (sessionsByOffset.get(offset) ?? []).sort((a, b) => {
      const order = { learn: 0, review: 1, final: 2 } as const;
      if (order[a.phase] !== order[b.phase]) {
        return order[a.phase] - order[b.phase];
      }
      return a.topicIndex - b.topicIndex;
    });
    const estimatedMinutes = sessions.reduce(
      (sum, s) => sum + s.estimatedMinutes,
      0,
    );
    if (!isExamDay) {
      totalSessions += sessions.length;
      totalMinutes += estimatedMinutes;
    }
    days.push({
      date: addDaysIso(params.startDate, offset),
      dayNumber: offset + 1,
      daysUntilExam: totalDaysUntilExam - offset,
      isExamDay,
      isBufferDay,
      sessions,
      estimatedMinutes,
    });
  }

  return {
    params,
    topics,
    days,
    totalDaysUntilExam,
    totalSessions,
    avgMinutesPerDay:
      studyDays > 0 ? Math.round(totalMinutes / studyDays) : 0,
  };
}

export function buildExamRubricNotes(plan: ImportedExamPlan): string {
  const presetLabel = INTENSITY_CONFIG[plan.params.intensity].label;
  const lines: string[] = [
    `Spaced-Repetition Study Plan (${presetLabel})`,
    `Start: ${plan.params.startDate} · Exam: ${plan.params.examDate} (${plan.totalDaysUntilExam} days)`,
    `${plan.topics.length} topics · ${plan.totalSessions} total sessions (~${plan.avgMinutesPerDay} min/day)`,
    "",
    "Review Schedule:",
  ];

  for (const day of plan.days) {
    if (day.isExamDay) {
      lines.push(`${day.date} (Exam Day): ${plan.params.examTitle}`);
      continue;
    }
    if (day.sessions.length === 0) continue;
    const items = day.sessions
      .map((s) =>
        s.phase === "learn"
          ? `${s.topicName} [Learn]`
          : s.phase === "final"
            ? `${s.topicName} [Final]`
            : `${s.topicName} [R${s.passNumber - 1}]`,
      )
      .join(", ");
    lines.push(`${day.date} (D-${day.daysUntilExam}): ${items}`);
  }

  return lines.join("\n").slice(0, 15_500);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildExamScheduleHtml(plan: ImportedExamPlan): string {
  const presetLabel = INTENSITY_CONFIG[plan.params.intensity].label;
  const storageKey = `bonsai-exam-plan:${plan.params.examTitle}:${plan.params.examDate}:${plan.params.topicCount}`;

  const dayCardsHtml = plan.days
    .filter((day) => day.isExamDay || day.sessions.length > 0)
    .map((day) => {
      if (day.isExamDay) {
        return `<section class="day-card exam-day">
          <div class="day-header">
            <span class="badge badge-exam">EXAM DAY</span>
            <strong>${escapeHtml(formatShortDisplayDate(day.date))}</strong>
          </div>
          <p class="exam-note">${escapeHtml(plan.params.examTitle)} — quick warm-up only, trust your spaced reviews.</p>
        </section>`;
      }

      const itemsHtml = day.sessions
        .map((s) => {
          const tag =
            s.phase === "learn"
              ? "First Study"
              : s.phase === "final"
                ? "Final Recall"
                : `Review #${s.passNumber - 1} (+${s.intervalDays}d)`;
          const badgeClass =
            s.phase === "learn"
              ? "badge-learn"
              : s.phase === "final"
                ? "badge-final"
                : "badge-review";
          const checkId = `${day.date}-${s.id}`;
          return `<label class="session-row">
            <input type="checkbox" data-session="${escapeHtml(checkId)}" />
            <span class="session-name">${escapeHtml(s.topicName)}</span>
            <span class="badge ${badgeClass}">${escapeHtml(tag)}</span>
          </label>`;
        })
        .join("");

      return `<section class="day-card">
        <div class="day-header">
          <div>
            <span class="countdown">D-${day.daysUntilExam}</span>
            <strong>${escapeHtml(formatShortDisplayDate(day.date))}</strong>
          </div>
          <span class="meta">${day.sessions.length} ${day.sessions.length === 1 ? "session" : "sessions"} · ~${day.estimatedMinutes}m</span>
        </div>
        <div class="session-list">${itemsHtml}</div>
      </section>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(plan.params.examTitle)} — Spaced-Repetition Schedule</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f6f3ec;
      --surface: #fcfaf5;
      --ink: #102018;
      --muted: #5a6a61;
      --border: rgba(16, 32, 24, 0.12);
      --accent: #1f8a58;
      --accent-soft: rgba(31, 138, 88, 0.12);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0c1410;
        --surface: #131e18;
        --ink: #f1efe8;
        --muted: #98a89f;
        --border: rgba(241, 239, 232, 0.12);
        --accent: #2ea06a;
        --accent-soft: rgba(46, 160, 106, 0.18);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 64px;
      background: var(--bg);
      color: var(--ink);
      font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
      line-height: 1.5;
    }
    .wrap { max-width: 780px; margin: 0 auto; }
    header {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 20px 22px;
      margin-bottom: 18px;
    }
    h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: -0.02em; }
    .sub { margin: 0; color: var(--muted); font-size: 13.5px; }
    .progress-bar {
      margin-top: 14px;
      height: 8px;
      border-radius: 999px;
      background: var(--border);
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      width: 0%;
      background: var(--accent);
      transition: width 0.2s ease;
    }
    .progress-label {
      margin-top: 6px;
      font-size: 12px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .day-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .exam-day { border-color: var(--accent); background: var(--accent-soft); }
    .day-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 10px;
      font-size: 14px;
    }
    .countdown {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--accent);
      margin-right: 8px;
    }
    .meta { font-size: 12px; color: var(--muted); }
    .session-list { display: flex; flex-direction: column; gap: 6px; }
    .session-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      cursor: pointer;
      font-size: 13.5px;
    }
    .session-row input:checked + .session-name {
      text-decoration: line-through;
      opacity: 0.55;
    }
    .session-name { flex: 1; font-weight: 500; }
    .badge {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .badge-learn { background: var(--accent-soft); color: var(--accent); }
    .badge-review { background: var(--border); color: var(--ink); }
    .badge-final { background: rgba(217, 155, 43, 0.16); color: #b7791f; }
    .badge-exam { background: var(--accent); color: #fff; }
    .exam-note { margin: 0; font-size: 13.5px; color: var(--muted); }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>${escapeHtml(plan.params.examTitle)}</h1>
      <p class="sub">Exam on ${escapeHtml(formatShortDisplayDate(plan.params.examDate))} · ${plan.topics.length} topics · ${plan.totalSessions} spaced sessions · ${escapeHtml(presetLabel)}</p>
      <div class="progress-bar"><div class="progress-fill" id="progress-fill"></div></div>
      <div class="progress-label" id="progress-label">0 of ${plan.totalSessions} sessions completed</div>
    </header>
    ${dayCardsHtml}
  </div>
  <script>
    (function() {
      var key = ${JSON.stringify(storageKey)};
      var boxes = Array.prototype.slice.call(document.querySelectorAll('input[data-session]'));
      var saved = {};
      try { saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) {}
      function update() {
        var done = 0;
        boxes.forEach(function(box) { if (box.checked) done++; });
        var pct = boxes.length ? Math.round((done / boxes.length) * 100) : 0;
        var fill = document.getElementById('progress-fill');
        var label = document.getElementById('progress-label');
        if (fill) fill.style.width = pct + '%';
        if (label) label.textContent = done + ' of ' + boxes.length + ' sessions completed (' + pct + '%)';
      }
      boxes.forEach(function(box) {
        var id = box.getAttribute('data-session');
        if (saved[id]) box.checked = true;
        box.addEventListener('change', function() {
          saved[id] = box.checked;
          try { localStorage.setItem(key, JSON.stringify(saved)); } catch (e) {}
          update();
        });
      });
      update();
    })();
  </script>
</body>
</html>`;
}
