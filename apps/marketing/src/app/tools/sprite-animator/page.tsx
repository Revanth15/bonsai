import type { Metadata } from "next";
import { SpriteAnimatorTool } from "@/components/tools/sprite-animator-tool";
import { ToolsShell } from "@/components/tools/tools-shell";

export const metadata: Metadata = {
  title: "Sprite Sheet Animator · Bonsai Tools",
  description:
    "Upload any sprite sheet image, customize rows and columns, and preview programmable animations with intro + continuous loop ranges and live FPS controls.",
  alternates: {
    canonical: "https://mybonsai.space/tools/sprite-animator",
  },
  openGraph: {
    title: "Sprite Sheet Animator · Bonsai Tools",
    description:
      "Turn any sprite sheet image into a live programmable animation with custom rows, columns, FPS, and intro-then-loop playback.",
    url: "https://mybonsai.space/tools/sprite-animator",
  },
};

export default function SpriteAnimatorToolPage() {
  return (
    <ToolsShell toolName="Sprite Animator">
      <SpriteAnimatorTool />
    </ToolsShell>
  );
}
