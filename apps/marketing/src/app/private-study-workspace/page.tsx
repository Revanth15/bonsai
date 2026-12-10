import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";

export const metadata: Metadata = {
  title: "Private Study Workspace: Zero Ad Trackers & No AI Training on Notes",
  description:
    "Keep your lecture PDFs, handwritten notes, and exam scores private. Bonsai has zero ads, zero third-party ad trackers, no AI model training on student notes, and sandboxed document isolation.",
  alternates: {
    canonical: "https://mybonsai.space/private-study-workspace",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/private-study-workspace",
    title:
      "Private Study Workspace: Zero Ad Trackers & No AI Training on Notes",
    description:
      "Keep your lecture PDFs, handwritten notes, and exam scores private. Bonsai has zero ads, zero third-party ad trackers, no AI model training on student notes, and sandboxed document isolation.",
    images: ["/og-image.png"],
  },
};

const PRIVACY_PILLARS = [
  {
    pillar: "Ad networks & behavioral trackers",
    typical: "Banner ads, retargeting pixels, and data-broker tracking on Free",
    bonsai: "Zero ads and zero third-party ad trackers—even on Free",
  },
  {
    pillar: "AI training on your notes",
    typical: "Broad terms allowing uploaded notes to train internal AI models",
    bonsai: "Never trains AI models on your private PDFs, notes, or scores",
  },
  {
    pillar: "Default visibility",
    typical: "Public flashcard sets indexed by Google unless manually hidden",
    bonsai: "Private by default; unlisted share links include noindex headers",
  },
  {
    pillar: "Google Sign-In permissions",
    typical: "Often requests Drive or broad account permissions",
    bonsai: "Basic identity only (openid, email, profile)—never Drive or Gmail",
  },
  {
    pillar: "Account & data deletion",
    typical: "Hidden behind support tickets or dark patterns",
    bonsai: "One-click permanent deletion in Settings → Profile",
  },
] as const;

export default function PrivateStudyWorkspacePage() {
  return (
    <GuidePageShell
      active="private-study-workspace"
      eyebrow="Privacy-First Study Workspace"
      title="A private study workspace with zero ad trackers and no AI training on your notes"
      subtitle="Your lecture PDFs, handwritten work, and quiz mistakes belong to you—not ad networks, search engines, or training datasets."
      tldrPoints={[
        "Everything you upload or create in Bonsai is private by default—zero banner ads, zero third-party ad trackers, and zero data selling.",
        "Bonsai never trains foundation AI models on your notes, PDFs, or quiz attempts.",
        "Unlisted classmate share links carry noindex headers so shared study packs stay out of Google Search, and Bloom adds optional link passcodes.",
      ]}
      ctaHeading="Study in a quiet workspace that respects your privacy"
      ctaBody="Create a free Bonsai account in seconds—no ads, no trackers, and full control over your study library."
    >
      <section>
        <h2>Why student study tools have a privacy problem</h2>
        <p>
          Free study platforms usually pay the bills in one of two ways: packing
          your screen with ad-tech trackers while you&apos;re trying to focus, or
          making your uploaded study sets public and searchable to drive SEO
          traffic. Now, a wave of AI study apps has added a third catch—vague
          terms that feed student uploads back into model training pipelines.
        </p>
        <p>
          Bonsai is built differently. We make money from students who choose to
          upgrade to Bloom (like our{" "}
          <Link href="/quizlet-alternative-no-subscription">
            $9.99 4-Month Semester Pass
          </Link>
          )—never by selling student attention or harvesting your coursework.
        </p>
      </section>

      <section>
        <h2>How Bonsai protects your notes by design</h2>
        <ul>
          <li>
            <strong>Private by default:</strong> Every PDF, interactive study
            guide, quiz, flashcard deck, and attempt score is strictly private
            to your workspace unless you explicitly turn on an Unlisted share
            link.
          </li>
          <li>
            <strong>Zero ad trackers:</strong> No third-party ad networks, no
            cross-site retargeting pixels, and no noisy popups interrupting a
            timed exam.
          </li>
          <li>
            <strong>No AI training on your material:</strong> Bonsai does not
            train AI models on your study materials. If you choose to connect
            your own Claude or ChatGPT account via{" "}
            <Link href="/byo-ai-study-app">BYO-AI MCP</Link>, you control
            exactly when to connect and can revoke access in one click.
          </li>
          <li>
            <strong>Unlisted links stay unlisted:</strong> When you share a quiz
            or deck with classmates, Bonsai sends <code>X-Robots-Tag: noindex</code>{" "}
            headers so search engines don&apos;t index your class materials. On
            Bloom, you can also lock shared links with a passcode.
          </li>
          <li>
            <strong>Sandboxed document origin:</strong> Interactive HTML study
            guides render on a separate sandboxed origin (
            <code>content.mybonsai.space</code>) using short-lived viewer
            tokens, keeping your host-only <code>HttpOnly</code> session cookie
            completely isolated on <code>app.mybonsai.space</code>.
          </li>
          <li>
            <strong>Minimal Google Sign-In scopes:</strong> Signing in with
            Google only requests <code>openid</code>, <code>email</code>, and{" "}
            <code>profile</code>—never Google Drive, Gmail, or Calendar.
          </li>
        </ul>
      </section>

      <section>
        <h2>Privacy comparison at a glance</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sub text-foreground">
                <th className="px-4 py-3 font-semibold">Privacy guarantee</th>
                <th className="px-4 py-3 font-semibold">Typical study apps</th>
                <th className="px-4 py-3 font-semibold text-accent-text">
                  Bonsai
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {PRIVACY_PILLARS.map((row) => (
                <tr key={row.pillar} className="align-top">
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.pillar}
                  </td>
                  <td className="px-4 py-3 text-secondary">{row.typical}</td>
                  <td className="px-4 py-3 text-foreground">{row.bonsai}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>Full control, start to finish</h2>
        <p>
          You can delete any file or quiz immediately, revoke connected MCP
          clients or API keys in <strong>Settings</strong>, or permanently wipe
          your entire account and all uploaded files from{" "}
          <strong>Settings &rarr; Profile &rarr; Delete account</strong>. For
          full legal details, read our plain-English{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </section>
    </GuidePageShell>
  );
}
