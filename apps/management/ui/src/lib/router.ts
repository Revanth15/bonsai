import { useCallback, useEffect, useState } from "react";
import type { DocumentKind } from "../../../../../packages/contracts/src/index";
import {
  DEFAULT_SETTINGS_SECTION,
  isSettingsSectionId,
  type SettingsSectionId,
} from "@/lib/sidebar-config";
import {
  parseExamPlanSearchParams,
  serializeExamPlanSearchParams,
  type ExamPlanImportParams,
} from "@/lib/exam-plan-import";

export type StudyDaysWindow = 7 | 30 | 90;

export type AppRoute =
  | { kind: "home" }
  | { kind: "importExamPlan"; plan: ExamPlanImportParams }
  | {
      kind: "importDeck";
      token?: string;
      tab?: "anki" | "quizlet" | "csv";
    }
  | { kind: "drive"; spaceId: string; folderId?: string }
  | {
      kind: "tags";
      tags?: string[];
      query?: string;
      kindFilter?: DocumentKind;
      spaceId?: string;
    }
  | { kind: "review"; subject?: string }
  | {
      kind: "study";
      days: StudyDaysWindow;
      subject?: string;
      tags?: string[];
      topic?: string;
    }
  | { kind: "settings"; section: SettingsSectionId }
  | {
      kind: "document";
      documentId: string;
      attemptId?: string;
      stateId?: string;
      splitDocumentId?: string;
      splitSide?: "left" | "right";
    };

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parsePublicQuizId(pathname: string): string | null {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const match = /^\/q\/([^/]+)$/.exec(normalized);
  return match ? safeDecode(match[1]) : null;
}

export function parseSharedDocumentId(pathname: string): string | null {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const match = /^\/s\/([^/]+)$/.exec(normalized);
  return match ? safeDecode(match[1]) : null;
}

export function parseSharedExamPackId(pathname: string): string | null {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const match = /^\/e\/([^/]+)$/.exec(normalized);
  return match ? safeDecode(match[1]) : null;
}

function parseStudyDays(raw: string | null): StudyDaysWindow {
  if (raw === "7") return 7;
  if (raw === "90") return 90;
  return 30;
}

export function parseAppRoute(pathname: string, search: string): AppRoute {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  if (normalized === "/import/exam-plan") {
    return {
      kind: "importExamPlan",
      plan: parseExamPlanSearchParams(search),
    };
  }

  if (normalized === "/import/deck" || normalized === "/import/flashcards") {
    const params = new URLSearchParams(search);
    const rawToken = params.get("token")?.trim() || undefined;
    const rawTab = params.get("tab")?.trim().toLowerCase();
    const tab: "anki" | "quizlet" | "csv" | undefined =
      rawTab === "anki" || rawTab === "quizlet" || rawTab === "csv"
        ? rawTab
        : undefined;
    return {
      kind: "importDeck",
      ...(rawToken ? { token: rawToken } : {}),
      ...(tab ? { tab } : {}),
    };
  }

  const spaceFolderMatch = /^\/spaces\/([^/]+)\/folders\/([^/]+)$/.exec(
    normalized,
  );
  if (spaceFolderMatch) {
    return {
      kind: "drive",
      spaceId: safeDecode(spaceFolderMatch[1]),
      folderId: safeDecode(spaceFolderMatch[2]),
    };
  }

  const spaceMatch = /^\/spaces\/([^/]+)$/.exec(normalized);
  if (spaceMatch) {
    return {
      kind: "drive",
      spaceId: safeDecode(spaceMatch[1]),
    };
  }

  if (normalized === "/tags") {
    const params = new URLSearchParams(search);
    const seen = new Set<string>();
    const rawTags: string[] = [];
    for (const part of params
      .getAll("tag")
      .flatMap((value) => value.split(","))) {
      const cleaned = part.trim().replace(/^#+/, "").trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        rawTags.push(cleaned);
      }
    }
    const rawQuery = params.get("q")?.trim();
    const rawKind = params.get("kind")?.trim();
    const kindFilter: DocumentKind | undefined =
      rawKind === "html" ||
      rawKind === "quiz" ||
      rawKind === "file" ||
      rawKind === "deck"
        ? rawKind
        : undefined;
    const rawSpaceId = params.get("space")?.trim();
    return {
      kind: "tags",
      ...(rawTags.length > 0 ? { tags: rawTags } : {}),
      ...(rawQuery ? { query: rawQuery } : {}),
      ...(kindFilter ? { kindFilter } : {}),
      ...(rawSpaceId ? { spaceId: rawSpaceId } : {}),
    };
  }

  if (normalized === "/review") {
    const params = new URLSearchParams(search);
    const rawSubject = params.get("subject")?.trim();
    return {
      kind: "review",
      ...(rawSubject ? { subject: rawSubject } : {}),
    };
  }

  if (normalized === "/study") {
    const params = new URLSearchParams(search);
    const days = parseStudyDays(params.get("days"));
    const rawSubject = params.get("subject")?.trim();
    const rawTags = Array.from(
      new Set(
        params
          .getAll("tag")
          .flatMap((value) => value.split(","))
          .map((value) => value.trim().replace(/^#+/, ""))
          .filter(Boolean),
      ),
    );
    const rawTopic = params.get("topic")?.trim();
    return {
      kind: "study",
      days,
      ...(rawSubject ? { subject: rawSubject } : {}),
      ...(rawTags.length > 0 ? { tags: rawTags } : {}),
      ...(rawTopic ? { topic: rawTopic } : {}),
    };
  }

  if (normalized === "/settings") {
    return { kind: "settings", section: DEFAULT_SETTINGS_SECTION };
  }

  const settingsMatch = /^\/settings\/([^/]+)$/.exec(normalized);
  if (settingsMatch) {
    const rawSection = safeDecode(settingsMatch[1]);
    return {
      kind: "settings",
      section: isSettingsSectionId(rawSection)
        ? rawSection
        : DEFAULT_SETTINGS_SECTION,
    };
  }

  const attemptMatch = /^\/documents\/([^/]+)\/attempts\/([^/]+)$/.exec(
    normalized,
  );
  if (attemptMatch) {
    const params = new URLSearchParams(search);
    const rawSplit = params.get("split")?.trim();
    const rawSide = params.get("splitSide");
    return {
      kind: "document",
      documentId: safeDecode(attemptMatch[1]),
      attemptId: safeDecode(attemptMatch[2]),
      ...(rawSplit ? { splitDocumentId: rawSplit } : {}),
      ...(rawSplit && (rawSide === "left" || rawSide === "right")
        ? { splitSide: rawSide }
        : {}),
    };
  }

  const docMatch = /^\/documents\/([^/]+)$/.exec(normalized);
  if (docMatch) {
    const params = new URLSearchParams(search);
    const rawState = params.get("state")?.trim();
    const rawSplit = params.get("split")?.trim();
    const rawSide = params.get("splitSide");
    return {
      kind: "document",
      documentId: safeDecode(docMatch[1]),
      ...(rawState ? { stateId: rawState } : {}),
      ...(rawSplit ? { splitDocumentId: rawSplit } : {}),
      ...(rawSplit && (rawSide === "left" || rawSide === "right")
        ? { splitSide: rawSide }
        : {}),
    };
  }

  return { kind: "home" };
}

export function buildAppUrl(route: AppRoute): string {
  switch (route.kind) {
    case "home":
      return "/";
    case "importExamPlan": {
      const qs = serializeExamPlanSearchParams(route.plan);
      return qs ? `/import/exam-plan?${qs}` : "/import/exam-plan";
    }
    case "importDeck": {
      const params = new URLSearchParams();
      if (route.token) params.set("token", route.token);
      if (route.tab) params.set("tab", route.tab);
      const qs = params.toString();
      return qs ? `/import/deck?${qs}` : "/import/deck";
    }
    case "drive":
      return route.folderId && route.folderId !== route.spaceId
        ? `/spaces/${encodeURIComponent(route.spaceId)}/folders/${encodeURIComponent(route.folderId)}`
        : `/spaces/${encodeURIComponent(route.spaceId)}`;
    case "tags": {
      const params = new URLSearchParams();
      if (route.tags && route.tags.length > 0) {
        params.set("tag", route.tags.join(","));
      }
      if (route.query?.trim()) {
        params.set("q", route.query.trim());
      }
      if (route.kindFilter) {
        params.set("kind", route.kindFilter);
      }
      if (route.spaceId) {
        params.set("space", route.spaceId);
      }
      const qs = params.toString();
      return qs ? `/tags?${qs}` : "/tags";
    }
    case "review":
      return route.subject
        ? `/review?subject=${encodeURIComponent(route.subject)}`
        : "/review";
    case "study": {
      const params = new URLSearchParams();
      if (route.days !== 30) {
        params.set("days", String(route.days));
      }
      if (route.subject) {
        params.set("subject", route.subject);
      }
      if (route.tags && route.tags.length > 0) {
        params.set("tag", route.tags.join(","));
      }
      if (route.topic) {
        params.set("topic", route.topic);
      }
      const qs = params.toString();
      return qs ? `/study?${qs}` : "/study";
    }
    case "settings":
      return `/settings/${encodeURIComponent(route.section)}`;
    case "document": {
      const base = `/documents/${encodeURIComponent(route.documentId)}`;
      const params = new URLSearchParams();
      if (!route.attemptId && route.stateId) {
        params.set("state", route.stateId);
      }
      if (route.splitDocumentId && route.splitDocumentId !== route.documentId) {
        params.set("split", route.splitDocumentId);
        if (route.splitSide === "left") {
          params.set("splitSide", "left");
        }
      }
      const qs = params.toString();
      if (route.attemptId) {
        const path = `${base}/attempts/${encodeURIComponent(route.attemptId)}`;
        return qs ? `${path}?${qs}` : path;
      }
      return qs ? `${base}?${qs}` : base;
    }
  }
}

export function routesEqual(a: AppRoute, b: AppRoute): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "home") return true;
  if (a.kind === "importExamPlan" && b.kind === "importExamPlan") {
    return (
      serializeExamPlanSearchParams(a.plan) ===
      serializeExamPlanSearchParams(b.plan)
    );
  }
  if (a.kind === "importDeck" && b.kind === "importDeck") {
    return (
      (a.token ?? undefined) === (b.token ?? undefined) &&
      (a.tab ?? undefined) === (b.tab ?? undefined)
    );
  }
  if (a.kind === "drive" && b.kind === "drive") {
    return (
      a.spaceId === b.spaceId &&
      (a.folderId ?? undefined) === (b.folderId ?? undefined)
    );
  }
  if (a.kind === "tags" && b.kind === "tags") {
    const aTags = a.tags ?? [];
    const bTags = b.tags ?? [];
    const tagsEqual =
      aTags.length === bTags.length &&
      aTags.every((tag, idx) => tag === bTags[idx]);
    return (
      tagsEqual &&
      (a.query ?? undefined) === (b.query ?? undefined) &&
      (a.kindFilter ?? undefined) === (b.kindFilter ?? undefined) &&
      (a.spaceId ?? undefined) === (b.spaceId ?? undefined)
    );
  }
  if (a.kind === "review" && b.kind === "review") {
    return (a.subject ?? undefined) === (b.subject ?? undefined);
  }
  if (a.kind === "study" && b.kind === "study") {
    const aTags = a.tags ?? [];
    const bTags = b.tags ?? [];
    const tagsEqual =
      aTags.length === bTags.length &&
      aTags.every((tag, idx) => tag === bTags[idx]);
    return (
      a.days === b.days &&
      (a.subject ?? undefined) === (b.subject ?? undefined) &&
      tagsEqual &&
      (a.topic ?? undefined) === (b.topic ?? undefined)
    );
  }
  if (a.kind === "settings" && b.kind === "settings") {
    return a.section === b.section;
  }
  if (a.kind === "document" && b.kind === "document") {
    return (
      a.documentId === b.documentId &&
      (a.attemptId ?? undefined) === (b.attemptId ?? undefined) &&
      (a.stateId ?? undefined) === (b.stateId ?? undefined) &&
      (a.splitDocumentId ?? undefined) === (b.splitDocumentId ?? undefined) &&
      (a.splitSide ?? "right") === (b.splitSide ?? "right")
    );
  }
  return false;
}

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseAppRoute(window.location.pathname, window.location.search),
  );

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseAppRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback(
    (nextRoute: AppRoute, options?: { replace?: boolean }) => {
      const nextUrl = buildAppUrl(nextRoute);
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (nextUrl !== currentUrl) {
        if (options?.replace) {
          window.history.replaceState(null, "", nextUrl);
        } else {
          window.history.pushState(null, "", nextUrl);
        }
      }
      setRoute((prev) => (routesEqual(prev, nextRoute) ? prev : nextRoute));
    },
    [],
  );

  return { route, navigate };
}
