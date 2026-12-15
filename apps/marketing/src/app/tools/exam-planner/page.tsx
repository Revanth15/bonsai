import type { Metadata } from "next";
import { ExamPlannerTool } from "@/components/tools/exam-planner-tool";
import { ToolsShell } from "@/components/tools/tools-shell";

export const metadata: Metadata = {
  title: "Spaced-Repetition Exam Countdown Planner · Bonsai Tools",
  description:
    "Free zero-signup exam study schedule generator. Enter your exam date and topic count to build an SM-2 spaced-repetition review calendar and load it into a Bonsai Space in one click.",
  alternates: {
    canonical: "https://mybonsai.space/tools/exam-planner",
  },
  openGraph: {
    title: "Spaced-Repetition Exam Countdown Planner · Bonsai Tools",
    description:
      "Generate an expanding-interval spaced-repetition review schedule from your exam date and topic count, then load it into a Bonsai Space in one click.",
    url: "https://mybonsai.space/tools/exam-planner",
  },
};

export default function ExamPlannerToolPage() {
  return (
    <ToolsShell toolName="Exam Planner">
      <ExamPlannerTool />
    </ToolsShell>
  );
}
