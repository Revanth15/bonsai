import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/legal-page-shell";
import { APP_URLS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Terms of Service · Bonsai",
  description:
    "Terms governing your use of Bonsai study workspaces, shared links, MCP integrations, and paid Bloom plans.",
  alternates: {
    canonical: "https://mybonsai.space/terms",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/terms",
    title: "Terms of Service · Bonsai",
    description:
      "Terms governing your use of Bonsai study workspaces, shared links, MCP integrations, and paid Bloom plans.",
  },
};

export default function TermsOfServicePage() {
  return (
    <LegalPageShell
      active="terms"
      eyebrow="Legal · Terms"
      title="Terms of Service"
      lastUpdated="December 8, 2026"
      summaryPoints={[
        "You own 100% of the notes, PDFs, quizzes, flashcards, and HTML guides you create or upload.",
        "Do not upload malware, phishing pages, or content you do not have the right to use.",
        "Free stays free forever; Bloom subscriptions renew automatically unless canceled, while Semester Passes never auto-renew.",
        "Cancel anytime in one click, backed by our 14-day Refund Policy.",
      ]}
    >
      <section id="acceptance">
        <h2>1. Acceptance of terms</h2>
        <p>
          By accessing or using Bonsai (<strong>mybonsai.space</strong>,{" "}
          <strong>app.mybonsai.space</strong>, and{" "}
          <strong>content.mybonsai.space</strong>), you agree to these Terms of
          Service and our <Link href="/privacy">Privacy Policy</Link> and{" "}
          <Link href="/refunds">Refund &amp; Cancellation Policy</Link>. If you
          do not agree, do not use the service.
        </p>
      </section>

      <section id="accounts">
        <h2>2. Accounts &amp; eligibility</h2>
        <ul>
          <li>
            You must be at least 13 years old (or the minimum digital-consent
            age in your jurisdiction) to create an account.
          </li>
          <li>
            You are responsible for maintaining the confidentiality of your
            password, API keys, OAuth tokens, and document passcodes.
          </li>
          <li>
            Please provide accurate account details and notify us at{" "}
            <a href={APP_URLS.support}>support@mybonsai.space</a> if you suspect
            unauthorized access.
          </li>
        </ul>
      </section>

      <section id="your-content">
        <h2>3. Your content &amp; ownership</h2>
        <p>
          <strong>You retain full ownership</strong> of all study materials,
          PDFs, HTML pages, quizzes, flashcard decks, annotations, and responses
          you upload or create in Bonsai.
        </p>
        <p>
          You grant Bonsai a limited, non-exclusive, revocable license strictly
          necessary to host, store, parse text from, render, back up, and
          transmit your content to you (and to recipients of any Unlisted share
          links you choose to publish). This license ends when you delete your
          content or close your account.
        </p>
        <p>
          You represent that you have the necessary rights or educational
          fair-use permission to upload your study materials and that your
          content does not infringe third-party intellectual property rights.
        </p>
      </section>

      <section id="acceptable-use">
        <h2>4. Acceptable use</h2>
        <p>
          To keep Bonsai safe and reliable for all students, you agree not to:
        </p>
        <ul>
          <li>
            Upload or distribute malware, phishing pages, credential harvesters,
            illegal content, or material that violates the rights of others.
          </li>
          <li>
            Attempt to bypass plan limits, storage quotas, rate limits,
            authentication checks, or content-origin isolation boundaries.
          </li>
          <li>
            Use Bonsai to host unrelated public websites, bulk file-sharing
            mirrors, or automated scraping infrastructure.
          </li>
          <li>
            Interfere with or disrupt the availability or security of Bonsai or
            its users.
          </li>
        </ul>
        <p>
          We reserve the right to remove content or suspend accounts that
          violate these rules or pose a security risk.
        </p>
      </section>

      <section id="plans-billing">
        <h2>5. Plans, billing &amp; renewals</h2>
        <ul>
          <li>
            <strong>Free plan ($0):</strong> Includes core study features
            within documented workspace limits (20 study items, 25 MB storage,
            10 MB max study file, 1 MB max HTML doc, 3 cloud-synced docs, 1 free
            retry drill, 2 free PDF exports, and 1 API key).
          </li>
          <li>
            <strong>Bloom Monthly ($3.99/month) &amp; Bloom Annual ($29/year):</strong>{" "}
            Auto-renewing paid subscriptions billed via Stripe until canceled.
            You can cancel anytime from{" "}
            <strong>Settings &rarr; Plan &amp; billing &rarr; Manage billing</strong>{" "}
            and retain access through the end of your paid period.
          </li>
          <li>
            <strong>4-Month Semester Pass ($9.99 one-time):</strong> Grants 4
            months of full Bloom access for a single payment and{" "}
            <strong>does not auto-renew</strong>.
          </li>
          <li>
            <strong>Refunds:</strong> All purchases are covered by our{" "}
            <Link href="/refunds">Refund &amp; Cancellation Policy</Link>,
            including a 14-day refund window on your first Bloom purchase.
          </li>
          <li>
            <strong>Price changes:</strong> We will provide reasonable advance
            notice before changing recurring subscription prices.
          </li>
        </ul>
      </section>

      <section id="integrations">
        <h2>6. Third-party AI &amp; MCP integrations</h2>
        <p>
          Bonsai optionally connects with external AI tools (such as Claude and
          ChatGPT) via OAuth 2.1 MCP and prompt deep links. Third-party services
          are independent of Bonsai and governed by their own terms and privacy
          policies. You control which clients are authorized and can revoke them
          at any time in Settings.
        </p>
      </section>

      <section id="disclaimers">
        <h2>7. Service availability &amp; disclaimers</h2>
        <p>
          Bonsai is provided on an &ldquo;as is&rdquo; and &ldquo;as
          available&rdquo; basis. While we work hard to keep your workspace
          fast, accurate, and reliable, we do not warrant uninterrupted
          availability or guarantee academic exam outcomes. Please keep personal
          backups of irreplaceable source files.
        </p>
      </section>

      <section id="liability">
        <h2>8. Limitation of liability</h2>
        <p>
          To the maximum extent permitted by law, Bonsai and its operators will
          not be liable for any indirect, incidental, special, consequential, or
          punitive damages, or any loss of data, profits, or academic standing
          arising from your use of the service. Our total aggregate liability
          for any claim related to the service is limited to the greater of the
          amount you paid Bonsai in the 12 months preceding the claim or $50
          USD.
        </p>
      </section>

      <section id="termination-changes">
        <h2>9. Termination &amp; updates</h2>
        <p>
          You may stop using Bonsai or permanently delete your account at any
          time from <strong>Settings &rarr; Profile</strong>. We may update
          these Terms periodically and will update the &ldquo;Last
          updated&rdquo; date above. Continued use of Bonsai after updated Terms
          take effect constitutes acceptance.
        </p>
        <p>
          Questions about these Terms? Email{" "}
          <a href={APP_URLS.support}>support@mybonsai.space</a>.
        </p>
      </section>
    </LegalPageShell>
  );
}
