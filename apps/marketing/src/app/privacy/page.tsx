import type { Metadata } from "next";
import { LegalPageShell } from "@/components/legal-page-shell";
import { APP_URLS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Privacy Policy · Bonsai",
  description:
    "How Bonsai collects, uses, stores, and protects your account information, study materials, and Google OAuth data.",
  alternates: {
    canonical: "https://mybonsai.space/privacy",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/privacy",
    title: "Privacy Policy · Bonsai",
    description:
      "How Bonsai collects, uses, stores, and protects your account information, study materials, and Google OAuth data.",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      active="privacy"
      eyebrow="Legal · Privacy"
      title="Privacy Policy"
      lastUpdated="December 8, 2026"
      summaryPoints={[
        "Your study documents, PDFs, quizzes, flashcard decks, and scores are private by default.",
        "We never sell student data, serve third-party ad trackers, or train AI models on your private notes.",
        "Google sign-in only requests basic profile details (name, email, avatar) to authenticate your account.",
        "You can delete documents anytime or permanently delete your entire account and all files in Settings → Profile.",
      ]}
    >
      <section id="overview">
        <h2>1. Who we are &amp; scope</h2>
        <p>
          Bonsai (<strong>mybonsai.space</strong>,{" "}
          <strong>app.mybonsai.space</strong>, and{" "}
          <strong>content.mybonsai.space</strong>) is a study workspace for
          interactive HTML study guides, quizzes, spaced-repetition flashcards,
          PDF active reading, and optional AI study integrations via Model
          Context Protocol (MCP). This Privacy Policy explains what information
          we collect, how we use it, and the choices you have.
        </p>
      </section>

      <section id="data-we-collect">
        <h2>2. Information we collect</h2>
        <ul>
          <li>
            <strong>Account &amp; authentication data:</strong> Your name, email
            address, verification status, optional profile avatar, and—if you
            register with email and password—a securely salted PBKDF2 password
            hash. We never store plaintext passwords.
          </li>
          <li>
            <strong>Study materials &amp; progress:</strong> Files and study
            items you create or upload (HTML guides, PDFs, images, quizzes,
            flashcard decks), PDF highlights and annotations, quiz attempts,
            confidence tags, handwritten work photos, spaced-repetition review
            schedules, exam syllabus checklists, and synced document state.
          </li>
          <li>
            <strong>Billing &amp; subscription records:</strong> Paid
            subscriptions and Semester Passes are processed by{" "}
            <strong>Stripe</strong>. We do not collect or store full credit card
            numbers or security codes. We retain your Stripe customer and
            subscription IDs, plan tier, billing cycle, and period dates to
            manage workspace entitlements.
          </li>
          <li>
            <strong>Integrations &amp; API access:</strong> When you generate an
            API key or connect a third-party AI client (such as Claude or
            ChatGPT) via OAuth 2.1 MCP, we store token hashes, granted scopes,
            and last-used timestamps so you can audit and revoke access anytime.
          </li>
          <li>
            <strong>Security &amp; operational telemetry:</strong> Host-only{" "}
            <code>HttpOnly</code> session cookies on{" "}
            <code>app.mybonsai.space</code> (never sent to{" "}
            <code>content.mybonsai.space</code>), IP addresses used transiently
            for rate limiting and abuse prevention, and minimal server error
            diagnostics.
          </li>
        </ul>
      </section>

      <section id="google-oauth">
        <h2>3. Google Sign-In &amp; Google API Services User Data Policy</h2>
        <p>
          If you choose <strong>Continue with Google</strong>, Bonsai requests
          only standard OpenID Connect identity scopes (<code>openid</code>,{" "}
          <code>email</code>, and <code>profile</code>) to receive your name,
          email address, email verification status, and profile photo URL. We
          use this information strictly to create, link, and authenticate your
          Bonsai account.
        </p>
        <p>
          Bonsai does <strong>not</strong> request access to Gmail, Google
          Drive, Google Calendar, Contacts, or any other sensitive or restricted
          Google scopes. Bonsai&rsquo;s use and transfer of information received
          from Google APIs adheres to the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. We never sell Google user
          data, use it for advertising, or share it with data brokers.
        </p>
      </section>

      <section id="how-we-use">
        <h2>4. How we use your information</h2>
        <ul>
          <li>
            Provide, sync, render, and back up your workspace documents,
            quizzes, flashcards, and study analytics.
          </li>
          <li>
            Extract text from uploaded PDFs so you can search, highlight, and
            study them inside your workspace.
          </li>
          <li>
            Process plan upgrades, renewals, and cancellations through Stripe.
          </li>
          <li>
            Protect accounts and prevent abuse, unauthorized access, and quota
            circumvention.
          </li>
          <li>
            Respond to support requests, refund requests, and account inquiries.
          </li>
        </ul>
        <p>
          <strong>No model training &amp; no ads:</strong> We do not sell your
          personal information, we do not run third-party advertising trackers,
          and we do not train foundation AI models on your private study
          materials. If you explicitly connect an external AI tool (like Claude
          or ChatGPT) via MCP or deep links, any data you choose to send to that
          provider is governed by your relationship with that provider.
        </p>
      </section>

      <section id="sharing-and-visibility">
        <h2>5. Private by default &amp; shared links</h2>
        <p>
          All items you create or upload in Bonsai are{" "}
          <strong>private to your workspace by default</strong>. Uploaded HTML
          pages are rendered on a separate sandboxed origin (
          <code>content.mybonsai.space</code>) using short-lived viewer tokens
          so your account session cookie is never exposed to user-authored HTML.
        </p>
        <p>
          If you change a document&rsquo;s visibility to{" "}
          <strong>Unlisted</strong>, anyone with the link can view it (subject
          to any passcode or expiration date you configure on Bloom). You can
          revert a link to Private or revoke it at any time.
        </p>
      </section>

      <section id="subprocessors">
        <h2>6. Infrastructure &amp; sub-processors</h2>
        <p>We rely on trusted infrastructure partners to operate Bonsai:</p>
        <ul>
          <li>
            <strong>Cloudflare</strong> (Workers, D1 database, R2 object
            storage, KV cache) — application hosting, encrypted storage, and
            edge security.
          </li>
          <li>
            <strong>Stripe</strong> — payment processing, invoicing, and
            subscription management.
          </li>
          <li>
            <strong>Google</strong> — optional OAuth 2.0 sign-in if you choose
            to authenticate with Google.
          </li>
        </ul>
      </section>

      <section id="retention-rights">
        <h2>7. Data retention, export &amp; deletion</h2>
        <p>
          We retain your account and study content for as long as your account
          remains active. Deleting a document removes its content and associated
          state from your workspace. You may revoke connected MCP apps or API
          keys immediately in <strong>Settings</strong>.
        </p>
        <p>
          You can permanently delete your account—including all workspaces,
          uploaded files, quizzes, flashcards, annotations, and study
          progress—directly from{" "}
          <strong>Settings &rarr; Profile &rarr; Delete account</strong>. Once
          deleted, your files and account data cannot be recovered. To request a
          copy of your account data or assistance with deletion, email{" "}
          <a href={APP_URLS.support}>support@mybonsai.space</a> from your
          registered email address (or include your Account ID from{" "}
          <strong>Settings &rarr; Profile</strong>). We fulfill verified email
          requests within 30 days, except where minimal billing records must be
          retained for tax or accounting obligations.
        </p>
      </section>

      <section id="children">
        <h2>8. Student &amp; children&rsquo;s privacy</h2>
        <p>
          Bonsai is intended for users aged 13 and older (or the minimum age of
          digital consent in your jurisdiction). We do not knowingly collect
          personal information from children under 13 without verified parental
          or school consent. If you believe a child under 13 has created an
          account without consent, contact{" "}
          <a href={APP_URLS.support}>support@mybonsai.space</a> and we will
          promptly delete it.
        </p>
      </section>

      <section id="changes-contact">
        <h2>9. Changes &amp; contact</h2>
        <p>
          We may update this Privacy Policy as Bonsai evolves. When we make
          material changes, we will update the &ldquo;Last updated&rdquo; date
          above and notify affected users where appropriate. Questions or
          privacy requests can be sent anytime to{" "}
          <a href={APP_URLS.support}>support@mybonsai.space</a>.
        </p>
      </section>
    </LegalPageShell>
  );
}
