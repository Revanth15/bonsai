import type { Metadata } from "next";
import Link from "next/link";
import { APP_URLS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Bonsai Support",
  description: "Get help with your Bonsai account and study workspace.",
  alternates: {
    canonical: "https://mybonsai.space/support",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/support",
    title: "Bonsai Support",
    description: "Get help with your Bonsai account and study workspace.",
  },
};

export default function SupportPage() {
  return (
    <main className="min-h-screen px-5 py-12 sm:py-20">
      <article className="mx-auto max-w-[720px] rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-10">
        <Link href="/" className="text-sm font-semibold text-accent-text">
          Bonsai
        </Link>
        <h1 className="editorial-sans mt-5 mb-3 text-4xl text-foreground">
          Bonsai Support
        </h1>
        <p className="text-secondary">
          For help with your account, study spaces, quizzes, exams, or the
          ChatGPT connection, email our support team. Please include a short
          description of what you were trying to do. Never send your password,
          API key, or OAuth token.
        </p>
        <p className="mt-5">
          <a
            href={APP_URLS.support}
            className="font-semibold text-accent-text underline underline-offset-4"
          >
            support@mybonsai.space
          </a>
        </p>
        <div className="mt-8 flex flex-wrap gap-4 text-sm">
          <Link href="/privacy" className="text-accent-text underline">
            Privacy Policy
          </Link>
          <Link href="/terms" className="text-accent-text underline">
            Terms of Service
          </Link>
          <a href={APP_URLS.app} className="text-accent-text underline">
            Open Bonsai
          </a>
        </div>
      </article>
    </main>
  );
}
