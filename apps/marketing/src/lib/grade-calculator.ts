export interface GradeSegment {
  id: string;
  name: string;
  /** Percentage score earned (0–150, null if ungraded / upcoming) */
  score: number | null;
  /** Syllabus weight in percentage points (0–100) */
  weight: number;
}

export interface GradeTier {
  /** Display label, e.g. "A-", "1st", "HD", "1.3" */
  label: string;
  /** Minimum percentage required for this tier */
  minPercent: number;
  /** Numeric GPA value if applicable (null for UK Honours / ECTS / Percentage) */
  gpa: number | null;
}

export type GradingSystemId =
  | "us-4.0"
  | "us-4.3"
  | "sg-5.0"
  | "sg-4.3"
  | "sg-poly-4.0"
  | "kr-4.5"
  | "uk-honours"
  | "au-7.0"
  | "de-5.0"
  | "in-10.0"
  | "ects"
  | "percent";

export interface GradingSystem {
  id: GradingSystemId;
  name: string;
  shortName: string;
  /** Max GPA value (e.g. 4.0, 4.3, 5.0, 7.0, 10.0), or null for non-numeric / inverted */
  maxGpa: number | null;
  /** True for inverted scales like Germany (1.0 best -> 5.0 fail) */
  inverted?: boolean;
  /** Default target percentage when switching to this system */
  defaultTarget: number;
  /** Tiers ordered from highest minPercent to lowest */
  tiers: ReadonlyArray<GradeTier>;
  /** Quick-select target percentages shown as chips */
  targetPresetPercents: ReadonlyArray<number>;
}

export const GRADING_SYSTEMS: ReadonlyArray<GradingSystem> = [
  {
    id: "us-4.0",
    name: "4.0 Scale (US)",
    shortName: "4.0 GPA",
    maxGpa: 4.0,
    defaultTarget: 90,
    targetPresetPercents: [93, 90, 87, 83, 80, 73],
    tiers: [
      { label: "A+", minPercent: 97, gpa: 4.0 },
      { label: "A", minPercent: 93, gpa: 4.0 },
      { label: "A-", minPercent: 90, gpa: 3.7 },
      { label: "B+", minPercent: 87, gpa: 3.3 },
      { label: "B", minPercent: 83, gpa: 3.0 },
      { label: "B-", minPercent: 80, gpa: 2.7 },
      { label: "C+", minPercent: 77, gpa: 2.3 },
      { label: "C", minPercent: 73, gpa: 2.0 },
      { label: "C-", minPercent: 70, gpa: 1.7 },
      { label: "D+", minPercent: 67, gpa: 1.3 },
      { label: "D", minPercent: 63, gpa: 1.0 },
      { label: "D-", minPercent: 60, gpa: 0.7 },
      { label: "F", minPercent: 0, gpa: 0.0 },
    ],
  },
  {
    id: "us-4.3",
    name: "4.3 Scale (US / Canada)",
    shortName: "4.3 GPA",
    maxGpa: 4.3,
    defaultTarget: 90,
    targetPresetPercents: [97, 93, 90, 87, 83, 73],
    tiers: [
      { label: "A+", minPercent: 97, gpa: 4.3 },
      { label: "A", minPercent: 93, gpa: 4.0 },
      { label: "A-", minPercent: 90, gpa: 3.7 },
      { label: "B+", minPercent: 87, gpa: 3.3 },
      { label: "B", minPercent: 83, gpa: 3.0 },
      { label: "B-", minPercent: 80, gpa: 2.7 },
      { label: "C+", minPercent: 77, gpa: 2.3 },
      { label: "C", minPercent: 73, gpa: 2.0 },
      { label: "C-", minPercent: 70, gpa: 1.7 },
      { label: "D+", minPercent: 67, gpa: 1.3 },
      { label: "D", minPercent: 63, gpa: 1.0 },
      { label: "D-", minPercent: 60, gpa: 0.7 },
      { label: "F", minPercent: 0, gpa: 0.0 },
    ],
  },
  {
    id: "kr-4.5",
    name: "4.5 Scale (South Korea)",
    shortName: "4.5 GPA",
    maxGpa: 4.5,
    defaultTarget: 90,
    targetPresetPercents: [95, 90, 85, 80, 75, 70],
    tiers: [
      { label: "A+", minPercent: 95, gpa: 4.5 },
      { label: "A0", minPercent: 90, gpa: 4.0 },
      { label: "B+", minPercent: 85, gpa: 3.5 },
      { label: "B0", minPercent: 80, gpa: 3.0 },
      { label: "C+", minPercent: 75, gpa: 2.5 },
      { label: "C0", minPercent: 70, gpa: 2.0 },
      { label: "D+", minPercent: 65, gpa: 1.5 },
      { label: "D0", minPercent: 60, gpa: 1.0 },
      { label: "F", minPercent: 0, gpa: 0.0 },
    ],
  },
  {
    id: "sg-5.0",
    name: "5.0 Scale (SG — NUS / NTU / SUTD / SIT / SUSS)",
    shortName: "SG 5.0",
    maxGpa: 5.0,
    defaultTarget: 80,
    targetPresetPercents: [85, 80, 75, 70, 65, 60],
    tiers: [
      { label: "A+", minPercent: 90, gpa: 5.0 },
      { label: "A", minPercent: 85, gpa: 5.0 },
      { label: "A-", minPercent: 80, gpa: 4.5 },
      { label: "B+", minPercent: 75, gpa: 4.0 },
      { label: "B", minPercent: 70, gpa: 3.5 },
      { label: "B-", minPercent: 65, gpa: 3.0 },
      { label: "C+", minPercent: 60, gpa: 2.5 },
      { label: "C", minPercent: 55, gpa: 2.0 },
      { label: "D+", minPercent: 50, gpa: 1.5 },
      { label: "D", minPercent: 45, gpa: 1.0 },
      { label: "F", minPercent: 0, gpa: 0.0 },
    ],
  },
  {
    id: "sg-4.3",
    name: "4.3 Scale (SG — SMU)",
    shortName: "SMU 4.3",
    maxGpa: 4.3,
    defaultTarget: 80,
    targetPresetPercents: [86, 83, 80, 77, 74, 70],
    tiers: [
      { label: "A+", minPercent: 86, gpa: 4.3 },
      { label: "A", minPercent: 83, gpa: 4.0 },
      { label: "A-", minPercent: 80, gpa: 3.7 },
      { label: "B+", minPercent: 77, gpa: 3.3 },
      { label: "B", minPercent: 74, gpa: 3.0 },
      { label: "B-", minPercent: 70, gpa: 2.7 },
      { label: "C+", minPercent: 66, gpa: 2.3 },
      { label: "C", minPercent: 63, gpa: 2.0 },
      { label: "C-", minPercent: 60, gpa: 1.7 },
      { label: "D+", minPercent: 53, gpa: 1.3 },
      { label: "D", minPercent: 50, gpa: 1.0 },
      { label: "F", minPercent: 0, gpa: 0.0 },
    ],
  },
  {
    id: "sg-poly-4.0",
    name: "4.0 Scale (SG — Polytechnics)",
    shortName: "SG Poly 4.0",
    maxGpa: 4.0,
    defaultTarget: 80,
    targetPresetPercents: [80, 75, 70, 65, 60, 50],
    tiers: [
      { label: "A", minPercent: 80, gpa: 4.0 },
      { label: "B+", minPercent: 75, gpa: 3.5 },
      { label: "B", minPercent: 70, gpa: 3.0 },
      { label: "C+", minPercent: 65, gpa: 2.5 },
      { label: "C", minPercent: 60, gpa: 2.0 },
      { label: "D+", minPercent: 55, gpa: 1.5 },
      { label: "D", minPercent: 50, gpa: 1.0 },
      { label: "D-", minPercent: 45, gpa: 0.5 },
      { label: "F", minPercent: 0, gpa: 0.0 },
    ],
  },
  {
    id: "uk-honours",
    name: "UK Honours",
    shortName: "UK Honours",
    maxGpa: null,
    defaultTarget: 70,
    targetPresetPercents: [70, 60, 50, 40],
    tiers: [
      { label: "1st", minPercent: 70, gpa: null },
      { label: "2:1", minPercent: 60, gpa: null },
      { label: "2:2", minPercent: 50, gpa: null },
      { label: "3rd", minPercent: 40, gpa: null },
      { label: "Fail", minPercent: 0, gpa: null },
    ],
  },
  {
    id: "au-7.0",
    name: "7.0 Scale (Australia)",
    shortName: "7.0 GPA",
    maxGpa: 7.0,
    defaultTarget: 80,
    targetPresetPercents: [80, 70, 60, 50],
    tiers: [
      { label: "HD", minPercent: 80, gpa: 7.0 },
      { label: "D", minPercent: 70, gpa: 6.0 },
      { label: "C", minPercent: 60, gpa: 5.0 },
      { label: "P", minPercent: 50, gpa: 4.0 },
      { label: "F", minPercent: 0, gpa: 0.0 },
    ],
  },
  {
    id: "de-5.0",
    name: "German (1.0–5.0)",
    shortName: "German 1–5",
    maxGpa: null,
    inverted: true,
    defaultTarget: 90,
    targetPresetPercents: [95, 90, 80, 70, 60, 50],
    tiers: [
      { label: "1.0", minPercent: 95, gpa: 1.0 },
      { label: "1.3", minPercent: 90, gpa: 1.3 },
      { label: "1.7", minPercent: 85, gpa: 1.7 },
      { label: "2.0", minPercent: 80, gpa: 2.0 },
      { label: "2.3", minPercent: 75, gpa: 2.3 },
      { label: "2.7", minPercent: 70, gpa: 2.7 },
      { label: "3.0", minPercent: 65, gpa: 3.0 },
      { label: "3.3", minPercent: 60, gpa: 3.3 },
      { label: "3.7", minPercent: 55, gpa: 3.7 },
      { label: "4.0", minPercent: 50, gpa: 4.0 },
      { label: "5.0", minPercent: 0, gpa: 5.0 },
    ],
  },
  {
    id: "in-10.0",
    name: "10.0 CGPA (India)",
    shortName: "10.0 CGPA",
    maxGpa: 10.0,
    defaultTarget: 80,
    targetPresetPercents: [90, 80, 70, 60, 50, 40],
    tiers: [
      { label: "O", minPercent: 90, gpa: 10.0 },
      { label: "A+", minPercent: 80, gpa: 9.0 },
      { label: "A", minPercent: 70, gpa: 8.0 },
      { label: "B+", minPercent: 60, gpa: 7.0 },
      { label: "B", minPercent: 50, gpa: 6.0 },
      { label: "C", minPercent: 45, gpa: 5.0 },
      { label: "P", minPercent: 40, gpa: 4.0 },
      { label: "F", minPercent: 0, gpa: 0.0 },
    ],
  },
  {
    id: "ects",
    name: "ECTS (Europe)",
    shortName: "ECTS",
    maxGpa: null,
    defaultTarget: 80,
    targetPresetPercents: [90, 80, 70, 60, 50],
    tiers: [
      { label: "A", minPercent: 90, gpa: null },
      { label: "B", minPercent: 80, gpa: null },
      { label: "C", minPercent: 70, gpa: null },
      { label: "D", minPercent: 60, gpa: null },
      { label: "E", minPercent: 50, gpa: null },
      { label: "F", minPercent: 0, gpa: null },
    ],
  },
  {
    id: "percent",
    name: "Percentage only",
    shortName: "Percentage",
    maxGpa: null,
    defaultTarget: 90,
    targetPresetPercents: [95, 90, 85, 80, 70, 60],
    tiers: [
      { label: "95%+", minPercent: 95, gpa: null },
      { label: "90%+", minPercent: 90, gpa: null },
      { label: "85%+", minPercent: 85, gpa: null },
      { label: "80%+", minPercent: 80, gpa: null },
      { label: "70%+", minPercent: 70, gpa: null },
      { label: "60%+", minPercent: 60, gpa: null },
      { label: "50%+", minPercent: 50, gpa: null },
    ],
  },
];

export function getGradingSystem(id: GradingSystemId): GradingSystem {
  return GRADING_SYSTEMS.find((s) => s.id === id) ?? GRADING_SYSTEMS[0];
}

export function getGradeTier(
  percent: number,
  system: GradingSystem,
): GradeTier {
  if (!Number.isFinite(percent)) {
    return system.tiers[system.tiers.length - 1];
  }
  for (const tier of system.tiers) {
    if (percent >= tier.minPercent) {
      return tier;
    }
  }
  return system.tiers[system.tiers.length - 1];
}

export function formatGpaValue(
  tier: GradeTier,
  system: GradingSystem,
): string | null {
  if (tier.gpa === null) return null;
  if (system.inverted) return tier.gpa.toFixed(1);
  if (system.maxGpa === 10.0 || system.maxGpa === 7.0) {
    return `${tier.gpa.toFixed(1)} / ${system.maxGpa.toFixed(0)}`;
  }
  if (system.maxGpa !== null) {
    return `${tier.gpa.toFixed(1)} / ${system.maxGpa.toFixed(1)}`;
  }
  return tier.gpa.toFixed(1);
}

export function formatGradeBadge(
  percent: number | null,
  system: GradingSystem,
): string {
  if (percent === null || !Number.isFinite(percent)) return "—";
  if (system.id === "percent") return formatPercent(percent);
  const tier = getGradeTier(percent, system);
  if (system.inverted) return tier.label;
  if (tier.gpa !== null) {
    return `${tier.label} · ${tier.gpa.toFixed(1)}`;
  }
  return tier.label;
}

export interface CoursePreset {
  id: string;
  label: string;
  segments: ReadonlyArray<Omit<GradeSegment, "id">>;
}

export const COURSE_PRESETS: ReadonlyArray<CoursePreset> = [
  {
    id: "stem",
    label: "STEM",
    segments: [
      { name: "Homework", score: 92, weight: 20 },
      { name: "Quizzes", score: 86, weight: 10 },
      { name: "Midterm 1", score: 84, weight: 20 },
      { name: "Midterm 2", score: 88, weight: 20 },
      { name: "Final Exam", score: null, weight: 30 },
    ],
  },
  {
    id: "exams",
    label: "Exam-Heavy",
    segments: [
      { name: "Participation", score: 95, weight: 10 },
      { name: "Midterm 1", score: 82, weight: 25 },
      { name: "Midterm 2", score: 87, weight: 25 },
      { name: "Final Exam", score: null, weight: 40 },
    ],
  },
  {
    id: "lab",
    label: "Lab & Project",
    segments: [
      { name: "Labs", score: 94, weight: 25 },
      { name: "Midterm", score: 85, weight: 25 },
      { name: "Capstone Project", score: null, weight: 50 },
    ],
  },
  {
    id: "no-final",
    label: "No Final",
    segments: [
      { name: "Participation", score: 95, weight: 15 },
      { name: "Essays", score: 89, weight: 35 },
      { name: "Midterm", score: 86, weight: 25 },
      { name: "Term Project", score: 91, weight: 25 },
    ],
  },
];

export type ReachabilityTone =
  | "locked"
  | "comfortable"
  | "achievable"
  | "stretch"
  | "extra-credit"
  | "complete";

export interface TargetBreakdownRow {
  label: string;
  gpa: number | null;
  minPercent: number;
  requiredScore: number | null;
  tone: ReachabilityTone;
}

export interface GradeCalculationResult {
  /** Sum of weights for segments with a score */
  gradedWeight: number;
  /** Sum of weights for segments without a score (upcoming work) */
  remainingWeight: number;
  /** gradedWeight + remainingWeight */
  totalWeight: number;
  /** 100 - totalWeight */
  weightDeltaFrom100: number;
  /** Names of ungraded segments with weight > 0 */
  remainingNames: ReadonlyArray<string>;
  /** Weighted average across graded segments (0–150), null if none graded */
  currentAverage: number | null;
  /** Grade tier for currentAverage */
  currentTier: GradeTier | null;
  /** Required average score on remaining ungraded segments to hit targetGrade */
  requiredScore: number | null;
  /** Reachability classification */
  tone: ReachabilityTone;
  /** Max possible grade if scoring 100% on remaining segments */
  maxPossibleGrade: number | null;
  /** Min possible grade if scoring 0% on remaining segments */
  minPossibleGrade: number | null;
  /** Required score for every tier in the selected grading system */
  tierMatrix: ReadonlyArray<TargetBreakdownRow>;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function classifyRequiredScore(
  required: number | null,
): ReachabilityTone {
  if (required === null || !Number.isFinite(required)) return "complete";
  if (required <= 0) return "locked";
  if (required <= 75) return "comfortable";
  if (required <= 90) return "achievable";
  if (required <= 100) return "stretch";
  return "extra-credit";
}

export function calculateSegmentsGrade(input: {
  segments: ReadonlyArray<GradeSegment>;
  targetGrade: number;
  system: GradingSystem;
}): GradeCalculationResult {
  const targetGrade = clampNumber(input.targetGrade, 0, 120);

  let gradedWeight = 0;
  let remainingWeight = 0;
  let weightedScoreSum = 0;
  const remainingNames: string[] = [];

  for (const seg of input.segments) {
    const w = clampNumber(seg.weight, 0, 100);
    if (seg.score !== null && Number.isFinite(seg.score)) {
      if (w > 0) {
        const s = clampNumber(seg.score, 0, 150);
        gradedWeight += w;
        weightedScoreSum += s * w;
      }
    } else if (w > 0) {
      remainingWeight += w;
      remainingNames.push(seg.name.trim() || "Remaining");
    }
  }

  const totalWeight = roundTo(gradedWeight + remainingWeight, 2);
  const weightDeltaFrom100 = roundTo(100 - totalWeight, 2);

  const currentAverage =
    gradedWeight > 0 ? weightedScoreSum / gradedWeight : null;
  const currentTier =
    currentAverage !== null
      ? getGradeTier(currentAverage, input.system)
      : null;

  const computeRequired = (target: number): number | null => {
    if (remainingWeight <= 0 || totalWeight <= 0) return null;
    const neededWeightedSum = target * totalWeight - weightedScoreSum;
    return neededWeightedSum / remainingWeight;
  };

  const requiredScore = computeRequired(targetGrade);
  const tone = classifyRequiredScore(requiredScore);

  const maxPossibleGrade =
    totalWeight > 0
      ? (weightedScoreSum + 100 * remainingWeight) / totalWeight
      : null;

  const minPossibleGrade =
    totalWeight > 0 ? weightedScoreSum / totalWeight : null;

  // Exclude the 0% fail tier from target rows (except when showing full scale)
  const matrixTiers = input.system.tiers.filter((t) => t.minPercent > 0);
  const tierMatrix: TargetBreakdownRow[] = matrixTiers.map((tier) => {
    const req = computeRequired(tier.minPercent);
    return {
      label: tier.label,
      gpa: tier.gpa,
      minPercent: tier.minPercent,
      requiredScore: req,
      tone: classifyRequiredScore(req),
    };
  });

  return {
    gradedWeight: roundTo(gradedWeight, 2),
    remainingWeight: roundTo(remainingWeight, 2),
    totalWeight,
    weightDeltaFrom100,
    remainingNames,
    currentAverage,
    currentTier,
    requiredScore,
    tone,
    maxPossibleGrade,
    minPossibleGrade,
    tierMatrix,
  };
}

export function calculateQuickGrade(input: {
  currentGrade: number;
  remainingWeight: number;
  targetGrade: number;
  system: GradingSystem;
}): GradeCalculationResult {
  const remainingWeight = clampNumber(input.remainingWeight, 0, 100);
  const currentWeight = Math.max(0, 100 - remainingWeight);
  const segments: GradeSegment[] = [
    {
      id: "current",
      name: "Current work",
      score: clampNumber(input.currentGrade, 0, 150),
      weight: currentWeight,
    },
  ];
  if (remainingWeight > 0) {
    segments.push({
      id: "remaining",
      name: "Remaining",
      score: null,
      weight: remainingWeight,
    });
  }
  return calculateSegmentsGrade({
    segments,
    targetGrade: input.targetGrade,
    system: input.system,
  });
}

export function projectCourseGrade(
  result: Pick<
    GradeCalculationResult,
    "gradedWeight" | "remainingWeight" | "currentAverage" | "totalWeight"
  >,
  hypotheticalScore: number,
): number | null {
  if (result.totalWeight <= 0) return null;
  const clamped = clampNumber(hypotheticalScore, 0, 150);
  const gradedSum =
    result.currentAverage !== null
      ? result.currentAverage * result.gradedWeight
      : 0;
  return (gradedSum + clamped * result.remainingWeight) / result.totalWeight;
}

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatPercent(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const rounded = roundTo(value, decimals);
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return `${normalized.toFixed(decimals)}%`;
}
