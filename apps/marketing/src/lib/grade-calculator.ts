export interface GradeCategory {
  id: string;
  name: string;
  /** Percentage score earned (0–150, null if not yet graded / empty) */
  score: number | null;
  /** Syllabus weight in percentage points (0–100) */
  weight: number;
}

export interface LetterThreshold {
  letter: string;
  minPercent: number;
  gpa: number;
}

export const LETTER_THRESHOLDS: ReadonlyArray<LetterThreshold> = [
  { letter: "A+", minPercent: 97, gpa: 4.0 },
  { letter: "A", minPercent: 93, gpa: 4.0 },
  { letter: "A-", minPercent: 90, gpa: 3.7 },
  { letter: "B+", minPercent: 87, gpa: 3.3 },
  { letter: "B", minPercent: 83, gpa: 3.0 },
  { letter: "B-", minPercent: 80, gpa: 2.7 },
  { letter: "C+", minPercent: 77, gpa: 2.3 },
  { letter: "C", minPercent: 73, gpa: 2.0 },
  { letter: "C-", minPercent: 70, gpa: 1.7 },
  { letter: "D+", minPercent: 67, gpa: 1.3 },
  { letter: "D", minPercent: 63, gpa: 1.0 },
  { letter: "D-", minPercent: 60, gpa: 0.7 },
  { letter: "F", minPercent: 0, gpa: 0.0 },
];

export const TARGET_PRESETS: ReadonlyArray<{ letter: string; percent: number }> =
  [
    { letter: "A", percent: 93 },
    { letter: "A-", percent: 90 },
    { letter: "B+", percent: 87 },
    { letter: "B", percent: 83 },
    { letter: "B-", percent: 80 },
    { letter: "C", percent: 73 },
  ];

export interface SyllabusPreset {
  id: string;
  label: string;
  description: string;
  finalWeight: number;
  targetGrade: number;
  categories: ReadonlyArray<Omit<GradeCategory, "id">>;
}

export const SYLLABUS_PRESETS: ReadonlyArray<SyllabusPreset> = [
  {
    id: "stem-standard",
    label: "Standard STEM",
    description: "Homework, quizzes, two midterms & 30% final",
    finalWeight: 30,
    targetGrade: 90,
    categories: [
      { name: "Homework & Problem Sets", score: 92, weight: 20 },
      { name: "Quizzes", score: 86, weight: 10 },
      { name: "Midterm 1", score: 84, weight: 20 },
      { name: "Midterm 2", score: 88, weight: 20 },
    ],
  },
  {
    id: "exam-heavy",
    label: "Exam-Heavy Lecture",
    description: "Two midterms & 40% comprehensive final",
    finalWeight: 40,
    targetGrade: 90,
    categories: [
      { name: "Participation & Recitation", score: 95, weight: 10 },
      { name: "Midterm 1", score: 82, weight: 25 },
      { name: "Midterm 2", score: 87, weight: 25 },
    ],
  },
  {
    id: "lab-project",
    label: "Lab & Project Course",
    description: "Labs, capstone project, midterm & 25% final",
    finalWeight: 25,
    targetGrade: 93,
    categories: [
      { name: "Weekly Labs", score: 94, weight: 25 },
      { name: "Term Project", score: 91, weight: 30 },
      { name: "Midterm Exam", score: 85, weight: 20 },
    ],
  },
  {
    id: "humanities",
    label: "Humanities Seminar",
    description: "Essays, seminar participation & 25% final paper",
    finalWeight: 25,
    targetGrade: 90,
    categories: [
      { name: "Seminar Participation", score: 95, weight: 15 },
      { name: "Response Papers", score: 89, weight: 25 },
      { name: "Midterm Essay", score: 86, weight: 35 },
    ],
  },
];

export type ReachabilityTone =
  | "locked"
  | "comfortable"
  | "achievable"
  | "stretch"
  | "extra-credit"
  | "invalid";

export interface TargetBreakdownRow {
  letter: string;
  targetPercent: number;
  requiredFinal: number | null;
  tone: ReachabilityTone;
}

export interface GradeCalculationResult {
  /** Sum of weights for categories that have a valid numeric score */
  gradedWeight: number;
  /** Sum of weights for all listed coursework categories (including ungraded) */
  courseworkWeight: number;
  /** Final exam weight clamped to >= 0 */
  finalWeight: number;
  /** courseworkWeight + finalWeight */
  totalSyllabusWeight: number;
  /** Effective denominator used for weighted grade (gradedWeight + finalWeight) */
  effectiveWeight: number;
  /** Unaccounted weight relative to 100% (positive = missing weight, negative = over 100%) */
  weightDeltaFrom100: number;
  /** Current weighted average across graded categories (0–150), null if gradedWeight === 0 */
  currentAverage: number | null;
  /** Current letter grade based on currentAverage */
  currentLetter: string | null;
  /** Weighted contribution earned so far out of 100 (sum of score * weight / 100) */
  weightedPointsEarned: number;
  /** Required score on the final exam to achieve targetGrade (null if finalWeight <= 0) */
  requiredFinalScore: number | null;
  /** Reachability classification for the required final score */
  tone: ReachabilityTone;
  /** Best possible final course grade if scoring 100% on the final */
  maxPossibleGrade: number | null;
  /** Worst possible final course grade if scoring 0% on the final */
  minPossibleGrade: number | null;
  /** Required final exam scores across standard letter grades */
  letterMatrix: ReadonlyArray<TargetBreakdownRow>;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function getLetterGrade(percent: number): string {
  if (!Number.isFinite(percent)) return "—";
  for (const tier of LETTER_THRESHOLDS) {
    if (percent >= tier.minPercent) {
      return tier.letter;
    }
  }
  return "F";
}

export function classifyRequiredScore(
  required: number | null,
): ReachabilityTone {
  if (required === null || !Number.isFinite(required)) return "invalid";
  if (required <= 0) return "locked";
  if (required <= 75) return "comfortable";
  if (required <= 90) return "achievable";
  if (required <= 100) return "stretch";
  return "extra-credit";
}

/**
 * Calculates required final exam score from weighted syllabus categories.
 *
 * Uses effectiveWeight = gradedWeight + finalWeight so that:
 * - When gradedWeight + finalWeight === 100 (the standard syllabus),
 *   required = (target - sum(score_i * weight_i / 100)) / (finalWeight / 100)
 * - When gradedWeight + finalWeight !== 100 (e.g., partial syllabus entered),
 *   the calculation scales transparently over effectiveWeight while flagging
 *   weightDeltaFrom100 so the UI can warn the student.
 */
export function calculateWeightedFinalGrade(input: {
  categories: ReadonlyArray<GradeCategory>;
  finalWeight: number;
  targetGrade: number;
}): GradeCalculationResult {
  const finalWeight = clampNumber(input.finalWeight, 0, 100);
  const targetGrade = clampNumber(input.targetGrade, 0, 120);

  let gradedWeight = 0;
  let courseworkWeight = 0;
  let weightedScoreSum = 0;

  for (const cat of input.categories) {
    const w = clampNumber(cat.weight, 0, 100);
    courseworkWeight += w;
    if (cat.score !== null && Number.isFinite(cat.score) && w > 0) {
      const s = clampNumber(cat.score, 0, 150);
      gradedWeight += w;
      weightedScoreSum += s * w;
    }
  }

  const totalSyllabusWeight = roundTo(courseworkWeight + finalWeight, 2);
  const effectiveWeight = roundTo(gradedWeight + finalWeight, 2);
  const weightDeltaFrom100 = roundTo(100 - totalSyllabusWeight, 2);

  const currentAverage =
    gradedWeight > 0 ? weightedScoreSum / gradedWeight : null;
  const currentLetter =
    currentAverage !== null ? getLetterGrade(currentAverage) : null;
  const weightedPointsEarned = weightedScoreSum / 100;

  const computeRequired = (target: number): number | null => {
    if (finalWeight <= 0) return null;
    if (effectiveWeight <= 0) return null;
    const neededWeightedSum = target * effectiveWeight - weightedScoreSum;
    return neededWeightedSum / finalWeight;
  };

  const requiredFinalScore = computeRequired(targetGrade);
  const tone = classifyRequiredScore(requiredFinalScore);

  const maxPossibleGrade =
    effectiveWeight > 0
      ? (weightedScoreSum + 100 * finalWeight) / effectiveWeight
      : null;

  const minPossibleGrade =
    effectiveWeight > 0 ? weightedScoreSum / effectiveWeight : null;

  const matrixTargets = [
    { letter: "A+", targetPercent: 97 },
    { letter: "A", targetPercent: 93 },
    { letter: "A-", targetPercent: 90 },
    { letter: "B+", targetPercent: 87 },
    { letter: "B", targetPercent: 83 },
    { letter: "B-", targetPercent: 80 },
    { letter: "C+", targetPercent: 77 },
    { letter: "C", targetPercent: 73 },
    { letter: "C-", targetPercent: 70 },
    { letter: "D", targetPercent: 60 },
  ];

  const letterMatrix: TargetBreakdownRow[] = matrixTargets.map((row) => {
    const req = computeRequired(row.targetPercent);
    return {
      letter: row.letter,
      targetPercent: row.targetPercent,
      requiredFinal: req,
      tone: classifyRequiredScore(req),
    };
  });

  return {
    gradedWeight: roundTo(gradedWeight, 2),
    courseworkWeight: roundTo(courseworkWeight, 2),
    finalWeight: roundTo(finalWeight, 2),
    totalSyllabusWeight,
    effectiveWeight,
    weightDeltaFrom100,
    currentAverage,
    currentLetter,
    weightedPointsEarned,
    requiredFinalScore,
    tone,
    maxPossibleGrade,
    minPossibleGrade,
    letterMatrix,
  };
}

/**
 * Quick mode helper: given current overall grade (%), final exam weight (%),
 * and target course grade (%), calculates the exact same rich result object.
 */
export function calculateQuickFinalGrade(input: {
  currentGrade: number;
  finalWeight: number;
  targetGrade: number;
}): GradeCalculationResult {
  const finalWeight = clampNumber(input.finalWeight, 0, 100);
  const currentWeight = Math.max(0, 100 - finalWeight);
  return calculateWeightedFinalGrade({
    categories: [
      {
        id: "current",
        name: "Current Coursework",
        score: clampNumber(input.currentGrade, 0, 150),
        weight: currentWeight,
      },
    ],
    finalWeight,
    targetGrade: input.targetGrade,
  });
}

/**
 * Projects the final course grade given a hypothetical final exam score.
 */
export function projectCourseGrade(
  result: Pick<
    GradeCalculationResult,
    "gradedWeight" | "finalWeight" | "currentAverage" | "effectiveWeight"
  >,
  hypotheticalFinalScore: number,
): number | null {
  if (result.effectiveWeight <= 0) return null;
  const clampedFinal = clampNumber(hypotheticalFinalScore, 0, 150);
  const gradedSum =
    result.currentAverage !== null
      ? result.currentAverage * result.gradedWeight
      : 0;
  return (gradedSum + clampedFinal * result.finalWeight) / result.effectiveWeight;
}

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatPercent(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const rounded = roundTo(value, decimals);
  // Avoid displaying "-0.0%"
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return `${normalized.toFixed(decimals)}%`;
}
