import { FeatureSections } from "@/components/feature-sections";
import { FooterCta } from "@/components/footer-cta";
import { HeroShowcase } from "@/components/hero-showcase";
import { PricingAndFaq } from "@/components/pricing-faq";
import { FooterRevealShell } from "@/components/site-footer";
import { APP_URLS, FAQ_ITEMS } from "@/lib/constants";

const SOFTWARE_APP_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Bonsai",
  url: APP_URLS.home,
  image: `${APP_URLS.home}/og-image.png`,
  applicationCategory: "EducationalApplication",
  operatingSystem: "Web",
  description:
    "AI study workspace for students with timed quizzes, spaced repetition flashcards, PDF active reading, and Claude/ChatGPT MCP integration.",
  offers: [
    {
      "@type": "Offer",
      name: "Free",
      price: "0",
      priceCurrency: "USD",
      description:
        "Forever free with 20 notes & quizzes, timed exams, flashcards, and Claude/ChatGPT MCP connection.",
      url: APP_URLS.signup,
    },
    {
      "@type": "Offer",
      name: "Bloom 4-Month Semester Pass",
      price: "9.99",
      priceCurrency: "USD",
      description:
        "One-time payment for 4 full months of Bloom access. Never auto-renews.",
      url: `${APP_URLS.signup}?plan=bloom_semester_pass`,
    },
    {
      "@type": "Offer",
      name: "Bloom Annual",
      price: "29.00",
      priceCurrency: "USD",
      description: "Full Bloom access billed once a year ($2.42/month).",
      url: `${APP_URLS.signup}?plan=bloom_annual`,
    },
    {
      "@type": "Offer",
      name: "Bloom Monthly",
      price: "3.99",
      priceCurrency: "USD",
      description: "Full Bloom access billed monthly. Cancel anytime.",
      url: `${APP_URLS.signup}?plan=bloom_monthly`,
    },
  ],
};

const FAQ_PAGE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.a,
    },
  })),
};

export default function HomePage() {
  return (
    <FooterRevealShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(SOFTWARE_APP_JSON_LD),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(FAQ_PAGE_JSON_LD),
        }}
      />
      <HeroShowcase />
      <FeatureSections />
      <PricingAndFaq />
      <FooterCta />
    </FooterRevealShell>
  );
}
