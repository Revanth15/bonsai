import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
} from "kubai-icons-react/line";
import type { AuthProvidersInfo } from "../../../../../packages/contracts/src/index";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import {
  signInWithEmail,
  signUpWithEmail,
  startGoogleSignIn,
} from "@/lib/api";

interface AuthScreenProps {
  providers: AuthProvidersInfo;
  initialMode?: "signin" | "signup";
  onAuthenticated: () => Promise<void> | void;
}

const MARKETING_URL = "https://mybonsai.space";

const VALUE_PROP_PILLS = [
  "Quizzes & Timed Exams",
  "SM-2 Flashcards",
  "PDF Notes & MCP",
] as const;

const LAST_AUTH_METHOD_KEY = "html-daemon:last-auth-method";

function readLastAuthMethod(): "google" | "email" | null {
  try {
    const val = localStorage.getItem(LAST_AUTH_METHOD_KEY);
    return val === "google" || val === "email" ? val : null;
  } catch {
    return null;
  }
}

function saveLastAuthMethod(method: "google" | "email") {
  try {
    localStorage.setItem(LAST_AUTH_METHOD_KEY, method);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function GoogleIcon() {
  return (
    <svg
      className="h-[18px] w-[18px] shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

export function AuthScreen({
  providers,
  initialMode = "signin",
  onAuthenticated,
}: AuthScreenProps) {
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastMethod] = useState<"google" | "email" | null>(readLastAuthMethod);

  const isSignUp = mode === "signup";
  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();
    if (!trimmedEmail) {
      setError("Enter your email address.");
      return;
    }
    if (isSignUp && !trimmedName) {
      setError("Enter your name.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      if (isSignUp) {
        await signUpWithEmail({
          name: trimmedName,
          email: trimmedEmail,
          password,
        });
      } else {
        await signInWithEmail({
          email: trimmedEmail,
          password,
        });
      }
      saveLastAuthMethod("email");
      await onAuthenticated();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication failed. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    if (!providers.google) {
      setError(
        "Google sign-in is not configured in this local environment. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .dev.vars to enable it.",
      );
      return;
    }
    setGooglePending(true);
    try {
      saveLastAuthMethod("google");
      const callbackURL =
        window.location.pathname === "/login" ||
        window.location.pathname === "/signup"
          ? "/"
          : window.location.pathname + window.location.search;
      const result = await startGoogleSignIn(callbackURL);
      if (result.url) {
        window.location.assign(result.url);
      } else {
        setError("Unable to start Google sign-in.");
        setGooglePending(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to start Google sign-in.",
      );
      setGooglePending(false);
    }
  };

  return (
    <div className="auth-canvas relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden px-4 py-10 text-foreground">
      {/* Subtle geometric orbital arcs in the atmospheric backdrop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 800"
        fill="none"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover select-none"
        preserveAspectRatio="xMidYMid slice"
      >
        <circle
          cx="600"
          cy="680"
          r="460"
          className="auth-arc-stroke"
          strokeWidth="1.2"
        />
        <circle
          cx="600"
          cy="680"
          r="640"
          className="auth-arc-stroke"
          strokeWidth="1"
        />
        <circle
          cx="600"
          cy="680"
          r="820"
          className="auth-arc-stroke"
          strokeWidth="1"
        />
      </svg>

      <div className="fixed top-4 left-4 z-10">
        <a
          id="auth-marketing-link"
          href={MARKETING_URL}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface/80 px-3 text-[12.5px] font-medium text-secondary no-underline backdrop-blur-md transition-colors hover:border-border-strong hover:bg-surface hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>mybonsai.space</span>
        </a>
      </div>

      <div className="fixed top-4 right-4 z-10">
        <Button
          id="auth-toggle-theme"
          type="button"
          variant="ghost"
          size="icon"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={toggleTheme}
          className="rounded-xl"
        >
          {theme === "light" ? (
            <Moon className="h-4 w-4" trigger="parent" aria-hidden="true" />
          ) : (
            <Sun className="h-4 w-4" trigger="parent" aria-hidden="true" />
          )}
        </Button>
      </div>

      {/* Floating brand lockup above the card */}
      <a
        href={MARKETING_URL}
        aria-label="Bonsai home"
        className="relative z-10 mb-5 flex items-center gap-2.5 text-foreground no-underline transition-opacity hover:opacity-85"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
          <BonsaiMark className="h-4 w-4" />
        </span>
        <span className="text-[18px] font-semibold tracking-[-0.4px] text-foreground">
          Bonsai
        </span>
      </a>

      {/* Elevated frosted card */}
      <div className="auth-card relative z-10 w-full max-w-[404px] rounded-[24px] px-7 pt-8 pb-7 sm:px-8">
        {/* Centered tactile squircle badge */}
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="auth-badge-tile mb-4 flex h-12 w-12 items-center justify-center rounded-[15px] text-primary-text">
            <BonsaiMark className="h-6 w-6" />
          </div>
          <h1 className="m-0 text-[22px] leading-tight font-semibold tracking-[-0.45px] text-foreground">
            {isSignUp ? "Create your workspace" : "Sign in to Bonsai"}
          </h1>
          <p className="mt-2 mb-0 max-w-[310px] text-[13px] leading-[1.55] text-secondary">
            {isSignUp
              ? "Start free with quizzes, SM-2 flashcards, PDF active reading, and Claude or ChatGPT via MCP."
              : "Your quizzes, flashcard decks, PDF notes, and AI study tools — synced everywhere."}
          </p>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} noValidate>
          <div className="flex flex-col gap-3">
            {isSignUp ? (
              <label className="auth-field flex h-11 items-center gap-2.5 rounded-xl px-3.5">
                <User
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  aria-label="Name"
                  placeholder="Full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={submitting}
                  className="w-full min-w-0 border-0 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground"
                  required
                />
              </label>
            ) : null}

            <label className="auth-field flex h-11 items-center gap-2.5 rounded-xl px-3.5">
              <Mail
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                aria-label="Email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                className="w-full min-w-0 border-0 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground"
                required
              />
            </label>

            <label className="auth-field flex h-11 items-center gap-2.5 rounded-xl pr-2 pl-3.5">
              <Lock
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={isSignUp ? "new-password" : "current-password"}
                aria-label="Password"
                placeholder={
                  isSignUp ? "Password (min 8 characters)" : "Password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                className="w-full min-w-0 border-0 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground"
                required
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-muted-foreground transition-colors hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" trigger="parent" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" trigger="parent" aria-hidden="true" />
                )}
              </button>
            </label>

            {error ? (
              <div
                id="auth-error"
                role="alert"
                className="rounded-xl border border-destructive-border bg-destructive-bg px-3.5 py-2.5 text-[12px] leading-[1.45] text-destructive"
              >
                {error}
              </div>
            ) : null}

            <div className="relative mt-1">
              {!isSignUp && lastMethod === "email" ? (
                <span
                  data-last-used="email"
                  className="pointer-events-none absolute -top-2.5 right-3 z-10 rounded-full border border-border-strong bg-surface-elevated px-2 py-0.5 text-[10px] leading-none font-medium text-secondary shadow-xs"
                >
                  Last used
                </span>
              ) : null}
              <button
                id="auth-submit"
                type="submit"
                disabled={submitting || googlePending}
                className="auth-primary-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[13.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <LoaderCircle
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>
                      {isSignUp ? "Creating workspace…" : "Signing in…"}
                    </span>
                  </>
                ) : isSignUp ? (
                  "Get Started"
                ) : (
                  "Continue"
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Dashed divider */}
        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 border-t border-dashed border-border-strong" />
          <span className="text-[11.5px] font-medium text-muted-foreground">
            or continue with
          </span>
          <div className="h-px flex-1 border-t border-dashed border-border-strong" />
        </div>

        {/* Continue with Google tactile button + optional Last used badge */}
        <div className="relative">
          {!isSignUp && lastMethod === "google" ? (
            <span
              data-last-used="google"
              className="pointer-events-none absolute -top-2.5 right-3 z-10 rounded-full border border-border-strong bg-surface-elevated px-2 py-0.5 text-[10px] leading-none font-medium text-secondary shadow-xs"
            >
              Last used
            </span>
          ) : null}
          <button
            id="auth-google"
            type="button"
            disabled={googlePending || submitting}
            onClick={() => void handleGoogleSignIn()}
            className="auth-social-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl text-[13.5px] font-medium disabled:cursor-not-allowed disabled:opacity-60"
          >
            {googlePending ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <GoogleIcon />
            )}
            <span>Continue with Google</span>
          </button>
        </div>

        {!providers.google ? (
          <p className="mt-2.5 mb-0 text-center text-[11px] text-muted-foreground">
            Set{" "}
            <code className="font-mono text-[10.5px]">GOOGLE_CLIENT_ID</code> &amp;{" "}
            <code className="font-mono text-[10.5px]">GOOGLE_CLIENT_SECRET</code>{" "}
            in <code className="font-mono text-[10.5px]">.dev.vars</code> to
            enable Google OAuth locally.
          </p>
        ) : null}

        {/* Subtle footer mode switch */}
        <div className="mt-5 text-center text-[12.5px] text-secondary">
          {isSignUp ? (
            <>
              Already have an account?{" "}
              <button
                id="auth-tab-signin"
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                }}
                className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-foreground underline-offset-4 hover:underline"
              >
                Sign in
              </button>
            </>
          ) : (
            <>
              New to Bonsai?{" "}
              <button
                id="auth-tab-signup"
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-foreground underline-offset-4 hover:underline"
              >
                Create an account
              </button>
            </>
          )}
        </div>

        <p className="mt-4 mb-0 text-center text-[11px] leading-relaxed text-muted-foreground">
          By continuing, you agree to our{" "}
          <a
            href={`${MARKETING_URL}/terms`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-secondary underline decoration-border-strong underline-offset-2 transition-colors hover:text-foreground"
          >
            Terms of Service
          </a>{" "}
          and{" "}
          <a
            href={`${MARKETING_URL}/privacy`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-secondary underline decoration-border-strong underline-offset-2 transition-colors hover:text-foreground"
          >
            Privacy Policy
          </a>
          .
        </p>
      </div>

      {/* Concise value prop & legal footer below card */}
      <div className="relative z-10 mt-6 flex w-full max-w-[404px] flex-col items-center gap-3 text-center">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {VALUE_PROP_PILLS.map((label) => (
            <span
              key={label}
              className="rounded-full border border-border bg-surface/75 px-2.5 py-1 text-[11px] font-medium text-secondary backdrop-blur-sm"
            >
              {label}
            </span>
          ))}
        </div>

        <a
          href={MARKETING_URL}
          className="text-[12px] font-medium text-secondary no-underline underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          Explore features &amp; pricing on mybonsai.space →
        </a>

        <nav
          aria-label="Legal"
          className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground"
        >
          <a
            href={`${MARKETING_URL}/privacy`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground no-underline underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            Privacy Policy
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={`${MARKETING_URL}/terms`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground no-underline underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            Terms of Service
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={`${MARKETING_URL}/refunds`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground no-underline underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            Refund Policy
          </a>
        </nav>
      </div>
    </div>
  );
}
