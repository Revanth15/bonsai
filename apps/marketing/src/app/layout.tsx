import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  Instrument_Serif,
  Inter,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});

const instrument = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-instrument",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f3ec" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1410" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL("https://mybonsai.space"),
  title: "Bonsai — AI Study Workspace for Quizzes, Flashcards & Exams",
  description:
    "AI study workspace for students with timed quizzes, spaced repetition flashcards, PDF active reading, and Claude/ChatGPT MCP integration.",
  keywords: [
    "Bonsai",
    "AI study workspace",
    "interactive quizzes",
    "SM-2 spaced repetition",
    "flashcards",
    "MCP tutor",
    "Claude study",
    "ChatGPT study",
    "exam mode",
    "PDF annotations",
  ],
  authors: [{ name: "Bonsai" }],
  alternates: {
    canonical: "https://mybonsai.space",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-64x64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space",
    siteName: "Bonsai",
    title: "Bonsai — AI Study Workspace for Quizzes, Flashcards & Exams",
    description:
      "AI study workspace for students with timed quizzes, spaced repetition flashcards, PDF active reading, and Claude/ChatGPT MCP integration.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Bonsai — AI Study Workspace for Quizzes, Flashcards & Exams",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Bonsai — AI Study Workspace for Quizzes, Flashcards & Exams",
    description:
      "AI study workspace for students with timed quizzes, spaced repetition flashcards, PDF active reading, and Claude/ChatGPT MCP integration.",
    images: ["/og-image.png"],
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('bonsai-marketing-theme');var t=(s==='dark'||s==='light')?s:'light';document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${bricolage.variable} ${instrument.variable} ${inter.variable} ${jetbrains.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <div
          aria-hidden="true"
          className="washi-grain pointer-events-none fixed inset-0 -z-10 opacity-[0.14] dark:opacity-[0.07]"
        />
        {children}
      </body>
    </html>
  );
}
