import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LoaderCircle,
  Moon,
  Sun,
} from "kubai-icons-react/line";
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  FileText,
  Folder,
  Home,
  LayoutGrid,
  List,
  Plus,
  Search,
} from "lucide-react";
import { toast, Toaster } from "sonner";
import type {
  AuthIdentifyResponse,
  AuthProvidersInfo,
  SessionResponse,
} from "../../../../../packages/contracts/src/index";
import {
  OnboardingFlowContent,
  type OnboardingCompleteResult,
} from "@/components/onboarding-dialog";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import {
  ApiClientError,
  checkPasswordResetOtp,
  identifyAuthEmail,
  requestPasswordResetOtp,
  resetPasswordWithOtp,
  sendEmailVerificationOtp,
  signInWithEmail,
  signUpWithEmail,
  startGoogleSignIn,
  verifyEmailOtp,
} from "@/lib/api";

export interface AuthScreenProps {
  providers: AuthProvidersInfo;
  initialMode?: "signin" | "signup";
  authenticatedSession?: SessionResponse | null;
  onAuthenticated: (options?: {
    createdAccount?: boolean;
  }) => Promise<void> | void;
  onOnboardingComplete?: (
    result: OnboardingCompleteResult,
  ) => Promise<void> | void;
}

type AuthStep =
  | "login"
  | "signup-email"
  | "signup-password"
  | "verify-email"
  | "signin-password"
  | "signin-google"
  | "forgot-password"
  | "reset-password";

const MARKETING_URL = "https://mybonsai.space";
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

function deriveNameFromEmail(email: string): string {
  const local = email.split("@")[0]?.trim() ?? "";
  const cleaned = local.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "Student";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function isLikelyEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function formatOtpError(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    if (err.code === "INVALID_OTP") {
      return "That code doesn't match. Check your email and try again.";
    }
    if (err.code === "OTP_EXPIRED") {
      return "That code expired. Request a new code below.";
    }
    if (err.code === "TOO_MANY_ATTEMPTS") {
      return "Too many incorrect attempts. Request a new code below.";
    }
    return err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

function OtpCodeInput({
  value,
  onChange,
  onComplete,
  disabled,
  readOnly = false,
  verified = false,
  invalid,
  wiggling,
  onAnimationEnd,
  autoFocus = true,
  idPrefix = "auth-otp",
}: {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  verified?: boolean;
  invalid?: boolean;
  wiggling?: boolean;
  onAnimationEnd?: () => void;
  autoFocus?: boolean;
  idPrefix?: string;
}) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const focusIndex = (index: number) => {
    const clamped = Math.max(0, Math.min(5, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  };

  const applyValue = (rawDigits: string, focusNextFrom?: number) => {
    const cleaned = rawDigits.replace(/\D/g, "").slice(0, 6);
    onChange(cleaned);
    if (cleaned.length === 6) {
      focusIndex(5);
      onComplete?.(cleaned);
    } else if (typeof focusNextFrom === "number") {
      focusIndex(Math.min(5, focusNextFrom));
    }
  };

  const handleDigitChange = (index: number, raw: string) => {
    const onlyDigits = raw.replace(/\D/g, "");
    if (!onlyDigits) {
      const next = digits.slice();
      next[index] = "";
      onChange(next.join("").slice(0, 6));
      return;
    }
    if (onlyDigits.length > 1) {
      // Multi-digit input (paste or iOS/macOS AutoFill one-time-code)
      const next = digits.slice();
      for (let i = 0; i < onlyDigits.length && index + i < 6; i += 1) {
        next[index + i] = onlyDigits[i];
      }
      applyValue(next.join(""), index + onlyDigits.length);
      return;
    }
    const next = digits.slice();
    next[index] = onlyDigits;
    const joined = next.join("");
    onChange(joined);
    if (joined.length === 6 && next.every(Boolean)) {
      onComplete?.(joined);
    } else if (index < 5) {
      focusIndex(index + 1);
    }
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      if (digits[index]) {
        event.preventDefault();
        const next = digits.slice();
        next[index] = "";
        onChange(next.join(""));
      } else if (index > 0) {
        event.preventDefault();
        const next = digits.slice();
        next[index - 1] = "";
        onChange(next.join(""));
        focusIndex(index - 1);
      }
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      focusIndex(index - 1);
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      focusIndex(index + 1);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    event.preventDefault();
    applyValue(pasted, pasted.length);
  };

  return (
    <div
      role="group"
      aria-label="6-digit verification code"
      onAnimationEnd={onAnimationEnd}
      className={`grid grid-cols-6 gap-2 ${invalid && wiggling ? "dia-field-wiggle" : ""}`}
    >
      {digits.map((digit, index) => (
        <div
          key={index}
          data-invalid={invalid || undefined}
          data-verified={verified || undefined}
          className="dia-input-shell flex h-12 items-center justify-center rounded-xl"
        >
          <input
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            id={`${idPrefix}-${index}`}
            data-testid={`${idPrefix}-${index}`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoFocus={autoFocus && index === 0}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            aria-label={`Digit ${index + 1} of 6`}
            aria-invalid={invalid}
            maxLength={6}
            value={digit}
            readOnly={readOnly}
            disabled={disabled}
            onChange={(e) => {
              if (readOnly) return;
              handleDigitChange(index, e.target.value);
            }}
            onKeyDown={(e) => {
              if (readOnly) return;
              handleKeyDown(index, e);
            }}
            onPaste={(e) => {
              if (readOnly) return;
              handlePaste(e);
            }}
            onFocus={(e) => {
              if (!readOnly) e.currentTarget.select();
            }}
            className={`h-full w-full border-0 bg-transparent text-center font-mono text-[20px] font-semibold outline-none ${verified ? "text-primary-text" : "text-foreground"}`}
          />
        </div>
      ))}
    </div>
  );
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

function AuthWorkspaceShowcase({
  email,
  name,
}: {
  email: string;
  name: string;
  step: AuthStep;
}) {
  const trimmedName = name.trim();
  const userLabel = trimmedName
    ? trimmedName
    : email.includes("@")
      ? deriveNameFromEmail(email)
      : "Alex Chen";
  const initials = userLabel
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "AC";

  return (
    <div className="relative flex w-full max-w-[560px] flex-col pl-4 md:pl-6 md:-mr-28">
      <div
        aria-hidden="true"
        className="dia-bleed-window relative overflow-hidden rounded-2xl bg-background text-foreground"
      >
        {/* Actual Bonsai 2-pane workspace layout: Sidebar (left) + Space Drive Canvas (right) */}
        <div className="grid min-h-[410px] grid-cols-[178px_minmax(0,1fr)]">
          {/* REAL BONSAI SIDEBAR */}
          <aside className="flex flex-col border-r border-border bg-surface">
            {/* Top Brand + New button */}
            <div className="space-y-2 border-b border-border/80 p-2.5">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-4.5 w-4.5 items-center justify-center rounded-[5px] bg-primary text-white">
                    <BonsaiMark className="h-2.5 w-2.5" />
                  </span>
                  <span className="text-[11.5px] font-semibold tracking-[-0.02em] text-foreground">
                    Bonsai
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs">
                  <Plus className="h-2.5 w-2.5" strokeWidth={2.5} />
                  <span>New</span>
                </span>
              </div>

              {/* Search documents + ⌘K */}
              <div className="flex items-center gap-1.5 rounded-md border border-border-strong bg-background px-2 py-1 text-muted-foreground">
                <Search className="h-2.5 w-2.5 shrink-0" />
                <span className="flex-1 truncate text-[9.5px]">
                  Search documents…
                </span>
                <span className="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[8px] leading-none text-muted-foreground">
                  ⌘K
                </span>
              </div>
            </div>

            {/* Study & Growth + Active Space Tree */}
            <div className="flex-1 space-y-2 px-2 py-2">
              <div className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium text-secondary">
                <BarChart3 className="h-3 w-3 shrink-0" />
                <span>Study &amp; Growth</span>
              </div>

              <div className="space-y-1">
                <div className="px-2 text-[8.5px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                  Organic Chemistry
                </div>

                {/* Expanded folder */}
                <div className="flex items-center justify-between rounded-md bg-surface-active px-2 py-1 text-[10px] font-semibold text-foreground ring-1 ring-border">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Folder className="h-3 w-3 shrink-0 text-primary-text" />
                    <span className="truncate">Past Year Papers</span>
                  </span>
                  <ChevronDown className="h-2.5 w-2.5 shrink-0 text-muted-foreground" />
                </div>

                {/* Nested docs under Past Year Papers */}
                <div className="ml-2.5 space-y-0.5 border-l border-border-strong pl-2">
                  <div className="flex items-center justify-between gap-1 rounded px-1.5 py-1 text-[9.5px] text-foreground/85">
                    <span className="truncate">2024 Final Exam</span>
                    <span className="shrink-0 rounded bg-sky-500/15 px-1 py-[1px] font-mono text-[7.5px] font-semibold text-sky-500">
                      PDF
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 rounded px-1.5 py-1 text-[9.5px] text-foreground/85">
                    <span className="truncate">Midterm Drill</span>
                    <span className="shrink-0 rounded bg-primary-soft px-1 py-[1px] font-mono text-[7.5px] font-semibold text-primary-text">
                      QUIZ
                    </span>
                  </div>
                </div>

                {/* Collapsed sibling folders */}
                <div className="flex items-center justify-between rounded-md px-2 py-1 text-[10px] font-medium text-secondary">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Folder className="h-3 w-3 shrink-0 text-primary-text/80" />
                    <span className="truncate">Grading Rubrics</span>
                  </span>
                  <ChevronRight className="h-2.5 w-2.5 shrink-0 text-muted-foreground" />
                </div>
                <div className="flex items-center justify-between rounded-md px-2 py-1 text-[10px] font-medium text-secondary">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Folder className="h-3 w-3 shrink-0 text-primary-text/80" />
                    <span className="truncate">Lecture Notes</span>
                  </span>
                  <ChevronRight className="h-2.5 w-2.5 shrink-0 text-muted-foreground" />
                </div>
              </div>
            </div>

            {/* Bottom Space Switcher + Account bar */}
            <div className="space-y-1.5 border-t border-border p-2">
              <div className="flex items-center gap-1">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-active text-[10px] ring-1 ring-primary-border">
                  🧪
                </span>
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-sub text-[10px] opacity-80">
                  📐
                </span>
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-sub text-[10px] opacity-80">
                  💻
                </span>
                <span className="ml-auto flex h-6 w-6 items-center justify-center rounded-md border border-dashed border-border-strong text-muted-foreground">
                  <Plus className="h-2.5 w-2.5" />
                </span>
              </div>

              <div className="flex items-center gap-1.5 rounded-md bg-surface-sub px-1.5 py-1">
                <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[8.5px] font-semibold text-primary-text">
                  {initials}
                </span>
                <span className="min-w-0 flex-1 truncate text-[9.5px] font-medium text-foreground/90">
                  {userLabel}
                </span>
                <span className="rounded bg-surface-hover px-1 py-0.5 text-[7.5px] font-medium text-secondary">
                  Bloom
                </span>
              </div>
            </div>
          </aside>

          {/* REAL BONSAI SPACE DRIVE CANVAS */}
          <div className="flex min-w-0 flex-col bg-background p-3.5">
            {/* Breadcrumb + View Mode Toolbar */}
            <div className="space-y-2 border-b border-border/80 pb-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1 text-[10px] text-secondary">
                  <Home className="h-3 w-3 shrink-0" />
                  <span>Spaces</span>
                  <ChevronRight className="h-2.5 w-2.5 shrink-0 opacity-50" />
                  <span className="flex items-center gap-1 truncate font-semibold text-foreground">
                    <span>🧪</span>
                    <span className="truncate">Organic Chemistry</span>
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-0.5 rounded border border-border bg-surface p-0.5">
                  <span className="flex h-4 w-4 items-center justify-center rounded bg-surface-active text-foreground">
                    <LayoutGrid className="h-2.5 w-2.5" />
                  </span>
                  <span className="flex h-4 w-4 items-center justify-center rounded text-muted-foreground">
                    <List className="h-2.5 w-2.5" />
                  </span>
                </div>
              </div>

              {/* Type filter + Add Exam */}
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface px-2 py-0.5 text-[9.5px] font-medium text-foreground/85">
                  <span>Type</span>
                  <ChevronDown className="h-2.5 w-2.5 opacity-70" />
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface-elevated px-2 py-0.5 text-[9.5px] font-medium text-foreground">
                  <Plus className="h-2.5 w-2.5" />
                  <span>Add Exam</span>
                </span>
              </div>
            </div>

            {/* Folders (3) */}
            <div className="mt-3 space-y-2">
              <div className="text-[8.5px] font-semibold tracking-[0.07em] text-muted-foreground uppercase">
                Folders (3)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sky-500/15 text-sky-500">
                    <Folder className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-medium text-foreground">
                      Past Year Papers
                    </div>
                    <div className="text-[8.5px] text-muted-foreground">
                      4 files
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-text">
                    <Folder className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-medium text-foreground">
                      Grading Rubrics
                    </div>
                    <div className="text-[8.5px] text-muted-foreground">
                      2 files
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Files Grid depicting actual Bonsai Quiz / Deck / PDF cards */}
            <div className="mt-3.5 space-y-2">
              <div className="text-[8.5px] font-semibold tracking-[0.07em] text-muted-foreground uppercase">
                Files (3)
              </div>
              <div className="grid grid-cols-2 gap-2">
                {/* Quiz Card */}
                <div className="overflow-hidden rounded-xl border border-border bg-surface">
                  <div className="border-b border-border/80 bg-surface-sub p-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="rounded bg-primary-soft px-1.5 py-[1px] font-mono text-[8px] font-semibold text-primary-text">
                        QUIZ
                      </span>
                      <span className="text-[8.5px] font-medium text-primary-text">
                        92%
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-4/5 rounded-full bg-foreground/15" />
                      <div className="h-1.5 w-3/5 rounded-full bg-primary/45" />
                    </div>
                  </div>
                  <div className="px-2.5 py-2">
                    <div className="truncate text-[10px] font-medium text-foreground">
                      Midterm Practice Paper
                    </div>
                    <div className="mt-0.5 text-[8.5px] text-muted-foreground">
                      24 questions · Timed
                    </div>
                  </div>
                </div>

                {/* Deck Card */}
                <div className="overflow-hidden rounded-xl border border-border bg-surface">
                  <div className="border-b border-border/80 bg-surface-sub p-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="rounded bg-amber-500/15 px-1.5 py-[1px] font-mono text-[8px] font-semibold text-amber-500">
                        DECK
                      </span>
                      <span className="text-[8.5px] font-medium text-amber-500">
                        14 due
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-3/4 rounded-full bg-foreground/15" />
                      <div className="h-1.5 w-1/2 rounded-full bg-amber-500/35" />
                    </div>
                  </div>
                  <div className="px-2.5 py-2">
                    <div className="truncate text-[10px] font-medium text-foreground">
                      Reaction Mechanisms
                    </div>
                    <div className="mt-0.5 text-[8.5px] text-muted-foreground">
                      48 cards · SM-2
                    </div>
                  </div>
                </div>
              </div>

              {/* Compact PDF Row */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-2.5 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                  <span className="truncate text-[10px] font-medium text-foreground">
                    2024_Final_Exam_Paper.pdf
                  </span>
                </div>
                <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-[1px] font-mono text-[8px] font-semibold text-sky-500">
                  PDF
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuthScreen({
  providers,
  initialMode = "signin",
  authenticatedSession = null,
  onAuthenticated,
  onOnboardingComplete,
}: AuthScreenProps) {
  const { theme, toggleTheme } = useTheme();
  const [step, setStep] = useState<AuthStep>(() =>
    initialMode === "signup" ? "signup-email" : "login",
  );
  const [stepDir, setStepDir] = useState<"forward" | "back">("forward");
  const [cameFromEmailSignup, setCameFromEmailSignup] = useState(false);
  const [verifyOrigin, setVerifyOrigin] = useState<"signup" | "signin">("signup");
  const [forgotOrigin, setForgotOrigin] = useState<"login" | "signin-password">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [resetCodeVerified, setResetCodeVerified] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [identified, setIdentified] = useState<AuthIdentifyResponse | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<
    "email" | "password" | "otp" | "both" | null
  >(null);
  const [wiggling, setWiggling] = useState(false);
  const [lastMethod] = useState<"google" | "email" | null>(readLastAuthMethod);
  const resetPasswordInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const isOnboarding = Boolean(authenticatedSession?.authenticated);
  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  const emailVerificationActive = Boolean(providers.emailVerification);
  const passwordResetActive = Boolean(providers.passwordReset);
  const totalSignupSteps = emailVerificationActive ? 8 : 7;

  const clearError = () => {
    setError(null);
    setErrorField(null);
    setWiggling(false);
  };

  const triggerError = (
    message: string,
    field: "email" | "password" | "otp" | "both" | null,
  ) => {
    setError(message);
    setErrorField(field);
    if (field) {
      setWiggling(false);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setWiggling(true));
      });
    }
  };

  const emailInvalid =
    Boolean(error) && (errorField === "email" || errorField === "both");
  const passwordInvalid =
    Boolean(error) && (errorField === "password" || errorField === "both");
  const otpInvalid = Boolean(error) && errorField === "otp";

  const goToStep = (next: AuthStep, dir: "forward" | "back") => {
    setStepDir(dir);
    setStep(next);
    clearError();
  };

  const switchToLogin = () => {
    goToStep("login", "back");
    setIdentified(null);
  };

  const switchToSignup = () => {
    goToStep("signup-email", "forward");
    setIdentified(null);
  };

  const handleGoogleSignIn = async () => {
    clearError();
    if (!providers.google) {
      triggerError(
        "Google sign-in is not configured in this local environment. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .dev.vars to enable it.",
        null,
      );
      return;
    }
    setGooglePending(true);
    try {
      saveLastAuthMethod("google");
      const normalizedPath = window.location.pathname
        .replace(/\/+$/, "")
        .toLowerCase();
      const isAuthPage =
        normalizedPath === "/login" ||
        normalizedPath === "/signin" ||
        normalizedPath === "/sign-in" ||
        normalizedPath === "/signup" ||
        normalizedPath === "/sign-up" ||
        normalizedPath === "/register";
      const callbackURL = isAuthPage
        ? "/"
        : window.location.pathname + window.location.search;
      const result = await startGoogleSignIn(callbackURL);
      if (result.url) {
        window.location.assign(result.url);
      } else {
        triggerError("Unable to start Google sign-in.", null);
        setGooglePending(false);
      }
    } catch (err) {
      triggerError(
        err instanceof Error ? err.message : "Unable to start Google sign-in.",
        null,
      );
      setGooglePending(false);
    }
  };

  const handleEmailContinue = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isLikelyEmail(trimmedEmail)) {
      triggerError("Enter a valid email address.", "email");
      return;
    }
    clearError();

    setSubmitting(true);
    try {
      const lookup = await identifyAuthEmail(trimmedEmail);
      setIdentified(lookup);
      if (lookup.exists) {
        if (lookup.methods.password) {
          setPassword("");
          goToStep("signin-password", "forward");
        } else if (lookup.methods.google) {
          goToStep("signin-google", "forward");
        } else {
          setPassword("");
          goToStep("signin-password", "forward");
        }
      } else {
        setPassword("");
        goToStep("signup-password", "forward");
      }
    } catch {
      // Fall back cleanly to password creation if identify fails transiently.
      setIdentified(null);
      goToStep("signup-password", "forward");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isLikelyEmail(trimmedEmail)) {
      triggerError("Enter a valid email address.", "email");
      return;
    }
    if (password.length < 8) {
      triggerError("Password must be at least 8 characters.", "password");
      return;
    }
    clearError();

    const isCreatingAccount = step === "signup-password";
    const resolvedName = name.trim() || deriveNameFromEmail(trimmedEmail);

    setSubmitting(true);
    try {
      if (isCreatingAccount) {
        const signupRes = await signUpWithEmail({
          name: resolvedName,
          email: trimmedEmail,
          password,
        });
        setCameFromEmailSignup(true);
        if (!signupRes.token && signupRes.user?.emailVerified === false) {
          setVerifyOrigin("signup");
          setOtp("");
          setResendCooldown(30);
          goToStep("verify-email", "forward");
          return;
        }
      } else {
        await signInWithEmail({
          email: trimmedEmail,
          password,
        });
      }
      saveLastAuthMethod("email");
      await onAuthenticated({ createdAccount: isCreatingAccount });
    } catch (err) {
      if (
        !isCreatingAccount &&
        err instanceof ApiClientError &&
        err.code === "EMAIL_NOT_VERIFIED"
      ) {
        setVerifyOrigin("signin");
        setOtp("");
        setResendCooldown(30);
        goToStep("verify-email", "forward");
        toast.success(`Verification code sent to ${trimmedEmail}`);
        return;
      }
      triggerError(
        err instanceof Error ? err.message : "Authentication failed. Try again.",
        step === "login" ? "both" : "password",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submitEmailVerification = async (codeToVerify: string) => {
    const trimmedEmail = email.trim();
    const cleaned = codeToVerify.replace(/\D/g, "");
    if (cleaned.length !== 6) {
      triggerError("Enter the 6-digit code from your email.", "otp");
      return;
    }
    if (submitting) return;
    clearError();
    setSubmitting(true);
    try {
      await verifyEmailOtp({ email: trimmedEmail, otp: cleaned });
      saveLastAuthMethod("email");
      await onAuthenticated({ createdAccount: verifyOrigin === "signup" });
    } catch (err) {
      triggerError(
        formatOtpError(err, "Unable to verify that code. Try again."),
        "otp",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await submitEmailVerification(otp);
  };

  const handleResendVerificationCode = async () => {
    if (resending || resendCooldown > 0) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;
    clearError();
    setResending(true);
    try {
      await sendEmailVerificationOtp(trimmedEmail);
      setOtp("");
      setResendCooldown(30);
      toast.success("New verification code sent.");
    } catch (err) {
      triggerError(
        err instanceof Error ? err.message : "Could not resend code. Try again.",
        null,
      );
    } finally {
      setResending(false);
    }
  };

  const openForgotPassword = (origin: "login" | "signin-password") => {
    setForgotOrigin(origin);
    setOtp("");
    setNewPassword("");
    setResetCodeVerified(false);
    goToStep("forgot-password", "forward");
  };

  const handleForgotPasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isLikelyEmail(trimmedEmail)) {
      triggerError("Enter a valid email address.", "email");
      return;
    }
    clearError();
    setSubmitting(true);
    try {
      await requestPasswordResetOtp(trimmedEmail);
      setOtp("");
      setNewPassword("");
      setResetCodeVerified(false);
      setResendCooldown(30);
      goToStep("reset-password", "forward");
    } catch (err) {
      triggerError(
        err instanceof Error
          ? err.message
          : "Could not send reset code. Try again.",
        "email",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendResetCode = async () => {
    if (resending || resendCooldown > 0) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;
    clearError();
    setResending(true);
    try {
      await requestPasswordResetOtp(trimmedEmail);
      setOtp("");
      setNewPassword("");
      setResetCodeVerified(false);
      setResendCooldown(30);
      toast.success("New reset code sent.");
    } catch (err) {
      triggerError(
        err instanceof Error ? err.message : "Could not resend code. Try again.",
        null,
      );
    } finally {
      setResending(false);
    }
  };

  const verifyResetCode = async (codeToCheck: string) => {
    const trimmedEmail = email.trim();
    const cleanedOtp = codeToCheck.replace(/\D/g, "");
    if (cleanedOtp.length !== 6) {
      triggerError("Enter the 6-digit code from your email.", "otp");
      return;
    }
    if (submitting || resetCodeVerified) return;
    clearError();
    setSubmitting(true);
    try {
      await checkPasswordResetOtp({ email: trimmedEmail, otp: cleanedOtp });
      setResetCodeVerified(true);
      requestAnimationFrame(() => {
        resetPasswordInputRef.current?.focus();
      });
    } catch (err) {
      setResetCodeVerified(false);
      triggerError(
        formatOtpError(err, "That code doesn't match. Check your email and try again."),
        "otp",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!resetCodeVerified) {
      await verifyResetCode(otp);
      return;
    }
    const trimmedEmail = email.trim();
    const cleanedOtp = otp.replace(/\D/g, "");
    if (cleanedOtp.length !== 6) {
      setResetCodeVerified(false);
      triggerError("Enter the 6-digit code from your email.", "otp");
      return;
    }
    if (newPassword.length < 8) {
      triggerError("Password must be at least 8 characters.", "password");
      return;
    }
    clearError();
    setSubmitting(true);
    try {
      await resetPasswordWithOtp({
        email: trimmedEmail,
        otp: cleanedOtp,
        password: newPassword,
      });
      setPassword(newPassword);
      await signInWithEmail({ email: trimmedEmail, password: newPassword });
      saveLastAuthMethod("email");
      toast.success("Password updated.");
      await onAuthenticated({ createdAccount: false });
    } catch (err) {
      const isOtpErr =
        err instanceof ApiClientError &&
        (err.code === "INVALID_OTP" ||
          err.code === "OTP_EXPIRED" ||
          err.code === "TOO_MANY_ATTEMPTS");
      if (isOtpErr) {
        setResetCodeVerified(false);
      }
      triggerError(
        formatOtpError(err, "Could not reset password. Try again."),
        isOtpErr ? "otp" : "password",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const progressPercent =
    step === "signup-email"
      ? (1 / totalSignupSteps) * 100
      : step === "signup-password"
        ? (2 / totalSignupSteps) * 100
        : step === "verify-email" && verifyOrigin === "signup"
          ? (3 / totalSignupSteps) * 100
          : 0;

  return (
    <div className="dia-viewport relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-hidden px-3 py-14 text-foreground sm:px-6 sm:py-12">
      <Toaster
        position="top-center"
        theme={theme}
        offset={14}
        toastOptions={{
          classNames: {
            toast: "hd-sonner-toast",
            success: "hd-sonner-success",
            error: "hd-sonner-error",
          },
        }}
      />
      {/* Subtle floating top navigation */}
      <div className="fixed top-4 left-4 z-20">
        <a
          id="auth-marketing-link"
          href={MARKETING_URL}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface/80 px-3 text-[12.5px] font-medium text-secondary no-underline backdrop-blur-md transition-colors hover:border-border-strong hover:bg-surface hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>mybonsai.space</span>
        </a>
      </div>

      <div className="fixed top-4 right-4 z-20">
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

      {/* Unified Dia-inspired split-screen frame (auth seamlessly flows into onboarding without remounting) */}
      <div className="dia-split-shell relative z-10 w-full max-w-[1000px] overflow-hidden rounded-3xl">
        <div aria-hidden="true" className="dia-seam-blur" />
        {isOnboarding && authenticatedSession ? (
          <OnboardingFlowContent
            mode="live"
            embedded
            userId={authenticatedSession.user?.id}
            userName={authenticatedSession.user?.name}
            progressOffset={
              cameFromEmailSignup ? (emailVerificationActive ? 3 : 2) : 0
            }
            totalProgressSteps={cameFromEmailSignup ? totalSignupSteps : 5}
            onClose={() => {
              void onOnboardingComplete?.({ skipped: true });
            }}
            onComplete={onOnboardingComplete}
          />
        ) : (
          <div className="relative z-10 grid grid-cols-1 md:h-[min(640px,calc(100dvh-72px))] md:min-h-[580px] md:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
            {/* LEFT PANEL (seamless feathered fade over unified green-blurred canvas) */}
            <div className="dia-left-feather flex min-h-0 flex-col overflow-x-hidden px-7 pt-7 pb-6 text-foreground sm:px-9 sm:pt-8 sm:pb-7">
              {/* STEP: /signup Step 1 — Email (Dia-style progressive entry) */}
              {step === "signup-email" ? (
                <form
                  key="step-signup-email"
                  data-dir={stepDir}
                  onSubmit={(event) => void handleEmailContinue(event)}
                  noValidate
                  className="dia-step-stage flex min-h-0 flex-1 flex-col"
                >
                  <div className="mb-8 flex items-center justify-between gap-3">
                    <div
                      role="progressbar"
                      aria-label="Sign up progress"
                      aria-valuemin={1}
                      aria-valuemax={totalSignupSteps}
                      aria-valuenow={1}
                      className="dia-progress-track max-w-[180px] flex-1"
                    >
                      <div
                        className="dia-progress-fill"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                    <button
                      id="auth-tab-signin"
                      type="button"
                      onClick={switchToLogin}
                      className="cursor-pointer border-0 bg-transparent px-1 py-1 text-[12.5px] font-medium text-secondary transition-colors hover:text-foreground"
                    >
                      Sign in
                    </button>
                  </div>

                  <div className="flex-1 space-y-6">
                    <h1 className="dia-stagger-1 font-editorial m-0 text-[32px] leading-[1.12] font-semibold text-foreground sm:text-[36px]">
                      What&apos;s your email?
                    </h1>

                    <div className="dia-stagger-2 space-y-2">
                      <label
                        htmlFor="auth-email"
                        className="block text-[13px] font-medium text-secondary"
                      >
                        Email
                      </label>
                      <div
                        data-invalid={emailInvalid || undefined}
                        onAnimationEnd={() => setWiggling(false)}
                        className={`dia-input-shell flex h-12 items-center rounded-xl px-3.5 ${emailInvalid && wiggling ? "dia-field-wiggle" : ""}`}
                      >
                        <input
                          id="auth-email"
                          name="email"
                          type="email"
                          autoFocus
                          autoComplete="username"
                          aria-invalid={emailInvalid}
                          placeholder="you@email.com"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (emailInvalid) clearError();
                          }}
                          disabled={submitting || googlePending}
                          className="w-full min-w-0 border-0 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
                          required
                        />
                      </div>

                      {error ? (
                        <p
                          id="auth-error"
                          role="alert"
                          className="m-0 pt-0.5 pl-0.5 text-[12.5px] leading-[1.45] font-medium text-destructive"
                        >
                          {error}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Bottom pinned CTA area */}
                  <div className="dia-stagger-3 mt-8 flex flex-col">
                    <p className="mt-0 mb-2 text-[12px] leading-relaxed text-secondary">
                      By continuing, I accept the{" "}
                      <a
                        href={`${MARKETING_URL}/terms`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-foreground/90 underline decoration-border-strong underline-offset-2 transition-colors hover:text-foreground"
                      >
                        Terms of Service
                      </a>{" "}
                      and{" "}
                      <a
                        href={`${MARKETING_URL}/privacy`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-foreground/90 underline decoration-border-strong underline-offset-2 transition-colors hover:text-foreground"
                      >
                        Privacy Policy
                      </a>
                      .
                    </p>

                    <div className="flex flex-col gap-3">
                    <button
                      id="auth-submit"
                      data-testid="auth-email-next"
                      type="submit"
                      disabled={submitting || googlePending}
                      className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Checking…</span>
                        </>
                      ) : (
                        <>
                          <span>Next</span>
                          <CornerDownLeft
                            className="h-3.5 w-3.5 opacity-70"
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </button>

                    <button
                      id="auth-google"
                      type="button"
                      disabled={googlePending || submitting}
                      onClick={() => void handleGoogleSignIn()}
                      className="auth-social-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl text-[13.5px] font-medium disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {googlePending ? (
                        <LoaderCircle
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <GoogleIcon />
                      )}
                      <span>Continue with Google</span>
                    </button>

                    {!providers.google ? (
                      <p className="m-0 text-center text-[11px] text-muted-foreground">
                        Set{" "}
                        <code className="font-mono text-[10.5px]">
                          GOOGLE_CLIENT_ID
                        </code>{" "}
                        &amp;{" "}
                        <code className="font-mono text-[10.5px]">
                          GOOGLE_CLIENT_SECRET
                        </code>{" "}
                        in <code className="font-mono text-[10.5px]">.dev.vars</code>{" "}
                        for local Google OAuth.
                      </p>
                    ) : null}
                    </div>
                  </div>
                </form>
              ) : null}

              {/* STEP: /signup Step 2 — Set Password (+ optional Name) */}
              {step === "signup-password" ? (
                <form
                  key="step-signup-password"
                  data-dir={stepDir}
                  onSubmit={(event) => void handlePasswordSubmit(event)}
                  noValidate
                  className="dia-step-stage flex min-h-0 flex-1 flex-col"
                >
                  {/* Read-only email input for password manager credential pairing */}
                  <input
                    type="email"
                    name="email"
                    value={email}
                    readOnly
                    autoComplete="username"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="sr-only"
                  />

                  <div className="mb-7 flex items-center justify-between gap-3">
                    <div
                      role="progressbar"
                      aria-label="Sign up progress"
                      aria-valuemin={1}
                      aria-valuemax={totalSignupSteps}
                      aria-valuenow={2}
                      className="dia-progress-track max-w-[180px] flex-1"
                    >
                      <div
                        className="dia-progress-fill"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        goToStep("signup-email", "back");
                        setError(null);
                      }}
                      disabled={submitting}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent px-1 py-1 text-[12.5px] font-medium text-secondary transition-colors hover:text-foreground"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back</span>
                    </button>
                  </div>

                  <div className="flex-1 space-y-5">
                    <div className="dia-stagger-1">
                      <button
                        type="button"
                        onClick={() => {
                          goToStep("signup-email", "back");
                          setError(null);
                        }}
                        className="mb-3 inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border-strong bg-surface-elevated/80 px-3 py-1 text-[12px] text-secondary transition-colors hover:border-border-hover hover:text-foreground"
                      >
                        <span className="truncate">{email.trim()}</span>
                        <span className="text-[11px] text-muted-foreground">
                          Edit
                        </span>
                      </button>
                      <h1 className="font-editorial m-0 text-[32px] leading-[1.12] font-semibold text-foreground sm:text-[35px]">
                        Set a password
                      </h1>
                    </div>

                    <div className="dia-stagger-2 space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-password"
                          className="block text-[13px] font-medium text-secondary"
                        >
                          Password
                        </label>
                        <div
                          data-invalid={passwordInvalid || undefined}
                          onAnimationEnd={() => setWiggling(false)}
                          className={`dia-input-shell flex h-12 items-center gap-2 rounded-xl pr-2 pl-3.5 ${passwordInvalid && wiggling ? "dia-field-wiggle" : ""}`}
                        >
                          <input
                            id="auth-password"
                            name="password"
                            type={showPassword ? "text" : "password"}
                            autoFocus
                            autoComplete="new-password"
                            aria-invalid={passwordInvalid}
                            placeholder="At least 8 characters"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (passwordInvalid) clearError();
                            }}
                            disabled={submitting}
                            className="w-full min-w-0 border-0 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
                            required
                          />
                          <button
                            type="button"
                            aria-label={
                              showPassword ? "Hide password" : "Show password"
                            }
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {showPassword ? (
                              <EyeOff
                                className="h-4 w-4"
                                trigger="parent"
                                aria-hidden="true"
                              />
                            ) : (
                              <Eye
                                className="h-4 w-4"
                                trigger="parent"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        </div>

                        {error ? (
                          <p
                            id="auth-error"
                            role="alert"
                            className="m-0 pt-0.5 pl-0.5 text-[12.5px] leading-[1.45] font-medium text-destructive"
                          >
                            {error}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-name"
                          className="flex items-center justify-between text-[13px] font-medium text-secondary"
                        >
                          <span>Your name</span>
                          <span className="text-[11.5px] font-normal text-muted-foreground">
                            Optional
                          </span>
                        </label>
                        <div className="dia-input-shell flex h-11 items-center rounded-xl px-3.5">
                          <input
                            id="auth-name"
                            name="name"
                            type="text"
                            autoComplete="name"
                            placeholder="What should we call you?"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            disabled={submitting}
                            className="w-full min-w-0 border-0 bg-transparent text-[14.5px] text-foreground outline-none placeholder:text-muted-foreground"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="dia-stagger-3 mt-6 space-y-3">
                    <button
                      id="auth-submit"
                      type="submit"
                      disabled={submitting}
                      className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Creating account…</span>
                        </>
                      ) : (
                        <>
                          <span>Continue</span>
                          <CornerDownLeft
                            className="h-3.5 w-3.5 opacity-70"
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </button>
                  </div>
                </form>
              ) : null}

              {/* STEP: Verify Email via 6-digit OTP (Signup Step 3 or Unverified Sign-in) */}
              {step === "verify-email" ? (
                <form
                  key="step-verify-email"
                  data-dir={stepDir}
                  onSubmit={(event) => void handleVerifyEmailSubmit(event)}
                  noValidate
                  className="dia-step-stage flex min-h-0 flex-1 flex-col"
                >
                  <div className="mb-7 flex items-center justify-between gap-3">
                    {verifyOrigin === "signup" ? (
                      <div
                        role="progressbar"
                        aria-label="Sign up progress"
                        aria-valuemin={1}
                        aria-valuemax={totalSignupSteps}
                        aria-valuenow={3}
                        className="dia-progress-track max-w-[180px] flex-1"
                      >
                        <div
                          className="dia-progress-fill"
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
                          <BonsaiMark className="h-3.5 w-3.5" />
                        </span>
                        <span className="text-[15px] font-semibold tracking-[-0.02em]">
                          Bonsai
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        goToStep(
                          verifyOrigin === "signup" ? "signup-email" : "login",
                          "back",
                        );
                        setOtp("");
                      }}
                      disabled={submitting}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent px-1 py-1 text-[12.5px] font-medium text-secondary transition-colors hover:text-foreground"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back</span>
                    </button>
                  </div>

                  <div className="flex-1 space-y-5">
                    <div className="dia-stagger-1">
                      <span className="mb-3 inline-flex max-w-full items-center rounded-full border border-border-strong bg-surface-elevated/80 px-3 py-1 text-[12px] text-secondary">
                        <span className="truncate">{email.trim()}</span>
                      </span>
                      <h1 className="font-editorial m-0 text-[32px] leading-[1.12] font-semibold text-foreground sm:text-[35px]">
                        Check your email
                      </h1>
                      <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                        We sent a 6-digit verification code to{" "}
                        <span className="font-medium text-foreground">
                          {email.trim()}
                        </span>
                        . Enter it below to continue.
                      </p>
                    </div>

                    <div className="dia-stagger-2 space-y-2">
                      <label
                        htmlFor="auth-otp-0"
                        className="block text-[13px] font-medium text-secondary"
                      >
                        Verification code
                      </label>
                      <OtpCodeInput
                        value={otp}
                        onChange={(next) => {
                          setOtp(next);
                          if (otpInvalid) clearError();
                        }}
                        onComplete={(code) => {
                          void submitEmailVerification(code);
                        }}
                        disabled={submitting}
                        invalid={otpInvalid}
                        wiggling={wiggling}
                        onAnimationEnd={() => setWiggling(false)}
                        idPrefix="auth-otp"
                      />

                      {error ? (
                        <p
                          id="auth-error"
                          role="alert"
                          className="m-0 pt-0.5 pl-0.5 text-[12.5px] leading-[1.45] font-medium text-destructive"
                        >
                          {error}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="dia-stagger-3 mt-6 space-y-3">
                    <button
                      id="auth-verify-submit"
                      type="submit"
                      disabled={submitting || otp.length < 6}
                      className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Verifying…</span>
                        </>
                      ) : (
                        <>
                          <span>Verify &amp; continue</span>
                          <CornerDownLeft
                            className="h-3.5 w-3.5 opacity-70"
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </button>

                    <div className="pt-1 text-center text-[12.5px] text-secondary">
                      Didn&apos;t get a code?{" "}
                      <button
                        id="auth-resend-otp"
                        type="button"
                        disabled={resending || resendCooldown > 0}
                        onClick={() => void handleResendVerificationCode()}
                        className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-foreground underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {resending
                          ? "Sending…"
                          : resendCooldown > 0
                            ? `Resend in ${resendCooldown}s`
                            : "Resend code"}
                      </button>
                    </div>
                  </div>
                </form>
              ) : null}

              {/* STEP: Smart-routed existing password account */}
              {step === "signin-password" ? (
                <form
                  key="step-signin-password"
                  data-dir={stepDir}
                  onSubmit={(event) => void handlePasswordSubmit(event)}
                  noValidate
                  className="dia-step-stage flex min-h-0 flex-1 flex-col"
                >
                  <input
                    type="email"
                    name="email"
                    value={email}
                    readOnly
                    autoComplete="username"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="sr-only"
                  />

                  <div className="mb-7 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
                        <BonsaiMark className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-[15px] font-semibold tracking-[-0.02em]">
                        Bonsai
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        goToStep("signup-email", "back");
                        setError(null);
                      }}
                      disabled={submitting}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent px-1 py-1 text-[12.5px] font-medium text-secondary transition-colors hover:text-foreground"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Change email</span>
                    </button>
                  </div>

                  <div className="flex-1 space-y-5">
                    <div className="dia-stagger-1">
                      <span className="mb-3 inline-flex max-w-full items-center rounded-full border border-border-strong bg-surface-elevated/80 px-3 py-1 text-[12px] text-secondary">
                        <span className="truncate">{email.trim()}</span>
                      </span>
                      <h1 className="font-editorial m-0 text-[32px] leading-[1.12] font-semibold text-foreground sm:text-[35px]">
                        Welcome back
                      </h1>
                      <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                        We found your Bonsai account. Enter your password to
                        continue.
                      </p>
                    </div>

                    <div className="dia-stagger-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="auth-password"
                          className="block text-[13px] font-medium text-secondary"
                        >
                          Password
                        </label>
                        {passwordResetActive ? (
                          <button
                            id="auth-forgot-password"
                            type="button"
                            onClick={() => openForgotPassword("signin-password")}
                            disabled={submitting}
                            className="cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-secondary transition-colors hover:text-foreground"
                          >
                            Forgot password?
                          </button>
                        ) : null}
                      </div>
                      <div
                        data-invalid={passwordInvalid || undefined}
                        onAnimationEnd={() => setWiggling(false)}
                        className={`dia-input-shell flex h-12 items-center gap-2 rounded-xl pr-2 pl-3.5 ${passwordInvalid && wiggling ? "dia-field-wiggle" : ""}`}
                      >
                        <input
                          id="auth-password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          autoFocus
                          autoComplete="current-password"
                          aria-invalid={passwordInvalid}
                          placeholder="Enter your password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (passwordInvalid) clearError();
                          }}
                          disabled={submitting}
                          className="w-full min-w-0 border-0 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
                          required
                        />
                        <button
                          type="button"
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-muted-foreground transition-colors hover:text-foreground"
                        >
                          {showPassword ? (
                            <EyeOff
                              className="h-4 w-4"
                              trigger="parent"
                              aria-hidden="true"
                            />
                          ) : (
                            <Eye
                              className="h-4 w-4"
                              trigger="parent"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </div>

                      {error ? (
                        <p
                          id="auth-error"
                          role="alert"
                          className="m-0 pt-0.5 pl-0.5 text-[12.5px] leading-[1.45] font-medium text-destructive"
                        >
                          {error}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="dia-stagger-3 mt-6 space-y-3">
                    <button
                      id="auth-submit"
                      type="submit"
                      disabled={submitting || googlePending}
                      className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Signing in…</span>
                        </>
                      ) : (
                        <span>Sign in</span>
                      )}
                    </button>

                    {identified?.methods.google ? (
                      <button
                        id="auth-google"
                        type="button"
                        disabled={googlePending || submitting}
                        onClick={() => void handleGoogleSignIn()}
                        className="auth-social-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl text-[13.5px] font-medium disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {googlePending ? (
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <GoogleIcon />
                        )}
                        <span>Continue with Google</span>
                      </button>
                    ) : null}
                  </div>
                </form>
              ) : null}

              {/* STEP: Smart-routed existing Google-only account */}
              {step === "signin-google" ? (
                <div
                  key="step-signin-google"
                  data-dir={stepDir}
                  className="dia-step-stage flex min-h-0 flex-1 flex-col"
                >
                  <div className="mb-7 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
                        <BonsaiMark className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-[15px] font-semibold tracking-[-0.02em]">
                        Bonsai
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        goToStep("signup-email", "back");
                        setError(null);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent px-1 py-1 text-[12.5px] font-medium text-secondary transition-colors hover:text-foreground"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Change email</span>
                    </button>
                  </div>

                  <div className="flex-1 space-y-4">
                    <div className="dia-stagger-1 space-y-4">
                      <span className="inline-flex max-w-full items-center rounded-full border border-border-strong bg-surface-elevated/80 px-3 py-1 text-[12px] text-secondary">
                        <span className="truncate">{email.trim()}</span>
                      </span>
                      <h1 className="font-editorial m-0 text-[32px] leading-[1.12] font-semibold text-foreground sm:text-[35px]">
                        Welcome back
                      </h1>
                    </div>
                    <p className="dia-stagger-2 m-0 text-[13.5px] leading-[1.6] text-secondary">
                      This account was created with Google. Continue with Google
                      to jump right back into your workspace.
                    </p>

                    {error ? (
                      <p
                        id="auth-error"
                        role="alert"
                        className="m-0 pl-0.5 text-[12.5px] leading-[1.45] font-medium text-destructive"
                      >
                        {error}
                      </p>
                    ) : null}
                  </div>

                  <div className="dia-stagger-3 mt-6 space-y-3">
                    <button
                      id="auth-google"
                      type="button"
                      disabled={googlePending}
                      onClick={() => void handleGoogleSignIn()}
                      className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {googlePending ? (
                        <LoaderCircle
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <GoogleIcon />
                      )}
                      <span>Continue with Google</span>
                    </button>
                  </div>
                </div>
              ) : null}

              {/* STEP: /login — Direct 1-step Sign In for returning users */}
              {step === "login" ? (
                <form
                  key="step-login"
                  data-dir={stepDir}
                  onSubmit={(event) => void handlePasswordSubmit(event)}
                  noValidate
                  className="dia-step-stage flex min-h-0 flex-1 flex-col"
                >
                  <div className="mb-7 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
                        <BonsaiMark className="h-4 w-4" />
                      </span>
                      <span className="text-[16px] font-semibold tracking-[-0.02em]">
                        Bonsai
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 space-y-5">
                    <div className="dia-stagger-1">
                      <h1 className="font-editorial m-0 text-[32px] leading-[1.12] font-semibold text-foreground sm:text-[35px]">
                        Welcome back
                      </h1>
                      <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                        Your quizzes, flashcard decks, PDF notes, and AI study
                        tools — synced everywhere.
                      </p>
                    </div>

                    <div className="dia-stagger-2 space-y-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-email"
                          className="block text-[13px] font-medium text-secondary"
                        >
                          Email
                        </label>
                        <div
                          data-invalid={emailInvalid || undefined}
                          onAnimationEnd={() => setWiggling(false)}
                          className={`dia-input-shell flex h-11 items-center rounded-xl px-3.5 ${emailInvalid && wiggling ? "dia-field-wiggle" : ""}`}
                        >
                          <input
                            id="auth-email"
                            name="email"
                            type="email"
                            autoFocus
                            autoComplete="username"
                            aria-invalid={emailInvalid}
                            placeholder="you@email.com"
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              if (emailInvalid) clearError();
                            }}
                            disabled={submitting || googlePending}
                            className="w-full min-w-0 border-0 bg-transparent text-[14.5px] text-foreground outline-none placeholder:text-muted-foreground"
                            required
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="auth-password"
                            className="block text-[13px] font-medium text-secondary"
                          >
                            Password
                          </label>
                          {passwordResetActive ? (
                            <button
                              id="auth-forgot-password"
                              type="button"
                              onClick={() => openForgotPassword("login")}
                              disabled={submitting || googlePending}
                              className="cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-secondary transition-colors hover:text-foreground"
                            >
                              Forgot password?
                            </button>
                          ) : null}
                        </div>
                        <div
                          data-invalid={passwordInvalid || undefined}
                          onAnimationEnd={() => setWiggling(false)}
                          className={`dia-input-shell flex h-11 items-center gap-2 rounded-xl pr-2 pl-3.5 ${passwordInvalid && wiggling ? "dia-field-wiggle" : ""}`}
                        >
                          <input
                            id="auth-password"
                            name="password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="current-password"
                            aria-invalid={passwordInvalid}
                            placeholder="Password"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (passwordInvalid) clearError();
                            }}
                            disabled={submitting || googlePending}
                            className="w-full min-w-0 border-0 bg-transparent text-[14.5px] text-foreground outline-none placeholder:text-muted-foreground"
                            required
                          />
                          <button
                            type="button"
                            aria-label={
                              showPassword ? "Hide password" : "Show password"
                            }
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {showPassword ? (
                              <EyeOff
                                className="h-4 w-4"
                                trigger="parent"
                                aria-hidden="true"
                              />
                            ) : (
                              <Eye
                                className="h-4 w-4"
                                trigger="parent"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        </div>
                      </div>

                      {error ? (
                        <p
                          id="auth-error"
                          role="alert"
                          className="m-0 pt-0.5 pl-0.5 text-[12.5px] leading-[1.45] font-medium text-destructive"
                        >
                          {error}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Bottom pinned CTA area */}
                  <div className="dia-stagger-3 mt-6 space-y-3">
                    <div className="relative">
                      {lastMethod === "email" ? (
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
                        className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {submitting ? (
                          <>
                            <LoaderCircle
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                            <span>Signing in…</span>
                          </>
                        ) : (
                          <span>Sign in</span>
                        )}
                      </button>
                    </div>

                    <div className="relative">
                      {lastMethod === "google" ? (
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
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <GoogleIcon />
                        )}
                        <span>Continue with Google</span>
                      </button>
                    </div>

                    <div className="pt-1 text-center text-[12.5px] text-secondary">
                      New to Bonsai?{" "}
                      <button
                        id="auth-tab-signup"
                        type="button"
                        onClick={switchToSignup}
                        className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-foreground underline-offset-4 hover:underline"
                      >
                        Create an account
                      </button>
                    </div>
                  </div>
                </form>
              ) : null}

              {/* STEP: Forgot Password — Request 6-digit reset OTP */}
              {step === "forgot-password" ? (
                <form
                  key="step-forgot-password"
                  data-dir={stepDir}
                  onSubmit={(event) => void handleForgotPasswordSubmit(event)}
                  noValidate
                  className="dia-step-stage flex min-h-0 flex-1 flex-col"
                >
                  <div className="mb-7 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
                        <BonsaiMark className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-[15px] font-semibold tracking-[-0.02em]">
                        Bonsai
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => goToStep(forgotOrigin, "back")}
                      disabled={submitting}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent px-1 py-1 text-[12.5px] font-medium text-secondary transition-colors hover:text-foreground"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back</span>
                    </button>
                  </div>

                  <div className="flex-1 space-y-5">
                    <div className="dia-stagger-1">
                      <h1 className="font-editorial m-0 text-[32px] leading-[1.12] font-semibold text-foreground sm:text-[35px]">
                        Reset your password
                      </h1>
                      <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                        Enter your account email and we&apos;ll send you a
                        6-digit code to choose a new password.
                      </p>
                    </div>

                    <div className="dia-stagger-2 space-y-1.5">
                      <label
                        htmlFor="auth-reset-email"
                        className="block text-[13px] font-medium text-secondary"
                      >
                        Email
                      </label>
                      <div
                        data-invalid={emailInvalid || undefined}
                        onAnimationEnd={() => setWiggling(false)}
                        className={`dia-input-shell flex h-12 items-center rounded-xl px-3.5 ${emailInvalid && wiggling ? "dia-field-wiggle" : ""}`}
                      >
                        <input
                          id="auth-reset-email"
                          name="email"
                          type="email"
                          autoFocus
                          autoComplete="username"
                          aria-invalid={emailInvalid}
                          placeholder="you@email.com"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (emailInvalid) clearError();
                          }}
                          disabled={submitting}
                          className="w-full min-w-0 border-0 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
                          required
                        />
                      </div>

                      {error ? (
                        <p
                          id="auth-error"
                          role="alert"
                          className="m-0 pt-0.5 pl-0.5 text-[12.5px] leading-[1.45] font-medium text-destructive"
                        >
                          {error}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="dia-stagger-3 mt-6 space-y-3">
                    <button
                      id="auth-forgot-submit"
                      type="submit"
                      disabled={submitting}
                      className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Sending code…</span>
                        </>
                      ) : (
                        <>
                          <span>Send reset code</span>
                          <CornerDownLeft
                            className="h-3.5 w-3.5 opacity-70"
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </button>
                  </div>
                </form>
              ) : null}

              {/* STEP: Reset Password — Verify 6-digit OTP first, then reveal New Password */}
              {step === "reset-password" ? (
                <form
                  key="step-reset-password"
                  data-dir={stepDir}
                  onSubmit={(event) => void handleResetPasswordSubmit(event)}
                  noValidate
                  className="dia-step-stage flex min-h-0 flex-1 flex-col"
                >
                  <input
                    type="email"
                    name="email"
                    value={email}
                    readOnly
                    autoComplete="username"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="sr-only"
                  />

                  <div className="mb-6 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary text-white shadow-xs">
                        <BonsaiMark className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-[15px] font-semibold tracking-[-0.02em]">
                        Bonsai
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        goToStep("forgot-password", "back");
                        setOtp("");
                        setNewPassword("");
                        setResetCodeVerified(false);
                      }}
                      disabled={submitting}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent px-1 py-1 text-[12.5px] font-medium text-secondary transition-colors hover:text-foreground"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back</span>
                    </button>
                  </div>

                  <div className="flex-1 space-y-4">
                    <div className="dia-stagger-1">
                      <span className="mb-2.5 inline-flex max-w-full items-center rounded-full border border-border-strong bg-surface-elevated/80 px-3 py-1 text-[12px] text-secondary">
                        <span className="truncate">{email.trim()}</span>
                      </span>
                      <h1 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-foreground sm:text-[33px]">
                        {resetCodeVerified
                          ? "Choose a new password"
                          : "Enter reset code"}
                      </h1>
                      <p className="mt-1.5 mb-0 text-[13px] leading-[1.5] text-secondary">
                        {resetCodeVerified
                          ? "Code verified. Enter a new password for your account."
                          : "We sent a 6-digit reset code to your inbox. Verify it to set a new password."}
                      </p>
                    </div>

                    <div className="dia-stagger-2 space-y-3.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="auth-reset-otp-0"
                            className="block text-[13px] font-medium text-secondary"
                          >
                            Reset code
                          </label>
                          {resetCodeVerified ? (
                            <span
                              data-testid="reset-code-verified-badge"
                              className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[11px] leading-none font-medium text-primary-text"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              Verified
                            </span>
                          ) : null}
                        </div>
                        <OtpCodeInput
                          value={otp}
                          onChange={(next) => {
                            setOtp(next);
                            if (otpInvalid) clearError();
                          }}
                          onComplete={(code) => {
                            void verifyResetCode(code);
                          }}
                          disabled={submitting}
                          readOnly={resetCodeVerified}
                          verified={resetCodeVerified}
                          invalid={otpInvalid}
                          wiggling={wiggling}
                          onAnimationEnd={() => setWiggling(false)}
                          idPrefix="auth-reset-otp"
                        />
                      </div>

                      {resetCodeVerified ? (
                        <div className="dia-reveal-down space-y-1.5">
                          <label
                            htmlFor="auth-new-password"
                            className="block text-[13px] font-medium text-secondary"
                          >
                            New password
                          </label>
                          <div
                            data-invalid={passwordInvalid || undefined}
                            onAnimationEnd={() => setWiggling(false)}
                            className={`dia-input-shell flex h-11 items-center gap-2 rounded-xl pr-2 pl-3.5 ${passwordInvalid && wiggling ? "dia-field-wiggle" : ""}`}
                          >
                            <input
                              ref={resetPasswordInputRef}
                              id="auth-new-password"
                              name="new-password"
                              type={showPassword ? "text" : "password"}
                              autoFocus
                              autoComplete="new-password"
                              aria-invalid={passwordInvalid}
                              placeholder="At least 8 characters"
                              value={newPassword}
                              onChange={(e) => {
                                setNewPassword(e.target.value);
                                if (passwordInvalid) clearError();
                              }}
                              disabled={submitting}
                              className="w-full min-w-0 border-0 bg-transparent text-[14.5px] text-foreground outline-none placeholder:text-muted-foreground"
                              required
                            />
                            <button
                              type="button"
                              aria-label={
                                showPassword ? "Hide password" : "Show password"
                              }
                              onClick={() => setShowPassword((prev) => !prev)}
                              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-muted-foreground transition-colors hover:text-foreground"
                            >
                              {showPassword ? (
                                <EyeOff
                                  className="h-4 w-4"
                                  trigger="parent"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Eye
                                  className="h-4 w-4"
                                  trigger="parent"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {error ? (
                        <p
                          id="auth-error"
                          role="alert"
                          className="m-0 pt-0.5 pl-0.5 text-[12.5px] leading-[1.45] font-medium text-destructive"
                        >
                          {error}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="dia-stagger-3 mt-5 space-y-2.5">
                    <button
                      id="auth-reset-submit"
                      type="submit"
                      disabled={submitting || otp.length < 6}
                      className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <LoaderCircle
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                          />
                          <span>
                            {resetCodeVerified
                              ? "Updating password…"
                              : "Verifying code…"}
                          </span>
                        </>
                      ) : resetCodeVerified ? (
                        <span>Reset password</span>
                      ) : (
                        <>
                          <span>Verify code</span>
                          <CornerDownLeft
                            className="h-3.5 w-3.5 opacity-70"
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </button>

                    {!resetCodeVerified ? (
                      <div className="pt-0.5 text-center text-[12.5px] text-secondary">
                        Didn&apos;t get a code?{" "}
                        <button
                          id="auth-resend-reset-otp"
                          type="button"
                          disabled={resending || resendCooldown > 0}
                          onClick={() => void handleResendResetCode()}
                          className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-foreground underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {resending
                            ? "Sending…"
                            : resendCooldown > 0
                              ? `Resend in ${resendCooldown}s`
                              : "Resend code"}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </form>
              ) : null}
            </div>

            {/* RIGHT PANEL: Centered preview with tight bottom-left alpha mask */}
            <div className="dia-stage-backdrop relative hidden items-center justify-center overflow-hidden py-8 pr-0 pl-4 md:flex">
              <AuthWorkspaceShowcase email={email} name={name} step={step} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
