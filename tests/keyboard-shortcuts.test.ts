import { describe, expect, it } from "vitest";
import {
  KEYBOARD_SHORTCUT_GROUPS,
  detectOperatingSystemLabel,
  detectShortcutPlatform,
  formatKeyToken,
  formatShortcutCompact,
} from "../apps/management/ui/src/lib/keyboard-shortcuts";

describe("keyboard shortcuts platform detection", () => {
  it("prefers User-Agent Client Hints when available", () => {
    expect(
      detectShortcutPlatform({
        userAgentData: { platform: "macOS" },
        platform: "Win32",
      }),
    ).toBe("mac");

    expect(
      detectShortcutPlatform({
        userAgentData: { platform: "Windows" },
        platform: "MacIntel",
      }),
    ).toBe("windows");

    expect(
      detectShortcutPlatform({
        userAgentData: { platform: "Linux" },
      }),
    ).toBe("windows");
  });

  it("falls back to navigator.platform and userAgent", () => {
    expect(detectShortcutPlatform({ platform: "MacIntel" })).toBe("mac");
    expect(detectShortcutPlatform({ platform: "iPad" })).toBe("mac");
    expect(detectShortcutPlatform({ platform: "Win32" })).toBe("windows");
    expect(detectShortcutPlatform({ platform: "Linux x86_64" })).toBe(
      "windows",
    );
    expect(
      detectShortcutPlatform({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      }),
    ).toBe("mac");
    expect(
      detectShortcutPlatform({
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0",
      }),
    ).toBe("windows");
    expect(detectShortcutPlatform(null)).toBe("windows");
  });

  it("returns friendly OS labels", () => {
    expect(
      detectOperatingSystemLabel({ userAgentData: { platform: "macOS" } }),
    ).toBe("macOS");
    expect(
      detectOperatingSystemLabel({ userAgentData: { platform: "Windows" } }),
    ).toBe("Windows");
    expect(detectOperatingSystemLabel({ platform: "Linux x86_64" })).toBe(
      "Linux",
    );
    expect(detectOperatingSystemLabel(null)).toBe("Windows / Linux");
  });
});

describe("keyboard shortcut formatting", () => {
  it("formats modifier and action keys for macOS vs Windows/Linux", () => {
    expect(formatKeyToken("mod", "mac")).toEqual({
      label: "⌘",
      ariaLabel: "Command",
    });
    expect(formatKeyToken("mod", "windows")).toEqual({
      label: "Ctrl",
      ariaLabel: "Control",
    });
    expect(formatKeyToken("shift", "mac").label).toBe("⇧");
    expect(formatKeyToken("shift", "windows").label).toBe("Shift");
    expect(formatKeyToken("enter", "mac").label).toBe("↵");
    expect(formatKeyToken("enter", "windows").label).toBe("Enter");
  });

  it("formats compact shortcut strings per platform", () => {
    expect(formatShortcutCompact(["mod", "K"], "mac")).toBe("⌘K");
    expect(formatShortcutCompact(["mod", "K"], "windows")).toBe("Ctrl+K");
    expect(formatShortcutCompact(["mod", "shift", "+"], "mac")).toBe("⌘⇧+");
    expect(formatShortcutCompact(["mod", "shift", "+"], "windows")).toBe(
      "Ctrl+Shift++",
    );
  });

  it("defines unique, non-empty shortcut entries across groups", () => {
    const ids = new Set<string>();
    for (const group of KEYBOARD_SHORTCUT_GROUPS) {
      expect(group.items.length).toBeGreaterThan(0);
      for (const item of group.items) {
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
        expect(item.bindings.length).toBeGreaterThan(0);
        for (const binding of item.bindings) {
          expect(binding.keys.length).toBeGreaterThan(0);
        }
      }
    }
  });
});
