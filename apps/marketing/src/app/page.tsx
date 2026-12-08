import { FeatureSections } from "@/components/feature-sections";
import { FooterCta } from "@/components/footer-cta";
import { HeroShowcase } from "@/components/hero-showcase";
import { PricingAndFaq } from "@/components/pricing-faq";

export default function HomePage() {
  return (
    <main>
      <HeroShowcase />
      <FeatureSections />
      <PricingAndFaq />
      <FooterCta />
    </main>
  );
}
