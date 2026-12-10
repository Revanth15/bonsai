export const APP_URLS = {
  home: "https://mybonsai.space",
  app: "https://app.mybonsai.space",
  signup: "https://app.mybonsai.space/signup",
  login: "https://app.mybonsai.space/login",
  privacy: "https://mybonsai.space/privacy",
  terms: "https://mybonsai.space/terms",
  refunds: "https://mybonsai.space/refunds",
  support: "mailto:support@mybonsai.space",
} as const;

export type BillingCycleId =
  | "bloom_annual"
  | "bloom_monthly"
  | "bloom_semester_pass";

export interface BloomCycleOption {
  id: BillingCycleId;
  label: string;
  pill?: string;
  heroPrice: string;
  heroUnit: string;
  strikePrice?: string;
  billingCaption: string;
  cardBadge: string;
  ctaLabel: string;
}

export const BLOOM_CYCLE_OPTIONS: ReadonlyArray<BloomCycleOption> = [
  {
    id: "bloom_annual",
    label: "Annual",
    pill: "Save 39%",
    heroPrice: "$2.42",
    heroUnit: "/ month",
    strikePrice: "$3.99",
    billingCaption: "Billed $29 once a year. Save 39%.",
    cardBadge: "Best value",
    ctaLabel: "Get Bloom ($29/yr)",
  },
  {
    id: "bloom_monthly",
    label: "Monthly",
    heroPrice: "$3.99",
    heroUnit: "/ month",
    billingCaption: "Billed monthly. Cancel whenever you want.",
    cardBadge: "Flexible",
    ctaLabel: "Get Bloom ($3.99/mo)",
  },
  {
    id: "bloom_semester_pass",
    label: "Semester Pass",
    pill: "4 mo",
    heroPrice: "$9.99",
    heroUnit: "one-time",
    billingCaption: "4 full months. Never auto-renews.",
    cardBadge: "No auto-renew",
    ctaLabel: "Get 4-Month Pass ($9.99)",
  },
];

export const FREE_HIGHLIGHTS: ReadonlyArray<{ title: string; detail: string }> = [
  { title: "20 notes & quizzes", detail: "25 MB of storage" },
  { title: "Practice & timed exams", detail: "Unlimited tries" },
  { title: "Connect your AI", detail: "Claude & ChatGPT read notes and make quizzes" },
  { title: "Cloud sync", detail: "Up to 3 synced study docs" },
  { title: "Try Bloom features", detail: "1 retry drill · 2 PDF exports" },
  { title: "Version history", detail: "Last 5 saves kept" },
];

export const BLOOM_HIGHLIGHTS: ReadonlyArray<{ title: string; detail: string }> = [
  { title: "2,000 notes & quizzes", detail: "5 GB of storage" },
  { title: "Unlimited Retry Drills", detail: "Keep drilling what you missed" },
  { title: "Unlimited cloud sync", detail: "Switch between laptop & tablet" },
  { title: "Clean PDF worksheets", detail: "Unlimited, unbranded exports" },
  { title: "Smarter AI help", detail: "Adds weak-topic & quiz-mistake context for your AI" },
  { title: "Private share links", detail: "Passcodes & 30-version restore" },
];

export const FAQ_ITEMS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: "How does connecting Claude or ChatGPT work?",
    a: "Link Bonsai to Claude or ChatGPT once in a couple of clicks. After that, your AI can read your lecture slides, check what you got wrong on past quizzes, and drop new practice tests or flashcards straight into your classes. It runs on the AI account you already use.",
  },
  {
    q: "Does the 4-Month Semester Pass auto-renew?",
    a: "Nope. You pay $9.99 once for four months of full Bloom access. When the semester is over, your account drops back to Free and all your notes and quizzes stay right where you left them.",
  },
  {
    q: "What do I get on the Free plan?",
    a: "Free stays free forever, with no card required. You get 20 notes and quizzes, unlimited practice and timed exams, daily flashcards, and AI connection included.",
  },
  {
    q: "Is my study material private?",
    a: "Yes. Your PDFs, handwritten notes, and quiz scores are private by default. Nothing is visible to anyone else unless you share a link, and we never sell student data or train models on your notes.",
  },
  {
    q: "What if I want a refund?",
    a: "If Bloom isn't helping you study better, email support@mybonsai.space within 14 days of your first purchase for a full refund. You can also cancel monthly or annual plans anytime in one click.",
  },
  {
    q: "Can classmates take a quiz I share without an account?",
    a: "Yes. Send them your link and they can take the quiz or go through the flashcards right in their browser. If they want to keep it, they can save a copy to their own workspace in one click.",
  },
];
