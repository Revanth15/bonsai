# Project UI & Engineering Rules

## Flat Divided List Cards (No Card-Inside-Card)
- When a card contains multiple rows, repeated objects, or list items (e.g. API tokens, Connected apps, Workspaces, Account details, Usage meters, Keyboard shortcuts), **never wrap each item in an inner bordered card**.
- Instead, render items as full-bleed rows directly inside the single outer `rounded-3xl` card, separated by a horizontal divider (`divide-y divide-border`).
- In Settings, use `<SettingsCardSection noPadding>` with `<SettingsCardList>` (from `apps/management/ui/src/components/settings-card.tsx`) and row padding `px-4 py-4 sm:px-5` (or `px-4 py-3 sm:px-5` for compact key-value rows), matching the **API tokens** pattern in `mcp-integrations-panel.tsx`.
- Reserve nested bordered containers only for distinct interactive controls or embedded widgets (e.g. segmented radio/preset tiles, code/terminal blocks, inputs, or live previews)—never for stacked list items.

## Concentric Corner Radius Rule
- For any genuinely nested panel, control, or embedded widget inside a padded card, always enforce:
  `inner radius = outer radius - padding`
- Example: an outer card with `rounded-3xl` (`24px`) and `p-4` (`16px`) padding must use `rounded-lg` (`8px`) on its nested inner boxes (`24 - 16 = 8`).
- In Settings (`settings-page.tsx`, `mcp-integrations-panel.tsx`, `billing-tab.tsx`), top-level cards use `rounded-3xl` (`24px`).
