import { describe, expect, it } from "vitest";
import {
  buildBonsaiSpaceImportUrl,
  formatScheduleAsIcs,
  formatScheduleAsMarkdown,
  generateExamSchedule,
} from "../apps/marketing/src/lib/exam-planner";
import {
  buildExamRubricNotes,
  buildExamScheduleHtml,
  buildImportedExamPlan,
  parseExamPlanSearchParams,
} from "../apps/management/ui/src/lib/exam-plan-import";

describe("Spaced-Repetition Exam Countdown Planner", () => {
  it("generates an expanding-interval schedule from exam date and topic count", () => {
    const schedule = generateExamSchedule({
      examTitle: "Organic Chemistry Midterm",
      startDate: "2026-12-01",
      examDate: "2026-12-22",
      topicCount: 12,
      intensity: "balanced",
      finalBufferDays: 1,
    });

    expect(schedule.summary.totalDaysUntilExam).toBe(21);
    expect(schedule.summary.topicCount).toBe(12);
    expect(schedule.topics).toHaveLength(12);
    expect(schedule.summary.newSessions).toBe(12);
    expect(schedule.summary.reviewSessions).toBeGreaterThan(24);
    expect(schedule.summary.avgPassesPerTopic).toBeGreaterThanOrEqual(4);

    // Every topic should be learned before exam day and have strictly increasing review dates
    for (const topic of schedule.topics) {
      expect(topic.learnDate < "2026-12-22").toBe(true);
      expect(topic.reviewDates.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < topic.allDates.length; i += 1) {
        expect(topic.allDates[i] > topic.allDates[i - 1]).toBe(true);
        expect(topic.allDates[i] < "2026-12-22").toBe(true);
      }
    }

    // Last entry in days should be exam day
    const lastDay = schedule.days[schedule.days.length - 1];
    expect(lastDay.isExamDay).toBe(true);
    expect(lastDay.date).toBe("2026-12-22");
    expect(lastDay.daysUntilExam).toBe(0);
  });

  it("handles tight countdown windows gracefully without crashing", () => {
    const schedule = generateExamSchedule({
      examTitle: "Biochem Quiz",
      startDate: "2026-12-10",
      examDate: "2026-12-12",
      topicCount: 8,
      intensity: "intensive",
      finalBufferDays: 1,
    });

    expect(schedule.summary.totalDaysUntilExam).toBe(2);
    expect(schedule.summary.isTightWindow).toBe(true);
    expect(schedule.summary.newSessions).toBe(8);
    expect(schedule.summary.totalSessions).toBeGreaterThanOrEqual(8);
  });

  it("extends intervals for long countdowns (60 days)", () => {
    const schedule = generateExamSchedule({
      examTitle: "MCAT Biology",
      startDate: "2026-10-01",
      examDate: "2026-11-30",
      topicCount: 15,
      intensity: "balanced",
      finalBufferDays: 2,
    });

    expect(schedule.summary.totalDaysUntilExam).toBe(60);
    expect(schedule.topics[0].totalPasses).toBeGreaterThanOrEqual(6);
  });

  it("exports Markdown and iCalendar (.ics) schedules cleanly", () => {
    const schedule = generateExamSchedule({
      examTitle: "Linear Algebra Final",
      startDate: "2026-12-01",
      examDate: "2026-12-15",
      topicCount: 4,
      topicNames: ["Vector spaces", "Eigenvalues", "SVD", "Orthogonality"],
      intensity: "relaxed",
      finalBufferDays: 1,
    });

    const md = formatScheduleAsMarkdown(schedule);
    expect(md).toContain("# Linear Algebra Final — Spaced-Repetition Study Plan");
    expect(md).toContain("**Vector spaces**");
    expect(md).toContain("**Orthogonality**");

    const ics = formatScheduleAsIcs(schedule);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("SUMMARY:Exam Day: Linear Algebra Final");
  });

  it("round-trips the one-click Bonsai Space import URL cleanly", () => {
    const customNames = [
      "Alkene reactions",
      "Stereochemistry",
      "Substitution & Elimination",
      "NMR Spectroscopy",
    ];
    const schedule = generateExamSchedule({
      examTitle: "Orgo II Midterm",
      startDate: "2026-12-01",
      examDate: "2026-12-22",
      topicCount: 4,
      topicNames: customNames,
      intensity: "balanced",
      finalBufferDays: 1,
    });

    const importUrl = buildBonsaiSpaceImportUrl(
      "https://app.mybonsai.space",
      schedule,
      customNames,
    );
    const parsedUrl = new URL(importUrl);
    expect(parsedUrl.pathname).toBe("/import/exam-plan");

    const importParams = parseExamPlanSearchParams(parsedUrl.search);
    expect(importParams.examTitle).toBe("Orgo II Midterm");
    expect(importParams.examDate).toBe("2026-12-22");
    expect(importParams.topicCount).toBe(4);
    expect(importParams.topicNames).toEqual(customNames);

    const imported = buildImportedExamPlan(importParams);
    expect(imported.topics.map((t) => t.title)).toEqual(customNames);
    expect(imported.totalSessions).toBe(schedule.summary.totalSessions);

    const rubricNotes = buildExamRubricNotes(imported);
    expect(rubricNotes.length).toBeLessThanOrEqual(16_000);
    expect(rubricNotes).toContain("Alkene reactions [Learn]");

    const html = buildExamScheduleHtml(imported);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Orgo II Midterm");
    expect(html).toContain("Alkene reactions");
  });
});
