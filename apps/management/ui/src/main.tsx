import { StrictMode, Suspense, useCallback, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import "sonner/dist/styles.css";
import { AppErrorBoundary } from "@/components/app-error-boundary";
import type { OnboardingCompleteResult } from "@/components/onboarding-dialog";
import { LibraryPage } from "@/pages/library-page";
import { documentKeys, getSession, signOut } from "@/lib/api";
import {
  installChunkLoadRecovery,
  lazyWithRetry,
} from "@/lib/lazy-import";
import {
  parsePublicQuizId,
  parseSharedDocumentId,
  parseSharedExamPackId,
  useAppRoute,
} from "@/lib/router";
import "./index.css";

installChunkLoadRecovery();

if (
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  (window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1")
) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch(() => {
        // Ignore service worker registration errors in restricted browsers.
      });
  });
}

const AuthScreen = lazyWithRetry(() =>
  import("@/components/auth-screen").then((m) => ({ default: m.AuthScreen })),
);
const OAuthConsentScreen = lazyWithRetry(() =>
  import("@/components/oauth-consent-screen").then((m) => ({
    default: m.OAuthConsentScreen,
  })),
);
const PublicQuizPage = lazyWithRetry(() =>
  import("@/pages/public-quiz-page").then((m) => ({
    default: m.PublicQuizPage,
  })),
);
const SharedDocumentPage = lazyWithRetry(() =>
  import("@/pages/shared-document-page").then((m) => ({
    default: m.SharedDocumentPage,
  })),
);
const SharedExamPackPage = lazyWithRetry(() =>
  import("@/pages/shared-exam-pack-page").then((m) => ({
    default: m.SharedExamPackPage,
  })),
);

function resolveSafeNextPath(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get("next")?.trim();
    if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
    return raw;
  } catch {
    return null;
  }
}

function normalizeAuthPath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "").toLowerCase() : pathname;
}

function isSignUpPathname(pathname: string): boolean {
  const p = normalizeAuthPath(pathname);
  return p === "/signup" || p === "/sign-up" || p === "/register";
}

function isLoginPathname(pathname: string): boolean {
  const p = normalizeAuthPath(pathname);
  return p === "/login" || p === "/signin" || p === "/sign-in";
}

function isAuthPathname(pathname: string): boolean {
  return isSignUpPathname(pathname) || isLoginPathname(pathname);
}

function isOnboardingBypassRoute(pathname: string, search: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (
    normalized === "/oauth/authorize" ||
    normalized === "/import/exam-plan" ||
    normalized === "/import/deck" ||
    normalized === "/import/flashcards" ||
    normalized.startsWith("/documents/") ||
    normalized.startsWith("/spaces/")
  ) {
    return true;
  }
  const params = new URLSearchParams(search);
  if (params.get("action") === "snap") return true;
  return false;
}

const AUTH_HINT_KEY = "bonsai:auth-hint";

function readAuthHint(): boolean {
  try {
    return window.localStorage.getItem(AUTH_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function writeAuthHint(authenticated: boolean): void {
  try {
    if (authenticated) {
      window.localStorage.setItem(AUTH_HINT_KEY, "1");
    } else {
      window.localStorage.removeItem(AUTH_HINT_KEY);
    }
  } catch {
    // Ignore storage errors (private browsing / restricted storage).
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function App() {
  const qc = useQueryClient();
  const { route, navigate } = useAppRoute();

  const sessionQuery = useQuery({
    queryKey: documentKeys.session(),
    queryFn: ({ signal }) => getSession(signal),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (sessionQuery.data) {
      writeAuthHint(Boolean(sessionQuery.data.authenticated));
    }
  }, [sessionQuery.data]);

  const handleAuthenticated = useCallback(async () => {
    writeAuthHint(true);
    const nextPath = resolveSafeNextPath();
    if (nextPath && isAuthPathname(window.location.pathname)) {
      window.location.assign(nextPath);
      return;
    }
    if (isAuthPathname(window.location.pathname)) {
      navigate({ kind: "home" }, { replace: true });
    }
    qc.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session",
    });
    const freshSession = await getSession();
    qc.setQueryData(documentKeys.session(), freshSession);
  }, [qc, navigate]);

  const handleOnboardingComplete = useCallback(
    async (result: OnboardingCompleteResult) => {
      const freshSession = await getSession();
      qc.setQueryData(documentKeys.session(), freshSession);
      void qc.invalidateQueries({ queryKey: documentKeys.folders() });
      void qc.invalidateQueries({ queryKey: documentKeys.lists() });
      void qc.invalidateQueries({ queryKey: documentKeys.dueDecks() });
      if (result.initialDocumentId) {
        navigate(
          { kind: "document", documentId: result.initialDocumentId },
          { replace: true },
        );
      } else if (result.createdSpaceId) {
        navigate(
          { kind: "drive", spaceId: result.createdSpaceId },
          { replace: true },
        );
      } else {
        navigate({ kind: "home" }, { replace: true });
      }
    },
    [qc, navigate],
  );

  const handleSignOut = useCallback(async () => {
    writeAuthHint(false);
    try {
      window.localStorage.removeItem("bonsai:last-workspace-id");
      window.localStorage.removeItem("bonsai:last-active-space");
    } catch {
      // Ignore storage errors.
    }
    await signOut();
    qc.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session",
    });
    const freshSession = await getSession();
    qc.setQueryData(documentKeys.session(), freshSession);
  }, [qc]);

  const handleAccountDeleted = useCallback(async () => {
    writeAuthHint(false);
    try {
      window.localStorage.removeItem("bonsai:last-workspace-id");
      window.localStorage.removeItem("bonsai:last-active-space");
    } catch {
      // Ignore storage errors.
    }
    navigate({ kind: "home" }, { replace: true });
    qc.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session",
    });
    const freshSession = await getSession();
    qc.setQueryData(documentKeys.session(), freshSession);
  }, [qc, navigate]);

  const publicQuizId = parsePublicQuizId(window.location.pathname);
  if (publicQuizId) {
    return (
      <Suspense fallback={null}>
        <PublicQuizPage
          documentId={publicQuizId}
          authenticated={Boolean(sessionQuery.data?.authenticated)}
        />
      </Suspense>
    );
  }

  const sharedDocumentId = parseSharedDocumentId(window.location.pathname);
  if (sharedDocumentId) {
    return (
      <Suspense fallback={null}>
        <SharedDocumentPage
          documentId={sharedDocumentId}
          authenticated={Boolean(sessionQuery.data?.authenticated)}
        />
      </Suspense>
    );
  }

  const sharedExamPackId = parseSharedExamPackId(window.location.pathname);
  if (sharedExamPackId) {
    return (
      <Suspense fallback={null}>
        <SharedExamPackPage
          examId={sharedExamPackId}
          authenticated={Boolean(sessionQuery.data?.authenticated)}
        />
      </Suspense>
    );
  }

  const isAuthRoute = isAuthPathname(window.location.pathname);
  const session = sessionQuery.data ?? null;

  if (window.location.pathname === "/oauth/authorize") {
    if (!sessionQuery.isPending && (!session || !session.authenticated)) {
      return (
        <Suspense fallback={null}>
          <AuthScreen
            providers={
              session?.providers ?? { emailPassword: true, google: false }
            }
            initialMode="signin"
            onAuthenticated={handleAuthenticated}
          />
        </Suspense>
      );
    }
    if (!session) return null;
    return (
      <Suspense fallback={null}>
        <OAuthConsentScreen session={session} />
      </Suspense>
    );
  }

  const needsOnboarding =
    Boolean(session?.authenticated) &&
    session?.settings?.onboardingCompletedAt === null &&
    !isOnboardingBypassRoute(window.location.pathname, window.location.search);

  if (
    (!sessionQuery.isPending && (!session || !session.authenticated)) ||
    (sessionQuery.isPending && isAuthRoute) ||
    needsOnboarding
  ) {
    const normalizedPath = normalizeAuthPath(window.location.pathname);
    const initialMode =
      isSignUpPathname(window.location.pathname) ||
      normalizedPath === "/import/exam-plan" ||
      normalizedPath === "/import/deck" ||
      normalizedPath === "/import/flashcards"
        ? "signup"
        : "signin";
    return (
      <Suspense fallback={null}>
        <AuthScreen
          providers={
            session?.providers ?? { emailPassword: true, google: false }
          }
          initialMode={initialMode}
          authenticatedSession={needsOnboarding ? session : null}
          onAuthenticated={handleAuthenticated}
          onOnboardingComplete={handleOnboardingComplete}
        />
      </Suspense>
    );
  }

  const canFetch = Boolean(session?.authenticated) || readAuthHint();

  return (
    <LibraryPage
      session={session}
      canFetch={canFetch}
      route={route}
      onNavigate={navigate}
      onSignOut={handleSignOut}
      onAccountDeleted={handleAccountDeleted}
    />
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </AppErrorBoundary>
  </StrictMode>,
);
