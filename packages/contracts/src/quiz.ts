import { z } from "zod";

export const QUIZ_SCHEMA_VERSION = 1 as const;
export const MAX_QUIZ_QUESTIONS = 200;
export const MAX_QUIZ_BYTES = 2 * 1024 * 1024; // 2 MiB max JSON payload
export const MAX_REGEX_LENGTH = 200;
const QUIZ_MAX_SUBJECT_LENGTH = 80;
const QUIZ_MAX_TAG_LENGTH = 40;
const QUIZ_MAX_TAGS = 20;

export const QUESTION_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Checks that a user-supplied regex string is syntactically valid and free of
 * classic ReDoS constructs (nested quantifiers, backreferences, excessive length).
 */
export function isSafeRegexPattern(pattern: string): boolean {
  if (pattern.length === 0 || pattern.length > MAX_REGEX_LENGTH) return false;
  // Disallow backreferences (\1 .. \9 or \k<...>)
  if (/\\[1-9]|\\k</.test(pattern)) return false;
  // Disallow nested quantifiers on groups, e.g. (a+)+, (a*)*, (a+){2,}, (.+?)+
  if (/\([^()]*[+*][^()]*\)\s*([+*?]|\{\d+,?\d*\})/.test(pattern)) {
    return false;
  }
  // Disallow quantified alternation with overlapping branches followed by outer quantifier
  if (/\([^()]*\|[^()]*\)\s*([+*]|\{\d+,?\d*\})/.test(pattern)) {
    return false;
  }
  // Disallow adjacent wildcards with quantifiers like .*.*
  if (/\.\*\s*\.\*|\.\+\s*\.\+/.test(pattern)) return false;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

const QuestionIdSchema = z
  .string()
  .regex(
    QUESTION_ID_REGEX,
    "ID must be 1-64 characters of letters, numbers, '_' or '-'.",
  );

const NonEmptyText = (max: number) => z.string().trim().min(1).max(max);

export const DifficultySchema = z.enum(["easy", "medium", "hard"]);
export type QuizDifficulty = z.infer<typeof DifficultySchema>;

export const QuizModeSchema = z.enum(["practice", "exam"]);
export type QuizMode = z.infer<typeof QuizModeSchema>;

export const CodeSnippetSchema = z.object({
  language: z.string().trim().min(1).max(40).optional(),
  filename: z.string().trim().min(1).max(120).optional(),
  content: z.string().min(1).max(20_000),
});

const BaseQuestionFields = {
  id: QuestionIdSchema,
  prompt: NonEmptyText(10_000),
  points: z.number().finite().positive().max(1000).default(1),
  topic: z.string().trim().min(1).max(80).optional(),
  difficulty: DifficultySchema.optional(),
  hint: z.string().trim().min(1).max(2000).optional(),
  explanation: z.string().trim().min(1).max(5000).optional(),
  svg: z.string().min(1).max(100_000).optional(),
  code: CodeSnippetSchema.optional(),
};

export const McqOptionSchema = z.object({
  id: QuestionIdSchema,
  text: NonEmptyText(2000),
  explanation: z.string().trim().min(1).max(2000).optional(),
});

export const McqSingleQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("mcq_single"),
  options: z.array(McqOptionSchema).min(2).max(12),
  shuffle: z.boolean().optional(),
  solution: z.object({
    optionId: QuestionIdSchema,
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const McqMultiQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("mcq_multi"),
  options: z.array(McqOptionSchema).min(2).max(12),
  shuffle: z.boolean().optional(),
  scoring: z.enum(["all_or_nothing", "partial"]).default("all_or_nothing"),
  solution: z.object({
    optionIds: z.array(QuestionIdSchema).min(1).max(12),
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const TrueFalseQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("true_false"),
  allowNotGiven: z.boolean().default(false),
  solution: z.object({
    answer: z.enum(["true", "false", "not_given"]),
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const FillBlankSlotSchema = z.object({
  id: QuestionIdSchema,
  mode: z.enum(["text", "select"]).default("text"),
  options: z.array(NonEmptyText(500)).min(2).max(20).optional(),
  wordBank: z.array(NonEmptyText(500)).min(2).max(30).optional(),
  placeholder: z.string().max(120).optional(),
  caseSensitive: z.boolean().optional(),
  trim: z.boolean().optional(),
});

export const FillBlankQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("fill_blank"),
  template: NonEmptyText(10_000),
  blanks: z.array(FillBlankSlotSchema).min(1).max(20),
  solution: z.object({
    answers: z.record(
      QuestionIdSchema,
      z.union([NonEmptyText(500), z.array(NonEmptyText(500)).min(1).max(20)]),
    ),
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const RubricCriterionSchema = z.object({
  criterion: NonEmptyText(1000),
  points: z.number().finite().positive().max(1000),
});

export const ShortAnswerQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("short_answer"),
  placeholder: z.string().max(200).optional(),
  maxLength: z.number().int().min(1).max(2000).default(500),
  grading: z.enum(["auto", "manual"]).default("auto"),
  caseSensitive: z.boolean().default(false),
  trim: z.boolean().default(true),
  solution: z.object({
    acceptedAnswers: z.array(NonEmptyText(500)).min(1).max(50).optional(),
    regex: z.string().min(1).max(MAX_REGEX_LENGTH).optional(),
    modelAnswer: z.string().trim().min(1).max(2000).optional(),
    rubric: z.array(RubricCriterionSchema).max(20).optional(),
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const NumericQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("numeric"),
  unit: z.string().trim().min(1).max(40).optional(),
  placeholder: z.string().max(120).optional(),
  allowFractions: z.boolean().default(true),
  solution: z.object({
    value: z.number().finite(),
    tolerance: z.number().finite().min(0).max(1e9).default(0),
    toleranceType: z.enum(["abs", "percent"]).default("abs"),
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const MatchEntrySchema = z.object({
  id: QuestionIdSchema,
  text: NonEmptyText(1000),
});

export const MatchingQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("matching"),
  left: z.array(MatchEntrySchema).min(2).max(12),
  right: z.array(MatchEntrySchema).min(2).max(16),
  shuffleRight: z.boolean().optional(),
  solution: z.object({
    pairs: z.record(QuestionIdSchema, QuestionIdSchema),
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const OrderingQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("ordering"),
  items: z.array(MatchEntrySchema).min(2).max(12),
  scoring: z.enum(["exact", "partial"]).default("exact"),
  solution: z.object({
    correctOrder: z.array(QuestionIdSchema).min(2).max(12),
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const FreeResponseQuestionSchema = z.object({
  ...BaseQuestionFields,
  type: z.literal("free_response"),
  placeholder: z.string().max(300).optional(),
  maxLength: z.number().int().min(10).max(20_000).default(5000),
  solution: z.object({
    modelAnswer: NonEmptyText(10_000),
    rubric: z.array(RubricCriterionSchema).min(1).max(25),
    keywords: z.array(NonEmptyText(120)).max(30).optional(),
    explanation: z.string().trim().min(1).max(5000).optional(),
  }),
});

export const Tier1QuestionSchema = z.discriminatedUnion("type", [
  McqSingleQuestionSchema,
  McqMultiQuestionSchema,
  TrueFalseQuestionSchema,
  FillBlankQuestionSchema,
  ShortAnswerQuestionSchema,
  NumericQuestionSchema,
  MatchingQuestionSchema,
  OrderingQuestionSchema,
  FreeResponseQuestionSchema,
]);

export type Tier1Question = z.infer<typeof Tier1QuestionSchema>;
export type Tier1QuestionType = Tier1Question["type"];

export const StimulusContentSchema = z
  .object({
    markdown: z.string().trim().min(1).max(30_000).optional(),
    svg: z.string().min(1).max(150_000).optional(),
    code: CodeSnippetSchema.optional(),
  })
  .refine(
    (s) => Boolean(s.markdown || s.svg || s.code),
    "stimulus must include at least one of markdown, svg, or code.",
  );

export const StimulusGroupSchema = z.object({
  type: z.literal("stimulus_group"),
  id: QuestionIdSchema,
  title: z.string().trim().min(1).max(200).optional(),
  topic: z.string().trim().min(1).max(80).optional(),
  stimulus: StimulusContentSchema,
  questions: z.array(Tier1QuestionSchema).min(1).max(20),
});

export type StimulusGroup = z.infer<typeof StimulusGroupSchema>;

export const QuizItemSchema = z.discriminatedUnion("type", [
  McqSingleQuestionSchema,
  McqMultiQuestionSchema,
  TrueFalseQuestionSchema,
  FillBlankQuestionSchema,
  ShortAnswerQuestionSchema,
  NumericQuestionSchema,
  MatchingQuestionSchema,
  OrderingQuestionSchema,
  FreeResponseQuestionSchema,
  StimulusGroupSchema,
]);

export type QuizItem = z.infer<typeof QuizItemSchema>;

export const QuizSettingsSchema = z
  .object({
    defaultMode: QuizModeSchema.default("practice"),
    timeLimitSec: z.number().int().min(30).max(86_400).nullable().optional(),
    shuffleQuestions: z.boolean().default(false),
    showHintsInPractice: z.boolean().default(true),
    allowSelfGradeInPractice: z.boolean().default(true),
  })
  .default({
    defaultMode: "practice",
    shuffleQuestions: false,
    showHintsInPractice: true,
    allowSelfGradeInPractice: true,
  });

export type QuizSettings = z.infer<typeof QuizSettingsSchema>;

function validateSingleQuestion(
  q: Tier1Question,
  ctx: z.RefinementCtx,
  path: (string | number)[],
): void {
  switch (q.type) {
    case "mcq_single": {
      const ids = new Set<string>();
      for (const opt of q.options) {
        if (ids.has(opt.id)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "options"],
            message: `Duplicate option id '${opt.id}' in question '${q.id}'.`,
          });
        }
        ids.add(opt.id);
      }
      if (!ids.has(q.solution.optionId)) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "solution", "optionId"],
          message: `solution.optionId '${q.solution.optionId}' is not in options for question '${q.id}'.`,
        });
      }
      break;
    }
    case "mcq_multi": {
      const ids = new Set<string>();
      for (const opt of q.options) {
        if (ids.has(opt.id)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "options"],
            message: `Duplicate option id '${opt.id}' in question '${q.id}'.`,
          });
        }
        ids.add(opt.id);
      }
      const solIds = new Set<string>();
      for (const optId of q.solution.optionIds) {
        if (!ids.has(optId)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "solution", "optionIds"],
            message: `solution.optionIds contains unknown id '${optId}' in question '${q.id}'.`,
          });
        }
        if (solIds.has(optId)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "solution", "optionIds"],
            message: `Duplicate option id '${optId}' in solution.optionIds for question '${q.id}'.`,
          });
        }
        solIds.add(optId);
      }
      break;
    }
    case "true_false": {
      if (q.solution.answer === "not_given" && !q.allowNotGiven) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "solution", "answer"],
          message: `Question '${q.id}' sets solution.answer to 'not_given' without allowNotGiven: true.`,
        });
      }
      break;
    }
    case "fill_blank": {
      const blankIds = new Set<string>();
      for (const blank of q.blanks) {
        if (blankIds.has(blank.id)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "blanks"],
            message: `Duplicate blank id '${blank.id}' in question '${q.id}'.`,
          });
        }
        blankIds.add(blank.id);
        if (!q.template.includes(`{{${blank.id}}}`)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "template"],
            message: `Blank '{{${blank.id}}}' not found in template for question '${q.id}'.`,
          });
        }
        if (
          blank.mode === "select" &&
          (!blank.options || blank.options.length < 2) &&
          (!blank.wordBank || blank.wordBank.length < 2)
        ) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "blanks"],
            message: `Select blank '${blank.id}' in question '${q.id}' requires options or wordBank.`,
          });
        }
        if (!(blank.id in q.solution.answers)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "solution", "answers"],
            message: `Missing solution answer for blank '${blank.id}' in question '${q.id}'.`,
          });
        }
      }
      break;
    }
    case "short_answer": {
      if (q.solution.regex && !isSafeRegexPattern(q.solution.regex)) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "solution", "regex"],
          message: `Unsafe or invalid regex pattern in question '${q.id}'.`,
        });
      }
      if (
        q.grading === "auto" &&
        (!q.solution.acceptedAnswers ||
          q.solution.acceptedAnswers.length === 0) &&
        !q.solution.regex
      ) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "solution"],
          message: `Auto-graded short_answer question '${q.id}' requires acceptedAnswers or regex.`,
        });
      }
      break;
    }
    case "matching": {
      const leftIds = new Set<string>();
      for (const l of q.left) {
        if (leftIds.has(l.id)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "left"],
            message: `Duplicate left id '${l.id}' in matching question '${q.id}'.`,
          });
        }
        leftIds.add(l.id);
      }
      const rightIds = new Set<string>();
      for (const r of q.right) {
        if (rightIds.has(r.id)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "right"],
            message: `Duplicate right id '${r.id}' in matching question '${q.id}'.`,
          });
        }
        rightIds.add(r.id);
      }
      for (const leftId of leftIds) {
        const rightId = q.solution.pairs[leftId];
        if (!rightId || !rightIds.has(rightId)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "solution", "pairs"],
            message: `Matching question '${q.id}' must map left id '${leftId}' to a valid right id.`,
          });
        }
      }
      for (const mappedLeft of Object.keys(q.solution.pairs)) {
        if (!leftIds.has(mappedLeft)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "solution", "pairs"],
            message: `Unknown left id '${mappedLeft}' in solution.pairs for question '${q.id}'.`,
          });
        }
      }
      break;
    }
    case "ordering": {
      const itemIds = new Set<string>();
      for (const item of q.items) {
        if (itemIds.has(item.id)) {
          ctx.addIssue({
            code: "custom",
            path: [...path, "items"],
            message: `Duplicate item id '${item.id}' in ordering question '${q.id}'.`,
          });
        }
        itemIds.add(item.id);
      }
      const orderSet = new Set(q.solution.correctOrder);
      if (
        q.solution.correctOrder.length !== q.items.length ||
        orderSet.size !== itemIds.size ||
        [...orderSet].some((id) => !itemIds.has(id))
      ) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "solution", "correctOrder"],
          message: `solution.correctOrder in question '${q.id}' must be an exact permutation of items.`,
        });
      }
      break;
    }
    case "numeric":
    case "free_response":
      break;
  }
}

export const QuizDocumentV1Schema = z
  .object({
    schemaVersion: z.literal(QUIZ_SCHEMA_VERSION).default(QUIZ_SCHEMA_VERSION),
    kind: z.literal("quiz").default("quiz"),
    title: NonEmptyText(200),
    description: z.string().trim().min(1).max(2000).optional(),
    subject: z.string().trim().min(1).max(QUIZ_MAX_SUBJECT_LENGTH).optional(),
    tags: z
      .array(z.string().trim().min(1).max(QUIZ_MAX_TAG_LENGTH))
      .max(QUIZ_MAX_TAGS)
      .optional(),
    settings: QuizSettingsSchema,
    items: z.array(QuizItemSchema).min(1).max(MAX_QUIZ_QUESTIONS),
  })
  .superRefine((quiz, ctx) => {
    const seenQuestionIds = new Set<string>();
    const seenGroupIds = new Set<string>();
    let leafCount = 0;

    quiz.items.forEach((item, idx) => {
      if (item.type === "stimulus_group") {
        if (seenGroupIds.has(item.id) || seenQuestionIds.has(item.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["items", idx, "id"],
            message: `Duplicate item id '${item.id}'.`,
          });
        }
        seenGroupIds.add(item.id);
        item.questions.forEach((q, qIdx) => {
          leafCount += 1;
          if (seenQuestionIds.has(q.id) || seenGroupIds.has(q.id)) {
            ctx.addIssue({
              code: "custom",
              path: ["items", idx, "questions", qIdx, "id"],
              message: `Duplicate question id '${q.id}'.`,
            });
          }
          seenQuestionIds.add(q.id);
          validateSingleQuestion(q, ctx, ["items", idx, "questions", qIdx]);
        });
      } else {
        leafCount += 1;
        if (seenQuestionIds.has(item.id) || seenGroupIds.has(item.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["items", idx, "id"],
            message: `Duplicate question id '${item.id}'.`,
          });
        }
        seenQuestionIds.add(item.id);
        validateSingleQuestion(item, ctx, ["items", idx]);
      }
    });

    if (leafCount < 1 || leafCount > MAX_QUIZ_QUESTIONS) {
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: `Quiz must have between 1 and ${MAX_QUIZ_QUESTIONS} total questions (found ${leafCount}).`,
      });
    }
  });

export type QuizDocumentV1 = z.infer<typeof QuizDocumentV1Schema>;

export type PublicMcqOption = Omit<
  z.infer<typeof McqOptionSchema>,
  "explanation"
>;

export type PublicTier1Question =
  | (Omit<
      z.infer<typeof McqSingleQuestionSchema>,
      "solution" | "explanation" | "options"
    > & {
      options: PublicMcqOption[];
    })
  | (Omit<
      z.infer<typeof McqMultiQuestionSchema>,
      "solution" | "explanation" | "options"
    > & {
      options: PublicMcqOption[];
    })
  | Omit<z.infer<typeof TrueFalseQuestionSchema>, "solution" | "explanation">
  | Omit<z.infer<typeof FillBlankQuestionSchema>, "solution" | "explanation">
  | Omit<z.infer<typeof ShortAnswerQuestionSchema>, "solution" | "explanation">
  | Omit<z.infer<typeof NumericQuestionSchema>, "solution" | "explanation">
  | Omit<z.infer<typeof MatchingQuestionSchema>, "solution" | "explanation">
  | Omit<z.infer<typeof OrderingQuestionSchema>, "solution" | "explanation">
  | Omit<
      z.infer<typeof FreeResponseQuestionSchema>,
      "solution" | "explanation"
    >;

export interface PublicStimulusGroup extends Omit<StimulusGroup, "questions"> {
  questions: PublicTier1Question[];
}

export type PublicQuizItem = PublicTier1Question | PublicStimulusGroup;

export interface PublicQuizDocumentV1 extends Omit<QuizDocumentV1, "items"> {
  items: PublicQuizItem[];
}

function stripQuestionSolution(
  q: Tier1Question,
  options: { stripHints?: boolean } = {},
): PublicTier1Question {
  const { solution: _solution, explanation: _explanation, hint, ...rest } = q;
  const base = options.stripHints
    ? rest
    : { ...rest, ...(hint ? { hint } : {}) };
  if (q.type === "mcq_single" || q.type === "mcq_multi") {
    return {
      ...base,
      options: q.options.map(({ explanation: _optExp, ...opt }) => opt),
    } as PublicTier1Question;
  }
  return base as PublicTier1Question;
}

/**
 * Anti-cheat server-side sanitizer: recursively strips every `solution`,
 * question `explanation`, per-option `explanation`, and (optionally) `hint`
 * before quiz JSON bytes leave the Worker edge in exam mode.
 */
export function stripQuizSolutions(
  quiz: QuizDocumentV1,
  options: { stripHints?: boolean } = { stripHints: true },
): PublicQuizDocumentV1 {
  return {
    ...quiz,
    items: quiz.items.map((item): PublicQuizItem => {
      if (item.type === "stimulus_group") {
        return {
          ...item,
          questions: item.questions.map((q) =>
            stripQuestionSolution(q, options),
          ),
        };
      }
      return stripQuestionSolution(item, options);
    }),
  };
}

export interface FlattenedQuizQuestion {
  question: Tier1Question;
  index: number;
  displayNumber: string;
  groupId: string | null;
  groupTitle: string | null;
  effectiveTopic: string | null;
}

export function flattenQuizQuestions(
  quiz: QuizDocumentV1,
): FlattenedQuizQuestion[] {
  const result: FlattenedQuizQuestion[] = [];
  let topLevelNumber = 0;
  let flatIndex = 0;

  for (const item of quiz.items) {
    topLevelNumber += 1;
    if (item.type === "stimulus_group") {
      item.questions.forEach((q, subIdx) => {
        const subLetter = String.fromCharCode(97 + (subIdx % 26));
        result.push({
          question: q,
          index: flatIndex++,
          displayNumber: `${topLevelNumber}(${subLetter})`,
          groupId: item.id,
          groupTitle: item.title ?? null,
          effectiveTopic: q.topic ?? item.topic ?? quiz.subject ?? null,
        });
      });
    } else {
      result.push({
        question: item,
        index: flatIndex++,
        displayNumber: String(topLevelNumber),
        groupId: null,
        groupTitle: null,
        effectiveTopic: item.topic ?? quiz.subject ?? null,
      });
    }
  }
  return result;
}

export function countQuizQuestions(quiz: QuizDocumentV1): number {
  let count = 0;
  for (const item of quiz.items) {
    count += item.type === "stimulus_group" ? item.questions.length : 1;
  }
  return count;
}

export function computeQuizMaxScore(quiz: QuizDocumentV1): number {
  let total = 0;
  for (const item of quiz.items) {
    if (item.type === "stimulus_group") {
      for (const q of item.questions) total += q.points;
    } else {
      total += item.points;
    }
  }
  return Math.round(total * 100) / 100;
}

export const QuizPatchOperationSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("update_metadata"),
    title: NonEmptyText(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    subject: z
      .string()
      .trim()
      .max(QUIZ_MAX_SUBJECT_LENGTH)
      .nullable()
      .optional(),
    tags: z
      .array(z.string().trim().min(1).max(QUIZ_MAX_TAG_LENGTH))
      .max(QUIZ_MAX_TAGS)
      .optional(),
  }),
  z.object({
    op: z.literal("update_settings"),
    settings: z.object({
      defaultMode: QuizModeSchema.optional(),
      timeLimitSec: z.number().int().min(30).max(86_400).nullable().optional(),
      shuffleQuestions: z.boolean().optional(),
      showHintsInPractice: z.boolean().optional(),
      allowSelfGradeInPractice: z.boolean().optional(),
    }),
  }),
  z.object({
    op: z.literal("add_item"),
    item: QuizItemSchema,
    index: z.number().int().min(0).optional(),
    groupId: QuestionIdSchema.optional(),
  }),
  z.object({
    op: z.literal("update_question"),
    questionId: QuestionIdSchema,
    question: Tier1QuestionSchema,
  }),
  z.object({
    op: z.literal("remove_question"),
    questionId: QuestionIdSchema,
  }),
  z.object({
    op: z.literal("reorder_items"),
    itemIds: z.array(QuestionIdSchema).min(1),
  }),
]);

export type QuizPatchOperation = z.infer<typeof QuizPatchOperationSchema>;

export const QuizPatchRequestSchema = z.object({
  operations: z.array(QuizPatchOperationSchema).min(1).max(50),
  changeSummary: z.string().trim().min(1).max(200).optional(),
});

export type QuizPatchRequest = z.infer<typeof QuizPatchRequestSchema>;

/**
 * Concise, token-efficient schema & worked examples served via MCP resource `hd://schemas/quiz-v1`.
 */
export const QUIZ_V1_SCHEMA_DOC = {
  uri: "hd://schemas/quiz-v1",
  schemaVersion: 1,
  summary:
    "Bonsai structured quiz format (quiz-v1). Supports 9 Tier-1 question types + stimulus_group wrapper. Markdown and KaTeX ($inline$, $$block$$) are supported in prompts, options, passages, and explanations. Inline SVG is sanitized on render.",
  rules: [
    "Top-level object MUST use 'title' and 'items' (NOT 'questions'). 'schemaVersion': 1 and 'kind': 'quiz' are included by default.",
    "Every item/question 'id' and option/blank/left/right 'id' must match ^[A-Za-z0-9_-]{1,64}$ and be unique across the quiz.",
    "Each question uses 'prompt' (NOT 'question'), 'points' (positive number, default 1), and 'solution' (object whose shape depends on 'type').",
    "For mcq_single / mcq_multi, 'options' is an array of { id, text, explanation? } objects (min 2), NOT plain strings.",
    "For fill_blank, every blank id in 'blanks' must appear as {{blankId}} in 'template' and as a key in 'solution.answers'.",
    "For true_false, 'solution.answer' is 'true' | 'false' | 'not_given' (string, NOT boolean; 'not_given' requires allowNotGiven: true).",
  ],
  topLevel: {
    schemaVersion: 1,
    kind: "quiz",
    title: "string (required, 1-200 chars)",
    description: "optional Markdown string",
    subject: "optional string (e.g. 'Physics', 'Calculus')",
    tags: ["optional", "string[]"],
    settings: {
      defaultMode: "'practice' | 'exam' (default 'practice')",
      timeLimitSec: "optional integer seconds (30-86400) or null",
      shuffleQuestions: "optional boolean (default false)",
      showHintsInPractice: "optional boolean (default true)",
      allowSelfGradeInPractice: "optional boolean (default true)",
    },
    items:
      "Array<Tier1Question | StimulusGroup> (required, 1-200 total leaf questions)",
  },
  questionTypes: {
    mcq_single: {
      id: "q1",
      type: "mcq_single",
      prompt: "What is $\\frac{d}{dx}(x^3)$?",
      points: 1,
      topic: "Derivatives",
      difficulty: "easy",
      options: [
        { id: "a", text: "$3x^2$" },
        { id: "b", text: "$x^2$" },
      ],
      solution: { optionId: "a", explanation: "Apply the power rule." },
    },
    mcq_multi: {
      id: "q2",
      type: "mcq_multi",
      prompt: "Select all prime numbers.",
      points: 2,
      scoring: "partial",
      options: [
        { id: "a", text: "2" },
        { id: "b", text: "4" },
        { id: "c", text: "5" },
      ],
      solution: { optionIds: ["a", "c"] },
    },
    true_false: {
      id: "q3",
      type: "true_false",
      prompt: "Sound travels faster in air than in steel.",
      allowNotGiven: false,
      solution: {
        answer: "false",
        explanation: "Steel is much denser/stiffer.",
      },
    },
    fill_blank: {
      id: "q4",
      type: "fill_blank",
      prompt: "Complete the biology statement.",
      template: "The {{b1}} is the powerhouse of the {{b2}}.",
      blanks: [
        { id: "b1", mode: "text" },
        { id: "b2", mode: "select", options: ["cell", "nucleus", "ribosome"] },
      ],
      solution: {
        answers: { b1: ["mitochondrion", "mitochondria"], b2: "cell" },
      },
    },
    short_answer: {
      id: "q5",
      type: "short_answer",
      prompt: "Chemical symbol for Gold?",
      grading: "auto",
      solution: { acceptedAnswers: ["Au"] },
    },
    numeric: {
      id: "q6",
      type: "numeric",
      prompt: "Compute $3/4$ as a decimal or fraction.",
      unit: "m",
      allowFractions: true,
      solution: { value: 0.75, tolerance: 0.01, toleranceType: "abs" },
    },
    matching: {
      id: "q7",
      type: "matching",
      prompt: "Match each unit to its physical quantity.",
      left: [
        { id: "l1", text: "Newton" },
        { id: "l2", text: "Joule" },
      ],
      right: [
        { id: "r1", text: "Force" },
        { id: "r2", text: "Energy" },
        { id: "r3", text: "Power (distractor)" },
      ],
      solution: { pairs: { l1: "r1", l2: "r2" } },
    },
    ordering: {
      id: "q8",
      type: "ordering",
      prompt: "Order the planets from closest to farthest from the Sun.",
      items: [
        { id: "m", text: "Mercury" },
        { id: "v", text: "Venus" },
        { id: "e", text: "Earth" },
      ],
      solution: { correctOrder: ["m", "v", "e"] },
    },
    free_response: {
      id: "q9",
      type: "free_response",
      prompt: "Explain why enzymes denature at high temperatures.",
      points: 4,
      solution: {
        modelAnswer:
          "High thermal energy disrupts hydrogen bonds and weak interactions maintaining the enzyme's tertiary structure, altering the active site shape so substrates can no longer bind.",
        rubric: [
          {
            criterion: "Mentions disruption of bonds/tertiary structure",
            points: 2,
          },
          {
            criterion:
              "Links active site deformation to loss of substrate binding",
            points: 2,
          },
        ],
        keywords: ["active site", "tertiary structure", "hydrogen bonds"],
      },
    },
    stimulus_group: {
      id: "sg1",
      type: "stimulus_group",
      title: "Kinematics Passage",
      topic: "Kinematics",
      stimulus: {
        markdown:
          "A ball is thrown vertically upward with $v_0 = 20\\text{ m/s}$ ($g = 10\\text{ m/s}^2$).",
      },
      questions: [
        "Array of Tier1Question objects (cannot nest stimulus_group)",
      ],
    },
  },
  patchOperations: {
    description:
      "Operations array passed to patch_quiz({ documentId, expectedVersion, operations, changeSummary? }).",
    examples: [
      {
        op: "update_metadata",
        title: "New Quiz Title",
        description: "Optional updated description (or null to clear)",
        subject: "Python",
        tags: ["python", "basics"],
      },
      {
        op: "update_settings",
        settings: {
          defaultMode: "exam",
          timeLimitSec: 900,
          shuffleQuestions: true,
        },
      },
      {
        op: "add_item",
        index: 0,
        groupId: "optional_stimulus_group_id",
        item: {
          id: "q_new",
          type: "mcq_single",
          prompt: "Which keyword defines a function in Python?",
          options: [
            { id: "a", text: "`def`" },
            { id: "b", text: "`func`" },
          ],
          solution: { optionId: "a" },
        },
      },
      {
        op: "update_question",
        questionId: "q_new",
        question: {
          id: "q_new",
          type: "mcq_single",
          prompt: "Updated prompt text",
          options: [
            { id: "a", text: "`def`" },
            { id: "b", text: "`function`" },
          ],
          solution: { optionId: "a" },
        },
      },
      { op: "remove_question", questionId: "q_old" },
      { op: "reorder_items", itemIds: ["q2", "q1"] },
    ],
  },
} as const;
