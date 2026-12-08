import {
  Building2,
  CircleDollarSign,
  KeyRound,
  Plug,
  User,
  type LucideIcon,
} from "lucide-react";

export type SidebarContextMode = "library" | "settings";

export type SettingsSectionId =
  | "profile"
  | "billing"
  | "workspace"
  | "api-keys"
  | "integrations";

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
          "Switch active workspaces and claim legacy sync links into your account.",
        icon: Building2,
        keywords: ["organization", "team", "switch", "legacy", "claim"],
      },
      {
        id: "api-keys",
        label: "API keys",
        title: "API keys",
        description:
          "Create and revoke bearer tokens for the CLI and agent skills.",
        icon: KeyRound,
        keywords: ["token", "cli", "bearer", "secret", "auth"],
      },
      {
        id: "integrations",
        label: "MCP & CLI",
        title: "MCP & CLI",
        description:
          "Connect Claude, ChatGPT, or CLI tools and manage OAuth 2.1 connections.",
        icon: Plug,
        keywords: ["oauth", "claude", "chatgpt", "mcp", "skill", "cli"],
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
