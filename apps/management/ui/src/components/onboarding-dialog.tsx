import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownLeft,
  FileText,
  Folder,
  Home,
  LoaderCircle,
  MessageCircle,
  Plug,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { AiProviderId } from "../../../../../packages/contracts/src/index";
import {
  SpaceIcon,
  SPACE_BUILTIN_ICONS,
  SPACE_EMOJI_PRESETS,
} from "@/components/space-icon";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Dialog } from "@/components/ui/dialog";
import { Select, type SelectOption } from "@/components/ui/select";
import { useDismissable } from "@/hooks/use-dismissable";
import {
  createDocument,
  createFolder,
  updateAccountSettings,
  uploadFile,
} from "@/lib/api";
import { DRIVE_FILE_ACCEPT } from "@/lib/folder-tree";
import { cn, formatBytes } from "@/lib/utils";

type OnboardingStep = 1 | 2 | 3 | 4 | 5;
const TOTAL_STEPS = 5;

type ReferralSourceId =
  | "x"
  | "reddit"
  | "youtube"
  | "tiktok"
  | "instagram"
  | "google"
  | "discord"
  | "ai"
  | "friend"
  | "other";

type SpacePresetId = "exam-prep" | "coursework" | "quantitative" | "custom";

type FileCategoryId =
  | "past-year-papers"
  | "grading-rubrics"
  | "lecture-notes"
  | "sample-solutions"
  | "formula-sheets"
  | "general";

type AgentId =
  | "chatgpt"
  | "claude-web"
  | "claude-code"
  | "cursor"
  | "codex"
  | "gemini"
  | "other";

interface StarterFolderDef {
  id: Exclude<FileCategoryId, "general">;
  name: string;
  shortLabel: string;
  pillClass: string;
  iconColorClass: string;
}

interface StagedFile {
  id: string;
  name: string;
  size: number;
  category: FileCategoryId;
  mimeType: string;
  file?: File;
  isSample?: boolean;
}

interface ReferralOption {
  id: ReferralSourceId;
  label: string;
  icon: ReactNode;
}

interface AgentOption {
  id: AgentId;
  label: string;
  badgeText: string;
  icon: ReactNode;
  previewLogo: ReactNode;
  stepTwoLabel: string;
  ctaLabel: string;
  actionKind: "external" | "deeplink" | "copy";
  href?: string;
  copyValue: string;
  commandSnippet?: string;
  toastText: string;
}

const MCP_URL = "https://app.mybonsai.space/mcp";

const STARTER_FOLDERS: ReadonlyArray<StarterFolderDef> = [
  {
    id: "past-year-papers",
    name: "Past Year Papers",
    shortLabel: "Past Papers",
    pillClass: "bg-sky-500/15 text-sky-500 border-sky-500/25",
    iconColorClass: "text-sky-500",
  },
  {
    id: "grading-rubrics",
    name: "Grading Rubrics",
    shortLabel: "Rubrics",
    pillClass: "bg-primary-soft text-primary-text border-primary-border",
    iconColorClass: "text-primary-text",
  },
  {
    id: "lecture-notes",
    name: "Lecture Notes",
    shortLabel: "Notes",
    pillClass: "bg-amber-500/15 text-amber-500 border-amber-500/25",
    iconColorClass: "text-amber-500",
  },
  {
    id: "sample-solutions",
    name: "Sample Solutions",
    shortLabel: "Solutions",
    pillClass: "bg-violet-500/15 text-violet-500 border-violet-500/25",
    iconColorClass: "text-violet-500",
  },
  {
    id: "formula-sheets",
    name: "Formula Sheets",
    shortLabel: "Formulas",
    pillClass: "bg-rose-500/15 text-rose-500 border-rose-500/25",
    iconColorClass: "text-rose-500",
  },
];

const STARTER_FOLDER_MAP = new Map<FileCategoryId, StarterFolderDef>(
  STARTER_FOLDERS.map((item) => [item.id, item]),
);

const SPACE_PRESETS: ReadonlyArray<{
  id: SpacePresetId;
  label: string;
  description: string;
  folders: Array<Exclude<FileCategoryId, "general">>;
}> = [
  {
    id: "exam-prep",
    label: "Exam Prep",
    description: "Past papers, rubrics & notes",
    folders: ["past-year-papers", "grading-rubrics", "lecture-notes"],
  },
  {
    id: "coursework",
    label: "Coursework & Labs",
    description: "Rubrics, notes & solutions",
    folders: ["grading-rubrics", "lecture-notes", "sample-solutions"],
  },
  {
    id: "quantitative",
    label: "STEM & Problem Sets",
    description: "Past papers, formulas & solutions",
    folders: ["past-year-papers", "formula-sheets", "sample-solutions"],
  },
  {
    id: "custom",
    label: "Custom selection",
    description: "Pick your own folders below",
    folders: ["past-year-papers", "grading-rubrics"],
  },
];

const QUICK_SPACE_SUGGESTIONS: ReadonlyArray<{ name: string; icon: string }> = [
  { name: "Organic Chemistry", icon: "🧪" },
  { name: "Linear Algebra", icon: "📐" },
  { name: "Computer Systems", icon: "💻" },
  { name: "Cell Biology", icon: "🧬" },
];

const SAMPLE_FILE_BY_FOLDER: Record<FileCategoryId, Omit<StagedFile, "id">> = {
  "past-year-papers": {
    name: "2024_Final_Exam_Paper.pdf",
    size: 1_842_100,
    category: "past-year-papers",
    mimeType: "application/pdf",
    isSample: true,
  },
  "grading-rubrics": {
    name: "Final_Exam_Grading_Rubric.pdf",
    size: 428_500,
    category: "grading-rubrics",
    mimeType: "application/pdf",
    isSample: true,
  },
  "lecture-notes": {
    name: "Week_09_Lecture_Summary.pdf",
    size: 2_310_400,
    category: "lecture-notes",
    mimeType: "application/pdf",
    isSample: true,
  },
  "sample-solutions": {
    name: "Midterm_Worked_Solutions.pdf",
    size: 1_120_800,
    category: "sample-solutions",
    mimeType: "application/pdf",
    isSample: true,
  },
  "formula-sheets": {
    name: "Exam_Formula_Sheet.pdf",
    size: 312_400,
    category: "formula-sheets",
    mimeType: "application/pdf",
    isSample: true,
  },
  general: {
    name: "Course_Syllabus.pdf",
    size: 524_000,
    category: "general",
    mimeType: "application/pdf",
    isSample: true,
  },
};

function getStagedFileExtLabel(filename: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0 || dot === filename.length - 1) return "FILE";
  return filename.slice(dot + 1, dot + 5).toUpperCase();
}

function encodeBase64(value: string): string {
  try {
    return btoa(unescape(encodeURIComponent(value)));
  } catch {
    return btoa(value);
  }
}

/* Crisp platform brand marks for "How did you hear about us?" */
function XPlatformLogo() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function RedditLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12.2" r="9.6" fill="#FFFFFF" />
      <path
        fill="#FF4500"
        d="M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z"
      />
    </svg>
  );
}

function YouTubeLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#FF0000"
        d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"
      />
      <path fill="#FFFFFF" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

function TikTokLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <path
        fill="#25F4EE"
        d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"
        transform="translate(-0.75 -0.65)"
      />
      <path
        fill="#FE2C55"
        d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"
        transform="translate(0.75 0.65)"
      />
      <path
        fill="currentColor"
        d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"
      />
    </svg>
  );
}

function InstagramLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <defs>
        <radialGradient
          id="ig-official-grad"
          cx="30%"
          cy="107%"
          r="150%"
        >
          <stop offset="0%" stopColor="#fdf497" />
          <stop offset="5%" stopColor="#fdf497" />
          <stop offset="45%" stopColor="#fd5949" />
          <stop offset="60%" stopColor="#d6249f" />
          <stop offset="90%" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      <path
        fill="url(#ig-official-grad)"
        d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"
      />
    </svg>
  );
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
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

function DiscordLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#5865F2"
        d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"
      />
    </svg>
  );
}

function ClaudeMascotIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 7h14v7H5V7zm-2 3h2v3H3v-3zm16 0h2v3h-2v-3zM8 9.5v2h2v-2H8zm6 0v2h2v-2h-2zM7 14h2v3H7v-3zm4 0h2v3h-2v-3zm4 0h2v3h-2v-3z" />
    </svg>
  );
}

const REFERRAL_OPTIONS: ReadonlyArray<ReferralOption> = [
  { id: "x", label: "X / Twitter", icon: <XPlatformLogo /> },
  { id: "reddit", label: "Reddit", icon: <RedditLogo /> },
  { id: "youtube", label: "YouTube", icon: <YouTubeLogo /> },
  { id: "tiktok", label: "TikTok", icon: <TikTokLogo /> },
  { id: "instagram", label: "Instagram", icon: <InstagramLogo /> },
  { id: "google", label: "Google", icon: <GoogleLogo /> },
  { id: "discord", label: "Discord", icon: <DiscordLogo /> },
  {
    id: "ai",
    label: "ChatGPT / AI",
    icon: (
      <img
        src="/logos/openai.svg"
        alt=""
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0 object-contain dark:invert"
      />
    ),
  },
  {
    id: "friend",
    label: "Friend / Classmate",
    icon: <Users className="h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />,
  },
  {
    id: "other",
    label: "Other",
    icon: <MessageCircle className="h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />,
  },
];

function StepBadge({ number, done }: { number: number; done?: boolean }) {
  return (
    <span
      className={cn(
        "mt-[1px] inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md border text-[11px] font-medium tabular-nums transition-colors",
        done
          ? "border-primary-border bg-primary-soft text-primary-text"
          : "border-border-strong bg-surface-elevated text-secondary",
      )}
    >
      {done ? <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" /> : number}
    </span>
  );
}

function CompactIconPopover({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"emoji" | "icons">("emoji");
  const wrapRef = useRef<HTMLDivElement>(null);

  useDismissable({
    open,
    refs: [wrapRef],
    onClose: () => setOpen(false),
    stopEscapePropagation: true,
  });

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Choose space icon"
        aria-expanded={open}
        title="Choose icon"
        className={cn(
          "flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-lg border bg-surface-elevated text-foreground transition-colors hover:border-border-focus hover:bg-surface-hover",
          open ? "border-primary-border ring-2 ring-primary-soft" : "border-border-strong",
        )}
      >
        <SpaceIcon
          icon={value}
          className="h-[18px] w-[18px]"
          emojiClassName="text-[18px] leading-none"
          showFallbackFolder
        />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Pick space icon"
          className="actions-menu-surface absolute top-[calc(100%+8px)] left-0 z-50 w-[264px] rounded-2xl border border-border-strong bg-surface-elevated p-2.5 shadow-xl"
        >
          <div className="mb-2 flex items-center">
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setTab("emoji")}
                className={cn(
                  "cursor-pointer rounded-md border-0 px-2 py-0.5 text-[11px] font-medium transition-colors",
                  tab === "emoji"
                    ? "bg-surface-elevated text-foreground shadow-2xs"
                    : "bg-transparent text-secondary hover:text-foreground",
                )}
              >
                Emoji
              </button>
              <button
                type="button"
                onClick={() => setTab("icons")}
                className={cn(
                  "cursor-pointer rounded-md border-0 px-2 py-0.5 text-[11px] font-medium transition-colors",
                  tab === "icons"
                    ? "bg-surface-elevated text-foreground shadow-2xs"
                    : "bg-transparent text-secondary hover:text-foreground",
                )}
              >
                Icons
              </button>
            </div>
          </div>

          {tab === "emoji" ? (
            <div className="grid grid-cols-6 gap-1">
              {SPACE_EMOJI_PRESETS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onChange(emoji);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex h-8 w-full cursor-pointer items-center justify-center rounded-md border text-[16px] leading-none transition-colors",
                    value === emoji
                      ? "border-primary-border bg-primary-soft"
                      : "border-transparent bg-transparent hover:bg-surface-hover",
                  )}
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-1">
              {SPACE_BUILTIN_ICONS.map(({ id, label, Component }) => (
                <button
                  key={id}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => {
                    onChange(id);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex h-8 w-full cursor-pointer items-center justify-center rounded-md border transition-colors",
                    value === id
                      ? "border-primary-border bg-primary-soft text-primary-text"
                      : "border-transparent bg-transparent text-secondary hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  <Component className="h-4 w-4" trigger="parent" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function AgentDropdown({
  value,
  options,
  onChange,
}: {
  value: AgentId;
  options: ReadonlyArray<AgentOption>;
  onChange: (next: AgentId) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useDismissable({
    open,
    refs: [wrapRef],
    onClose: () => setOpen(false),
    stopEscapePropagation: true,
  });

  const selected = options.find((item) => item.id === value) ?? options[0];

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        data-testid="onboarding-agent-select"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface-elevated px-3.5 text-left text-[14px] font-medium text-foreground transition-colors hover:border-border-hover hover:bg-surface-hover focus:border-border-focus focus:outline-none"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center">
            {selected.icon}
          </span>
          <span className="truncate">{selected.label}</span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Choose your AI agent"
          className="actions-menu-surface absolute top-[calc(100%+6px)] right-0 left-0 z-50 max-h-60 overflow-y-auto rounded-xl border border-border-strong bg-surface-elevated p-1 shadow-xl"
        >
          {options.map((opt) => {
            const isSelected = opt.id === value;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg border-0 px-2.5 py-2 text-left text-[13px] transition-colors",
                  isSelected
                    ? "bg-primary-soft font-medium text-primary-text"
                    : "bg-transparent text-foreground hover:bg-surface-hover",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                    {opt.icon}
                  </span>
                  <span className="truncate">{opt.label}</span>
                  <span className="shrink-0 text-[11px] font-normal text-muted-foreground">
                    {opt.badgeText}
                  </span>
                </span>
                {isSelected ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function categoryMeta(category: FileCategoryId): {
  label: string;
  pillClass: string;
} {
  const found = STARTER_FOLDER_MAP.get(category);
  if (found) {
    return {
      label: found.shortLabel,
      pillClass: found.pillClass,
    };
  }
  return {
    label: "General",
    pillClass: "bg-[#262629] text-[#a3a3a3] border-[#38383c]",
  };
}

function LiveWorkspacePreview({
  step,
  spaceName,
  spaceIcon,
  selectedFolders,
  files,
  selectedAgent,
  agentConnected,
}: {
  step: OnboardingStep;
  spaceName: string;
  spaceIcon: string;
  selectedFolders: Array<Exclude<FileCategoryId, "general">>;
  files: StagedFile[];
  selectedAgent: AgentOption;
  agentConnected: boolean;
}) {
  const hasNamedSpace = spaceName.trim().length > 0;
  const displaySpaceName = hasNamedSpace ? spaceName.trim() : "My First Space";
  const showFiles = files.length > 0;
  const showFolders = !showFiles && step >= 3;

  const folderRows = useMemo(
    () =>
      selectedFolders.slice(0, 5).map((folderId) => {
        const def = STARTER_FOLDER_MAP.get(folderId)!;
        return {
          key: folderId,
          name: def.name,
          iconColorClass: def.iconColorClass,
        };
      }),
    [selectedFolders],
  );

  const fileRows = useMemo(
    () =>
      files.slice(0, 5).map((file) => {
        const meta = categoryMeta(file.category);
        return {
          key: file.id,
          name: file.name,
          size: formatBytes(file.size),
          folderLabel: meta.label,
          pillClass: meta.pillClass,
        };
      }),
    [files],
  );

  const activeRowCount = showFiles
    ? fileRows.length
    : showFolders
      ? folderRows.length
      : 0;
  const skeletonCount = Math.max(0, 5 - activeRowCount);

  return (
    <div className="relative flex w-full max-w-[560px] flex-col pl-4 md:pl-6 md:-mr-28">
      {/* Live miniature of Bonsai's actual 2-pane UI (Sidebar + Space Drive Canvas) */}
      <div className="dia-bleed-window onboarding-preview-window relative overflow-hidden rounded-2xl bg-background text-foreground">
        <div className="grid min-h-[410px] grid-cols-[172px_minmax(0,1fr)]">
          {/* MINI REAL BONSAI SIDEBAR */}
          <aside className="flex flex-col border-r border-border bg-surface">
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
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold text-white transition-colors",
                    step === 5 && agentConnected ? "bg-primary" : "bg-primary/95",
                  )}
                >
                  <Plus className="h-2.5 w-2.5" strokeWidth={2.5} />
                  <span>{step === 4 ? "Upload" : "New"}</span>
                </span>
              </div>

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

            <div className="flex-1 space-y-2 px-2 py-2">
              <div className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium text-secondary">
                <BarChart3 className="h-3 w-3 shrink-0" />
                <span>Study &amp; Growth</span>
              </div>

              <div className="space-y-1">
                {step === 1 && !hasNamedSpace ? (
                  <div className="px-2 py-1">
                    <div className="h-2 w-24 rounded-full bg-foreground/10" />
                  </div>
                ) : (
                  <div className="mcp-row-enter flex items-center gap-1.5 px-2 text-[9px] font-semibold tracking-[0.05em] text-muted-foreground uppercase">
                    <SpaceIcon
                      icon={spaceIcon}
                      className="h-3 w-3 shrink-0"
                      emojiClassName="text-[11px] leading-none"
                      showFallbackFolder
                    />
                    <span className="truncate">{displaySpaceName}</span>
                  </div>
                )}

                {step >= 3
                  ? folderRows.slice(0, 4).map((row, idx) => (
                      <div
                        key={`side-${row.key}`}
                        style={{ animationDelay: `${idx * 30}ms` }}
                        className={cn(
                          "mcp-row-enter flex items-center justify-between rounded-md px-2 py-1 text-[10px]",
                          idx === 0
                            ? "bg-surface-active font-semibold text-foreground ring-1 ring-border"
                            : "font-medium text-secondary",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Folder
                            className={cn(
                              "h-3 w-3 shrink-0 opacity-90",
                              row.iconColorClass,
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{row.name}</span>
                        </span>
                        <ChevronRight className="h-2.5 w-2.5 shrink-0 text-muted-foreground" />
                      </div>
                    ))
                  : Array.from({ length: 3 }).map((_, idx) => (
                      <div
                        key={`side-skel-${idx}`}
                        className="flex items-center gap-2 px-2 py-1.5"
                        aria-hidden="true"
                      >
                        <span className="h-2.5 w-2.5 rounded bg-foreground/[0.08]" />
                        <span
                          className="h-2 rounded-full bg-foreground/[0.08]"
                          style={{ width: `${72 - idx * 12}%` }}
                        />
                      </div>
                    ))}
              </div>
            </div>

            <div className="border-t border-border p-2">
              <div className="flex items-center gap-1">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-active text-[10px] ring-1 ring-primary-border">
                  <SpaceIcon
                    icon={spaceIcon}
                    className="h-3 w-3"
                    emojiClassName="text-[11px] leading-none"
                    showFallbackFolder
                  />
                </span>
                <span className="ml-auto flex h-6 w-6 items-center justify-center rounded-md border border-dashed border-border-strong text-muted-foreground">
                  <Plus className="h-2.5 w-2.5" />
                </span>
              </div>
            </div>
          </aside>

          {/* MINI REAL BONSAI SPACE DRIVE CANVAS */}
          <div className="flex min-w-0 flex-col bg-background p-3.5">
            {/* Breadcrumb header */}
            <div className="flex items-center justify-between gap-2 border-b border-border/80 pb-2.5">
              <div className="flex min-w-0 items-center gap-1 text-[10px] text-secondary">
                <Home className="h-3 w-3 shrink-0" />
                <span>Spaces</span>
                <ChevronRight className="h-2.5 w-2.5 shrink-0 opacity-50" />
                {step === 1 && !hasNamedSpace ? (
                  <div
                    className="h-2 w-24 rounded-full bg-foreground/10"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="mcp-row-enter flex min-w-0 items-center gap-1 font-semibold text-foreground">
                    <SpaceIcon
                      icon={spaceIcon}
                      className="h-3 w-3 shrink-0"
                      emojiClassName="text-[11px] leading-none"
                      showFallbackFolder
                    />
                    <span className="truncate">{displaySpaceName}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Section heading */}
            <div className="mt-3 mb-2 flex items-center justify-between text-[8.5px] font-semibold tracking-[0.07em] text-muted-foreground uppercase">
              <span>{showFiles ? `Files (${fileRows.length})` : showFolders ? `Folders (${folderRows.length})` : "Workspace"}</span>
              <span>{showFiles ? "Folder" : "Items"}</span>
            </div>

            {/* Live rows */}
            <div className="divide-y divide-border/70 rounded-xl border border-border bg-surface px-3">
              {showFiles
                ? fileRows.map((row, idx) => (
                    <div
                      key={row.key}
                      style={{ animationDelay: `${idx * 35}ms` }}
                      className="mcp-row-enter flex items-center justify-between gap-2.5 py-2.5 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText
                          className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-foreground">
                          {row.name}
                        </span>
                      </div>
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center rounded-md border px-1.5 py-[2px] text-[9.5px] font-medium leading-tight",
                          row.pillClass,
                        )}
                      >
                        {row.folderLabel}
                      </span>
                    </div>
                  ))
                : null}

              {showFolders
                ? folderRows.map((row, idx) => (
                    <div
                      key={row.key}
                      style={{ animationDelay: `${idx * 35}ms` }}
                      className="mcp-row-enter flex items-center justify-between gap-2.5 py-2.5 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Folder
                          className={cn(
                            "h-3.5 w-3.5 shrink-0 opacity-85",
                            row.iconColorClass,
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-foreground">
                          {row.name}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                        0 files
                      </span>
                    </div>
                  ))
                : null}

              {Array.from({ length: skeletonCount }).map((_, idx) => (
                <div
                  key={`skeleton-${idx}`}
                  className="flex items-center justify-between gap-3 py-3"
                  aria-hidden="true"
                >
                  <div
                    className="h-2 rounded-full bg-foreground/[0.08]"
                    style={{ width: `${56 - idx * 6}%` }}
                  />
                  <div className="h-2 w-10 rounded-full bg-foreground/[0.06]" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function mapAgentToAiProvider(agentId: AgentId): AiProviderId | undefined {
  if (agentId === "claude-web" || agentId === "claude-code") return "claude";
  if (agentId === "chatgpt" || agentId === "codex") return "chatgpt";
  if (agentId === "gemini") return "gemini";
  return undefined;
}

interface OnboardingDraft {
  step: OnboardingStep;
  referralSource: ReferralSourceId | null;
  spaceName: string;
  spaceIcon: string;
  preset: SpacePresetId;
  selectedFolders: Array<Exclude<FileCategoryId, "general">>;
  selectedAgentId: AgentId;
}

function getDraftStorageKey(userId?: string | null): string | null {
  return userId ? `bonsai:onboarding-draft:${userId}` : null;
}

function readOnboardingDraft(userId?: string | null): Partial<OnboardingDraft> | null {
  const key = getDraftStorageKey(userId);
  if (!key) return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeOnboardingDraft(
  userId: string | null | undefined,
  draft: OnboardingDraft,
): void {
  const key = getDraftStorageKey(userId);
  if (!key) return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function clearOnboardingDraft(userId?: string | null): void {
  const key = getDraftStorageKey(userId);
  if (!key) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

export interface OnboardingCompleteResult {
  createdSpaceId?: string | null;
  skipped?: boolean;
}

export interface OnboardingFlowContentProps {
  mode?: "preview" | "live";
  userId?: string | null;
  userName?: string | null;
  progressOffset?: number;
  totalProgressSteps?: number;
  embedded?: boolean;
  onClose: () => void;
  onComplete?: (result: OnboardingCompleteResult) => Promise<void> | void;
  onReplay?: () => void;
}

interface OnboardingDialogProps {
  open: boolean;
  userName?: string | null;
  onOpenChange: (open: boolean) => void;
  onReplay?: () => void;
}

export function OnboardingDialog({
  open,
  userName,
  onOpenChange,
  onReplay,
}: OnboardingDialogProps) {
  return (
    <Dialog
      id="onboarding-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="onboarding-dialog-shell dia-split-shell max-w-[1000px] w-[calc(100%-24px)] sm:w-[calc(100%-40px)] overflow-hidden rounded-3xl p-0"
    >
      <div aria-hidden="true" className="dia-seam-blur" />
      {open ? (
        <OnboardingFlowContent
          mode="preview"
          userName={userName}
          onClose={() => onOpenChange(false)}
          onReplay={onReplay}
        />
      ) : null}
    </Dialog>
  );
}

export function OnboardingFlowContent({
  mode = "preview",
  userId,
  userName,
  progressOffset = 0,
  totalProgressSteps = TOTAL_STEPS,
  embedded = false,
  onClose,
  onComplete,
  onReplay,
}: OnboardingFlowContentProps) {
  const isLive = mode === "live";
  const firstName = userName?.trim().split(/\s+/)[0] || null;
  const initialDraft = useMemo(
    () => (isLive ? readOnboardingDraft(userId) : null),
    // Only hydrate initial state once on mount per userId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, isLive],
  );

  const [step, setStep] = useState<OnboardingStep>(() => {
    const saved = initialDraft?.step;
    return saved && saved >= 1 && saved <= TOTAL_STEPS ? saved : 1;
  });
  const [stepDir, setStepDir] = useState<"forward" | "back">("forward");
  const [referralSource, setReferralSource] = useState<ReferralSourceId | null>(
    () => initialDraft?.referralSource ?? null,
  );
  const [spaceName, setSpaceName] = useState(() => initialDraft?.spaceName ?? "");
  const [spaceIcon, setSpaceIcon] = useState(
    () => initialDraft?.spaceIcon ?? "📚",
  );
  const [preset, setPreset] = useState<SpacePresetId>(
    () => initialDraft?.preset ?? "exam-prep",
  );
  const [selectedFolders, setSelectedFolders] = useState<
    Array<Exclude<FileCategoryId, "general">>
  >(
    () =>
      initialDraft?.selectedFolders ?? [
        "past-year-papers",
        "grading-rubrics",
        "lecture-notes",
      ],
  );

  const [files, setFiles] = useState<StagedFile[]>([]);
  const [draggingFolderId, setDraggingFolderId] =
    useState<FileCategoryId | null>(null);
  const activeBrowseFolderRef = useRef<FileCategoryId>("general");

  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>(
    () => initialDraft?.selectedAgentId ?? "chatgpt",
  );
  const [agentConnected, setAgentConnected] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isLive) return;
    writeOnboardingDraft(userId, {
      step,
      referralSource,
      spaceName,
      spaceIcon,
      preset,
      selectedFolders,
      selectedAgentId,
    });
  }, [
    isLive,
    userId,
    step,
    referralSource,
    spaceName,
    spaceIcon,
    preset,
    selectedFolders,
    selectedAgentId,
  ]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const agentOptions = useMemo<AgentOption[]>(() => {
    const cursorConfig = JSON.stringify({ url: MCP_URL });
    const cursorDeepLink = `cursor://anysphere.cursor-deeplink/mcp/install?name=bonsai&config=${encodeURIComponent(encodeBase64(cursorConfig))}`;
    const claudeCmd = `claude mcp add --transport http --scope user bonsai ${MCP_URL}`;
    const codexCmd = `codex mcp add bonsai --url ${MCP_URL}`;

    return [
      {
        id: "chatgpt",
        label: "ChatGPT",
        badgeText: "Connector",
        icon: (
          <img
            src="/logos/openai.svg"
            alt=""
            aria-hidden="true"
            className="h-4 w-4 object-contain dark:invert"
          />
        ),
        previewLogo: (
          <img
            src="/logos/openai.svg"
            alt=""
            aria-hidden="true"
            className="h-6 w-6 object-contain [html:not([data-theme='light'])_&]:invert"
          />
        ),
        stepTwoLabel: "Click continue and follow your agent’s instructions",
        ctaLabel: "Continue to ChatGPT",
        actionKind: "external",
        href: "https://chatgpt.com/#settings/Connectors",
        copyValue: MCP_URL,
        toastText: "MCP URL copied — paste it in ChatGPT Connectors.",
      },
      {
        id: "claude-web",
        label: "Claude.ai",
        badgeText: "Connector",
        icon: (
          <img
            src="/logos/claude.svg"
            alt=""
            aria-hidden="true"
            className="h-4 w-4 object-contain"
          />
        ),
        previewLogo: (
          <img
            src="/logos/claude.svg"
            alt=""
            aria-hidden="true"
            className="h-6 w-6 object-contain"
          />
        ),
        stepTwoLabel: "Click continue and follow your agent’s instructions",
        ctaLabel: "Continue to Claude.ai",
        actionKind: "external",
        href: "https://claude.ai/settings/connectors",
        copyValue: MCP_URL,
        toastText: "MCP URL copied — paste it in Claude Connectors.",
      },
      {
        id: "claude-code",
        label: "Claude Code",
        badgeText: "CLI",
        icon: <ClaudeMascotIcon className="h-4 w-4 text-[#d97757]" />,
        previewLogo: <ClaudeMascotIcon className="h-6 w-6 text-[#d97757]" />,
        stepTwoLabel: "Run this command in your terminal, then type /mcp",
        ctaLabel: "Copy command",
        actionKind: "copy",
        copyValue: claudeCmd,
        commandSnippet: claudeCmd,
        toastText: "Claude Code MCP command copied.",
      },
      {
        id: "cursor",
        label: "Cursor",
        badgeText: "One-click",
        icon: (
          <img
            src="/logos/cursor.svg"
            alt=""
            aria-hidden="true"
            className="h-4 w-4 object-contain dark:invert"
          />
        ),
        previewLogo: (
          <img
            src="/logos/cursor.svg"
            alt=""
            aria-hidden="true"
            className="h-6 w-6 object-contain [html:not([data-theme='light'])_&]:invert"
          />
        ),
        stepTwoLabel: "Click continue to install Bonsai MCP in Cursor",
        ctaLabel: "Continue to Cursor",
        actionKind: "deeplink",
        href: cursorDeepLink,
        copyValue: MCP_URL,
        toastText: "Opening Cursor to add Bonsai MCP…",
      },
      {
        id: "codex",
        label: "Codex",
        badgeText: "CLI",
        icon: (
          <img
            src="/logos/codex.svg"
            alt=""
            aria-hidden="true"
            className="h-4 w-4 rounded-[3px] object-cover"
          />
        ),
        previewLogo: (
          <img
            src="/logos/codex.svg"
            alt=""
            aria-hidden="true"
            className="h-6 w-6 rounded-[4px] object-cover"
          />
        ),
        stepTwoLabel: "Run this command in your terminal to sign in",
        ctaLabel: "Copy command",
        actionKind: "copy",
        copyValue: codexCmd,
        commandSnippet: codexCmd,
        toastText: "Codex MCP command copied.",
      },
      {
        id: "gemini",
        label: "Gemini",
        badgeText: "Connector",
        icon: (
          <img
            src="/logos/gemini.svg"
            alt=""
            aria-hidden="true"
            className="h-4 w-4 object-contain"
          />
        ),
        previewLogo: (
          <img
            src="/logos/gemini.svg"
            alt=""
            aria-hidden="true"
            className="h-6 w-6 object-contain"
          />
        ),
        stepTwoLabel: "Click continue and follow your agent’s instructions",
        ctaLabel: "Continue to Gemini",
        actionKind: "external",
        href: "https://gemini.google.com/apps",
        copyValue: MCP_URL,
        toastText: "MCP URL copied — paste it in Gemini Connectors.",
      },
      {
        id: "other",
        label: "Other MCP client",
        badgeText: "HTTP",
        icon: <Plug className="h-4 w-4 text-secondary" aria-hidden="true" />,
        previewLogo: <Plug className="h-5 w-5 text-foreground" aria-hidden="true" />,
        stepTwoLabel: "Copy the Streamable HTTP URL into your MCP client",
        ctaLabel: "Copy MCP URL",
        actionKind: "copy",
        copyValue: MCP_URL,
        commandSnippet: MCP_URL,
        toastText: "Bonsai MCP server URL copied.",
      },
    ];
  }, []);

  const selectedAgent =
    agentOptions.find((item) => item.id === selectedAgentId) ?? agentOptions[0];

  const presetOptions = useMemo<ReadonlyArray<SelectOption<SpacePresetId>>>(
    () =>
      SPACE_PRESETS.map((p) => ({
        value: p.id,
        label: p.label,
        description: p.description,
      })),
    [],
  );

  const dropTargetFolders = useMemo<
    Array<{
      id: FileCategoryId;
      name: string;
      iconColorClass: string;
    }>
  >(() => {
    if (selectedFolders.length === 0) {
      return [
        {
          id: "general",
          name: spaceName.trim() || "Space files",
          iconColorClass: "text-secondary",
        },
      ];
    }
    return selectedFolders.map((folderId) => {
      const def = STARTER_FOLDER_MAP.get(folderId)!;
      return {
        id: def.id,
        name: def.name,
        iconColorClass: def.iconColorClass,
      };
    });
  }, [selectedFolders, spaceName]);

  const handleReset = useCallback(() => {
    setStep(1);
    setReferralSource(null);
    setSpaceName("");
    setSpaceIcon("📚");
    setPreset("exam-prep");
    setSelectedFolders(["past-year-papers", "grading-rubrics", "lecture-notes"]);
    setFiles([]);
    setDraggingFolderId(null);
    setSelectedAgentId("chatgpt");
    setAgentConnected(false);
    setCopiedKey(null);
  }, []);

  const handlePresetChange = (nextPreset: SpacePresetId) => {
    setPreset(nextPreset);
    const found = SPACE_PRESETS.find((p) => p.id === nextPreset);
    if (found && nextPreset !== "custom") {
      setSelectedFolders([...found.folders]);
    }
  };

  const toggleFolder = (folderId: Exclude<FileCategoryId, "general">) => {
    setPreset("custom");
    setSelectedFolders((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId],
    );
  };

  const stageIncomingFilesForFolder = useCallback(
    (incoming: FileList | File[], targetFolder: FileCategoryId) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      const nextItems: StagedFile[] = list.map((file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        name: file.name,
        size: file.size,
        category: targetFolder,
        mimeType: file.type || "application/octet-stream",
        file,
      }));

      setFiles((prev) => [...prev, ...nextItems]);
    },
    [],
  );

  const handleDropIntoFolder = (
    event: DragEvent<HTMLDivElement>,
    targetFolder: FileCategoryId,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDraggingFolderId(null);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      stageIncomingFilesForFolder(event.dataTransfer.files, targetFolder);
    }
  };

  const triggerBrowseForFolder = (targetFolder: FileCategoryId) => {
    activeBrowseFolderRef.current = targetFolder;
    fileInputRef.current?.click();
  };

  const handleLoadSamples = () => {
    setFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name));
      const targetIds: FileCategoryId[] =
        selectedFolders.length > 0 ? selectedFolders : ["general"];
      const toAdd = targetIds
        .map((folderId) => SAMPLE_FILE_BY_FOLDER[folderId])
        .filter((sample) => !existingNames.has(sample.name))
        .map((sample, idx) => ({
          ...sample,
          id: `sample-${Date.now()}-${idx}`,
        }));
      return [...prev, ...toAdd];
    });
  };

  const copyValue = async (key: string, value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(message);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      toast.error("Unable to copy to clipboard.");
    }
  };

  const handleAgentPrimaryAction = async () => {
    setAgentConnected(true);
    if (selectedAgent.actionKind === "copy") {
      await copyValue(
        selectedAgent.id,
        selectedAgent.copyValue,
        selectedAgent.toastText,
      );
      return;
    }

    if (selectedAgent.actionKind === "deeplink" && selectedAgent.href) {
      toast.success(selectedAgent.toastText);
      window.location.href = selectedAgent.href;
      return;
    }

    if (selectedAgent.actionKind === "external" && selectedAgent.href) {
      await copyValue(
        selectedAgent.id,
        selectedAgent.copyValue,
        selectedAgent.toastText,
      );
      window.open(selectedAgent.href, "_blank", "noopener,noreferrer");
    }
  };

  const handleSkip = useCallback(async () => {
    if (saving) return;
    if (!isLive) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await updateAccountSettings({
        onboardingCompletedAt: new Date().toISOString(),
        ...(referralSource ? { referralSource } : {}),
      });
      clearOnboardingDraft(userId);
      if (onComplete) {
        await onComplete({ skipped: true });
      } else {
        onClose();
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not finish onboarding.",
      );
      setSaving(false);
    }
  }, [saving, isLive, onClose, referralSource, userId, onComplete]);

  const handleFinish = useCallback(async () => {
    if (saving) return;
    if (!isLive) {
      onClose();
      toast.success("Onboarding preview complete — nothing was saved.", {
        duration: 5000,
        action: onReplay
          ? {
              label: "Replay",
              onClick: onReplay,
            }
          : undefined,
      });
      return;
    }

    setSaving(true);
    let createdSpaceId: string | null = null;
    try {
      const trimmedSpaceName = spaceName.trim();
      const realFiles = files.filter(
        (item): item is StagedFile & { file: File } =>
          !item.isSample && item.file instanceof File,
      );
      const shouldCreateSpace = trimmedSpaceName.length > 0 || realFiles.length > 0;

      if (shouldCreateSpace) {
        const createdSpace = await createFolder({
          name: trimmedSpaceName || "My First Space",
          icon: spaceIcon || null,
        });
        createdSpaceId = createdSpace.id;

        const folderIdByCategory = new Map<FileCategoryId, string>();
        for (const folderId of selectedFolders) {
          const def = STARTER_FOLDER_MAP.get(folderId);
          if (!def) continue;
          try {
            const sub = await createFolder({
              name: def.name,
              parentId: createdSpace.id,
              icon: null,
            });
            folderIdByCategory.set(folderId, sub.id);
          } catch {
            // Continue creating remaining folders even if one fails.
          }
        }

        let uploadedCount = 0;
        for (const item of realFiles) {
          const targetFolderId =
            folderIdByCategory.get(item.category) ?? createdSpace.id;
          try {
            const lowerName = item.file.name.toLowerCase();
            if (lowerName.endsWith(".html") || lowerName.endsWith(".htm")) {
              const html = await item.file.text();
              await createDocument({
                title: item.file.name.replace(/\.(html?|HTML?)$/, ""),
                filename: item.file.name,
                html,
                folderId: targetFolderId,
              });
            } else {
              await uploadFile({
                file: item.file,
                folderId: targetFolderId,
              });
            }
            uploadedCount += 1;
          } catch {
            // Don't block onboarding completion if an individual upload fails.
          }
        }

        if (uploadedCount > 0) {
          toast.success(
            `Created ${createdSpace.name} with ${uploadedCount} ${uploadedCount === 1 ? "file" : "files"}.`,
          );
        } else {
          toast.success(`Created your ${createdSpace.name} Space.`);
        }
      }

      const preferredProvider = mapAgentToAiProvider(selectedAgentId);
      await updateAccountSettings({
        onboardingCompletedAt: new Date().toISOString(),
        ...(referralSource ? { referralSource } : {}),
        ...(preferredProvider ? { preferredAiProvider: preferredProvider } : {}),
      });
      clearOnboardingDraft(userId);

      if (onComplete) {
        await onComplete({ createdSpaceId });
      } else {
        onClose();
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not save your setup.",
      );
      setSaving(false);
    }
  }, [
    saving,
    isLive,
    onClose,
    onReplay,
    spaceName,
    spaceIcon,
    files,
    selectedFolders,
    selectedAgentId,
    referralSource,
    userId,
    onComplete,
  ]);

  const handleAdvance = useCallback(() => {
    if (saving) return;
    if (step < TOTAL_STEPS) {
      setStepDir("forward");
      setStep((prev) =>
        prev < TOTAL_STEPS ? ((prev + 1) as OnboardingStep) : TOTAL_STEPS,
      );
    } else {
      void handleFinish();
    }
  }, [saving, step, handleFinish]);

  // Enter-key shortcut matching the Dia `↵` CTA cue when not interacting with a button/listbox.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Enter" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-enter-advance="true"]')) {
        event.preventDefault();
        handleAdvance();
        return;
      }
      const tag = target.tagName;
      if (
        tag === "BUTTON" ||
        tag === "A" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.getAttribute("role") === "option" ||
        target.getAttribute("role") === "radio"
      ) {
        return;
      }
      event.preventDefault();
      handleAdvance();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAdvance]);

  const effectiveSpaceName = spaceName.trim() || "your Space";
  const currentProgressStep = progressOffset + step;
  const effectiveTotalSteps = Math.max(totalProgressSteps, currentProgressStep);
  const progressPercent = (currentProgressStep / effectiveTotalSteps) * 100;
  const hasEdits =
    step > 1 ||
    referralSource !== null ||
    spaceName.trim().length > 0 ||
    files.length > 0 ||
    agentConnected;

  return (
    <div
      data-testid="onboarding-modal"
      className={cn(
        "relative z-10 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]",
        embedded
          ? "min-h-[580px] md:h-[min(640px,calc(100dvh-72px))]"
          : "md:h-[min(610px,calc(100dvh-48px))]",
      )}
    >
      {/* Top-right floating close / skip button */}
      {!embedded ? (
        <button
          type="button"
          data-testid="onboarding-close-btn"
          aria-label="Close onboarding"
          onClick={() => void handleSkip()}
          disabled={saving}
          className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/35 text-white/80 backdrop-blur-md transition-colors hover:bg-black/55 hover:text-white disabled:opacity-50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}

      {/* LEFT PANEL: Dia-inspired clean editorial one-focus-per-step flow (seamless green blend) */}
      <div
        data-dir={stepDir}
        className="dia-step-stage dia-left-feather flex min-h-0 flex-col overflow-x-hidden px-7 pt-7 pb-6 text-foreground sm:px-9 sm:pt-8 sm:pb-7"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Glowing warm progress pill (Dia-inspired) */}
          <div className="mb-7 flex shrink-0 items-center justify-between gap-3 pr-10 md:pr-0">
            <div className="flex flex-1 items-center gap-3">
              <div
                role="progressbar"
                aria-label="Onboarding progress"
                aria-valuemin={1}
                aria-valuemax={effectiveTotalSteps}
                aria-valuenow={currentProgressStep}
                className="dia-progress-track max-w-[220px] flex-1"
              >
                <div
                  className="dia-progress-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {!isLive && hasEdits ? (
                <button
                  type="button"
                  onClick={handleReset}
                  title="Reset preview"
                  aria-label="Reset preview"
                  className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {step > 1 ? (
              <div className="flex shrink-0 items-center gap-2.5">
                {step === 2 || step === 3 ? (
                  <button
                    type="button"
                    data-testid="onboarding-skip-btn"
                    onClick={() => void handleSkip()}
                    disabled={saving}
                    className="cursor-pointer border-0 bg-transparent px-1 py-1 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                  >
                    Skip for now
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setStepDir("back");
                    setStep((prev) =>
                      prev > 1 ? ((prev - 1) as OnboardingStep) : 1,
                    );
                  }}
                  disabled={saving}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-transparent px-1.5 py-1 text-[12px] font-medium text-secondary transition-colors hover:text-foreground disabled:opacity-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>
              </div>
            ) : null}
          </div>

          {/* STEP 1: HOW DID YOU HEAR ABOUT US? */}
          {step === 1 ? (
            <div key="step-1" className="space-y-6">
              <div className="dia-stagger-1">
                <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-foreground sm:text-[33px]">
                  {firstName ? `Welcome, ${firstName}` : "Welcome to Bonsai"}
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  How did you hear about us? Pick one to help us learn where
                  students find Bonsai.
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="How did you hear about Bonsai?"
                className="dia-stagger-2 flex flex-wrap gap-2"
              >
                {REFERRAL_OPTIONS.map((opt) => {
                  const selected = referralSource === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-enter-advance="true"
                      onClick={() =>
                        setReferralSource((prev) =>
                          prev === opt.id ? null : opt.id,
                        )
                      }
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-[12.5px] font-medium transition-all",
                        selected
                          ? "border-primary-border bg-primary-soft text-primary-text shadow-2xs"
                          : "border-border-strong bg-surface-elevated text-foreground hover:border-border-hover hover:bg-surface-hover",
                      )}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* STEP 2: NAME YOUR FIRST SPACE */}
          {step === 2 ? (
            <div key="step-2" className="space-y-6">
              <div className="dia-stagger-1">
                <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-foreground sm:text-[33px]">
                  What are you studying?
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  Name your first Space after a class, subject, or exam so all
                  your materials stay in one place.
                </p>
              </div>

              <div className="dia-stagger-2 space-y-3">
                <div className="flex items-center gap-2">
                  <CompactIconPopover value={spaceIcon} onChange={setSpaceIcon} />
                  <input
                    id="onboarding-space-name"
                    data-autofocus
                    autoFocus
                    type="text"
                    value={spaceName}
                    onChange={(event) => setSpaceName(event.target.value)}
                    placeholder="e.g. Organic Chemistry, Finals..."
                    maxLength={80}
                    className="h-[42px] min-w-0 flex-1 rounded-lg border border-border-strong bg-surface-elevated px-3 text-[13.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-border-hover focus:border-primary"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SPACE_SUGGESTIONS.map((item) => {
                    const active = spaceName.trim() === item.name;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        data-enter-advance="true"
                        onClick={() => {
                          setSpaceName(item.name);
                          setSpaceIcon(item.icon);
                        }}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors",
                          active
                            ? "border-primary-border bg-primary-soft text-primary-text"
                            : "border-border bg-surface-sub text-secondary hover:border-border-strong hover:text-foreground",
                        )}
                      >
                        <span aria-hidden="true">{item.icon}</span>
                        <span>{item.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {/* STEP 3: CHOOSE FOLDERS TO INCLUDE */}
          {step === 3 ? (
            <div key="step-3" className="space-y-6">
              <div className="dia-stagger-1">
                <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-foreground sm:text-[33px]">
                  Choose folders to include
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  Pick a preset or toggle the folders you want ready inside{" "}
                  <span className="font-medium text-foreground">
                    {effectiveSpaceName}
                  </span>
                  .
                </p>
              </div>

              <div className="dia-stagger-2 space-y-3.5">
                <Select
                  value={preset}
                  onValueChange={handlePresetChange}
                  options={presetOptions}
                  ariaLabel="Space folder preset"
                  testId="onboarding-preset-select"
                  className="[&_button]:h-[42px] [&_button]:rounded-lg [&_button]:bg-surface-elevated"
                />

                <div className="flex flex-wrap gap-2">
                  {STARTER_FOLDERS.map((folder) => {
                    const checked = selectedFolders.includes(folder.id);
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        aria-pressed={checked}
                        data-enter-advance="true"
                        onClick={() => toggleFolder(folder.id)}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] font-medium transition-colors",
                          checked
                            ? "border-primary-border bg-primary-soft text-primary-text"
                            : "border-border-strong bg-surface-sub text-secondary hover:border-border-hover hover:text-foreground",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-3.5 w-3.5 items-center justify-center rounded-[4px] border transition-colors",
                            checked
                              ? "border-primary bg-primary text-white"
                              : "border-border-strong bg-transparent",
                          )}
                        >
                          {checked ? (
                            <Check
                              className="h-2.5 w-2.5"
                              strokeWidth={3}
                              aria-hidden="true"
                            />
                          ) : null}
                        </span>
                        <span>{folder.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {/* STEP 4: DIRECT PER-FOLDER DROP BOXES */}
          {step === 4 ? (
            <div key="step-4" className="flex min-h-0 flex-1 flex-col gap-3.5">
              <div className="dia-stagger-1 flex shrink-0 items-start justify-between gap-3">
                <div>
                  <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-foreground sm:text-[33px]">
                    Add files to {effectiveSpaceName}
                  </h2>
                  <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                    Drop files straight into each folder below, or click a box
                    to browse.
                  </p>
                </div>
              </div>

              <div className="dia-stagger-2 library-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5 pb-1">
                {dropTargetFolders.map((folder) => {
                  const folderFiles = files.filter(
                    (item) => item.category === folder.id,
                  );
                  const isOver = draggingFolderId === folder.id;

                  return (
                    <div
                      key={folder.id}
                      data-testid={`onboarding-folder-dropzone-${folder.id}`}
                      onDragOver={(event) => {
                        event.preventDefault();
                        if (draggingFolderId !== folder.id) {
                          setDraggingFolderId(folder.id);
                        }
                      }}
                      onDragLeave={(event) => {
                        event.preventDefault();
                        if (
                          !event.currentTarget.contains(
                            event.relatedTarget as Node | null,
                          )
                        ) {
                          setDraggingFolderId((curr) =>
                            curr === folder.id ? null : curr,
                          );
                        }
                      }}
                      onDrop={(event) => handleDropIntoFolder(event, folder.id)}
                      className={cn(
                        "rounded-2xl border p-2 transition-colors",
                        isOver
                          ? "border-primary bg-primary-soft/60"
                          : folderFiles.length > 0
                            ? "border-border-strong bg-surface-sub"
                            : "border-dashed border-border-strong bg-surface-sub hover:border-border-hover",
                      )}
                    >
                      {/* Folder drop box header (clickable to browse) */}
                      <button
                        type="button"
                        onClick={() => triggerBrowseForFolder(folder.id)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border-0 bg-surface-elevated/65 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover/80"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface">
                            <Folder
                              className={cn("h-3.5 w-3.5", folder.iconColorClass)}
                              aria-hidden="true"
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[13px] font-medium text-foreground">
                                {folder.name}
                              </span>
                              {folderFiles.length > 0 ? (
                                <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-[1px] text-[10px] font-medium text-primary-text tabular-nums">
                                  {folderFiles.length}
                                </span>
                              ) : null}
                            </div>
                            <p className="m-0 truncate text-[11px] text-muted-foreground">
                              {isOver
                                ? `Release to drop into ${folder.name}`
                                : folderFiles.length > 0
                                  ? "Drop more files or click to add"
                                  : "Drop PDFs, slides, or notes here"}
                            </p>
                          </div>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-strong bg-surface px-2 py-1 text-[11px] font-medium text-secondary">
                          <Upload className="h-3 w-3" aria-hidden="true" />
                          <span>Add</span>
                        </span>
                      </button>

                      {/* Staged files inside this folder */}
                      {folderFiles.length > 0 ? (
                        <div className="mt-1.5 space-y-1">
                          {folderFiles.map((file) => (
                            <div
                              key={file.id}
                              className="flex items-center gap-2 rounded-lg border border-border/80 bg-surface px-2.5 py-1.5"
                            >
                              <span className="shrink-0 rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-muted-foreground">
                                {getStagedFileExtLabel(file.name)}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
                                {file.name}
                              </span>
                              <span className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums">
                                {formatBytes(file.size)}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${file.name}`}
                                onClick={() =>
                                  setFiles((prev) =>
                                    prev.filter((item) => item.id !== file.id),
                                  )
                                }
                                className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {!isLive && files.length === 0 ? (
                <div className="flex shrink-0 justify-end">
                  <button
                    type="button"
                    data-testid="onboarding-load-samples-btn"
                    onClick={handleLoadSamples}
                    className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent px-1 py-0.5 text-[11.5px] font-medium text-secondary transition-colors hover:text-foreground"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>Fill with sample files</span>
                  </button>
                </div>
              ) : null}

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={DRIVE_FILE_ACCEPT}
                hidden
                onChange={(event) => {
                  if (event.target.files) {
                    stageIncomingFilesForFolder(
                      event.target.files,
                      activeBrowseFolderRef.current,
                    );
                  }
                  event.target.value = "";
                }}
              />
            </div>
          ) : null}

          {/* STEP 5: CONNECT AGENT TO MCP (mirrors Notion reference) */}
          {step === 5 ? (
            <div key="step-5" className="space-y-6">
              <div className="dia-stagger-1">
                <h2 className="font-editorial m-0 text-[30px] leading-[1.12] font-semibold text-foreground sm:text-[33px]">
                  Let your agent study with you
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  Your agent can read your files, build practice quizzes, and
                  check rubrics in Bonsai. Just chat with it like usual.
                </p>
              </div>

              <div className="dia-stagger-2 space-y-6">
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <StepBadge number={1} />
                  <span className="text-[13.5px] leading-[1.45] font-medium text-foreground">
                    What&apos;s your favorite agent?
                  </span>
                </div>

                <div className="pl-[32px]">
                  <AgentDropdown
                    value={selectedAgentId}
                    options={agentOptions}
                    onChange={(nextId) => {
                      setSelectedAgentId(nextId);
                      setAgentConnected(false);
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <StepBadge number={2} done={agentConnected} />
                  <span className="text-[13.5px] leading-[1.45] font-medium text-foreground">
                    {selectedAgent.stepTwoLabel}
                  </span>
                </div>

                <div className="space-y-2.5 pl-[32px]">
                  {selectedAgent.commandSnippet ? (
                    <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-sub px-3 py-2">
                      <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-secondary">
                        {selectedAgent.commandSnippet}
                      </code>
                      <button
                        type="button"
                        aria-label="Copy snippet"
                        onClick={() =>
                          void copyValue(
                            `inline-${selectedAgent.id}`,
                            selectedAgent.copyValue,
                            selectedAgent.toastText,
                          )
                        }
                        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                      >
                        {copiedKey === `inline-${selectedAgent.id}` ? (
                          <Check
                            className="h-3.5 w-3.5 text-primary-text"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    data-testid="onboarding-agent-cta"
                    onClick={() => void handleAgentPrimaryAction()}
                    className={cn(
                      "flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border text-[13.5px] font-medium transition-colors",
                      agentConnected
                        ? "border-primary-border bg-primary-soft text-primary-text"
                        : "border-border-strong bg-surface-elevated text-foreground hover:border-border-hover hover:bg-surface-hover",
                    )}
                  >
                    {copiedKey === selectedAgent.id ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Copied to clipboard</span>
                      </>
                    ) : (
                      <span>{selectedAgent.ctaLabel}</span>
                    )}
                  </button>

                  {selectedAgent.actionKind === "external" ? (
                    <div className="flex items-center justify-between gap-2 px-0.5 text-[11.5px] text-muted-foreground">
                      <span className="truncate font-mono">{MCP_URL}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyValue(
                            `url-${selectedAgent.id}`,
                            MCP_URL,
                            "MCP URL copied.",
                          )
                        }
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[11.5px] font-medium text-secondary transition-colors hover:text-foreground"
                      >
                        {copiedKey === `url-${selectedAgent.id}` ? (
                          <>
                            <Check
                              className="h-3 w-3 text-primary-text"
                              aria-hidden="true"
                            />
                            <span className="text-primary-text">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            <span>Copy URL</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* PINNED BOTTOM DIA-STYLE CTA FOOTER */}
        <div
          key={`cta-step-${step}`}
          className="dia-stagger-3 mt-5 flex shrink-0 flex-col gap-2.5 pt-2"
        >
          {step === 4 && files.length === 0 ? (
            <div className="flex items-center justify-between text-[12px] text-muted-foreground">
              <span>You can always drag files in later.</span>
              <button
                type="button"
                onClick={() => {
                  setStepDir("forward");
                  setStep(5);
                }}
                disabled={saving}
                className="cursor-pointer border-0 bg-transparent p-0 font-medium text-secondary transition-colors hover:text-foreground"
              >
                Skip upload
              </button>
            </div>
          ) : null}

          {step < TOTAL_STEPS ? (
            <button
              type="button"
              data-testid="onboarding-next-btn"
              onClick={handleAdvance}
              disabled={saving}
              className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>Next</span>
              <CornerDownLeft className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="onboarding-finish-btn"
              onClick={() => void handleFinish()}
              disabled={saving}
              className="dia-cta-btn inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Setting up workspace…</span>
                </>
              ) : (
                <>
                  <span>Finish setup</span>
                  <CornerDownLeft className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* RIGHT PANEL: Centered preview with visible floating agent badge on Step 5 */}
      <div className="dia-stage-backdrop relative hidden items-center justify-center overflow-hidden py-8 pr-0 pl-4 md:flex">
        <LiveWorkspacePreview
          step={step}
          spaceName={spaceName}
          spaceIcon={spaceIcon}
          selectedFolders={selectedFolders}
          files={files}
          selectedAgent={selectedAgent}
          agentConnected={agentConnected}
        />

        {/* Floating pointer cursor + selected agent emblem anchored inside the visible right panel */}
        {step === 5 ? (
          <div
            key={selectedAgent.id}
            aria-hidden="true"
            className="onboarding-agent-float pointer-events-none absolute right-8 bottom-14 z-20 flex items-start"
          >
            <svg
              width="20"
              height="22"
              viewBox="0 0 20 22"
              fill="none"
              className="-mr-1.5 -mt-2 drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
            >
              <path
                d="M2.2 1.8L16.8 10.6L10.3 12.1L7.3 18.2L2.2 1.8Z"
                fill="#ffffff"
                stroke="#171819"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-border-strong bg-surface-elevated shadow-[0_12px_28px_rgba(0,0,0,0.28)]">
              {selectedAgent.previewLogo}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
