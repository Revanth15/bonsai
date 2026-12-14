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
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  FileText,
  Folder,
  MessageCircle,
  Plug,
  RotateCcw,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  SpaceIcon,
  SPACE_BUILTIN_ICONS,
  SPACE_EMOJI_PRESETS,
} from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select, type SelectOption } from "@/components/ui/select";
import { useDismissable } from "@/hooks/use-dismissable";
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
    pillClass: "bg-[#24324a]/90 text-[#8ab4f8] border-[#33486b]/80",
    iconColorClass: "text-[#8ab4f8]",
  },
  {
    id: "grading-rubrics",
    name: "Grading Rubrics",
    shortLabel: "Rubrics",
    pillClass: "bg-[#1d372b]/90 text-[#6ee7b7] border-[#28503e]/80",
    iconColorClass: "text-[#6ee7b7]",
  },
  {
    id: "lecture-notes",
    name: "Lecture Notes",
    shortLabel: "Notes",
    pillClass: "bg-[#3d3019]/90 text-[#fcd34d] border-[#594622]/80",
    iconColorClass: "text-[#fcd34d]",
  },
  {
    id: "sample-solutions",
    name: "Sample Solutions",
    shortLabel: "Solutions",
    pillClass: "bg-[#312344]/90 text-[#c4b5fd] border-[#483463]/80",
    iconColorClass: "text-[#c4b5fd]",
  },
  {
    id: "formula-sheets",
    name: "Formula Sheets",
    shortLabel: "Formulas",
    pillClass: "bg-[#3f232c]/90 text-[#fda4af] border-[#5d3340]/80",
    iconColorClass: "text-[#fda4af]",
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
    <div className="relative flex w-full max-w-[396px] flex-col">
      {/* Clean floating miniature macOS window (no redundant columns, no footer bar) */}
      <div className="onboarding-preview-window relative overflow-hidden rounded-2xl border border-white/10 bg-[#171819] text-[#ededed] shadow-[0_28px_64px_-16px_rgba(0,0,0,0.62),0_4px_18px_rgba(0,0,0,0.36)]">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/90" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/90" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/90" />
            </div>

            {step === 1 && !hasNamedSpace ? (
              <div className="h-2.5 w-28 rounded-full bg-white/[0.11]" aria-hidden="true" />
            ) : (
              <div className="mcp-row-enter flex min-w-0 items-center gap-1.5 rounded-md bg-white/[0.06] px-2 py-0.5 text-[11.5px] font-medium text-white/90">
                <SpaceIcon
                  icon={spaceIcon}
                  className="h-3 w-3 shrink-0"
                  emojiClassName="text-[12px] leading-none"
                  showFallbackFolder
                />
                <span className="truncate">{displaySpaceName}</span>
              </div>
            )}
          </div>

          <span
            className={cn(
              "inline-flex shrink-0 items-center rounded-md px-2.5 py-1 text-[10.5px] font-semibold text-white transition-colors",
              step === 5 && agentConnected ? "bg-[#2ea06a]" : "bg-[#2ea06a]/90",
            )}
          >
            {step === 4 ? "Upload" : "New"}
          </span>
        </div>

        {/* Clean 2-column header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-2 text-[10.5px] font-medium text-white/40">
          <span>Name</span>
          <span>{showFiles ? "Folder" : "Items"}</span>
        </div>

        {/* Clean minimal rows */}
        <div className="divide-y divide-white/[0.05] px-4 pt-1 pb-3">
          {showFiles
            ? fileRows.map((row, idx) => (
                <div
                  key={row.key}
                  style={{ animationDelay: `${idx * 35}ms` }}
                  className="mcp-row-enter flex items-center justify-between gap-3 py-2.5 text-[11.5px]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText
                      className="h-3.5 w-3.5 shrink-0 text-white/45"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium text-white/90">
                      {row.name}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center rounded-md border px-2 py-[2px] text-[10px] font-medium leading-tight",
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
                  className="mcp-row-enter flex items-center justify-between gap-3 py-2.5 text-[11.5px]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Folder
                      className={cn("h-3.5 w-3.5 shrink-0 opacity-85", row.iconColorClass)}
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium text-white/90">
                      {row.name}
                    </span>
                  </div>
                  <span className="shrink-0 text-[10.5px] text-white/35 tabular-nums">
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
                className="h-2 rounded-full bg-white/[0.08]"
                style={{ width: `${56 - idx * 6}%` }}
              />
              <div className="h-2 w-10 rounded-full bg-white/[0.06]" />
            </div>
          ))}
        </div>

        {/* Floating pointer cursor + selected agent emblem on Step 5 (matches reference) */}
        {step === 5 ? (
          <div
            key={selectedAgent.id}
            aria-hidden="true"
            className="onboarding-agent-float pointer-events-none absolute right-8 bottom-7 flex items-start"
          >
            <svg
              width="20"
              height="22"
              viewBox="0 0 20 22"
              fill="none"
              className="-mr-1.5 -mt-2 drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]"
            >
              <path
                d="M2.2 1.8L16.8 10.6L10.3 12.1L7.3 18.2L2.2 1.8Z"
                fill="#ffffff"
                stroke="#171819"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-[#1e1f22]/95 shadow-[0_12px_28px_rgba(0,0,0,0.65)] ring-1 ring-black/40">
              {selectedAgent.previewLogo}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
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
      className="onboarding-dialog-shell max-w-[940px] w-[calc(100%-24px)] sm:w-[calc(100%-40px)] overflow-hidden rounded-3xl border border-border-strong bg-surface p-0"
    >
      {open ? (
        <OnboardingFlowContent
          userName={userName}
          onClose={() => onOpenChange(false)}
          onReplay={onReplay}
        />
      ) : null}
    </Dialog>
  );
}

function OnboardingFlowContent({
  userName,
  onClose,
  onReplay,
}: {
  userName?: string | null;
  onClose: () => void;
  onReplay?: () => void;
}) {
  const firstName = userName?.trim().split(/\s+/)[0] || null;

  // All onboarding state is local-only (unsaved) so the design can be replayed & refined freely.
  const [step, setStep] = useState<OnboardingStep>(1);
  const [referralSource, setReferralSource] = useState<ReferralSourceId | null>(
    null,
  );
  const [spaceName, setSpaceName] = useState("");
  const [spaceIcon, setSpaceIcon] = useState("📚");
  const [preset, setPreset] = useState<SpacePresetId>("exam-prep");
  const [selectedFolders, setSelectedFolders] = useState<
    Array<Exclude<FileCategoryId, "general">>
  >(["past-year-papers", "grading-rubrics", "lecture-notes"]);

  const [files, setFiles] = useState<StagedFile[]>([]);
  const [draggingFolderId, setDraggingFolderId] =
    useState<FileCategoryId | null>(null);
  const activeBrowseFolderRef = useRef<FileCategoryId>("general");

  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>("chatgpt");
  const [agentConnected, setAgentConnected] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<number | null>(null);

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
            className="h-6 w-6 object-contain invert"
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
            className="h-6 w-6 object-contain invert"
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
        previewLogo: <Plug className="h-5 w-5 text-white/90" aria-hidden="true" />,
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

  const handleFinish = () => {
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
  };

  const effectiveSpaceName = spaceName.trim() || "your Space";
  const progressPercent = (step / TOTAL_STEPS) * 100;
  const hasEdits =
    step > 1 ||
    referralSource !== null ||
    spaceName.trim().length > 0 ||
    files.length > 0 ||
    agentConnected;

  return (
    <div
      data-testid="onboarding-modal"
      className="relative grid grid-cols-1 md:h-[min(580px,calc(100dvh-48px))] md:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)]"
    >
      {/* Top-right floating close button */}
      <button
        type="button"
        data-testid="onboarding-close-btn"
        aria-label="Close onboarding"
        onClick={onClose}
        className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface-elevated/85 text-secondary backdrop-blur-md transition-colors hover:bg-surface-hover hover:text-foreground md:border-black/10 md:bg-white/55 md:text-neutral-700 md:hover:bg-white/85 md:hover:text-neutral-950"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* LEFT PANEL: Clean, one-focus-per-step flow */}
      <div className="flex min-h-0 flex-col bg-surface px-6 pt-6 pb-5 sm:px-8 sm:pt-7 sm:pb-5">
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Minimal progress bar */}
          <div className="mb-6 flex shrink-0 items-center gap-3 pr-10 md:pr-0">
            <div
              role="progressbar"
              aria-label="Onboarding progress"
              aria-valuemin={1}
              aria-valuemax={TOTAL_STEPS}
              aria-valuenow={step}
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-elevated"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {hasEdits ? (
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

          {/* STEP 1: HOW DID YOU HEAR ABOUT US? */}
          {step === 1 ? (
            <div key="step-1" className="onboarding-step-enter space-y-6">
              <div>
                <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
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
                className="flex flex-wrap gap-2"
              >
                {REFERRAL_OPTIONS.map((opt) => {
                  const selected = referralSource === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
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
            <div key="step-2" className="onboarding-step-enter space-y-6">
              <div>
                <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
                  What are you studying?
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  Name your first Space after a class, subject, or exam so all
                  your materials stay in one place.
                </p>
              </div>

              <div className="space-y-3">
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
            <div key="step-3" className="onboarding-step-enter space-y-6">
              <div>
                <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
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

              <div className="space-y-3.5">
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
            <div key="step-4" className="onboarding-step-enter flex min-h-0 flex-1 flex-col gap-3.5">
              <div className="flex shrink-0 items-start justify-between gap-3">
                <div>
                  <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
                    Add files to {effectiveSpaceName}
                  </h2>
                  <p className="mt-2 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                    Drop files straight into each folder below, or click a box
                    to browse.
                  </p>
                </div>
              </div>

              <div className="library-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5 pb-1">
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

              {files.length === 0 ? (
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
            <div key="step-5" className="onboarding-step-enter space-y-6">
              <div>
                <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
                  Let your agent study with you
                </h2>
                <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
                  Your agent can read your files, build practice quizzes, and
                  check rubrics in Bonsai. Just chat with it like usual.
                </p>
              </div>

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
          ) : null}
        </div>

        {/* BOTTOM NAVIGATION FOOTER */}
        <div className="mt-3 flex shrink-0 items-center justify-between gap-3 border-t border-border/70 pt-3.5">
          {step === 1 ? (
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              className="px-2 text-muted-foreground"
            >
              Skip for now
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                setStep((prev) =>
                  prev > 1 ? ((prev - 1) as OnboardingStep) : 1,
                )
              }
              className="px-2.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </Button>
          )}

          <div className="flex items-center gap-2">
            {step === 4 && files.length === 0 ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setStep(5)}
                className="text-secondary"
              >
                Skip upload
              </Button>
            ) : null}

            {step < TOTAL_STEPS ? (
              <Button
                type="button"
                variant="primary"
                data-testid="onboarding-next-btn"
                onClick={() =>
                  setStep((prev) =>
                    prev < TOTAL_STEPS
                      ? ((prev + 1) as OnboardingStep)
                      : TOTAL_STEPS,
                  )
                }
                className="h-9 rounded-lg px-4 text-[13px]"
              >
                <span>Continue</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                data-testid="onboarding-finish-btn"
                onClick={handleFinish}
                className="h-9 rounded-lg px-4 text-[13px]"
              >
                <span>Finish setup</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Warm atmospheric backdrop + clean miniature preview window */}
      <div className="onboarding-preview-backdrop relative hidden items-center justify-center overflow-hidden p-8 md:flex">
        <LiveWorkspacePreview
          step={step}
          spaceName={spaceName}
          spaceIcon={spaceIcon}
          selectedFolders={selectedFolders}
          files={files}
          selectedAgent={selectedAgent}
          agentConnected={agentConnected}
        />
      </div>
    </div>
  );
}
