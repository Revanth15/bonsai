import { StrictMode, useCallback } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import "sonner/dist/styles.css";
import { AuthScreen } from "@/components/auth-screen";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { OAuthConsentScreen } from "@/components/oauth-consent-screen";
import { LibraryPage } from "@/pages/library-page";
import { PublicQuizPage } from "@/pages/public-quiz-page";
import { documentKeys, getSession, signOut } from "@/lib/api";
import { parsePublicQuizId, useAppRoute } from "@/lib/router";
import "./index.css";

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
      <PublicQuizPage
        documentId={publicQuizId}
        authenticated={Boolean(sessionQuery.data?.authenticated)}
      />
    );
  }

  if (sessionQuery.isPending) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-background text-muted-foreground">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
          <BonsaiMark className="h-4 w-4" />
        </span>
      </div>
    );
  }

  const session = sessionQuery.data;
  if (!session || !session.authenticated) {
    const initialMode =
      window.location.pathname === "/signup" ? "signup" : "signin";
    return (
      <AuthScreen
        providers={session?.providers ?? { emailPassword: true, google: false }}
        initialMode={initialMode}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (window.location.pathname === "/oauth/authorize") {
    return <OAuthConsentScreen session={session} />;
  }

  return (
    <LibraryPage
      session={session}
      route={route}
      onNavigate={navigate}
      onSignOut={handleSignOut}
    />
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
