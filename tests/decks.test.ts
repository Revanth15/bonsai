import { env, applyD1Migrations } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import management from "../apps/management/src/index";
import {
  computeNextSm2State,
  formatIntervalLabel,
  previewNextIntervals,
} from "../packages/core/src/decks";
import {
  DEFAULT_CACHE_ORIGIN,
  rawBlobCacheKey,
  resolveCacheOrigin,
} from "../packages/storage/src/cache";
import type {
  CreatedApiKey,
  DeckDocumentResponse,
  DueFlashcardsResponse,
  ReviewFlashcardResponse,
} from "../packages/contracts/src/index";

const bindings = env as ManagementEnv & {
  TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

const origin = "http://localhost:8787";

function getSetCookies(headers: Headers): string[] {
  const fn = (headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  if (typeof fn === "function") return fn.call(headers);
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function extractCookieHeader(response: Response): string {
  return getSetCookies(response.headers)
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

function mgmtFetch(path: string, init: RequestInit = {}) {
  return management.fetch(new Request(origin + path, init), bindings);
}

async function signUpUser(email: string, name = "Flashcard Student") {
  const res = await mgmtFetch("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      password: "deck-password-12345",
    }),
  });
  expect(res.status).toBe(200);
  return { cookie: extractCookieHeader(res) };
}

async function createApiKey(cookie: string): Promise<string> {
  const res = await mgmtFetch("/v1/api-keys", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Deck MCP Test Key",
      scopes: [
        "documents:read",
        "documents:write",
        "documents:delete",
        "folders:write",
        "attempts:read",
      ],
    }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as CreatedApiKey;
  return body.key;
}

async function callMcp(
  apiKey: string,
  method: string,
  params?: Record<string, unknown>,
) {
  const res = await mgmtFetch("/mcp", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      ...(params ? { params } : {}),
    }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as {
    result?: {
      tools?: Array<{ name: string }>;
      contents?: Array<{ uri: string; text: string }>;
      structuredContent?: Record<string, unknown>;
      isError?: boolean;
    };
    error?: { code: number; message: string };
  };
}

const SAMPLE_DECK = {
  schemaVersion: 1,
  kind: "deck",
  title: "Algorithms — Big-O Quick Recall",
  description: "Core time and space complexities for common algorithms.",
  subject: "Computer Science",
  tags: ["algorithms", "midterm"],
  cards: [
    {
      id: "c1",
      topic: "Searching",
      front: "What is the time complexity of **Binary Search** on a sorted array?",
      back: "$O(\\log n)$ time and $O(1)$ auxiliary space (iterative).",
      hint: "The search space halves each step.",
    },
    {
      id: "c2",
      topic: "Sorting",
      front: "What is the worst-case time complexity of **Merge Sort**?",
      back: "$O(n \\log n)$ time and $O(n)$ auxiliary space.",
    },
    {
      id: "c3",
      topic: "Data Structures",
      front: "Average-case lookup time in a **Hash Table**?",
      back: "$O(1)$ average, $O(n)$ worst-case under heavy collisions.",
    },
  ],
};

describe("SM-2 Spaced Repetition Scheduler", () => {
  it("computes predictable intervals for new and reviewed cards", () => {
    const now = Date.parse("2026-12-07T12:00:00.000Z");

    const previewNew = previewNextIntervals(null, now);
    expect(previewNew).toEqual({
      again: "10m",
      hard: "12h",
      good: "1d",
      easy: "4d",
    });

    const firstGood = computeNextSm2State(null, "good", now);
    expect(firstGood.intervalDays).toBe(1);
    expect(firstGood.repetitions).toBe(1);
    expect(firstGood.state).toBe("review");

    const secondGood = computeNextSm2State(firstGood, "good", now);
    expect(secondGood.intervalDays).toBe(6);
    expect(secondGood.repetitions).toBe(2);

    const thirdGood = computeNextSm2State(secondGood, "good", now);
    expect(thirdGood.intervalDays).toBe(15); // round(6 * 2.5)

    const lapsed = computeNextSm2State(thirdGood, "again", now);
    expect(lapsed.state).toBe("relearning");
    expect(lapsed.repetitions).toBe(0);
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.easeFactor).toBe(2.3);
    expect(formatIntervalLabel(lapsed.intervalDays)).toBe("10m");
  });
});

describe("Flashcard Decks HTTP API & MCP", () => {
  beforeAll(async () => {
    await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  });

  beforeEach(async () => {
    await bindings.DB.prepare("DELETE FROM flashcard_review_logs").run();
    await bindings.DB.prepare("DELETE FROM flashcard_reviews").run();
    await bindings.DB.prepare("DELETE FROM documents").run();
  });

  it("creates, fetches, patches, reviews, queries due cards, and resets a deck via HTTP", async () => {
    const { cookie } = await signUpUser("deck-http@example.com");

    // 1. Create deck
    const createRes = await mgmtFetch("/v1/decks", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ deck: SAMPLE_DECK }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as DeckDocumentResponse;
    expect(created.document.kind).toBe("deck");
    expect(created.document.questionCount).toBe(3);
    expect(created.stats).toMatchObject({
      totalCards: 3,
      dueNow: 3,
      newCount: 3,
      masteredCount: 0,
    });

    const deckId = created.document.id;

    // 2. Patch deck (add a 4th card)
    const patchRes = await mgmtFetch(`/v1/decks/${deckId}`, {
      method: "PATCH",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
        "If-Match": `"${created.document.version}"`,
      },
      body: JSON.stringify({
        operations: [
          {
            op: "add_card",
            card: {
              id: "c4",
              topic: "Graphs",
              front: "Time complexity of BFS on a graph with $V$ vertices and $E$ edges?",
              back: "$O(V + E)$",
            },
          },
        ],
        changeSummary: "Added BFS card",
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as DeckDocumentResponse;
    expect(patched.document.version).toBe(2);
    expect(patched.deck.cards).toHaveLength(4);
    expect(patched.stats.totalCards).toBe(4);

    // 3. Review c1 as "good" (scheduled 1d out, no longer due) and c2 as "again"
    const rev1Res = await mgmtFetch(`/v1/decks/${deckId}/review`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ cardId: "c1", rating: "good" }),
    });
    expect(rev1Res.status).toBe(200);
    const rev1 = (await rev1Res.json()) as ReviewFlashcardResponse;
    expect(rev1.progress.intervalDays).toBe(1);
    expect(rev1.progress.isDue).toBe(false);
    expect(rev1.stats.dueNow).toBe(3);
    expect(rev1.stats.newCount).toBe(3);

    // 4. Query due cards filtered by topic
    const dueGraphsRes = await mgmtFetch("/v1/decks/due?topic=Graphs", {
      headers: { Cookie: cookie },
    });
    expect(dueGraphsRes.status).toBe(200);
    const dueGraphs = (await dueGraphsRes.json()) as DueFlashcardsResponse;
    expect(dueGraphs.cards).toHaveLength(1);
    expect(dueGraphs.cards[0].card.id).toBe("c4");

    // 5. Reset deck progress
    const resetRes = await mgmtFetch(`/v1/decks/${deckId}/reset`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin },
    });
    expect(resetRes.status).toBe(200);
    const reset = (await resetRes.json()) as DeckDocumentResponse;
    expect(reset.stats.newCount).toBe(4);
    expect(reset.stats.dueNow).toBe(4);
  });

  it("supports create_deck, get_due_cards, review_flashcard, patch_deck, and deck-v1 resource over MCP", async () => {
    const { cookie } = await signUpUser("deck-mcp@example.com");
    await bindings.DB.prepare("UPDATE workspaces SET plan_tier = 'bloom'").run();
    const apiKey = await createApiKey(cookie);

    // 1. tools/list includes new deck tools
    const listRes = await callMcp(apiKey, "tools/list");
    const toolNames = (listRes.result?.tools ?? []).map((t) => t.name);
    expect(toolNames).toContain("create_deck");
    expect(toolNames).toContain("patch_deck");
    expect(toolNames).toContain("get_due_cards");
    expect(toolNames).toContain("review_flashcard");

    // 2. resources/read returns deck-v1 schema
    const schemaRes = await callMcp(apiKey, "resources/read", {
      uri: "hd://schemas/deck-v1",
    });
    expect(schemaRes.result?.contents?.[0]?.uri).toBe("hd://schemas/deck-v1");

    // 3. create_deck via MCP
    const createRes = await callMcp(apiKey, "tools/call", {
      name: "create_deck",
      arguments: { deck: SAMPLE_DECK },
    });
    expect(createRes.result?.isError).toBe(false);
    const created = createRes.result?.structuredContent as unknown as DeckDocumentResponse;
    expect(created.document.kind).toBe("deck");
    const deckId = created.document.id;

    // 4. get_due_cards via MCP
    const dueBefore = await callMcp(apiKey, "tools/call", {
      name: "get_due_cards",
      arguments: { subject: "Computer Science", limit: 10 },
    });
    expect(dueBefore.result?.isError).toBe(false);
    const dueData = dueBefore.result?.structuredContent as unknown as DueFlashcardsResponse;
    expect(dueData.totalDue).toBe(3);
    expect(dueData.cards).toHaveLength(3);

    // 5. review_flashcard via MCP
    const revRes = await callMcp(apiKey, "tools/call", {
      name: "review_flashcard",
      arguments: { documentId: deckId, cardId: "c1", rating: "easy" },
    });
    expect(revRes.result?.isError).toBe(false);
    const rev = revRes.result?.structuredContent as unknown as ReviewFlashcardResponse;
    expect(rev.progress.intervalDays).toBe(4);
    expect(rev.stats.dueNow).toBe(2);

    // 6. get_due_cards now returns 2 due cards
    const dueAfter = await callMcp(apiKey, "tools/call", {
      name: "get_due_cards",
      arguments: { documentId: deckId },
    });
    const dueAfterData = dueAfter.result?.structuredContent as unknown as DueFlashcardsResponse;
    expect(dueAfterData.totalDue).toBe(2);
    expect(dueAfterData.cards.map((c) => c.card.id)).not.toContain("c1");

    // 7. review_flashcard with multiple missReasons & userNote flags struggling card & surfaces in get_missed_questions
    const missRes = await callMcp(apiKey, "tools/call", {
      name: "review_flashcard",
      arguments: {
        documentId: deckId,
        cardId: "c2",
        rating: "again",
        missReasons: ["mixed_up", "wrong_steps"],
        userNote: "Thought merge sort was O(1) space",
      },
    });
    expect(missRes.result?.isError).toBe(false);
    const miss = missRes.result?.structuredContent as unknown as ReviewFlashcardResponse;
    expect(miss.progress.isStruggling).toBe(true);
    expect(miss.progress.lastMissReason).toBe("mixed_up");
    expect(miss.progress.lastMissReasons).toEqual(["mixed_up", "wrong_steps"]);
    expect(miss.progress.lastUserNote).toBe("Thought merge sort was O(1) space");
    expect(miss.stats.strugglingCount).toBe(1);

    // Verify struggling card appears in HTTP /v1/analytics/mistakes
    const httpMistakesRes = await mgmtFetch(
      "/v1/analytics/mistakes?subject=Computer%20Science",
      { headers: { Cookie: cookie } },
    );
    expect(httpMistakesRes.status).toBe(200);
    const httpMistakes = (await httpMistakesRes.json()) as {
      strugglingFlashcards?: Array<{
        cardId: string;
        lastMissReason: string | null;
        lastMissReasons: string[];
        lastUserNote: string | null;
      }>;
    };
    expect(httpMistakes.strugglingFlashcards).toHaveLength(1);
    expect(httpMistakes.strugglingFlashcards?.[0]).toMatchObject({
      cardId: "c2",
      lastMissReason: "mixed_up",
      lastMissReasons: ["mixed_up", "wrong_steps"],
      lastUserNote: "Thought merge sort was O(1) space",
    });

    const mistakesRes = await callMcp(apiKey, "tools/call", {
      name: "get_missed_questions",
      arguments: { subject: "Computer Science" },
    });
    expect(mistakesRes.result?.isError, JSON.stringify(mistakesRes)).toBe(false);
    const mistakesData = mistakesRes.result?.structuredContent as {
      strugglingFlashcards?: Array<{
        cardId: string;
        lastMissReason: string | null;
        lastMissReasons: string[];
        lastUserNote: string | null;
      }>;
    };
    expect(mistakesData.strugglingFlashcards).toHaveLength(1);
    expect(mistakesData.strugglingFlashcards?.[0]).toMatchObject({
      cardId: "c2",
      lastMissReason: "mixed_up",
      lastMissReasons: ["mixed_up", "wrong_steps"],
      lastUserNote: "Thought merge sort was O(1) space",
    });

    // 8. Recalling c2 as "good" clears the misconception flag
    const resolvedRes = await callMcp(apiKey, "tools/call", {
      name: "review_flashcard",
      arguments: { documentId: deckId, cardId: "c2", rating: "good" },
    });
    expect(resolvedRes.result?.isError).toBe(false);
    const resolved = resolvedRes.result?.structuredContent as unknown as ReviewFlashcardResponse;
    expect(resolved.progress.lastMissReason).toBeNull();
    expect(resolved.progress.lastUserNote).toBeNull();
    expect(resolved.progress.isStruggling).toBe(false);
  });

  it("supports SQL-only summaryOnly=1 on /v1/decks/due and uses real zone cache origins", async () => {
    expect(resolveCacheOrigin("https://app.mybonsai.space")).toBe(
      "https://app.mybonsai.space",
    );
    expect(resolveCacheOrigin("https://content.mybonsai.space/d/{id}")).toBe(
      "https://content.mybonsai.space",
    );
    expect(resolveCacheOrigin("http://localhost:8787")).toBe(
      DEFAULT_CACHE_ORIGIN,
    );
    expect(rawBlobCacheKey("ws/doc/v1.json")).not.toContain(".internal");

    const { cookie } = await signUpUser("deck-summary@example.com");
    const createRes = await mgmtFetch("/v1/decks", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ deck: SAMPLE_DECK }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as DeckDocumentResponse;

    const revRes = await mgmtFetch(`/v1/decks/${created.document.id}/review`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ cardId: "c1", rating: "good" }),
    });
    expect(revRes.status).toBe(200);

    const summaryRes = await mgmtFetch("/v1/decks/due?includeNew=true&summaryOnly=1", {
      headers: { Cookie: cookie },
    });
    expect(summaryRes.status).toBe(200);
    const summary = (await summaryRes.json()) as DueFlashcardsResponse;
    expect(summary.totalDue).toBe(2);
    expect(summary.totalNew).toBe(2);
    expect(summary.returned).toBe(0);
    expect(summary.cards).toEqual([]);
    expect(summary.decks).toHaveLength(1);
    expect(summary.decks[0]).toMatchObject({
      documentId: created.document.id,
      totalCards: 3,
      dueNow: 2,
      newCount: 2,
    });

    // Removing the reviewed card c1 and adding a new card c5 must prune the orphaned
    // flashcard_reviews row so SQL-only summaryOnly=1 stays 100% exact (3/3 new & due).
    const editRes = await mgmtFetch(`/v1/decks/${created.document.id}`, {
      method: "PATCH",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
        "If-Match": `"${created.document.version}"`,
      },
      body: JSON.stringify({
        operations: [
          { op: "remove_card", cardId: "c1" },
          {
            op: "add_card",
            card: { id: "c5", front: "New card", back: "New answer" },
          },
        ],
      }),
    });
    expect(editRes.status).toBe(200);

    const summaryAfterEditRes = await mgmtFetch(
      "/v1/decks/due?includeNew=true&summaryOnly=1",
      { headers: { Cookie: cookie } },
    );
    expect(summaryAfterEditRes.status).toBe(200);
    const summaryAfterEdit =
      (await summaryAfterEditRes.json()) as DueFlashcardsResponse;
    expect(summaryAfterEdit.totalDue).toBe(3);
    expect(summaryAfterEdit.totalNew).toBe(3);
  });
});
