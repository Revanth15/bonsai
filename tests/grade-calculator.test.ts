import { describe, expect, it } from "vitest";
import {
  COURSE_PRESETS,
  calculateQuickGrade,
  calculateSegmentsGrade,
  formatGpaValue,
  formatGradeBadge,
  formatPercent,
  getGradeTier,
  getGradingSystem,
  projectCourseGrade,
} from "../apps/marketing/src/lib/grade-calculator";

const usSystem = getGradingSystem("us-4.0");

describe("Weighted Exam & Final Grade Calculator math", () => {
  it("computes exact required final exam score for a standard 100% syllabus", () => {
    // STEM preset: 92*20 + 86*10 + 84*20 + 88*20 = 1840 + 860 + 1680 + 1760 = 6140
    // Target 90 over 100 total weight -> need (9000 - 6140) / 30 = 2860 / 30 = 95.3333...%
    const res = calculateSegmentsGrade({
      segments: COURSE_PRESETS[0].segments.map((s, idx) => ({
        ...s,
        id: `s-${idx}`,
      })),
      targetGrade: 90,
      system: usSystem,
    });

    expect(res.gradedWeight).toBe(70);
    expect(res.remainingWeight).toBe(30);
    expect(res.totalWeight).toBe(100);
    expect(res.weightDeltaFrom100).toBe(0);
    expect(res.remainingNames).toEqual(["Final Exam"]);
    expect(res.currentAverage).toBeCloseTo(61.4 / 0.7, 5);
    expect(res.currentTier?.label).toBe("B+");
    expect(res.requiredScore).toBeCloseTo(95.3333, 3);
    expect(res.tone).toBe("stretch");
    expect(res.maxPossibleGrade).toBeCloseTo(91.4, 5);
    expect(res.minPossibleGrade).toBeCloseTo(61.4, 5);
    expect(res.tierMatrix.length).toBeGreaterThan(0);
  });

  it("supports quick current-grade mode and detects extra-credit targets", () => {
    // 85 * 0.75 = 63.75; to get 90 with 25% remaining -> (90 - 63.75) / 0.25 = 105%
    const res = calculateQuickGrade({
      currentGrade: 85,
      remainingWeight: 25,
      targetGrade: 90,
      system: usSystem,
    });

    expect(res.currentAverage).toBeCloseTo(85, 5);
    expect(res.requiredScore).toBeCloseTo(105, 5);
    expect(res.tone).toBe("extra-credit");
    expect(res.maxPossibleGrade).toBeCloseTo(88.75, 5);
  });

  it("classifies already-secured targets when required score is <= 0", () => {
    // 95 * 0.80 = 76; target 73 -> (73 - 76) / 0.20 = -15%
    const res = calculateQuickGrade({
      currentGrade: 95,
      remainingWeight: 20,
      targetGrade: 73,
      system: usSystem,
    });

    expect(res.requiredScore).toBeCloseTo(-15, 5);
    expect(res.tone).toBe("locked");
  });

  it("handles multiple ungraded segments and partial syllabus weights gracefully", () => {
    const res = calculateSegmentsGrade({
      segments: [
        { id: "hw", name: "Homework", score: 90, weight: 30 },
        { id: "mid", name: "Midterm", score: null, weight: 20 },
        { id: "fin", name: "Final Exam", score: null, weight: 30 },
      ],
      targetGrade: 85,
      system: usSystem,
    });

    // gradedWeight = 30, remainingWeight = 50 -> totalWeight = 80 (delta = +20)
    // required = (85 * 80 - 90 * 30) / 50 = (6800 - 2700) / 50 = 82%
    expect(res.gradedWeight).toBe(30);
    expect(res.remainingWeight).toBe(50);
    expect(res.totalWeight).toBe(80);
    expect(res.weightDeltaFrom100).toBe(20);
    expect(res.remainingNames).toEqual(["Midterm", "Final Exam"]);
    expect(res.requiredScore).toBeCloseTo(82, 5);
    expect(res.tone).toBe("achievable");
  });

  it("returns complete tone when remaining weight is 0", () => {
    const res = calculateQuickGrade({
      currentGrade: 88,
      remainingWeight: 0,
      targetGrade: 90,
      system: usSystem,
    });

    expect(res.requiredScore).toBeNull();
    expect(res.tone).toBe("complete");
    expect(res.currentAverage).toBeCloseTo(88, 5);
  });

  it("projects course grade for a hypothetical remaining exam score", () => {
    const res = calculateQuickGrade({
      currentGrade: 80,
      remainingWeight: 25,
      targetGrade: 85,
      system: usSystem,
    });

    // 80 * 0.75 + 100 * 0.25 = 60 + 25 = 85
    expect(projectCourseGrade(res, 100)).toBeCloseTo(85, 5);
    // 80 * 0.75 + 60 * 0.25 = 60 + 15 = 75
    expect(projectCourseGrade(res, 60)).toBeCloseTo(75, 5);
  });

  it("maps grade tiers across grading systems and formats badges and percentages cleanly", () => {
    expect(getGradeTier(97, usSystem).label).toBe("A+");
    expect(getGradeTier(93, usSystem).label).toBe("A");
    expect(getGradeTier(90, usSystem).label).toBe("A-");
    expect(getGradeTier(87, usSystem).label).toBe("B+");
    expect(getGradeTier(73, usSystem).label).toBe("C");
    expect(getGradeTier(59.9, usSystem).label).toBe("F");

    const sgSystem = getGradingSystem("sg-5.0");
    const sgTier = getGradeTier(82, sgSystem);
    expect(sgTier.label).toBe("A-");
    expect(formatGpaValue(sgTier, sgSystem)).toBe("4.5 / 5.0");
    expect(formatGradeBadge(82, sgSystem)).toBe("A- · 4.5");

    const deSystem = getGradingSystem("de-5.0");
    expect(formatGradeBadge(95, deSystem)).toBe("1.0");

    expect(formatPercent(-0.001, 1)).toBe("0.0%");
    expect(formatPercent(95.3333, 1)).toBe("95.3%");
    expect(formatPercent(null)).toBe("—");
  });
});
