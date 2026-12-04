import { StrictMode, Suspense, lazy, useCallback } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import "sonner/dist/styles.css";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { documentKeys, getSession, signOut } from "@/lib/api";
import { parsePublicQuizId, useAppRoute } from "@/lib/router";
import "./index.css";

const loadLibraryPage = () =>
  import("@/pages/library-page").then((m) => ({ default: m.LibraryPage }));
const LibraryPage = lazy(loadLibraryPage);
const AuthScreen = lazy(() =>
  import("@/components/auth-screen").then((m) => ({ default: m.AuthScreen })),
);
const OAuthConsentScreen = lazy(() =>
  import("@/components/oauth-consent-screen").then((m) => ({
    default: m.OAuthConsentScreen,
  })),
);
const PublicQuizPage = lazy(() =>
  import("@/pages/public-quiz-page").then((m) => ({
    default: m.PublicQuizPage,
  })),
);

// Start fetching the main workspace chunk in parallel with /v1/session on app routes.
if (
  typeof window !== "undefined" &&
  !parsePublicQuizId(window.location.pathname) &&
  window.location.pathname !== "/login" &&
  window.location.pathname !== "/signup" &&
  window.location.pathname !== "/oauth/authorize"
) {
  void loadLibraryPage();
}

function BootSplash() {
  return (
    <div className="flex h-dvh w-full items-center justify-center bg-background text-muted-foreground">
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
        <BonsaiMark className="h-4 w-4" />
      </span>
    </div>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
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

  const handleAuthenticated = useCallback(async () => {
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
    await signOut();
    qc.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session",
    });
    const freshSession = await getSession();
    qc.setQueryData(documentKeys.session(), freshSession);
  }, [qc]);

  const publicQuizId = parsePublicQuizId(window.location.pathname);
  if (publicQuizId) {
    return (
      <Suspense fallback={<BootSplash />}>
        <PublicQuizPage
          documentId={publicQuizId}
          authenticated={Boolean(sessionQuery.data?.authenticated)}
        />
      </Suspense>
    );
  }

  if (sessionQuery.isPending) {
    return <BootSplash />;
  }

  const session = sessionQuery.data;
  if (!session || !session.authenticated) {
    const initialMode =
      window.location.pathname === "/signup" ? "signup" : "signin";
    return (
      <Suspense fallback={<BootSplash />}>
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
    return (
      <Suspense fallback={<BootSplash />}>
        <OAuthConsentScreen session={session} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<BootSplash />}>
      <LibraryPage
        session={session}
        route={route}
        onNavigate={navigate}
        onSignOut={handleSignOut}
      />
    </Suspense>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
