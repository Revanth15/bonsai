export type ShortcutPlatform = "mac" | "windows";

export interface PlatformNavigatorLike {
  userAgentData?: {
    platform?: string;
  };
  platform?: string;
  userAgent?: string;
}

export type ShortcutKeyToken =
  | "mod"
  | "shift"
  | "alt"
  | "enter"
  | "esc"
  | "space"
  | "up"
  | "down"
  | "left"
  | "right"
  | (string & {});

export interface ShortcutBinding {
  /** Sequence of keys pressed together as a chord. */
  keys: ReadonlyArray<ShortcutKeyToken>;
}

export interface KeyboardShortcutEntry {
  id: string;
  label: string;
  description?: string;
  /** One or more alternative bindings (e.g. Cmd+B or Cmd+S). */
  bindings: ReadonlyArray<ShortcutBinding>;
  /** Optional separator between multiple bindings (default: "or"). */
  separator?: "or" | "/";
  keywords?: ReadonlyArray<string>;
}

export interface KeyboardShortcutGroup {
  id: string;
  title: string;
  caption: string;
  items: ReadonlyArray<KeyboardShortcutEntry>;
}

const APPLE_PLATFORM_RE = /mac|iphone|ipad|ipod/i;
const WINDOWS_PLATFORM_RE = /win/i;
const LINUX_PLATFORM_RE = /linux|x11|cros/i;

function resolveNavigator(
  nav?: PlatformNavigatorLike | null,
): PlatformNavigatorLike | null {
  if (nav !== undefined) return nav;
  if (typeof navigator === "undefined") return null;
  return navigator as PlatformNavigatorLike;
}

/**
 * Smartly detects whether the user is on a macOS/Apple keyboard layout
 * or a Windows/Linux keyboard layout using User-Agent Client Hints first,
 * falling back to `navigator.platform` and `navigator.userAgent`.
 */
export function detectShortcutPlatform(
  nav?: PlatformNavigatorLike | null,
): ShortcutPlatform {
  const target = resolveNavigator(nav);
  if (!target) return "windows";

  const hintPlatform = target.userAgentData?.platform?.trim();
  if (hintPlatform) {
    return APPLE_PLATFORM_RE.test(hintPlatform) ? "mac" : "windows";
  }

  const legacyPlatform = target.platform?.trim();
  if (legacyPlatform) {
    if (APPLE_PLATFORM_RE.test(legacyPlatform)) return "mac";
    if (
      WINDOWS_PLATFORM_RE.test(legacyPlatform) ||
      LINUX_PLATFORM_RE.test(legacyPlatform)
    ) {
      return "windows";
    }
  }

  const ua = target.userAgent?.trim();
  if (ua && APPLE_PLATFORM_RE.test(ua)) {
    return "mac";
  }

  return "windows";
}

/**
 * Returns a friendly detected OS name for display (e.g. "macOS", "Windows", "Linux").
 */
export function detectOperatingSystemLabel(
  nav?: PlatformNavigatorLike | null,
): string {
  const target = resolveNavigator(nav);
  if (!target) return "Windows / Linux";

  const source =
    target.userAgentData?.platform ||
    target.platform ||
    target.userAgent ||
    "";

  if (APPLE_PLATFORM_RE.test(source)) return "macOS";
  if (WINDOWS_PLATFORM_RE.test(source)) return "Windows";
  if (LINUX_PLATFORM_RE.test(source)) return "Linux";
  return "Windows / Linux";
}

export interface FormattedKeyCap {
  label: string;
  ariaLabel: string;
}

export function formatKeyToken(
  token: ShortcutKeyToken,
  platform: ShortcutPlatform,
): FormattedKeyCap {
  switch (token) {
    case "mod":
      return platform === "mac"
        ? { label: "⌘", ariaLabel: "Command" }
        : { label: "Ctrl", ariaLabel: "Control" };
    case "shift":
      return platform === "mac"
        ? { label: "⇧", ariaLabel: "Shift" }
        : { label: "Shift", ariaLabel: "Shift" };
    case "alt":
      return platform === "mac"
        ? { label: "⌥", ariaLabel: "Option" }
        : { label: "Alt", ariaLabel: "Alt" };
    case "enter":
      return platform === "mac"
        ? { label: "↵", ariaLabel: "Return" }
        : { label: "Enter", ariaLabel: "Enter" };
    case "esc":
      return { label: "Esc", ariaLabel: "Escape" };
    case "space":
      return { label: "Space", ariaLabel: "Space" };
    case "up":
      return { label: "↑", ariaLabel: "Up Arrow" };
    case "down":
      return { label: "↓", ariaLabel: "Down Arrow" };
    case "left":
      return { label: "←", ariaLabel: "Left Arrow" };
    case "right":
      return { label: "→", ariaLabel: "Right Arrow" };
    default:
      return { label: token, ariaLabel: token };
  }
}

/**
 * Formats a compact inline shortcut string (e.g. "⌘K" on macOS, "Ctrl+K" on Windows/Linux).
 */
export function formatShortcutCompact(
  keys: ReadonlyArray<ShortcutKeyToken>,
  platform: ShortcutPlatform,
): string {
  const labels = keys.map((key) => formatKeyToken(key, platform).label);
  return platform === "mac" ? labels.join("") : labels.join("+");
}

export const KEYBOARD_SHORTCUT_GROUPS: ReadonlyArray<KeyboardShortcutGroup> = [
  {
    id: "global",
    title: "Navigation & commands",
    caption:
      "Available anywhere in Bonsai, including while focused inside an interactive HTML preview.",
    items: [
      {
        id: "command-menu",
        label: "Open command menu",
        description: "Search documents, spaces, and quick actions.",
        bindings: [{ keys: ["mod", "K"] }],
        keywords: ["search", "palette", "jump", "find"],
      },
      {
        id: "toggle-sidebar",
        label: "Toggle sidebar",
        description: "Collapse or expand the library sidebar.",
        bindings: [{ keys: ["mod", "B"] }, { keys: ["mod", "S"] }],
        keywords: ["collapse", "expand", "dock", "navigation"],
      },
      {
        id: "navigate-command-menu",
        label: "Move through command results",
        description: "Highlight the previous or next item in the command menu.",
        bindings: [{ keys: ["up"] }, { keys: ["down"] }],
        separator: "/",
        keywords: ["arrows", "palette", "select"],
      },
      {
        id: "select-command-item",
        label: "Run highlighted command",
        description: "Execute the currently selected command menu item.",
        bindings: [{ keys: ["enter"] }],
        keywords: ["confirm", "open", "palette"],
      },
      {
        id: "dismiss-overlay",
        label: "Close dialog or popover",
        description: "Dismiss open menus, modals, and annotation popovers.",
        bindings: [{ keys: ["esc"] }],
        keywords: ["cancel", "exit", "modal", "close"],
      },
    ],
  },
  {
    id: "document",
    title: "Document & preview",
    caption:
      "Shortcuts for viewing, reloading, and scaling the active document stage.",
    items: [
      {
        id: "open-in-new-tab",
        label: "Open page in new tab",
        description: "Launch the active HTML document in a standalone tab.",
        bindings: [{ keys: ["mod", "M"] }],
        keywords: ["external", "launch", "browser", "tab"],
      },
      {
        id: "reload-document",
        label: "Reload active document",
        description: "Refresh the preview frame or latest document data.",
        bindings: [{ keys: ["mod", "R"] }],
        keywords: ["refresh", "sync", "preview"],
      },
      {
        id: "zoom-in-preview",
        label: "Zoom in / larger text",
        description:
          "Increase preview zoom on HTML/files, or increase text size on quizzes and flashcards.",
        bindings: [{ keys: ["mod", "shift", "+"] }],
        keywords: ["scale", "magnify", "larger", "font", "text", "size"],
      },
      {
        id: "zoom-out-preview",
        label: "Zoom out / smaller text",
        description:
          "Decrease preview zoom on HTML/files, or decrease text size on quizzes and flashcards.",
        bindings: [{ keys: ["mod", "shift", "-"] }],
        keywords: ["scale", "shrink", "smaller", "font", "text", "size"],
      },
      {
        id: "zoom-reset-preview",
        label: "Reset zoom / text size",
        description: "Return preview zoom or quiz/flashcard text size to 100%.",
        bindings: [{ keys: ["mod", "shift", "0"] }],
        keywords: ["scale", "100%", "default", "font", "text", "size"],
      },
    ],
  },
  {
    id: "flashcards",
    title: "Flashcards & due review",
    caption:
      "Active while studying a flashcard deck or running a spaced-repetition review session.",
    items: [
      {
        id: "flip-card",
        label: "Flip flashcard",
        description: "Reveal the answer or flip back to the prompt.",
        bindings: [{ keys: ["space"] }, { keys: ["enter"] }],
        keywords: ["reveal", "turn", "answer", "study"],
      },
      {
        id: "toggle-hint",
        label: "Toggle card hint",
        description: "Show or hide the hint before revealing the answer.",
        bindings: [{ keys: ["H"] }],
        keywords: ["clue", "help", "study"],
      },
      {
        id: "rate-again",
        label: "Rate card: Again",
        description: "Schedule the revealed card for immediate review.",
        bindings: [{ keys: ["1"] }],
        keywords: ["srs", "rating", "repeat", "forgot"],
      },
      {
        id: "rate-good",
        label: "Rate card: Good",
        description: "Mark the revealed card as recalled normally.",
        bindings: [{ keys: ["2"] }],
        keywords: ["srs", "rating", "pass"],
      },
      {
        id: "rate-easy",
        label: "Rate card: Easy",
        description: "Mark the revealed card as effortless to extend its interval.",
        bindings: [{ keys: ["3"] }],
        keywords: ["srs", "rating", "mastered"],
      },
      {
        id: "save-card-edit",
        label: "Save card edits",
        description: "Save changes while editing a flashcard in Browse mode.",
        bindings: [{ keys: ["mod", "enter"] }],
        keywords: ["edit", "browse", "submit"],
      },
    ],
  },
  {
    id: "quizzes-reading",
    title: "Quizzes & active reading",
    caption:
      "Speed up question navigation, handwritten uploads, and margin annotations.",
    items: [
      {
        id: "quiz-prev-next",
        label: "Previous or next question",
        description: "Step between questions in the quiz player.",
        bindings: [{ keys: ["left"] }, { keys: ["right"] }],
        separator: "/",
        keywords: ["quiz", "navigate", "arrows"],
      },
      {
        id: "quiz-paste-work",
        label: "Paste handwritten work",
        description: "Paste a clipboard image onto a quiz question.",
        bindings: [{ keys: ["mod", "V"] }],
        keywords: ["clipboard", "image", "photo", "upload"],
      },
      {
        id: "save-margin-note",
        label: "Save margin note",
        description: "Submit an active reading note or highlight annotation.",
        bindings: [{ keys: ["mod", "enter"] }],
        keywords: ["annotation", "reading", "comment", "pdf"],
      },
      {
        id: "save-selection-comment",
        label: "Save selection comment",
        description: "Confirm a text highlight comment in file preview.",
        bindings: [{ keys: ["enter"] }],
        keywords: ["highlight", "pdf", "comment", "file"],
      },
    ],
  },
];
