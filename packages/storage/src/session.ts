import { D1_BOOKMARK_HEADER } from "../../contracts/src/index";

export type D1Queryable = Pick<D1Database, "prepare" | "batch">;

export type DbSessionMode =
  "bookmark" | "first-primary" | "first-unconstrained" | "direct";

export interface DbSessionHandle {
  db: D1Queryable;
  mode: DbSessionMode;
  getBookmark(): string | null;
}

const BOOKMARK_PATTERN = /^[\x21-\x7e]{1,256}$/;

export function sanitizeBookmark(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!BOOKMARK_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function extractRequestBookmark(request: Request): string | null {
  return sanitizeBookmark(request.headers.get(D1_BOOKMARK_HEADER));
}

export function openDbSession(
  db: D1Database,
  options: { bookmark?: string | null; preferPrimary?: boolean } = {},
): DbSessionHandle {
  const bookmark = sanitizeBookmark(options.bookmark);
  const preferPrimary = Boolean(options.preferPrimary);

  if (typeof db.withSession === "function") {
    if (bookmark) {
      try {
        const session = db.withSession(bookmark);
        return {
          db: session,
          mode: "bookmark",
          getBookmark: () => session.getBookmark(),
        };
      } catch {
        // Fall through to constraint-based session if client sent a stale/invalid bookmark.
      }
    }
    const constraint = preferPrimary ? "first-primary" : "first-unconstrained";
    const session = db.withSession(constraint);
    return {
      db: session,
      mode: constraint,
      getBookmark: () => session.getBookmark(),
    };
  }

  return {
    db,
    mode: "direct",
    getBookmark: () => null,
  };
}

export function applyResponseBookmark(
  headers: Headers,
  session: DbSessionHandle,
): void {
  const bookmark = sanitizeBookmark(session.getBookmark());
  if (bookmark) {
    headers.set(D1_BOOKMARK_HEADER, bookmark);
  }
}
