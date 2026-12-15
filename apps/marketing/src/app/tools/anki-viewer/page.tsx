import type { Metadata } from "next";
import { AnkiViewerTool } from "@/components/tools/anki-viewer-tool";
import { ToolsShell } from "@/components/tools/tools-shell";

const PAGE_URL = "https://mybonsai.space/tools/anki-viewer";

export const metadata: Metadata = {
  title: "Free Anki (.apkg) Viewer & CSV Converter · Bonsai Tools",
  description:
    "Drag and drop any Anki .apkg deck to inspect flashcards, preview cloze deletions, filter by tag or sub-deck, and export to CSV or TSV directly in your browser. Zero signup, 100% private.",
  keywords: [
    "anki viewer",
    "apkg viewer",
    "apkg to csv",
    "convert apkg to csv",
    "open apkg file online",
    "anki deck inspector",
    "anki to csv converter",
  ],
  alternates: {
    canonical: PAGE_URL,
  },
  openGraph: {
    title: "Free Anki (.apkg) Viewer & CSV Converter · Bonsai",
    description:
      "Inspect Anki .apkg decks and convert flashcards to CSV/TSV 100% in-browser with zero signup.",
    url: PAGE_URL,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Free Anki (.apkg) Viewer & CSV Converter · Bonsai",
    description:
      "Inspect Anki .apkg decks and convert flashcards to CSV/TSV 100% in-browser with zero signup.",
  },
};

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Bonsai Anki (.apkg) Viewer & CSV Converter",
  url: PAGE_URL,
  applicationCategory: "EducationalApplication",
  operatingSystem: "Any",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  description:
    "Free in-browser tool to open Anki .apkg files, inspect flashcards and cloze deletions, and export to CSV or TSV without uploading files.",
};

export default function AnkiViewerPage() {
  return (
    <ToolsShell toolName="Anki Viewer">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
      <AnkiViewerTool />
    </ToolsShell>
  );
}
