import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import "sonner/dist/styles.css";
import { AuthScreen } from "@/components/auth-screen";
import { OAuthConsentScreen } from "@/components/oauth-consent-screen";
import { LibraryPage } from "@/pages/library-page";
import { documentKeys, getSession, signOut } from "@/lib/api";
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

function readDocumentIdFromPath(pathname: string): string | undefined {
  const match = /^\/documents\/([^/]+)$/.exec(pathname);
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function App() {
  const qc = useQueryClient();
  const [initialDocumentId, setInitialDocumentId] = useState<
    string | undefined
  >(() => readDocumentIdFromPath(window.location.pathname));

  useEffect(() => {
    const onPopState = () => {
      setInitialDocumentId(readDocumentIdFromPath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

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
      history.replaceState(null, "", "/");
    }
    qc.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session",
    });
    const freshSession = await getSession();
    qc.setQueryData(documentKeys.session(), freshSession);
  }, [qc]);

  const handleSignOut = useCallback(async () => {
    await signOut();
    qc.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session",
    });
    const freshSession = await getSession();
    qc.setQueryData(documentKeys.session(), freshSession);
  }, [qc]);

  if (sessionQuery.isPending) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-background text-muted-foreground">
        <span className="rounded-md bg-primary px-2 py-1.5 font-mono text-[13px] leading-none font-semibold text-white">
          &lt;/&gt;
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
      initialDocumentId={initialDocumentId}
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
