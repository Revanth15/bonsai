import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Calculator,
  CalendarClock,
  FileSpreadsheet,
  Sparkles,
} from "lucide-react";
import { ToolsShell } from "@/components/tools/tools-shell";

export const metadata: Metadata = {
  title: "Free Study & Creative Micro-Tools · Bonsai Tools",
  description:
    "Zero-signup utilities built by Bonsai—including the Spaced-Repetition Exam Countdown Planner and Sprite Sheet Animator.",
  alternates: {
    canonical: "https://mybonsai.space/tools",
  },
  openGraph: {
    title: "Free Study & Creative Micro-Tools · Bonsai Tools",
    description:
      "Zero-signup study utilities by Bonsai: Spaced-Repetition Exam Countdown Planner and Sprite Sheet Animator.",
    url: "https://mybonsai.space/tools",
  },
};

const TOOLS = [
  {
    href: "/tools/exam-planner",
    badge: "Study · New",
    title: "Spaced-Repetition Exam Countdown Planner",
    description:
      "Generate an expanding-interval SM-2 review schedule from your exam date and topic count, export to Markdown or .ics, and load it into a Bonsai Space in one click.",
    highlights: ["Zero signup", "SM-2 intervals", "1-click Bonsai Space import"],
    icon: CalendarClock,
  },
  {
    href: "/tools/grade-calculator",
    badge: "Study",
    title: "Weighted Exam & Final Grade Calculator",
    description:
      "Compute your current weighted course average and see the exact score you need on the final exam to hit your target grade.",
    highlights: ["Weighted breakdown", "Target final score", "Instant math"],
    icon: Calculator,
  },
  {
    href: "/tools/anki-viewer",
    badge: "Flashcards",
    title: "Anki (.apkg) Viewer & CSV Converter",
    description:
      "Inspect any Anki .apkg deck directly in your browser without installing software, browse cards, and export clean CSV files.",
    highlights: ["100% local", ".apkg browser", "CSV export"],
    icon: FileSpreadsheet,
  },
  {
    href: "/tools/sprite-animator",
    badge: "Creative",
    title: "Sprite Sheet Animator",
    description:
      "Upload any sprite sheet image, customize rows and columns, and preview programmable animations with intro + continuous loop ranges and live FPS controls.",
    highlights: ["Custom grid", "Intro → loop", "Live FPS controls"],
    icon: Sparkles,
  },
] as const;

export default function ToolsPage() {
  return (
    <ToolsShell>
      <div className="space-y-8">
        <section className="max-w-2xl border-b border-border pb-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-medium text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Zero-signup utilities
          </div>
          <h1 className="editorial-sans mt-3 text-[28px] leading-[1.1] tracking-tight text-foreground sm:text-[36px]">
            Bonsai Tools
          </h1>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-secondary">
            Fast, browser-only micro-tools designed to help students plan exams
            and work smarter—no account required.
          </p>
        </section>

        <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.href}
                href={tool.href}
                className="group flex flex-col justify-between rounded-3xl border border-border bg-surface p-4 no-underline transition-all hover:border-border-strong hover:shadow-sm"
              >
                <div className="rounded-lg border border-border bg-background/60 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-secondary">
                      {tool.badge}
                    </span>
                  </div>

                  <h2 className="editorial-sans mt-4 text-[20px] leading-snug text-foreground transition-colors group-hover:text-accent-text">
                    {tool.title}
                  </h2>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-secondary">
                    {tool.description}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {tool.highlights.map((item) => (
                      <span
                        key={item}
                        className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between px-2 pt-1 text-[13px] font-semibold text-accent-text">
                  <span>Open tool</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </section>
      </div>
    </ToolsShell>
  );
}
