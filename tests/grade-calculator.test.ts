import { describe, expect, it } from "vitest";
import {
  SYLLABUS_PRESETS,
  calculateQuickFinalGrade,
  calculateWeightedFinalGrade,
  formatPercent,
  getLetterGrade,
  projectCourseGrade,
} from "../apps/marketing/src/lib/grade-calculator";

describe("Weighted Exam & Final Grade Calculator math", () => {
  it("computes exact required final exam score for a standard 100% syllabus", () => {
    // 92*0.20 + 86*0.10 + 84*0.20 + 88*0.20 = 18.4 + 8.6 + 16.8 + 17.6 = 61.4
    // Target 90 -> need (90 - 61.4) / 0.30 = 28.6 / 0.30 = 95.3333...%
    const res = calculateWeightedFinalGrade({
      categories: SYLLABUS_PRESETS[0].categories.map((c, idx) => ({
        ...c,
        id: `c-${idx}`,
      })),
      finalWeight: 30,
      targetGrade: 90,
    });

    expect(res.gradedWeight).toBe(70);
    expect(res.finalWeight).toBe(30);
    expect(res.totalSyllabusWeight).toBe(100);
    expect(res.weightDeltaFrom100).toBe(0);
    expect(res.weightedPointsEarned).toBeCloseTo(61.4, 5);
    expect(res.currentAverage).toBeCloseTo(61.4 / 0.7, 5);
    expect(res.currentLetter).toBe("B+");
    expect(res.requiredFinalScore).toBeCloseTo(95.3333, 3);
    expect(res.tone).toBe("stretch");
    expect(res.maxPossibleGrade).toBeCloseTo(91.4, 5);
    expect(res.minPossibleGrade).toBeCloseTo(61.4, 5);
  });

  it("supports quick current-grade mode and detects extra-credit targets", () => {
    // 85 * 0.75 = 63.75; to get 90 with 25% final -> (90 - 63.75) / 0.25 = 105%
    const res = calculateQuickFinalGrade({
      currentGrade: 85,
      finalWeight: 25,
      targetGrade: 90,
    });

    expect(res.currentAverage).toBeCloseTo(85, 5);
    expect(res.requiredFinalScore).toBeCloseTo(105, 5);
    expect(res.tone).toBe("extra-credit");
    expect(res.maxPossibleGrade).toBeCloseTo(88.75, 5);
  });

  it("classifies already-secured targets when required score is <= 0", () => {
    // 95 * 0.80 = 76; target 73 -> (73 - 76) / 0.20 = -15%
    const res = calculateQuickFinalGrade({
      currentGrade: 95,
      finalWeight: 20,
      targetGrade: 73,
    });

    expect(res.requiredFinalScore).toBeCloseTo(-15, 5);
    expect(res.tone).toBe("locked");
  });

  it("handles ungraded categories and partial syllabus weights gracefully", () => {
    const res = calculateWeightedFinalGrade({
      categories: [
        { id: "hw", name: "Homework", score: 90, weight: 30 },
        { id: "mid", name: "Midterm", score: null, weight: 20 },
      ],
      finalWeight: 30,
      targetGrade: 85,
    });

    // courseworkWeight = 50, finalWeight = 30 -> total = 80 (delta = +20)
    // gradedWeight = 30, effectiveWeight = 60
    // required = (85 * 60 - 90 * 30) / 30 = (5100 - 2700) / 30 = 80%
    expect(res.courseworkWeight).toBe(50);
    expect(res.gradedWeight).toBe(30);
    expect(res.totalSyllabusWeight).toBe(80);
    expect(res.weightDeltaFrom100).toBe(20);
    expect(res.requiredFinalScore).toBeCloseTo(80, 5);
    expect(res.tone).toBe("achievable");
  });

  it("returns invalid tone when final exam weight is 0", () => {
    const res = calculateQuickFinalGrade({
      currentGrade: 88,
      finalWeight: 0,
      targetGrade: 90,
    });

    expect(res.requiredFinalScore).toBeNull();
    expect(res.tone).toBe("invalid");
  });

  it("projects course grade for a hypothetical final exam score", () => {
    const res = calculateQuickFinalGrade({
      currentGrade: 80,
      finalWeight: 25,
      targetGrade: 85,
    });

    // 80 * 0.75 + 100 * 0.25 = 60 + 25 = 85
    expect(projectCourseGrade(res, 100)).toBeCloseTo(85, 5);
    // 80 * 0.75 + 60 * 0.25 = 60 + 15 = 75
    expect(projectCourseGrade(res, 60)).toBeCloseTo(75, 5);
  });

  it("maps letter grades and formats percentages cleanly", () => {
    expect(getLetterGrade(97)).toBe("A+");
    expect(getLetterGrade(93)).toBe("A");
    expect(getLetterGrade(90)).toBe("A-");
    expect(getLetterGrade(87)).toBe("B+");
    expect(getLetterGrade(73)).toBe("C");
    expect(getLetterGrade(59.9)).toBe("F");

    expect(formatPercent(-0.001, 1)).toBe("0.0%");
    expect(formatPercent(95.3333, 1)).toBe("95.3%");
    expect(formatPercent(null)).toBe("—");
  });
});
