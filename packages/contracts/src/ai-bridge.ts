import {
  DeckDocumentV1Schema,
  type DeckDocumentV1,
  type FlashcardItem,
} from "./deck";
import {
  QuizDocumentV1Schema,
  countQuizQuestions,
  type QuizDocumentV1,
  type QuizItem,
  type Tier1Question,
} from "./quiz";

export type AiBridgeTargetKind = "quiz" | "deck";

export interface StudyPackSourceHighlight {
  pageNumber?: number | null;
  label?: string | null;
  quote?: string | null;
  note?: string | null;
}

export interface StudyPackSourceInput {
  title: string;
  text?: string | null;
  highlights?: ReadonlyArray<StudyPackSourceHighlight>;
}

export interface BuildStudyPackPromptInput {
  target: AiBridgeTargetKind;
  title?: string;
  subject?: string;
  itemCount?: number;
  focusNotes?: string;
  sources: ReadonlyArray<StudyPackSourceInput>;
  maxSourceChars?: number;
}

export interface BuiltStudyPackPrompt {
  prompt: string;
  sourceCount: number;
  includedChars: number;
  truncated: boolean;
}

const DEFAULT_MAX_SOURCE_CHARS = 45_000;

export function buildZeroMcpStudyPackPrompt(
  input: BuildStudyPackPromptInput,
): BuiltStudyPackPrompt {
  const count = Math.max(
    1,
    Math.min(
      input.target === "quiz" ? 40 : 100,
      Math.round(input.itemCount ?? (input.target === "quiz" ? 10 : 15)),
    ),
  );
  const maxChars = Math.max(2_000, input.maxSourceChars ?? DEFAULT_MAX_SOURCE_CHARS);
  const titleHint =
    input.title?.trim() ||
    input.sources[0]?.title?.trim() ||
    (input.target === "quiz" ? "Practice Quiz" : "Study Flashcards");
  const subjectHint = input.subject?.trim();

  const lines: string[] = [];
  if (input.target === "quiz") {
    lines.push(
      `Create a ${count}-question active-recall practice quiz from the study material below, formatted as a single JSON code block for Bonsai.`,
    );
  } else {
    lines.push(
      `Create a ${count}-card spaced-repetition flashcard deck from the study material below, formatted as a single JSON code block for Bonsai.`,
    );
  }

  if (subjectHint) {
    lines.push(`Subject: ${subjectHint}`);
  }
  if (input.focusNotes?.trim()) {
    lines.push(`Focus instructions: ${input.focusNotes.trim()}`);
  }

  lines.push("");
  lines.push("## Output Format (reply with ONLY one ```json code block)");
  if (input.target === "quiz") {
    lines.push("Use this exact Bonsai quiz-v1 JSON structure (Markdown & KaTeX $inline$ / $$block$$ supported):");
    lines.push("```json");
    lines.push(
      JSON.stringify(
        {
          schemaVersion: 1,
          kind: "quiz",
          title: `${titleHint} — Practice Quiz`,
          ...(subjectHint ? { subject: subjectHint } : {}),
          items: [
            {
              id: "q1",
              type: "mcq_single",
              topic: "Topic Name",
              difficulty: "medium",
              prompt: "Clear, concept-testing question?",
              points: 1,
              options: [
                { id: "a", text: "Option A" },
                { id: "b", text: "Option B" },
                { id: "c", text: "Option C" },
                { id: "d", text: "Option D" },
              ],
              hint: "Short nudge without giving away the answer.",
              solution: {
                optionId: "b",
                explanation: "Why B is correct and why the distractors are wrong.",
              },
            },
            {
              id: "q2",
              type: "short_answer",
              topic: "Topic Name",
              difficulty: "medium",
              prompt: "Brief conceptual recall question?",
              points: 1,
              solution: {
                acceptedAnswers: ["key term", "alternate phrasing"],
                explanation: "Brief explanation of the concept.",
              },
            },
          ],
        },
        null,
        2,
      ),
    );
    lines.push("```");
    lines.push(
      "Supported question types: mcq_single, mcq_multi (solution.optionIds), true_false (solution.answer: \"true\" | \"false\"), short_answer (solution.acceptedAnswers), numeric (solution.value, solution.tolerance), free_response (solution.modelAnswer, solution.rubric: [{ criterion, points }]).",
    );
    lines.push(
      `Generate ${count} high-quality, exam-style questions covering the most important concepts, edge cases, and common pitfalls.`,
    );
  } else {
    lines.push("Use this exact Bonsai deck-v1 JSON structure (Markdown & KaTeX $inline$ / $$block$$ supported):");
    lines.push("```json");
    lines.push(
      JSON.stringify(
        {
          schemaVersion: 1,
          kind: "deck",
          title: `${titleHint} — Flashcards`,
          ...(subjectHint ? { subject: subjectHint } : {}),
          cards: [
            {
              id: "c1",
              topic: "Topic Name",
              front: "Concise, atomic question or concept prompt",
              back: "Clear, memorable answer with key mechanism or formula",
              hint: "Optional short memory cue",
            },
          ],
        },
        null,
        2,
      ),
    );
    lines.push("```");
    lines.push(
      `Generate ${count} atomic flashcards (one concept per card, clear active-recall prompts, concise accurate backs).`,
    );
  }

  let includedChars = 0;
  let truncated = false;
  let sourceCount = 0;

  const validSources = input.sources.filter(
    (s) =>
      (s.text && s.text.trim().length > 0) ||
      (s.highlights && s.highlights.length > 0),
  );

  if (validSources.length > 0) {
    lines.push("");
    lines.push("## Study Material");

    const perSourceBudget = Math.max(
      1_500,
      Math.floor(maxChars / validSources.length),
    );

    for (const source of validSources) {
      sourceCount += 1;
      lines.push("");
      lines.push(`### Source: ${source.title}`);

      const highlights = (source.highlights ?? []).filter(
        (h) => h.quote?.trim() || h.note?.trim() || h.label?.trim(),
      );
      if (highlights.length > 0) {
        lines.push("#### Highlighted Passages & Notes (prioritize these)");
        for (const h of highlights.slice(0, 40)) {
          const pagePrefix = h.pageNumber ? `(p. ${h.pageNumber}) ` : "";
          const quote = h.quote?.replace(/\s+/g, " ").trim();
          const note = h.note?.replace(/\s+/g, " ").trim();
          const label = h.label?.replace(/\s+/g, " ").trim();
          let bullet = "";
          if (quote && note) bullet = `- ${pagePrefix}"${quote}" — Note: ${note}`;
          else if (quote) bullet = `- ${pagePrefix}"${quote}"`;
          else if (note) bullet = `- ${pagePrefix}${label ? `${label}: ` : ""}${note}`;
          else if (label) bullet = `- ${pagePrefix}${label}`;
          if (bullet) {
            lines.push(bullet);
            includedChars += bullet.length;
          }
        }
      }

      const rawText = source.text?.trim() ?? "";
      if (rawText.length > 0) {
        const remainingTotal = Math.max(0, maxChars - includedChars);
        const limit = Math.min(perSourceBudget, remainingTotal);
        if (limit <= 0) {
          truncated = true;
          continue;
        }
        const cleaned = rawText.replace(/\r\n/g, "\n").trim();
        if (cleaned.length > limit) {
          lines.push(cleaned.slice(0, limit).trimEnd() + "\n[... truncated for length ...]");
          includedChars += limit;
          truncated = true;
        } else {
          lines.push(cleaned);
          includedChars += cleaned.length;
        }
      }
    }
  }

  return {
    prompt: lines.join("\n").trim() + "\n",
    sourceCount,
    includedChars,
    truncated,
  };
}

export type ParsedAiStudyOutput =
  | {
      ok: true;
      kind: "quiz";
      quiz: QuizDocumentV1;
      questionCount: number;
      formatDetected: "bonsai-json" | "generic-json" | "markdown-quiz";
      warnings: string[];
    }
  | {
      ok: true;
      kind: "deck";
      deck: DeckDocumentV1;
      cardCount: number;
      formatDetected: "bonsai-json" | "generic-json" | "markdown-cards" | "delimited";
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
      details?: string[];
    };

export interface ParseAiStudyOutputOptions {
  preferredKind?: "auto" | "quiz" | "deck";
  fallbackTitle?: string;
  fallbackSubject?: string;
}

function sanitizeId(raw: unknown, fallback: string): string {
  if (typeof raw === "string") {
    const cleaned = raw.trim().replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 64);
    if (cleaned.length > 0) return cleaned;
  }
  return fallback;
}

function makeUniqueId(base: string, seen: Set<string>): string {
  let candidate = sanitizeId(base, "item");
  if (!seen.has(candidate)) {
    seen.add(candidate);
    return candidate;
  }
  let n = 2;
  while (seen.has(`${candidate}_${n}`.slice(0, 64))) {
    n += 1;
  }
  const unique = `${candidate}_${n}`.slice(0, 64);
  seen.add(unique);
  return unique;
}

function nonEmptyString(value: unknown, maxLen?: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return maxLen && trimmed.length > maxLen ? trimmed.slice(0, maxLen).trim() : trimmed;
}

function stripOptionLabelPrefix(text: string): string {
  return text.replace(/^\s*(?:\(?[A-Za-z0-9]{1,2}\)?[.)\]:-]\s+)/, "").trim() || text.trim();
}

function repairAndParseJson(raw: string): unknown | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Try stripping trailing commas and smart quotes
  }
  const withoutTrailingCommas = trimmed
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");
  try {
    return JSON.parse(withoutTrailingCommas);
  } catch {
    return null;
  }
}

function extractJsonCandidates(raw: string): unknown[] {
  const candidates: unknown[] = [];
  const seenRaw = new Set<string>();

  const pushCandidate = (slice: string) => {
    const key = slice.trim();
    if (!key || seenRaw.has(key)) return;
    seenRaw.add(key);
    const parsed = repairAndParseJson(key);
    if (parsed !== null && typeof parsed === "object") {
      candidates.push(parsed);
    }
  };

  // 1. Direct parse of entire input
  pushCandidate(raw);

  // 2. Fenced code blocks ```json ... ``` or ``` ... ```
  const fenceRegex = /```(?:json|jsonc|javascript|js)?\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(raw)) !== null) {
    if (match[1]) pushCandidate(match[1]);
  }

  // 3. Balanced top-level { ... } or [ ... ] spans inside prose
  if (candidates.length === 0) {
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i];
      if (ch !== "{" && ch !== "[") continue;
      const closeCh = ch === "{" ? "}" : "]";
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let j = i; j < raw.length; j += 1) {
        const c = raw[j];
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (c === "\\") {
            escaped = true;
          } else if (c === '"') {
            inString = false;
          }
          continue;
        }
        if (c === '"') {
          inString = true;
        } else if (c === ch) {
          depth += 1;
        } else if (c === closeCh) {
          depth -= 1;
          if (depth === 0) {
            pushCandidate(raw.slice(i, j + 1));
            i = j;
            break;
          }
        }
      }
    }
  }

  return candidates;
}

function normalizeQuestionType(
  rawType: unknown,
  rec: Record<string, unknown>,
): string {
  const t = typeof rawType === "string" ? rawType.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
  if (
    t === "mcq_single" ||
    t === "mcq_multi" ||
    t === "true_false" ||
    t === "fill_blank" ||
    t === "short_answer" ||
    t === "numeric" ||
    t === "matching" ||
    t === "ordering" ||
    t === "free_response" ||
    t === "stimulus_group"
  ) {
    return t;
  }
  if (t === "mcq" || t === "multiple_choice" || t === "single_choice") {
    const sol = rec.solution as Record<string, unknown> | undefined;
    if (
      Array.isArray(sol?.optionIds) ||
      Array.isArray(rec.correctAnswers) ||
      Array.isArray(rec.answers)
    ) {
      return "mcq_multi";
    }
    return "mcq_single";
  }
  if (t === "multi_select" || t === "multiple_select" || t === "checkbox") {
    return "mcq_multi";
  }
  if (t === "tf" || t === "boolean" || t === "truefalse") {
    return "true_false";
  }
  if (t === "fill_in_the_blank" || t === "fill_in_blank" || t === "cloze") {
    return "fill_blank";
  }
  if (t === "short" || t === "text" || t === "identification") {
    return "short_answer";
  }
  if (t === "number" || t === "calculation" || t === "numerical") {
    return "numeric";
  }
  if (t === "essay" || t === "open_ended" || t === "open" || t === "frq" || t === "long_answer") {
    return "free_response";
  }

  // Infer from shape when type is omitted
  if (Array.isArray(rec.options) && rec.options.length >= 2) {
    const sol = rec.solution as Record<string, unknown> | undefined;
    if (Array.isArray(sol?.optionIds) || Array.isArray(rec.correctAnswers)) {
      return "mcq_multi";
    }
    return "mcq_single";
  }
  if (
    typeof rec.answer === "boolean" ||
    rec.answer === "true" ||
    rec.answer === "false"
  ) {
    return "true_false";
  }
  if (typeof rec.answer === "number" && Number.isFinite(rec.answer)) {
    return "numeric";
  }
  if (Array.isArray(rec.rubric) || (typeof rec.modelAnswer === "string" && rec.modelAnswer.length > 120)) {
    return "free_response";
  }
  return "short_answer";
}

function resolveOptionId(
  rawAnswer: unknown,
  options: Array<{ id: string; text: string }>,
): string | null {
  if (options.length === 0) return null;
  if (typeof rawAnswer === "number" && Number.isInteger(rawAnswer)) {
    if (rawAnswer >= 0 && rawAnswer < options.length) {
      return options[rawAnswer].id;
    }
    if (rawAnswer >= 1 && rawAnswer <= options.length) {
      return options[rawAnswer - 1].id;
    }
  }
  if (typeof rawAnswer === "string") {
    const trimmed = rawAnswer.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    // Exact ID match
    const byId = options.find((o) => o.id.toLowerCase() === lower);
    if (byId) return byId.id;
    // Letter match like "A", "B)", "Option C"
    const letterMatch = /^(?:option\s+)?([a-l])(?:[.)\]:]|\s|$)/i.exec(trimmed);
    if (letterMatch) {
      const idx = letterMatch[1].toLowerCase().charCodeAt(0) - 97;
      if (idx >= 0 && idx < options.length) {
        return options[idx].id;
      }
    }
    // Exact or stripped text match
    const stripped = stripOptionLabelPrefix(trimmed).toLowerCase();
    const byText = options.find(
      (o) =>
        o.text.trim().toLowerCase() === lower ||
        o.text.trim().toLowerCase() === stripped,
    );
    if (byText) return byText.id;
  }
  return null;
}

function normalizeQuizQuestion(
  raw: unknown,
  index: number,
  seenIds: Set<string>,
  warnings: string[],
): Tier1Question | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const id = makeUniqueId(
    typeof rec.id === "string" ? rec.id : `q${index + 1}`,
    seenIds,
  );
  const prompt =
    nonEmptyString(rec.prompt, 10_000) ??
    nonEmptyString(rec.question, 10_000) ??
    nonEmptyString(rec.stem, 10_000) ??
    nonEmptyString(rec.text, 10_000);
  if (!prompt) return null;

  const pointsRaw = typeof rec.points === "number" && Number.isFinite(rec.points) && rec.points > 0 ? rec.points : 1;
  const topic = nonEmptyString(rec.topic, 80);
  const rawDiff = typeof rec.difficulty === "string" ? rec.difficulty.trim().toLowerCase() : "";
  const difficulty: "easy" | "medium" | "hard" | undefined =
    rawDiff === "easy" || rawDiff === "medium" || rawDiff === "hard"
      ? rawDiff
      : undefined;
  const hint = nonEmptyString(rec.hint, 2000);
  const solRec =
    rec.solution && typeof rec.solution === "object" && !Array.isArray(rec.solution)
      ? (rec.solution as Record<string, unknown>)
      : {};
  const explanation =
    nonEmptyString(solRec.explanation, 5000) ??
    nonEmptyString(rec.explanation, 5000) ??
    nonEmptyString(rec.rationale, 5000);

  const base = {
    id,
    prompt,
    points: Math.min(1000, pointsRaw),
    ...(topic ? { topic } : {}),
    ...(difficulty ? { difficulty } : {}),
    ...(hint ? { hint } : {}),
    ...(explanation ? { explanation } : {}),
  };

  const qType = normalizeQuestionType(rec.type, rec);

  if (qType === "mcq_single" || qType === "mcq_multi") {
    const rawOpts = Array.isArray(rec.options)
      ? rec.options
      : Array.isArray(rec.choices)
        ? rec.choices
        : [];
    const optSeen = new Set<string>();
    const options: Array<{ id: string; text: string; explanation?: string }> = [];
    rawOpts.slice(0, 12).forEach((entry, optIdx) => {
      const defaultId = String.fromCharCode(97 + (optIdx % 26));
      if (typeof entry === "string") {
        const text = stripOptionLabelPrefix(entry).slice(0, 2000);
        if (text) {
          options.push({ id: makeUniqueId(defaultId, optSeen), text });
        }
      } else if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        const oRec = entry as Record<string, unknown>;
        const text =
          nonEmptyString(oRec.text, 2000) ??
          nonEmptyString(oRec.label, 2000) ??
          nonEmptyString(oRec.value, 2000);
        if (text) {
          const optExp = nonEmptyString(oRec.explanation, 2000);
          options.push({
            id: makeUniqueId(
              typeof oRec.id === "string" ? oRec.id : defaultId,
              optSeen,
            ),
            text: stripOptionLabelPrefix(text),
            ...(optExp ? { explanation: optExp } : {}),
          });
        }
      }
    });

    if (options.length < 2) return null;

    if (qType === "mcq_multi") {
      const rawMany =
        solRec.optionIds ??
        rec.correctAnswers ??
        rec.correctOptions ??
        rec.answers ??
        rec.answer;
      const arr = Array.isArray(rawMany) ? rawMany : [rawMany];
      const resolved = Array.from(
        new Set(
          arr
            .map((v) => resolveOptionId(v, options))
            .filter((v): v is string => Boolean(v)),
        ),
      );
      if (resolved.length === 0) {
        resolved.push(options[0].id);
        warnings.push(`Question ${index + 1}: defaulted correct answer to option A (verify in editor).`);
      }
      return {
        ...base,
        type: "mcq_multi",
        options,
        scoring: rec.scoring === "partial" ? "partial" : "all_or_nothing",
        solution: {
          optionIds: resolved,
          ...(explanation ? { explanation } : {}),
        },
      };
    }

    const rawSingle =
      solRec.optionId ??
      solRec.answer ??
      rec.correctOption ??
      rec.correctAnswer ??
      rec.correct_answer ??
      rec.correctIndex ??
      rec.answer;
    let resolvedId = resolveOptionId(rawSingle, options);
    if (!resolvedId) {
      resolvedId = options[0].id;
      warnings.push(`Question ${index + 1}: could not match answer key — defaulted to option A (verify in editor).`);
    }
    return {
      ...base,
      type: "mcq_single",
      options,
      solution: {
        optionId: resolvedId,
        ...(explanation ? { explanation } : {}),
      },
    };
  }

  if (qType === "true_false") {
    const rawAns =
      solRec.answer ?? rec.answer ?? rec.correctAnswer ?? rec.correct_answer;
    let answer: "true" | "false" | "not_given" = "true";
    if (rawAns === false || String(rawAns).trim().toLowerCase() === "false" || String(rawAns).trim().toLowerCase() === "f") {
      answer = "false";
    } else if (String(rawAns).trim().toLowerCase() === "not_given" || String(rawAns).trim().toLowerCase() === "not given") {
      answer = "not_given";
    }
    const allowNotGiven = Boolean(rec.allowNotGiven) || answer === "not_given";
    return {
      ...base,
      type: "true_false",
      allowNotGiven,
      solution: {
        answer,
        ...(explanation ? { explanation } : {}),
      },
    };
  }

  if (qType === "numeric") {
    const rawVal = solRec.value ?? rec.value ?? rec.answer ?? rec.correctAnswer;
    const numericVal = typeof rawVal === "number" ? rawVal : Number(String(rawVal ?? "").replace(/[^0-9eE.+-]/g, ""));
    if (!Number.isFinite(numericVal)) return null;
    const tol =
      typeof solRec.tolerance === "number" && Number.isFinite(solRec.tolerance) && solRec.tolerance >= 0
        ? solRec.tolerance
        : 0;
    return {
      ...base,
      type: "numeric",
      ...(nonEmptyString(rec.unit, 40) ? { unit: nonEmptyString(rec.unit, 40) } : {}),
      allowFractions: rec.allowFractions !== false,
      solution: {
        value: numericVal,
        tolerance: tol,
        toleranceType: solRec.toleranceType === "percent" ? "percent" : "abs",
        ...(explanation ? { explanation } : {}),
      },
    };
  }

  if (qType === "free_response") {
    const modelAnswer =
      nonEmptyString(solRec.modelAnswer, 10_000) ??
      nonEmptyString(rec.modelAnswer, 10_000) ??
      nonEmptyString(rec.answer, 10_000) ??
      explanation ??
      "Compare your response against the rubric criteria.";
    const rawRubric = Array.isArray(solRec.rubric)
      ? solRec.rubric
      : Array.isArray(rec.rubric)
        ? rec.rubric
        : [];
    const rubric = rawRubric
      .map((r) => {
        if (typeof r === "string" && r.trim()) {
          return { criterion: r.trim().slice(0, 1000), points: 1 };
        }
        if (r && typeof r === "object") {
          const rRec = r as Record<string, unknown>;
          const criterion = nonEmptyString(rRec.criterion, 1000) ?? nonEmptyString(rRec.description, 1000);
          const pts = typeof rRec.points === "number" && rRec.points > 0 ? rRec.points : 1;
          if (criterion) return { criterion, points: pts };
        }
        return null;
      })
      .filter((r): r is { criterion: string; points: number } => Boolean(r));
    return {
      ...base,
      type: "free_response",
      maxLength: 5000,
      solution: {
        modelAnswer,
        rubric:
          rubric.length > 0
            ? rubric
            : [{ criterion: "Accurately explains the core concept", points: base.points }],
        ...(explanation ? { explanation } : {}),
      },
    };
  }

  // Pass-through for already valid fill_blank / matching / ordering if shape is complete
  if (qType === "fill_blank" || qType === "matching" || qType === "ordering") {
    const direct = QuizDocumentV1Schema.safeParse({
      schemaVersion: 1,
      kind: "quiz",
      title: "Check",
      items: [{ ...rec, id }],
    });
    if (direct.success && direct.data.items[0]?.type !== "stimulus_group") {
      return direct.data.items[0] as Tier1Question;
    }
  }

  // Default: short_answer
  const rawAccepted =
    solRec.acceptedAnswers ??
    rec.acceptedAnswers ??
    rec.answers ??
    (solRec.answer !== undefined ? [solRec.answer] : undefined) ??
    (rec.answer !== undefined ? [rec.answer] : undefined) ??
    (rec.correctAnswer !== undefined ? [rec.correctAnswer] : undefined);
  const acceptedAnswers = (Array.isArray(rawAccepted) ? rawAccepted : [rawAccepted])
    .map((v) => nonEmptyString(typeof v === "number" ? String(v) : v, 500))
    .filter((v): v is string => Boolean(v));
  const modelAnswer =
    nonEmptyString(solRec.modelAnswer, 2000) ??
    nonEmptyString(rec.modelAnswer, 2000);

  if (acceptedAnswers.length === 0 && !modelAnswer) {
    return null;
  }

  return {
    ...base,
    type: "short_answer",
    maxLength: 500,
    grading: acceptedAnswers.length > 0 ? "auto" : "manual",
    caseSensitive: Boolean(rec.caseSensitive),
    trim: rec.trim !== false,
    solution: {
      ...(acceptedAnswers.length > 0 ? { acceptedAnswers } : {}),
      ...(modelAnswer ? { modelAnswer } : {}),
      ...(explanation ? { explanation } : {}),
    },
  };
}

function tryNormalizeQuizJson(
  candidate: unknown,
  options: ParseAiStudyOutputOptions,
): ParsedAiStudyOutput | null {
  if (!candidate || typeof candidate !== "object") return null;

  // 1. Try direct strict Bonsai quiz-v1 parse first
  if (!Array.isArray(candidate)) {
    const direct = QuizDocumentV1Schema.safeParse(candidate);
    if (direct.success) {
      return {
        ok: true,
        kind: "quiz",
        quiz: direct.data,
        questionCount: countQuizQuestions(direct.data),
        formatDetected: "bonsai-json",
        warnings: [],
      };
    }
  }

  // 2. Flexible normalization for generic AI quiz JSON
  const rec = Array.isArray(candidate)
    ? ({ items: candidate } as Record<string, unknown>)
    : (candidate as Record<string, unknown>);
  const rawList = Array.isArray(rec.items)
    ? rec.items
    : Array.isArray(rec.questions)
      ? rec.questions
      : Array.isArray(rec.quiz)
        ? rec.quiz
        : null;
  if (!rawList || rawList.length === 0) return null;

  // Make sure this looks like quiz questions, not flashcards
  const looksLikeFlashcards = rawList.every(
    (item) =>
      item &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      ("front" in item || "term" in item) &&
      !("options" in item) &&
      !("type" in item),
  );
  if (looksLikeFlashcards) return null;

  const warnings: string[] = [];
  const seenIds = new Set<string>();
  const items: QuizItem[] = [];

  rawList.forEach((rawItem, idx) => {
    if (
      rawItem &&
      typeof rawItem === "object" &&
      !Array.isArray(rawItem) &&
      (rawItem as Record<string, unknown>).type === "stimulus_group"
    ) {
      const groupRec = rawItem as Record<string, unknown>;
      const groupId = makeUniqueId(
        typeof groupRec.id === "string" ? groupRec.id : `g${idx + 1}`,
        seenIds,
      );
      const subQuestions = Array.isArray(groupRec.questions)
        ? groupRec.questions
            .map((sub, subIdx) =>
              normalizeQuizQuestion(sub, idx * 10 + subIdx, seenIds, warnings),
            )
            .filter((q): q is Tier1Question => Boolean(q))
        : [];
      if (
        subQuestions.length > 0 &&
        groupRec.stimulus &&
        typeof groupRec.stimulus === "object"
      ) {
        items.push({
          type: "stimulus_group",
          id: groupId,
          title: nonEmptyString(groupRec.title, 200),
          topic: nonEmptyString(groupRec.topic, 80),
          stimulus: groupRec.stimulus as {
            markdown?: string;
            svg?: string;
            code?: { language?: string; filename?: string; content: string };
          },
          questions: subQuestions,
        });
      }
      return;
    }

    const q = normalizeQuizQuestion(rawItem, idx, seenIds, warnings);
    if (q) items.push(q);
  });

  if (items.length === 0) return null;

  const title =
    nonEmptyString(rec.title, 200) ??
    nonEmptyString(options.fallbackTitle, 200) ??
    "Imported AI Quiz";
  const subject =
    nonEmptyString(rec.subject, 80) ??
    nonEmptyString(options.fallbackSubject, 80);
  const description = nonEmptyString(rec.description, 2000);

  const validated = QuizDocumentV1Schema.safeParse({
    schemaVersion: 1,
    kind: "quiz",
    title,
    ...(description ? { description } : {}),
    ...(subject ? { subject } : {}),
    ...(Array.isArray(rec.tags)
      ? {
          tags: rec.tags
            .map((t) => nonEmptyString(t, 40))
            .filter((t): t is string => Boolean(t))
            .slice(0, 20),
        }
      : {}),
    settings:
      rec.settings && typeof rec.settings === "object" ? rec.settings : undefined,
    items,
  });

  if (!validated.success) return null;

  return {
    ok: true,
    kind: "quiz",
    quiz: validated.data,
    questionCount: countQuizQuestions(validated.data),
    formatDetected: "generic-json",
    warnings,
  };
}

function tryNormalizeDeckJson(
  candidate: unknown,
  options: ParseAiStudyOutputOptions,
): ParsedAiStudyOutput | null {
  if (!candidate || typeof candidate !== "object") return null;

  // 1. Direct strict Bonsai deck-v1 parse
  if (!Array.isArray(candidate)) {
    const direct = DeckDocumentV1Schema.safeParse(candidate);
    if (direct.success) {
      return {
        ok: true,
        kind: "deck",
        deck: direct.data,
        cardCount: direct.data.cards.length,
        formatDetected: "bonsai-json",
        warnings: [],
      };
    }
  }

  const rec = Array.isArray(candidate)
    ? ({ cards: candidate } as Record<string, unknown>)
    : (candidate as Record<string, unknown>);
  const rawCards = Array.isArray(rec.cards)
    ? rec.cards
    : Array.isArray(rec.flashcards)
      ? rec.flashcards
      : Array.isArray(rec.deck)
        ? rec.deck
        : Array.isArray(rec.items)
          ? rec.items
          : null;
  if (!rawCards || rawCards.length === 0) return null;

  // Avoid stealing MCQ quizzes when auto-detecting
  const looksLikeQuiz = rawCards.some(
    (entry) =>
      entry &&
      typeof entry === "object" &&
      !Array.isArray(entry) &&
      ("options" in entry || "solution" in entry),
  );
  if (looksLikeQuiz) return null;

  const seenIds = new Set<string>();
  const cards: FlashcardItem[] = [];
  rawCards.slice(0, 500).forEach((entry, idx) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
    const cRec = entry as Record<string, unknown>;
    const front =
      nonEmptyString(cRec.front, 4000) ??
      nonEmptyString(cRec.question, 4000) ??
      nonEmptyString(cRec.prompt, 4000) ??
      nonEmptyString(cRec.term, 4000) ??
      nonEmptyString(cRec.q, 4000);
    const back =
      nonEmptyString(cRec.back, 8000) ??
      nonEmptyString(cRec.answer, 8000) ??
      nonEmptyString(cRec.definition, 8000) ??
      nonEmptyString(cRec.a, 8000);
    if (!front || !back) return;
    const hint = nonEmptyString(cRec.hint, 1000);
    const topic = nonEmptyString(cRec.topic, 80);
    cards.push({
      id: makeUniqueId(
        typeof cRec.id === "string" ? cRec.id : `c${idx + 1}`,
        seenIds,
      ),
      front,
      back,
      ...(hint ? { hint } : {}),
      ...(topic ? { topic } : {}),
    });
  });

  if (cards.length === 0) return null;

  const title =
    nonEmptyString(rec.title, 200) ??
    nonEmptyString(options.fallbackTitle, 200) ??
    "Imported AI Flashcards";
  const subject =
    nonEmptyString(rec.subject, 80) ??
    nonEmptyString(options.fallbackSubject, 80);
  const description = nonEmptyString(rec.description, 2000);

  const validated = DeckDocumentV1Schema.safeParse({
    schemaVersion: 1,
    kind: "deck",
    title,
    ...(description ? { description } : {}),
    ...(subject ? { subject } : {}),
    ...(Array.isArray(rec.tags)
      ? {
          tags: rec.tags
            .map((t) => nonEmptyString(t, 40))
            .filter((t): t is string => Boolean(t))
            .slice(0, 20),
        }
      : {}),
    cards,
  });

  if (!validated.success) return null;

  return {
    ok: true,
    kind: "deck",
    deck: validated.data,
    cardCount: validated.data.cards.length,
    formatDetected: "generic-json",
    warnings: [],
  };
}

function tryParseMarkdownQuiz(
  raw: string,
  options: ParseAiStudyOutputOptions,
): ParsedAiStudyOutput | null {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  // Split by numbered question headers like "1. ...", "Q1: ...", "### Question 1"
  const lines = normalized.split("\n");
  let detectedTitle: string | undefined;
  const blocks: string[][] = [];
  let current: string[] = [];

  const qStartRegex =
    /^(?:#{1,4}\s*)?(?:\*\*)?(?:(?:Question|Q)\s*\d+[:.)]?|\d+[.)])\s*(?:\*\*)?\s*(.+)$/i;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!detectedTitle && blocks.length === 0 && current.length === 0) {
      const hMatch = /^#{1,2}\s+(.+)$/.exec(trimmed);
      if (hMatch && !qStartRegex.test(trimmed)) {
        detectedTitle = hMatch[1].replace(/\*\*/g, "").trim();
        continue;
      }
    }
    if (qStartRegex.test(trimmed)) {
      if (current.length > 0) blocks.push(current);
      current = [trimmed];
    } else if (current.length > 0) {
      current.push(line);
    }
  }
  if (current.length > 0) blocks.push(current);

  if (blocks.length === 0) return null;

  const warnings: string[] = [];
  const items: Tier1Question[] = [];
  const seenIds = new Set<string>();

  const optionRegex = /^(?:[-*]\s*)?(?:\*\*)?(?:\(([A-Ha-h])\)|([A-Ha-h])[.)\]])(?:\*\*)?\s+(.+)$/;
  const answerRegex =
    /^(?:[-*]\s*)?(?:\*\*)?(?:Correct\s+Answer|Answer|Correct|Key)(?:\*\*)?\s*[:\-–]\s*(?:\*\*)?(.+?)(?:\*\*)?$/i;
  const explanationRegex =
    /^(?:[-*]\s*)?(?:\*\*)?(?:Explanation|Rationale|Why)(?:\*\*)?\s*[:\-–]\s*(.+)$/i;

  blocks.forEach((block, idx) => {
    const firstMatch = qStartRegex.exec(block[0].trim());
    const promptLines: string[] = [
      (firstMatch?.[1] ?? block[0]).replace(/^\*\*(.*)\*\*$/, "$1").trim(),
    ];
    const parsedOptions: Array<{ id: string; text: string }> = [];
    let answerLine: string | null = null;
    let explanation: string | undefined;

    for (let i = 1; i < block.length; i += 1) {
      const t = block[i].trim();
      if (!t) continue;
      const optMatch = optionRegex.exec(t);
      if (optMatch) {
        const letter = (optMatch[1] ?? optMatch[2]).toLowerCase();
        parsedOptions.push({ id: letter, text: optMatch[3].trim() });
        continue;
      }
      const ansMatch = answerRegex.exec(t);
      if (ansMatch) {
        answerLine = ansMatch[1].trim();
        continue;
      }
      const expMatch = explanationRegex.exec(t);
      if (expMatch) {
        explanation = expMatch[1].trim();
        continue;
      }
      if (parsedOptions.length === 0 && !answerLine) {
        promptLines.push(t);
      } else if (explanation) {
        explanation += ` ${t}`;
      }
    }

    const prompt = promptLines.join("\n").trim();
    if (!prompt || parsedOptions.length < 2) return;

    const id = makeUniqueId(`q${idx + 1}`, seenIds);
    let resolvedId = answerLine
      ? resolveOptionId(answerLine, parsedOptions)
      : null;
    if (!resolvedId) {
      resolvedId = parsedOptions[0].id;
      warnings.push(
        `Question ${idx + 1}: no answer key detected — defaulted to ${parsedOptions[0].id.toUpperCase()}.`,
      );
    }

    items.push({
      id,
      type: "mcq_single",
      prompt,
      points: 1,
      options: parsedOptions,
      ...(explanation ? { explanation } : {}),
      solution: {
        optionId: resolvedId,
        ...(explanation ? { explanation } : {}),
      },
    });
  });

  if (items.length === 0) return null;

  const validated = QuizDocumentV1Schema.safeParse({
    schemaVersion: 1,
    kind: "quiz",
    title:
      detectedTitle ??
      nonEmptyString(options.fallbackTitle, 200) ??
      "Imported AI Quiz",
    ...(nonEmptyString(options.fallbackSubject, 80)
      ? { subject: nonEmptyString(options.fallbackSubject, 80) }
      : {}),
    items,
  });
  if (!validated.success) return null;

  return {
    ok: true,
    kind: "quiz",
    quiz: validated.data,
    questionCount: countQuizQuestions(validated.data),
    formatDetected: "markdown-quiz",
    warnings,
  };
}

function tryParseMarkdownOrDelimitedCards(
  raw: string,
  options: ParseAiStudyOutputOptions,
): ParsedAiStudyOutput | null {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  const lines = normalized.split("\n");
  let detectedTitle: string | undefined;
  const firstHeading = /^#{1,2}\s+(.+)$/.exec(lines[0]?.trim() ?? "");
  if (firstHeading) {
    detectedTitle = firstHeading[1].replace(/\*\*/g, "").trim();
  }

  const cards: FlashcardItem[] = [];
  let formatDetected: "markdown-cards" | "delimited" = "markdown-cards";

  // Strategy A: Markdown table (| Front | Back |)
  const tableLines = lines
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|") && l.endsWith("|"));
  if (tableLines.length >= 3) {
    const parseRow = (line: string) =>
      line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
    const sepRow = parseRow(tableLines[1]);
    if (sepRow.every((cell) => /^:?-{2,}:?$/.test(cell))) {
      for (let i = 2; i < tableLines.length; i += 1) {
        const cols = parseRow(tableLines[i]);
        const front = nonEmptyString(cols[0], 4000);
        const back = nonEmptyString(cols[1], 8000);
        const hint = nonEmptyString(cols[2], 1000);
        if (front && back) {
          cards.push({
            id: `c${cards.length + 1}`,
            front,
            back,
            ...(hint ? { hint } : {}),
          });
        }
      }
    }
  }

  // Strategy B: Q:/A: or Front:/Back: or Term:/Definition: blocks
  if (cards.length === 0) {
    const frontRe =
      /^(?:[-*]\s*|\d+[.)]\s*)?(?:\*\*)?(?:Front|Question|Q|Term)(?:\s*\d+)?(?:\*\*)?\s*[:\-–]\s*(?:\*\*)?(.+?)(?:\*\*)?$/i;
    const backRe =
      /^(?:[-*]\s*)?(?:\*\*)?(?:Back|Answer|A|Definition|Def)(?:\s*\d+)?(?:\*\*)?\s*[:\-–]\s*(?:\*\*)?(.+?)(?:\*\*)?$/i;
    const hintRe =
      /^(?:[-*]\s*)?(?:\*\*)?(?:Hint|Cue)(?:\*\*)?\s*[:\-–]\s*(.+)$/i;

    let currFront: string | null = null;
    let currBack: string | null = null;
    let currHint: string | undefined;

    const flush = () => {
      if (currFront && currBack) {
        cards.push({
          id: `c${cards.length + 1}`,
          front: currFront.trim().slice(0, 4000),
          back: currBack.trim().slice(0, 8000),
          ...(currHint ? { hint: currHint.trim().slice(0, 1000) } : {}),
        });
      }
      currFront = null;
      currBack = null;
      currHint = undefined;
    };

    for (const line of lines) {
      const t = line.trim();
      if (!t) {
        if (currFront && currBack) flush();
        continue;
      }
      const fMatch = frontRe.exec(t);
      if (fMatch) {
        if (currFront && currBack) flush();
        currFront = fMatch[1].trim();
        currBack = null;
        currHint = undefined;
        continue;
      }
      const bMatch = backRe.exec(t);
      if (bMatch && currFront) {
        currBack = bMatch[1].trim();
        continue;
      }
      const hMatch = hintRe.exec(t);
      if (hMatch && currFront) {
        currHint = hMatch[1].trim();
        continue;
      }
      if (currBack !== null) {
        currBack += `\n${t}`;
      } else if (currFront !== null) {
        currFront += `\n${t}`;
      }
    }
    flush();
  }

  // Strategy C: Delimited pairs (`Term :: Definition` or `Term\tDefinition`)
  if (cards.length === 0) {
    for (const line of lines) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      let parts: string[] | null = null;
      if (t.includes("\t")) {
        parts = t.split("\t");
      } else if (t.includes("::")) {
        parts = t.split("::");
      }
      if (parts && parts.length >= 2) {
        const front = nonEmptyString(parts[0].replace(/^[-*]\s*|\d+[.)]\s*/, ""), 4000);
        const back = nonEmptyString(parts.slice(1).join(" ").trim(), 8000);
        if (front && back) {
          formatDetected = "delimited";
          cards.push({ id: `c${cards.length + 1}`, front, back });
        }
      }
    }
  }

  if (cards.length === 0) return null;

  const validated = DeckDocumentV1Schema.safeParse({
    schemaVersion: 1,
    kind: "deck",
    title:
      detectedTitle ??
      nonEmptyString(options.fallbackTitle, 200) ??
      "Imported AI Flashcards",
    ...(nonEmptyString(options.fallbackSubject, 80)
      ? { subject: nonEmptyString(options.fallbackSubject, 80) }
      : {}),
    cards: cards.slice(0, 500),
  });
  if (!validated.success) return null;

  return {
    ok: true,
    kind: "deck",
    deck: validated.data,
    cardCount: validated.data.cards.length,
    formatDetected,
    warnings: [],
  };
}

const MAX_AI_BRIDGE_INPUT_CHARS = 300_000;

export function parseAiStudyOutput(
  rawText: string,
  options: ParseAiStudyOutputOptions = {},
): ParsedAiStudyOutput {
  if (rawText.length > MAX_AI_BRIDGE_INPUT_CHARS) {
    return {
      ok: false,
      error: `Pasted text is too large (${Math.round(rawText.length / 1000)} KB). Keep AI responses under 300 KB.`,
    };
  }
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Paste an AI response (JSON, Markdown quiz, or Q&A flashcards) to parse.",
    };
  }

  const preferred = options.preferredKind ?? "auto";
  const jsonCandidates = extractJsonCandidates(trimmed);

  for (const candidate of jsonCandidates) {
    const rec =
      candidate && typeof candidate === "object" && !Array.isArray(candidate)
        ? (candidate as Record<string, unknown>)
        : null;
    const explicitKind =
      rec?.kind === "quiz"
        ? "quiz"
        : rec?.kind === "deck"
          ? "deck"
          : null;

    const order: Array<"quiz" | "deck"> =
      preferred === "quiz"
        ? ["quiz", "deck"]
        : preferred === "deck"
          ? ["deck", "quiz"]
          : explicitKind === "deck"
            ? ["deck", "quiz"]
            : ["quiz", "deck"];

    for (const target of order) {
      if (preferred !== "auto" && target !== preferred) continue;
      const parsed =
        target === "quiz"
          ? tryNormalizeQuizJson(candidate, options)
          : tryNormalizeDeckJson(candidate, options);
      if (parsed) return parsed;
    }
  }

  // Fallback to Markdown / plain-text parsers
  if (preferred === "quiz") {
    const mdQuiz = tryParseMarkdownQuiz(trimmed, options);
    if (mdQuiz) return mdQuiz;
  } else if (preferred === "deck") {
    const mdCards = tryParseMarkdownOrDelimitedCards(trimmed, options);
    if (mdCards) return mdCards;
  } else {
    const mdQuiz = tryParseMarkdownQuiz(trimmed, options);
    if (mdQuiz) return mdQuiz;
    const mdCards = tryParseMarkdownOrDelimitedCards(trimmed, options);
    if (mdCards) return mdCards;
  }

  return {
    ok: false,
    error:
      "Couldn't detect a quiz or flashcard deck in that text. Make sure the AI included either a JSON block, numbered multiple-choice questions, or Front:/Back: (Q:/A:) pairs.",
  };
}
