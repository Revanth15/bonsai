import type {
  GradedBy,
  QuizDifficulty,
  QuizDocumentV1,
  Tier1Question,
  Tier1QuestionType,
} from "../../contracts/src/index";
import {
  flattenQuizQuestions,
  isSafeRegexPattern,
} from "../../contracts/src/quiz";

export interface GradedQuestionResult {
  questionId: string;
  questionType: Tier1QuestionType;
  topic: string | null;
  difficulty: QuizDifficulty | null;
  response: unknown;
  isCorrect: boolean | null;
  pointsAwarded: number;
  maxPoints: number;
  gradedBy: GradedBy;
}

export interface QuizGradeSummary {
  items: GradedQuestionResult[];
  autoScore: number;
  manualScore: number;
  finalScore: number;
  maxScore: number;
  hasPendingManual: boolean;
}

function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeText(
  value: string,
  options: { trim?: boolean; caseSensitive?: boolean },
): string {
  let s = options.trim === false ? value : value.trim();
  if (!options.caseSensitive) {
    s = s.toLowerCase();
  }
  return s;
}

/**
 * Parses numeric student input, supporting decimals, scientific notation,
 * simple fractions ("3/4", "-5/2"), mixed fractions ("1 1/2"), and optional
 * trailing unit stripping (e.g. "9.8 m/s^2" when unit is "m/s^2").
 */
export function parseNumericResponse(
  raw: unknown,
  options: { allowFractions?: boolean; unit?: string } = {},
): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== "string") return null;

  let text = raw.trim();
  if (!text) return null;

  // Strip trailing unit if provided (case-insensitive)
  if (options.unit) {
    const unitTrimmed = options.unit.trim();
    if (
      unitTrimmed &&
      text.toLowerCase().endsWith(unitTrimmed.toLowerCase())
    ) {
      text = text.slice(0, text.length - unitTrimmed.length).trim();
    }
  }

  // Remove thousand separators only when unambiguously numeric like 1,000
  const cleaned = text.replace(/,/g, "");

  if (options.allowFractions !== false && cleaned.includes("/")) {
    // Mixed fraction: e.g. "-1 1/2" or "2 3/4"
    const mixed = /^([+-]?\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(cleaned);
    if (mixed) {
      const whole = Number(mixed[1]);
      const num = Number(mixed[2]);
      const den = Number(mixed[3]);
      if (den === 0 || !Number.isFinite(whole)) return null;
      const sign = mixed[1].startsWith("-") ? -1 : 1;
      return sign * (Math.abs(whole) + num / den);
    }

    // Simple fraction: e.g. "-3/4"
    const simple = /^([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)$/.exec(
      cleaned,
    );
    if (simple) {
      const num = Number(simple[1]);
      const den = Number(simple[2]);
      if (den === 0 || !Number.isFinite(num) || !Number.isFinite(den)) {
        return null;
      }
      return num / den;
    }
    return null;
  }

  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(cleaned)) {
    return null;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function gradeSingleQuestion(
  q: Tier1Question,
  rawResponse: unknown,
  effectiveTopic: string | null,
): GradedQuestionResult {
  const base = {
    questionId: q.id,
    questionType: q.type,
    topic: effectiveTopic,
    difficulty: q.difficulty ?? null,
    response: rawResponse === undefined ? null : rawResponse,
    maxPoints: q.points,
  };

  switch (q.type) {
    case "mcq_single": {
      const selected = typeof rawResponse === "string" ? rawResponse : null;
      const correct = selected === q.solution.optionId;
      return {
        ...base,
        response: selected,
        isCorrect: correct,
        pointsAwarded: correct ? q.points : 0,
        gradedBy: "auto",
      };
    }

    case "mcq_multi": {
      const selectedArr = Array.isArray(rawResponse)
        ? Array.from(
            new Set(
              rawResponse.filter((v): v is string => typeof v === "string"),
            ),
          )
        : [];
      const expected = new Set(q.solution.optionIds);
      const selected = new Set(selectedArr);

      let correctSelected = 0;
      let wrongSelected = 0;
      for (const id of selected) {
        if (expected.has(id)) correctSelected += 1;
        else wrongSelected += 1;
      }
      const exactMatch =
        correctSelected === expected.size && wrongSelected === 0;

      let pointsAwarded = 0;
      if (exactMatch) {
        pointsAwarded = q.points;
      } else if (q.scoring === "partial" && expected.size > 0) {
        const ratio = Math.max(
          0,
          (correctSelected - wrongSelected) / expected.size,
        );
        pointsAwarded = roundScore(ratio * q.points);
      }

      return {
        ...base,
        response: selectedArr,
        isCorrect: exactMatch,
        pointsAwarded,
        gradedBy: "auto",
      };
    }

    case "true_false": {
      let normalized: string | null = null;
      if (typeof rawResponse === "boolean") {
        normalized = rawResponse ? "true" : "false";
      } else if (typeof rawResponse === "string") {
        const lower = rawResponse.trim().toLowerCase();
        if (
          lower === "true" ||
          lower === "false" ||
          (q.allowNotGiven && lower === "not_given")
        ) {
          normalized = lower;
        }
      }
      const correct = normalized === q.solution.answer;
      return {
        ...base,
        response: normalized,
        isCorrect: correct,
        pointsAwarded: correct ? q.points : 0,
        gradedBy: "auto",
      };
    }

    case "fill_blank": {
      const responseMap =
        rawResponse &&
        typeof rawResponse === "object" &&
        !Array.isArray(rawResponse)
          ? (rawResponse as Record<string, unknown>)
          : {};
      const cleanedResponse: Record<string, string> = {};
      let matched = 0;

      for (const blank of q.blanks) {
        const rawVal = responseMap[blank.id];
        const strVal = typeof rawVal === "string" ? rawVal : "";
        cleanedResponse[blank.id] = strVal;

        const expectedRaw = q.solution.answers[blank.id];
        const accepted = Array.isArray(expectedRaw)
          ? expectedRaw
          : expectedRaw !== undefined
            ? [expectedRaw]
            : [];
        const normInput = normalizeText(strVal, {
          trim: blank.trim ?? true,
          caseSensitive: blank.caseSensitive ?? false,
        });
        const isBlankCorrect =
          normInput.length > 0 &&
          accepted.some(
            (ans) =>
              normalizeText(ans, {
                trim: blank.trim ?? true,
                caseSensitive: blank.caseSensitive ?? false,
              }) === normInput,
          );
        if (isBlankCorrect) matched += 1;
      }

      const allCorrect = matched === q.blanks.length;
      const pointsAwarded = allCorrect
        ? q.points
        : roundScore((matched / q.blanks.length) * q.points);

      return {
        ...base,
        response: cleanedResponse,
        isCorrect: allCorrect,
        pointsAwarded,
        gradedBy: "auto",
      };
    }

    case "short_answer": {
      const strVal = typeof rawResponse === "string" ? rawResponse : "";
      if (q.grading === "manual") {
        return {
          ...base,
          response: strVal,
          isCorrect: null,
          pointsAwarded: 0,
          gradedBy: "pending",
        };
      }

      const normInput = normalizeText(strVal, {
        trim: q.trim,
        caseSensitive: q.caseSensitive,
      });

      let correct = false;
      if (normInput.length > 0) {
        if (q.solution.acceptedAnswers?.length) {
          correct = q.solution.acceptedAnswers.some(
            (ans) =>
              normalizeText(ans, {
                trim: q.trim,
                caseSensitive: q.caseSensitive,
              }) === normInput,
          );
        }
        if (
          !correct &&
          q.solution.regex &&
          isSafeRegexPattern(q.solution.regex)
        ) {
          try {
            const flags = q.caseSensitive ? "" : "i";
            const re = new RegExp(q.solution.regex, flags);
            const candidate = q.trim ? strVal.trim() : strVal;
            correct = re.test(candidate);
          } catch {
            correct = false;
          }
        }
      }

      return {
        ...base,
        response: strVal,
        isCorrect: correct,
        pointsAwarded: correct ? q.points : 0,
        gradedBy: "auto",
      };
    }

    case "numeric": {
      const parsed = parseNumericResponse(rawResponse, {
        allowFractions: q.allowFractions,
        unit: q.unit,
      });
      let correct = false;
      if (parsed !== null) {
        const expected = q.solution.value;
        const tol =
          q.solution.toleranceType === "percent"
            ? Math.abs(expected) * ((q.solution.tolerance ?? 0) / 100)
            : (q.solution.tolerance ?? 0);
        // Small epsilon handles IEEE-754 decimal rounding (e.g. 0.1 + 0.2)
        const epsilon = 1e-9;
        correct = Math.abs(parsed - expected) <= tol + epsilon;
      }

      return {
        ...base,
        response:
          typeof rawResponse === "string" || typeof rawResponse === "number"
            ? rawResponse
            : null,
        isCorrect: correct,
        pointsAwarded: correct ? q.points : 0,
        gradedBy: "auto",
      };
    }

    case "matching": {
      const responseMap =
        rawResponse &&
        typeof rawResponse === "object" &&
        !Array.isArray(rawResponse)
          ? (rawResponse as Record<string, unknown>)
          : {};
      const cleanedResponse: Record<string, string> = {};
      let correctPairs = 0;

      for (const leftItem of q.left) {
        const chosen = responseMap[leftItem.id];
        if (typeof chosen === "string") {
          cleanedResponse[leftItem.id] = chosen;
          if (q.solution.pairs[leftItem.id] === chosen) {
            correctPairs += 1;
          }
        }
      }

      const allCorrect = correctPairs === q.left.length;
      const pointsAwarded = allCorrect
        ? q.points
        : roundScore((correctPairs / q.left.length) * q.points);

      return {
        ...base,
        response: cleanedResponse,
        isCorrect: allCorrect,
        pointsAwarded,
        gradedBy: "auto",
      };
    }

    case "ordering": {
      const submitted = Array.isArray(rawResponse)
        ? rawResponse.filter((v): v is string => typeof v === "string")
        : [];
      const expected = q.solution.correctOrder;

      let matchedPositions = 0;
      for (let i = 0; i < expected.length; i++) {
        if (submitted[i] === expected[i]) matchedPositions += 1;
      }
      const exactMatch =
        submitted.length === expected.length &&
        matchedPositions === expected.length;

      let pointsAwarded = 0;
      if (exactMatch) {
        pointsAwarded = q.points;
      } else if (q.scoring === "partial" && expected.length > 0) {
        pointsAwarded = roundScore(
          (matchedPositions / expected.length) * q.points,
        );
      }

      return {
        ...base,
        response: submitted,
        isCorrect: exactMatch,
        pointsAwarded,
        gradedBy: "auto",
      };
    }

    case "free_response": {
      const strVal = typeof rawResponse === "string" ? rawResponse : "";
      return {
        ...base,
        response: strVal,
        isCorrect: null,
        pointsAwarded: 0,
        gradedBy: "pending",
      };
    }
  }
}

export function gradeQuizAttempt(
  quiz: QuizDocumentV1,
  answers: Record<string, unknown>,
): QuizGradeSummary {
  const flattened = flattenQuizQuestions(quiz);
  const items: GradedQuestionResult[] = [];
  let autoScore = 0;
  let maxScore = 0;
  let hasPendingManual = false;

  for (const entry of flattened) {
    const result = gradeSingleQuestion(
      entry.question,
      answers[entry.question.id],
      entry.effectiveTopic,
    );
    items.push(result);
    maxScore += result.maxPoints;
    if (result.gradedBy === "auto") {
      autoScore += result.pointsAwarded;
    } else if (result.gradedBy === "pending") {
      hasPendingManual = true;
    }
  }

  autoScore = roundScore(autoScore);
  maxScore = roundScore(maxScore);

  return {
    items,
    autoScore,
    manualScore: 0,
    finalScore: autoScore,
    maxScore,
    hasPendingManual,
  };
}
