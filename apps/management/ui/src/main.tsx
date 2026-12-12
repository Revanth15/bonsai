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
import { LibraryPage } from "@/pages/library-page";
import { documentKeys, getSession, signOut } from "@/lib/api";
import {
  installChunkLoadRecovery,
  lazyWithRetry,
} from "@/lib/lazy-import";
import {
  parsePublicQuizId,
  parseSharedDocumentId,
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

function resolveSafeNextPath(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get("next")?.trim();
    if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
    return raw;
  } catch {
    return null;
  }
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
    if (
      nextPath &&
      (window.location.pathname === "/login" ||
        window.location.pathname === "/signup")
    ) {
      window.location.assign(nextPath);
      return;
    }
    if (
      window.location.pathname === "/login" ||
      window.location.pathname === "/signup"
    ) {
      navigate({ kind: "home" }, { replace: true });
    }
    qc.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session",
    });
    const freshSession = await getSession();
    qc.setQueryData(documentKeys.session(), freshSession);
  }, [qc, navigate]);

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

  const isAuthRoute =
    window.location.pathname === "/login" ||
    window.location.pathname === "/signup";
  const session = sessionQuery.data ?? null;

  if (
    (!sessionQuery.isPending && (!session || !session.authenticated)) ||
    (sessionQuery.isPending && isAuthRoute)
  ) {
    const initialMode =
      window.location.pathname === "/signup" ||
      window.location.pathname === "/import/exam-plan"
        ? "signup"
        : "signin";
    return (
      <Suspense fallback={null}>
        <AuthScreen
          providers={
            session?.providers ?? { emailPassword: true, google: false }
          }
          initialMode={initialMode}
          onAuthenticated={handleAuthenticated}
        />
      </Suspense>
    );
  }

  if (window.location.pathname === "/oauth/authorize") {
    if (!session) return null;
    return (
      <Suspense fallback={null}>
        <OAuthConsentScreen session={session} />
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
