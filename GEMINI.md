# Project UI & Engineering Rules

## Concentric Corner Radius Rule
- For any nested card, panel, or inner container, always enforce:
  `inner radius = outer radius - padding`
- Example: an outer card with `rounded-3xl` (`24px`) and `p-4` (`16px`) padding must use `rounded-lg` (`8px`) on its nested inner cards/boxes (`24 - 16 = 8`).
- In Settings (`settings-page.tsx`, `mcp-integrations-panel.tsx`, `billing-tab.tsx`), top-level cards use `rounded-3xl` (`24px`).
