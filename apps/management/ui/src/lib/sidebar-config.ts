import {
  Building2,
  CircleDollarSign,
  Keyboard,
  Plug,
  Type,
  User,
  type LucideIcon,
} from "lucide-react";

export type SidebarContextMode = "library" | "settings";

export type SettingsSectionId =
  | "profile"
  | "billing"
  | "workspace"
  | "integrations"
  | "appearance"
  | "shortcuts";

export interface SettingsNavItem {
  id: SettingsSectionId;
  label: string;
  title: string;
  description: string;
  icon: LucideIcon;
  keywords?: ReadonlyArray<string>;
}

export interface SettingsNavGroup {
  id: string;
  label?: string;
  items: ReadonlyArray<SettingsNavItem>;
}

/**
 * Declarative configuration for the Settings sidebar & page sections.
 * Add, reorder, or group settings sections here and both the adaptive sidebar
 * and settings header/routing update automatically.
 */
export const SETTINGS_NAV_GROUPS: ReadonlyArray<SettingsNavGroup> = [
  {
    id: "account",
    label: "Account",
    items: [
      {
        id: "profile",
        label: "Profile",
        title: "Profile",
        description:
          "Manage your display name, password, account details, and account deletion.",
        icon: User,
        keywords: [
          "avatar",
          "email",
          "name",
          "password",
          "delete",
          "account",
          "id",
        ],
      },
      {
        id: "billing",
        label: "Plan & billing",
        title: "Plan & billing",
        description:
          "Compare plans, monitor workspace usage, and manage billing.",
        icon: CircleDollarSign,
        keywords: ["plan", "upgrade", "bloom", "stripe", "usage", "quota"],
      },
    ],
  },
  {
    id: "workspace",
    label: "Workspace",
    items: [
      {
        id: "workspace",
        label: "Workspaces",
        title: "Workspaces",
        description:
          "Switch active workspaces for your library and billing context.",
        icon: Building2,
        keywords: ["organization", "team", "switch"],
      },
      {
        id: "integrations",
        label: "MCP & API",
        title: "MCP & API",
        description:
          "Connect AI tools over MCP, manage connected apps, and create workspace API tokens.",
        icon: Plug,
        keywords: [
          "oauth",
          "claude",
          "chatgpt",
          "gemini",
          "provider",
          "default",
          "favorite",
          "mcp",
          "skill",
          "cli",
          "token",
          "api",
          "key",
          "bearer",
        ],
      },
    ],
  },
  {
    id: "preferences",
    label: "Preferences",
    items: [
      {
        id: "appearance",
        label: "Appearance",
        title: "Appearance",
        description:
          "Adjust text size, theme, and quiz display controls across your workspace.",
        icon: Type,
        keywords: [
          "font",
          "size",
          "text",
          "scale",
          "zoom",
          "readability",
          "accessibility",
          "larger",
          "smaller",
          "quiz",
          "flag",
          "confidence",
          "buttons",
          "flashcards",
          "theme",
          "dark",
          "light",
          "display",
        ],
      },
      {
        id: "shortcuts",
        label: "Keyboard shortcuts",
        title: "Keyboard shortcuts",
        description:
          "View all keyboard bindings across navigation, previews, flashcards, and quizzes.",
        icon: Keyboard,
        keywords: [
          "keyboard",
          "shortcuts",
          "hotkeys",
          "keybindings",
          "mac",
          "windows",
          "linux",
          "cmd",
          "ctrl",
          "zoom",
          "sidebar",
          "command",
          "flashcards",
          "quiz",
        ],
      },
    ],
  },
];

export const SETTINGS_NAV_ITEMS: ReadonlyArray<SettingsNavItem> =
  SETTINGS_NAV_GROUPS.flatMap((group) => group.items);

export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = "workspace";

export function isSettingsSectionId(value: string): value is SettingsSectionId {
  return SETTINGS_NAV_ITEMS.some((item) => item.id === value);
}

export function getSettingsNavItem(section: SettingsSectionId): SettingsNavItem {
  return (
    SETTINGS_NAV_ITEMS.find((item) => item.id === section) ??
    SETTINGS_NAV_ITEMS[0]
  );
}
