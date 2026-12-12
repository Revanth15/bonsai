import type { Metadata } from "next";
import { GradeCalculatorTool } from "@/components/tools/grade-calculator-tool";
import { ToolsShell } from "@/components/tools/tools-shell";

const PAGE_URL = "https://mybonsai.space/tools/grade-calculator";
const PAGE_TITLE = "Weighted Exam & Final Grade Calculator · Bonsai Tools";
const PAGE_DESCRIPTION =
  "Free, zero-signup weighted final grade calculator. Enter your current grades and syllabus weights to calculate the exact final exam score you need for any letter grade.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: {
    canonical: PAGE_URL,
  },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: PAGE_URL,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
  },
};

export default function GradeCalculatorPage() {
  return (
    <ToolsShell toolName="Grade Calculator">
      <GradeCalculatorTool />
    </ToolsShell>
  );
}
