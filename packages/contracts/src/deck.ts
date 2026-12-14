import { z } from "zod";

const CardIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, "Card ID must match /^[A-Za-z0-9_-]+$/");

const DeckCodeBlockSchema = z.object({
  language: z.string().trim().max(40).optional(),
  filename: z.string().trim().max(120).optional(),
  content: z.string().min(1).max(20_000),
});

export const FlashcardItemSchema = z.object({
  id: CardIdSchema,
  front: z.string().trim().min(1).max(4_000),
  back: z.string().trim().min(1).max(8_000),
  hint: z.string().trim().max(1_000).optional(),
  topic: z.string().trim().max(80).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  code: DeckCodeBlockSchema.optional(),
});

export const DeckDocumentV1Schema = z
  .object({
    schemaVersion: z.literal(1).default(1),
    kind: z.literal("deck").default("deck"),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2_000).optional(),
    subject: z.string().trim().max(80).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    cards: z.array(FlashcardItemSchema).min(1).max(500),
  })
  .superRefine((deck, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < deck.cards.length; i += 1) {
      const id = deck.cards[i].id;
      if (seen.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cards", i, "id"],
          message: `Duplicate card id '${id}'.`,
        });
      }
      seen.add(id);
    }
  });

export const DeckPatchOperationSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("update_metadata"),
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2_000).nullable().optional(),
    subject: z.string().trim().max(80).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  }),
  z.object({
    op: z.literal("add_card"),
    card: FlashcardItemSchema,
    index: z.number().int().min(0).optional(),
  }),
  z.object({
    op: z.literal("update_card"),
    cardId: CardIdSchema,
    card: FlashcardItemSchema,
  }),
  z.object({
    op: z.literal("remove_card"),
    cardId: CardIdSchema,
  }),
  z.object({
    op: z.literal("reorder_cards"),
    cardIds: z.array(CardIdSchema).min(1),
  }),
]);

export const DeckPatchRequestSchema = z.object({
  operations: z.array(DeckPatchOperationSchema).min(1).max(50),
  changeSummary: z.string().trim().max(200).optional(),
});

export const StagedDeckImportPayloadSchema = z.object({
  source: z.enum(["anki-viewer", "quizlet", "csv"]).default("anki-viewer"),
  sourceFileName: z.string().trim().max(200).optional(),
  decks: z.array(DeckDocumentV1Schema).min(1).max(10),
  warnings: z.array(z.string().trim().max(300)).max(20).optional(),
});

export type DeckCodeBlock = z.infer<typeof DeckCodeBlockSchema>;
export type FlashcardItem = z.infer<typeof FlashcardItemSchema>;
export type DeckDocumentV1 = z.infer<typeof DeckDocumentV1Schema>;
export type DeckPatchOperation = z.infer<typeof DeckPatchOperationSchema>;
export type StagedDeckImportPayload = z.infer<
  typeof StagedDeckImportPayloadSchema
>;

export interface StagedDeckImportCreateResponse {
  token: string;
  expiresAt: string;
  deckCount: number;
  totalCards: number;
}

export interface StagedDeckImportRecord extends StagedDeckImportPayload {
  token: string;
  createdAt: string;
  expiresAt: string;
}

export type FlashcardRating = "again" | "hard" | "good" | "easy";
export type FlashcardReviewState = "new" | "learning" | "review" | "relearning";
export type FlashcardMissReason =
  | "forgot"
  | "mixed_up"
  | "wrong_steps"
  | "misunderstood";

export interface FlashcardProgressRecord {
  cardId: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  state: FlashcardReviewState;
  lastRating: FlashcardRating | null;
  lastMissReason: FlashcardMissReason | null;
  lastMissReasons: FlashcardMissReason[];
  lastUserNote: string | null;
  isStruggling: boolean;
  lastReviewedAt: string | null;
  dueAt: string;
  isDue: boolean;
}

export interface FlashcardIntervalPreview {
  again: string;
  hard: string;
  good: string;
  easy: string;
}

export interface DeckStatsSummary {
  totalCards: number;
  dueNow: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  masteredCount: number;
  strugglingCount: number;
}

export interface StrugglingFlashcardItem {
  documentId: string;
  deckTitle: string;
  subject: string | null;
  cardId: string;
  topic: string | null;
  front: string;
  back: string;
  hint: string | null;
  lapses: number;
  lastRating: FlashcardRating | null;
  lastMissReason: FlashcardMissReason | null;
  lastMissReasons: FlashcardMissReason[];
  lastUserNote: string | null;
  lastReviewedAt: string | null;
}

export const DECK_V1_SCHEMA_DOC = {
  schemaVersion: 1,
  kind: "deck",
  description:
    "Bonsai deck-v1 JSON format for spaced-repetition flashcards. Supports Markdown + KaTeX ($inline$ and $$block$$) on front, back, and hint, plus optional code blocks and topic tags.",
  topLevel: {
    schemaVersion: 1,
    kind: "deck",
    title: "Organic Chemistry — Functional Groups",
    description: "Core functional groups, pKa ranges, and characteristic reactions.",
    subject: "Chemistry",
    tags: ["organic-chem", "midterm"],
    cards: [
      {
        id: "c1",
        topic: "Functional Groups",
        front: "What is the general formula and typical $pK_a$ of a **carboxylic acid**?",
        back: "$R\\text{-COOH}$, with typical $pK_a \\approx 4\\text{–}5$ due to resonance stabilization of the carboxylate conjugate base.",
        hint: "Think about resonance in the conjugate base.",
      },
    ],
  },
  ratings: ["again", "hard", "good", "easy"],
  patchOperations: [
    "update_metadata",
    "add_card",
    "update_card",
    "remove_card",
    "reorder_cards",
  ],
} as const;
