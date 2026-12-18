export type FirstValueKind = "quiz_attempt" | "flashcard_review";

export const FIRST_VALUE_EVENT = "bonsai:first-value-achieved";

function storageKey(userId: string): string {
  return `bonsai:first-value:${userId}`;
}

export function readFirstValueAchieved(userId?: string | null): boolean {
  if (!userId || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(storageKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function writeFirstValueAchieved(userId?: string | null): void {
  if (!userId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(userId), "1");
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function notifyFirstValueAchieved(kind: FirstValueKind): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ kind: FirstValueKind }>(FIRST_VALUE_EVENT, {
      detail: { kind },
    }),
  );
}
