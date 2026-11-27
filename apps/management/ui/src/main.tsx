import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "sonner/dist/styles.css";
import { LibraryPage } from "@/pages/library-page";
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

  return <LibraryPage initialDocumentId={initialDocumentId} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
