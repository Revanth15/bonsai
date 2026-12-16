export type GreetingPeriod =
  | "earlyMorning"
  | "lateMorning"
  | "afternoon"
  | "evening"
  | "lateNight";

/**
 * Editable lists of Home header greetings grouped by local time of day.
 * Use `{name}` where the user's first name should appear (automatically
 * omitted cleanly if no name is available).
 */
export const HOME_GREETINGS: Record<GreetingPeriod, readonly string[]> = {
  // 5:00 AM – 8:59 AM
  earlyMorning: [
    "Good morning, {name}",
    "Hello, early bird",
    "Early start today, {name}",
    "Fresh start, {name}",
  ],
  // 9:00 AM – 11:59 AM
  lateMorning: [
    "Good morning, {name}",
    "Let's make sweet progress, {name}",
    "Time to lock in, {name}",
    "What are we cooking today, {name}?",
  ],
  // 12:00 PM – 4:59 PM
  afternoon: [
    "Good afternoon, {name}",
    "Welcome back, {name}",
    "Let's cook, {name}",
    "Dialed in, {name}?",
    "Academic weapon era, {name}",
  ],
  // 5:00 PM – 9:59 PM
  evening: [
    "Good evening, {name}",
    "Evening lock-in, {name}",
    "Time to clutch up, {name}",
    "Winding down or locking in, {name}?",
  ],
  // 10:00 PM – 4:59 AM
  lateNight: [
    "Hello, night owl",
    "Late-night grind, {name}",
    "Still cooking, {name}?",
    "We're not cooked yet, {name}",
    "Burning the midnight oil, {name}?",
  ],
};

/**
 * Extra phrases mixed into the rotation whenever the user has an upcoming exam.
 */
export const UPCOMING_EXAM_GREETINGS: readonly string[] = [
  "We're not cooked yet, {name}",
  "Time to clutch up, {name}",
  "Academic weapon era, {name}",
  "Time to lock in, {name}",
];

export function getGreetingPeriod(date: Date = new Date()): GreetingPeriod {
  const hour = date.getHours();
  if (hour >= 5 && hour < 9) return "earlyMorning";
  if (hour >= 9 && hour < 12) return "lateMorning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "lateNight";
}

export function formatGreetingTemplate(
  template: string,
  firstName?: string | null,
): string {
  const cleanedName = firstName?.trim();
  if (cleanedName) {
    return template.replace(/\{name\}/g, cleanedName);
  }
  return template
    .replace(/,\s*\{name\}/g, "")
    .replace(/\s*\{name\}/g, "")
    .replace(/\s+([?!.,])/g, "$1")
    .trim();
}

export function pickHomeGreeting(options: {
  firstName?: string | null;
  hasUpcomingExam?: boolean;
  seed?: number;
  now?: Date;
}): string {
  const { firstName, hasUpcomingExam = false, seed = Math.random(), now } = options;
  const period = getGreetingPeriod(now);
  const basePool = HOME_GREETINGS[period];
  const pool = hasUpcomingExam
    ? Array.from(new Set([...basePool, ...UPCOMING_EXAM_GREETINGS]))
    : basePool;
  const clampedSeed = Math.min(Math.max(seed, 0), 0.999999);
  const template = pool[Math.floor(clampedSeed * pool.length)] ?? basePool[0];
  return formatGreetingTemplate(template, firstName);
}
