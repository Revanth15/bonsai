export type LegalPageSlug = "privacy" | "terms" | "refunds";

const LAST_UPDATED = "December 8, 2026";
const SUPPORT_EMAIL = "support@mybonsai.space";
const MARKETING_URL = "https://mybonsai.space";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function resolveLegalPageSlug(pathname: string): LegalPageSlug | null {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (normalized === "/privacy") return "privacy";
  if (normalized === "/terms") return "terms";
  if (normalized === "/refunds") return "refunds";
  return null;
}

interface LegalPageContent {
  slug: LegalPageSlug;
  title: string;
  pageTitle: string;
  description: string;
  eyebrow: string;
  summaryPoints: ReadonlyArray<string>;
  bodyHtml: string;
}

const LEGAL_PAGES: Record<LegalPageSlug, LegalPageContent> = {
  privacy: {
    slug: "privacy",
    title: "Privacy Policy",
    pageTitle: "Privacy Policy · Bonsai",
    description:
      "How Bonsai collects, uses, stores, and protects your account information, study materials, and Google OAuth data.",
    eyebrow: "Legal · Privacy",
    summaryPoints: [
      "Your study documents, PDFs, quizzes, flashcard decks, and scores are private by default.",
      "We never sell student data, serve third-party ad trackers, or train AI models on your private notes.",
      "Google sign-in only requests basic profile details (name, email, avatar) to authenticate your account.",
      "You can delete documents anytime or request full account and data deletion via support@mybonsai.space.",
    ],
    bodyHtml: `
      <section id="overview">
        <h2>1. Who we are &amp; scope</h2>
        <p>
          Bonsai (<strong>mybonsai.space</strong>, <strong>app.mybonsai.space</strong>, and <strong>content.mybonsai.space</strong>)
          is a study workspace for interactive HTML study guides, quizzes, spaced-repetition flashcards, PDF active reading,
          and optional AI study integrations via Model Context Protocol (MCP). This Privacy Policy explains what information
          we collect, how we use it, and the choices you have.
        </p>
      </section>

      <section id="data-we-collect">
        <h2>2. Information we collect</h2>
        <ul>
          <li>
            <strong>Account &amp; authentication data:</strong> Your name, email address, verification status, optional profile avatar,
            and—if you register with email and password—a securely salted password hash. We never store plaintext passwords.
          </li>
          <li>
            <strong>Study materials &amp; progress:</strong> Files and study items you create or upload (HTML guides, PDFs, images,
            quizzes, flashcard decks), PDF highlights and annotations, quiz attempts, confidence tags, spaced-repetition review schedules,
            exam syllabus checklists, and synced document state.
          </li>
          <li>
            <strong>Billing &amp; subscription records:</strong> Paid subscriptions and Semester Passes are processed by <strong>Stripe</strong>.
            We do not collect or store full credit card numbers or security codes. We retain your Stripe customer and subscription IDs,
            plan tier, billing cycle, and period dates to manage workspace entitlements.
          </li>
          <li>
            <strong>Integrations &amp; API access:</strong> When you generate an API key or connect a third-party AI client (such as Claude or ChatGPT)
            via OAuth 2.1 MCP, we store token hashes, granted scopes, and last-used timestamps so you can audit and revoke access anytime.
          </li>
          <li>
            <strong>Security &amp; operational telemetry:</strong> Host-only <code>HttpOnly</code> session cookies on <code>app.mybonsai.space</code>
            (never sent to <code>content.mybonsai.space</code>), IP addresses used transiently for rate limiting and abuse prevention,
            and minimal server error diagnostics.
          </li>
        </ul>
      </section>

      <section id="google-oauth">
        <h2>3. Google Sign-In &amp; Google API Services User Data Policy</h2>
        <p>
          If you choose <strong>Continue with Google</strong>, Bonsai requests only standard OpenID Connect identity scopes
          (<code>openid</code>, <code>email</code>, and <code>profile</code>) to receive your name, email address, email verification status,
          and profile photo URL. We use this information strictly to create, link, and authenticate your Bonsai account.
        </p>
        <p>
          Bonsai does <strong>not</strong> request access to Gmail, Google Drive, Google Calendar, Contacts, or any other sensitive or restricted
          Google scopes. Bonsai&rsquo;s use and transfer of information received from Google APIs adheres to the
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Google API Services User Data Policy</a>,
          including the Limited Use requirements. We never sell Google user data, use it for advertising, or share it with data brokers.
        </p>
      </section>

      <section id="how-we-use">
        <h2>4. How we use your information</h2>
        <ul>
          <li>Provide, sync, render, and back up your workspace documents, quizzes, flashcards, and study analytics.</li>
          <li>Extract text from uploaded PDFs so you can search, highlight, and study them inside your workspace.</li>
          <li>Process plan upgrades, renewals, and cancellations through Stripe.</li>
          <li>Protect accounts and prevent abuse, unauthorized access, and quota circumvention.</li>
          <li>Respond to support requests, refund requests, and account inquiries.</li>
        </ul>
        <p>
          <strong>No model training &amp; no ads:</strong> We do not sell your personal information, we do not run third-party advertising
          trackers, and we do not train foundation AI models on your private study materials. If you explicitly connect an external AI tool
          (like Claude or ChatGPT) via MCP or deep links, any data you choose to send to that provider is governed by your relationship with that provider.
        </p>
      </section>

      <section id="sharing-and-visibility">
        <h2>5. Private by default &amp; shared links</h2>
        <p>
          All items you create or upload in Bonsai are <strong>private to your workspace by default</strong>. Uploaded HTML pages are rendered on
          a separate sandboxed origin (<code>content.mybonsai.space</code>) using short-lived viewer tokens so your account session cookie is never
          exposed to user-authored HTML.
        </p>
        <p>
          If you change a document&rsquo;s visibility to <strong>Unlisted</strong>, anyone with the link can view it (subject to any passcode or
          expiration date you configure on Bloom). You can revert a link to Private or revoke it at any time.
        </p>
      </section>

      <section id="subprocessors">
        <h2>6. Infrastructure &amp; sub-processors</h2>
        <p>We rely on trusted infrastructure partners to operate Bonsai:</p>
        <ul>
          <li><strong>Cloudflare</strong> (Workers, D1 database, R2 object storage, KV cache) — application hosting, encrypted storage, and edge security.</li>
          <li><strong>Stripe</strong> — payment processing, invoicing, and subscription management.</li>
          <li><strong>Google</strong> — optional OAuth 2.0 sign-in if you choose to authenticate with Google.</li>
        </ul>
      </section>

      <section id="retention-rights">
        <h2>7. Data retention, export &amp; deletion</h2>
        <p>
          We retain your account and study content for as long as your account remains active. Deleting a document removes its content and associated
          state from your workspace. You may revoke connected MCP apps or API keys immediately in <strong>Settings</strong>.
        </p>
        <p>
          You can permanently delete your account—including all workspaces, uploaded files, quizzes, flashcards, annotations, and study progress—directly
          from <strong>Settings &rarr; Profile &rarr; Delete account</strong>. Once deleted, your files and account data cannot be recovered.
          To request a copy of your account data or assistance with deletion, email
          <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> from your registered email address (or include your Account ID from
          <strong>Settings &rarr; Profile</strong>). We fulfill verified email requests within 30 days, except where minimal billing records
          must be retained for tax or accounting obligations.
        </p>
      </section>

      <section id="children">
        <h2>8. Student &amp; children&rsquo;s privacy</h2>
        <p>
          Bonsai is intended for users aged 13 and older (or the minimum age of digital consent in your jurisdiction). We do not knowingly collect
          personal information from children under 13 without verified parental or school consent. If you believe a child under 13 has created an
          account without consent, contact <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> and we will promptly delete it.
        </p>
      </section>

      <section id="changes-contact">
        <h2>9. Changes &amp; contact</h2>
        <p>
          We may update this Privacy Policy as Bonsai evolves. When we make material changes, we will update the &ldquo;Last updated&rdquo; date
          above and notify affected users where appropriate. Questions or privacy requests can be sent anytime to
          <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.
        </p>
      </section>
    `,
  },

  terms: {
    slug: "terms",
    title: "Terms of Service",
    pageTitle: "Terms of Service · Bonsai",
    description:
      "Terms governing your use of Bonsai study workspaces, shared links, MCP integrations, and paid Bloom plans.",
    eyebrow: "Legal · Terms",
    summaryPoints: [
      "You own 100% of the notes, PDFs, quizzes, flashcards, and HTML guides you create or upload.",
      "Do not upload malware, phishing pages, or content you do not have the right to use.",
      "Free stays free forever; Bloom subscriptions renew automatically unless canceled, while Semester Passes never auto-renew.",
      "Cancel anytime in one click, backed by our 14-day Refund Policy.",
    ],
    bodyHtml: `
      <section id="acceptance">
        <h2>1. Acceptance of terms</h2>
        <p>
          By accessing or using Bonsai (<strong>mybonsai.space</strong>, <strong>app.mybonsai.space</strong>, and
          <strong>content.mybonsai.space</strong>), you agree to these Terms of Service and our
          <a href="/privacy">Privacy Policy</a> and <a href="/refunds">Refund &amp; Cancellation Policy</a>.
          If you do not agree, do not use the service.
        </p>
      </section>

      <section id="accounts">
        <h2>2. Accounts &amp; eligibility</h2>
        <ul>
          <li>You must be at least 13 years old (or the minimum digital-consent age in your jurisdiction) to create an account.</li>
          <li>You are responsible for maintaining the confidentiality of your password, API keys, OAuth tokens, and document passcodes.</li>
          <li>Please provide accurate account details and notify us at <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> if you suspect unauthorized access.</li>
        </ul>
      </section>

      <section id="your-content">
        <h2>3. Your content &amp; ownership</h2>
        <p>
          <strong>You retain full ownership</strong> of all study materials, PDFs, HTML pages, quizzes, flashcard decks, annotations,
          and responses you upload or create in Bonsai.
        </p>
        <p>
          You grant Bonsai a limited, non-exclusive, revocable license strictly necessary to host, store, parse text from, render, back up,
          and transmit your content to you (and to recipients of any Unlisted share links you choose to publish). This license ends when you
          delete your content or close your account.
        </p>
        <p>
          You represent that you have the necessary rights or educational fair-use permission to upload your study materials and that your
          content does not infringe third-party intellectual property rights.
        </p>
      </section>

      <section id="acceptable-use">
        <h2>4. Acceptable use</h2>
        <p>To keep Bonsai safe and reliable for all students, you agree not to:</p>
        <ul>
          <li>Upload or distribute malware, phishing pages, credential harvesters, illegal content, or material that violates the rights of others.</li>
          <li>Attempt to bypass plan limits, storage quotas, rate limits, authentication checks, or content-origin isolation boundaries.</li>
          <li>Use Bonsai to host unrelated public websites, bulk file-sharing mirrors, or automated scraping infrastructure.</li>
          <li>Interfere with or disrupt the availability or security of Bonsai or its users.</li>
        </ul>
        <p>
          We reserve the right to remove content or suspend accounts that violate these rules or pose a security risk.
        </p>
      </section>

      <section id="plans-billing">
        <h2>5. Plans, billing &amp; renewals</h2>
        <ul>
          <li><strong>Free plan ($0):</strong> Includes core study features within documented workspace limits (20 study items, 25 MB storage, 10 MB max study file, 1 MB max HTML doc, 3 cloud-synced docs, 1 free retry drill, 2 free PDF exports, and 1 API key).</li>
          <li><strong>Bloom Monthly ($3.99/month) &amp; Bloom Annual ($29/year):</strong> Auto-renewing paid subscriptions billed via Stripe until canceled. You can cancel anytime from <strong>Settings &rarr; Plan &amp; billing &rarr; Manage billing</strong> and retain access through the end of your paid period.</li>
          <li><strong>4-Month Semester Pass ($9.99 one-time):</strong> Grants 4 months of full Bloom access for a single payment and <strong>does not auto-renew</strong>.</li>
          <li><strong>Refunds:</strong> All purchases are covered by our <a href="/refunds">Refund &amp; Cancellation Policy</a>, including a 14-day refund window on your first Bloom purchase.</li>
          <li><strong>Price changes:</strong> We will provide reasonable advance notice before changing recurring subscription prices.</li>
        </ul>
      </section>

      <section id="integrations">
        <h2>6. Third-party AI &amp; MCP integrations</h2>
        <p>
          Bonsai optionally connects with external AI tools (such as Claude and ChatGPT) via OAuth 2.1 MCP and prompt deep links.
          Third-party services are independent of Bonsai and governed by their own terms and privacy policies. You control which clients
          are authorized and can revoke them at any time in Settings.
        </p>
      </section>

      <section id="disclaimers">
        <h2>7. Service availability &amp; disclaimers</h2>
        <p>
          Bonsai is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis. While we work hard to keep your workspace fast,
          accurate, and reliable, we do not warrant uninterrupted availability or guarantee academic exam outcomes. Please keep personal backups
          of irreplaceable source files.
        </p>
      </section>

      <section id="liability">
        <h2>8. Limitation of liability</h2>
        <p>
          To the maximum extent permitted by law, Bonsai and its operators will not be liable for any indirect, incidental, special,
          consequential, or punitive damages, or any loss of data, profits, or academic standing arising from your use of the service.
          Our total aggregate liability for any claim related to the service is limited to the greater of the amount you paid Bonsai in the
          12 months preceding the claim or $50 USD.
        </p>
      </section>

      <section id="termination-changes">
        <h2>9. Termination &amp; updates</h2>
        <p>
          You may stop using Bonsai or request account deletion at any time. We may update these Terms periodically and will update the
          &ldquo;Last updated&rdquo; date above. Continued use of Bonsai after updated Terms take effect constitutes acceptance.
        </p>
        <p>
          Questions about these Terms? Email <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.
        </p>
      </section>
    `,
  },

  refunds: {
    slug: "refunds",
    title: "Refund & Cancellation Policy",
    pageTitle: "Refund & Cancellation Policy · Bonsai",
    description:
      "Clear, student-friendly refund and cancellation terms for Bonsai Bloom subscriptions and 4-Month Semester Passes.",
    eyebrow: "Legal · Billing",
    summaryPoints: [
      "14-day full refund guarantee on your first Bloom purchase — Monthly, Annual, or Semester Pass.",
      "Cancel Monthly or Annual subscriptions anytime in one click; keep Bloom access until your paid period ends.",
      "The 4-Month Semester Pass ($9.99) is a one-time payment that never auto-renews.",
      "Downgrading to Free never deletes your existing notes, quizzes, flashcards, or study history.",
    ],
    bodyHtml: `
      <section id="guarantee">
        <h2>1. 14-day money-back guarantee</h2>
        <p>
          If Bloom isn&rsquo;t helping you study better, email <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> within
          <strong>14 days of your first purchase</strong> (whether Monthly, Annual, or the 4-Month Semester Pass) and we will issue
          a full refund&mdash;no hoops to jump through.
        </p>
      </section>

      <section id="cancel-subscription">
        <h2>2. Canceling Monthly or Annual subscriptions</h2>
        <p>
          You can cancel your Bloom Monthly ($3.99/mo) or Bloom Annual ($29/yr) subscription at any time in one click:
        </p>
        <ol>
          <li>Open Bonsai and click your account name in the bottom-left sidebar.</li>
          <li>Select <strong>Plan &amp; billing</strong>.</li>
          <li>Click <strong>Manage billing</strong> to open the Stripe Billing Portal and select <strong>Cancel plan</strong>.</li>
        </ol>
        <p>
          When you cancel, you keep full Bloom access through the end of your current paid billing period, and you will not be charged again.
        </p>
      </section>

      <section id="semester-pass">
        <h2>3. 4-Month Semester Pass</h2>
        <p>
          The <strong>4-Month Semester Pass ($9.99 one-time)</strong> never auto-renews. You pay once for four months of full Bloom access.
          When the four months end, your workspace automatically returns to the Free plan with zero surprise charges.
        </p>
        <p>
          Semester Passes are eligible for our 14-day money-back guarantee on your first purchase.
        </p>
      </section>

      <section id="renewals-duplicates">
        <h2>4. Accidental renewals &amp; billing issues</h2>
        <ul>
          <li>
            <strong>Accidental renewal:</strong> If an Annual or Monthly plan renewed unintentionally, email
            <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> within <strong>7 days</strong> of the renewal charge and we will
            happily review and refund unused renewal periods.
          </li>
          <li>
            <strong>Duplicate or erroneous charges:</strong> Contact us anytime and we will promptly investigate and refund any duplicate charge.
          </li>
        </ul>
      </section>

      <section id="after-downgrade">
        <h2>5. What happens to your data when you cancel or downgrade</h2>
        <p>
          Your existing notes, PDFs, quizzes, flashcard decks, annotations, and study progress <strong>always stay intact</strong> when a
          subscription ends or a Semester Pass expires. If your workspace exceeds Free plan creation limits (20 items or 25 MB of storage),
          you can still view and study all existing materials; you simply won&rsquo;t be able to create new items until you free up space or
          re-upgrade to Bloom.
        </p>
      </section>

      <section id="how-to-request">
        <h2>6. How to request a refund &amp; processing times</h2>
        <p>
          Email <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> with the email address associated with your Bonsai account
          (or your Account ID from <strong>Settings &rarr; Profile</strong>). Approved refunds are processed immediately through Stripe back
          to your original payment method and typically appear on your statement within <strong>5&ndash;10 business days</strong>, depending on
          your bank or card issuer.
        </p>
      </section>
    `,
  },
};

export function renderLegalPageHtml(
  slug: LegalPageSlug,
  appOrigin: string,
): string {
  const page = LEGAL_PAGES[slug];
  const safeOrigin = escapeHtml(appOrigin.replace(/\/+$/, ""));
  const canonicalUrl = `${safeOrigin}/${page.slug}`;

  const navLink = (targetSlug: LegalPageSlug, label: string) => {
    const active = targetSlug === slug;
    return `<a class="nav-pill${active ? " nav-pill-active" : ""}" href="/${targetSlug}"${active ? ' aria-current="page"' : ""}>${escapeHtml(label)}</a>`;
  };

  const summaryItems = page.summaryPoints
    .map((point) => `<li>${escapeHtml(point)}</li>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>${escapeHtml(page.pageTitle)}</title>
<meta name="description" content="${escapeHtml(page.description)}" />
<link rel="canonical" href="${canonicalUrl}" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${escapeHtml(page.pageTitle)}" />
<meta property="og:description" content="${escapeHtml(page.description)}" />
<meta property="og:url" content="${canonicalUrl}" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
<link rel="icon" type="image/png" sizes="64x64" href="/favicon-64x64.png" />
<link rel="icon" href="/favicon.ico" sizes="32x32" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<style>
  :root {
    color-scheme: light dark;
    --bg: #f6f7f6;
    --surface: #ffffff;
    --surface-sub: #f1f4f2;
    --border: rgba(15, 23, 42, 0.09);
    --border-strong: rgba(15, 23, 42, 0.16);
    --text: #14171a;
    --secondary: #47525e;
    --muted: #697480;
    --accent: #1f8a58;
    --accent-hover: #197349;
    --accent-text: #186f46;
    --accent-soft: rgba(31, 138, 88, 0.09);
    --accent-border: rgba(31, 138, 88, 0.28);
    --code-bg: rgba(15, 23, 42, 0.055);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0c0e0d;
      --surface: #141716;
      --surface-sub: #1a1e1c;
      --border: rgba(255, 255, 255, 0.09);
      --border-strong: rgba(255, 255, 255, 0.16);
      --text: #ededed;
      --secondary: #b4bab6;
      --muted: #848d87;
      --accent: #2ea06a;
      --accent-hover: #268a5a;
      --accent-text: #56cf96;
      --accent-soft: rgba(46, 160, 106, 0.13);
      --accent-border: rgba(46, 160, 106, 0.34);
      --code-bg: rgba(255, 255, 255, 0.07);
    }
  }
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    min-height: 100%;
    font-family: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    -webkit-font-smoothing: antialiased;
  }
  a { color: var(--accent-text); text-decoration-thickness: 1px; text-underline-offset: 3px; }
  a:hover { text-decoration-thickness: 2px; }
  a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }

  .topbar {
    position: sticky;
    top: 0;
    z-index: 20;
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    background: color-mix(in srgb, var(--bg) 86%, transparent);
    border-bottom: 1px solid var(--border);
  }
  .topbar-inner {
    max-width: 820px;
    margin: 0 auto;
    padding: 12px 20px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    text-decoration: none;
    color: var(--text);
    font-weight: 650;
    font-size: 15px;
    letter-spacing: -0.02em;
  }
  .brand-mark {
    width: 26px;
    height: 26px;
    border-radius: 7px;
    background: var(--accent);
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .nav-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .nav-pill {
    display: inline-flex;
    align-items: center;
    height: 30px;
    padding: 0 11px;
    border-radius: 999px;
    font-size: 12.5px;
    font-weight: 500;
    text-decoration: none;
    color: var(--secondary);
    border: 1px solid transparent;
    transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
  }
  .nav-pill:hover {
    color: var(--text);
    background: var(--surface-sub);
  }
  .nav-pill-active {
    color: var(--accent-text);
    background: var(--accent-soft);
    border-color: var(--accent-border);
    font-weight: 600;
  }
  .app-btn {
    display: inline-flex;
    align-items: center;
    height: 30px;
    padding: 0 12px;
    border-radius: 8px;
    font-size: 12.5px;
    font-weight: 600;
    text-decoration: none;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border-strong);
    transition: background-color 140ms ease;
  }
  .app-btn:hover { background: var(--surface-sub); }

  main {
    max-width: 820px;
    margin: 0 auto;
    padding: 36px 20px 64px;
  }
  .doc-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: clamp(24px, 4vw, 44px);
  }
  .eyebrow {
    margin: 0 0 8px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent-text);
  }
  h1 {
    margin: 0;
    font-size: clamp(26px, 4vw, 34px);
    line-height: 1.15;
    letter-spacing: -0.03em;
    font-weight: 700;
  }
  .meta-line {
    margin: 10px 0 0;
    font-size: 13px;
    color: var(--muted);
  }
  .summary-box {
    margin: 24px 0 30px;
    padding: 16px 20px;
    border-radius: 12px;
    background: var(--accent-soft);
    border: 1px solid var(--accent-border);
  }
  .summary-title {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent-text);
  }
  .summary-box ul {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 13.5px;
    line-height: 1.55;
    color: var(--text);
  }
  section {
    margin-top: 28px;
  }
  h2 {
    margin: 0 0 10px;
    font-size: 17px;
    line-height: 1.3;
    letter-spacing: -0.015em;
    font-weight: 650;
    color: var(--text);
  }
  p, li {
    font-size: 14.5px;
    line-height: 1.68;
    color: var(--secondary);
  }
  p { margin: 0 0 12px; }
  ul, ol {
    margin: 0 0 14px;
    padding-left: 22px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  strong { color: var(--text); font-weight: 600; }
  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.88em;
    padding: 1.5px 5px;
    border-radius: 5px;
    background: var(--code-bg);
    color: var(--text);
  }

  footer {
    max-width: 820px;
    margin: 24px auto 0;
    padding: 0 4px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 12.5px;
    color: var(--muted);
  }
  .footer-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
  }
  .footer-links a {
    color: var(--muted);
    text-decoration: none;
  }
  .footer-links a:hover {
    color: var(--text);
    text-decoration: underline;
  }
  @media print {
    .topbar, footer { display: none; }
    body { background: #ffffff; color: #000000; }
    .doc-card { border: none; padding: 0; }
  }
</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="${MARKETING_URL}">
        <span class="brand-mark" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 17V9.5" />
            <path d="M12 13.5c1.8 0 3.2-.8 4-2" />
            <path d="M12 11.5c-1.6 0-2.8-.7-3.5-1.8" />
            <path d="M6.5 10.5a3.2 3.2 0 0 1 .4-6.3A4.5 4.5 0 0 1 15.8 5a3.5 3.5 0 0 1 .7 6.9" />
            <path d="M7 17h10l-1.2 3.2a1 1 0 0 1-.9.8H9.1a1 1 0 0 1-.9-.8L7 17Z" />
          </svg>
        </span>
        <span>Bonsai</span>
      </a>
      <nav class="nav-group" aria-label="Legal documents">
        ${navLink("privacy", "Privacy")}
        ${navLink("terms", "Terms")}
        ${navLink("refunds", "Refunds")}
        <a class="app-btn" href="${safeOrigin}/">Open App</a>
      </nav>
    </div>
  </header>

  <main>
    <article class="doc-card">
      <p class="eyebrow">${escapeHtml(page.eyebrow)}</p>
      <h1>${escapeHtml(page.title)}</h1>
      <p class="meta-line">Last updated: ${LAST_UPDATED} &middot; Effective for mybonsai.space &amp; app.mybonsai.space</p>

      <div class="summary-box" role="note" aria-label="Summary">
        <div class="summary-title">At a glance</div>
        <ul>${summaryItems}</ul>
      </div>

      ${page.bodyHtml}
    </article>

    <footer>
      <span>Bonsai &middot; <a href="${MARKETING_URL}">mybonsai.space</a></span>
      <div class="footer-links">
        <a href="/privacy">Privacy Policy</a>
        <a href="/terms">Terms of Service</a>
        <a href="/refunds">Refund Policy</a>
        <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>
      </div>
    </footer>
  </main>
</body>
</html>`;
}

export function legalPageResponse(options: {
  slug: LegalPageSlug;
  appOrigin: string;
  method: string;
  requestId: string;
}): Response {
  const html = renderLegalPageHtml(options.slug, options.appOrigin);
  return new Response(options.method === "HEAD" ? null : html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      "X-Request-Id": options.requestId,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}
