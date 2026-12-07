import { Component, type ErrorInfo, type ReactNode } from "react";
import { isChunkLoadError } from "@/lib/lazy-import";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error: unknown;
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Uncaught application error:", error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    const chunkError = isChunkLoadError(this.state.error);
    const title = chunkError
      ? "This page needs a quick refresh"
      : "Something went wrong";
    const description = chunkError
      ? "A newer version of Bonsai was deployed or a page module failed to load. Reload to get the latest version."
      : "An unexpected error occurred while rendering this view. Reloading the page usually fixes it.";

    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h1 className="text-[16px] font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            {description}
          </p>
          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
            >
              Reload page
            </button>
            {!chunkError && (
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
