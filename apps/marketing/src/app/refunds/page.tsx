import type { Metadata } from "next";
import { LegalPageShell } from "@/components/legal-page-shell";
import { APP_URLS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy · Bonsai",
  description:
    "Clear, student-friendly refund and cancellation terms for Bonsai Bloom subscriptions and 4-Month Semester Passes.",
  alternates: {
    canonical: "https://mybonsai.space/refunds",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/refunds",
    title: "Refund & Cancellation Policy · Bonsai",
    description:
      "Clear, student-friendly refund and cancellation terms for Bonsai Bloom subscriptions and 4-Month Semester Passes.",
  },
};

export default function RefundPolicyPage() {
  return (
    <LegalPageShell
      active="refunds"
      eyebrow="Legal · Billing"
      title="Refund & Cancellation Policy"
      lastUpdated="December 8, 2026"
      summaryPoints={[
        "14-day full refund guarantee on your first Bloom purchase — Monthly, Annual, or Semester Pass.",
        "Cancel Monthly or Annual subscriptions anytime in one click; keep Bloom access until your paid period ends.",
        "The 4-Month Semester Pass ($9.99) is a one-time payment that never auto-renews.",
        "Downgrading to Free never deletes your existing notes, quizzes, flashcards, or study history.",
      ]}
    >
      <section id="guarantee">
        <h2>1. 14-day money-back guarantee</h2>
        <p>
          If Bloom isn&rsquo;t helping you study better, email{" "}
          <a href={APP_URLS.support}>support@mybonsai.space</a> within{" "}
          <strong>14 days of your first purchase</strong> (whether Monthly,
          Annual, or the 4-Month Semester Pass) and we will issue a full
          refund—no hoops to jump through.
        </p>
      </section>

      <section id="cancel-subscription">
        <h2>2. Canceling Monthly or Annual subscriptions</h2>
        <p>
          You can cancel your Bloom Monthly ($3.99/mo) or Bloom Annual ($29/yr)
          subscription at any time in one click:
        </p>
        <ol>
          <li>
            Open Bonsai and click your account name in the bottom-left sidebar.
          </li>
          <li>
            Select <strong>Plan &amp; billing</strong>.
          </li>
          <li>
            Click <strong>Manage billing</strong> to open the Stripe Billing
            Portal and select <strong>Cancel plan</strong>.
          </li>
        </ol>
        <p>
          When you cancel, you keep full Bloom access through the end of your
          current paid billing period, and you will not be charged again.
        </p>
      </section>

      <section id="semester-pass">
        <h2>3. 4-Month Semester Pass</h2>
        <p>
          The <strong>4-Month Semester Pass ($9.99 one-time)</strong> never
          auto-renews. You pay once for four months of full Bloom access. When
          the four months end, your workspace automatically returns to the Free
          plan with zero surprise charges.
        </p>
        <p>
          Semester Passes are eligible for our 14-day money-back guarantee on
          your first purchase.
        </p>
      </section>

      <section id="renewals-duplicates">
        <h2>4. Accidental renewals &amp; billing issues</h2>
        <ul>
          <li>
            <strong>Accidental renewal:</strong> If an Annual or Monthly plan
            renewed unintentionally, email{" "}
            <a href={APP_URLS.support}>support@mybonsai.space</a> within{" "}
            <strong>7 days</strong> of the renewal charge and we will happily
            review and refund unused renewal periods.
          </li>
          <li>
            <strong>Duplicate or erroneous charges:</strong> Contact us anytime
            and we will promptly investigate and refund any duplicate charge.
          </li>
        </ul>
      </section>

      <section id="after-downgrade">
        <h2>5. What happens to your data when you cancel or downgrade</h2>
        <p>
          Your existing notes, PDFs, quizzes, flashcard decks, annotations, and
          study progress <strong>always stay intact</strong> when a subscription
          ends or a Semester Pass expires. If your workspace exceeds Free plan
          creation limits (20 items or 25 MB of storage), you can still view and
          study all existing materials; you simply won&rsquo;t be able to create
          new items until you free up space or re-upgrade to Bloom.
        </p>
      </section>

      <section id="how-to-request">
        <h2>6. How to request a refund &amp; processing times</h2>
        <p>
          Email <a href={APP_URLS.support}>support@mybonsai.space</a> with the
          email address associated with your Bonsai account (or your Account ID
          from <strong>Settings &rarr; Profile</strong>). Approved refunds are
          processed immediately through Stripe back to your original payment
          method and typically appear on your statement within{" "}
          <strong>5–10 business days</strong>, depending on your bank or card
          issuer.
        </p>
      </section>
    </LegalPageShell>
  );
}
