---
name: design-rules
description: Implements a design rules artifact
---

## Design System & UI Artifact Rules

Whenever creating or modifying UI components, screens, or HTML artifacts, strictly adhere to the token architecture and visual patterns established in `design-system-styleguide.html` (and extracted into `tokens.css` / `DESIGN_SYSTEM.md`).

### 1. Token Enforcement (Zero Hardcoding)
- **Colors:** Never use raw hex, `rgb()`, or named colors in component CSS or inline styles. Always reference semantic CSS custom properties (`--bg-canvas`, `--surface-primary`, `--surface-elevated`, `--surface-subtle`, `--text-primary`, `--text-secondary`, `--text-tertiary`, `--border-subtle`, `--border-strong`, `--accent`, `--success`, `--warning`, `--danger`).
- **Theming:** Support both Light Mode (`:root`) and Dark Mode (`[data-theme="dark"]`) automatically via semantic tokens. Never write theme-specific overrides inside component classes.
- **Spacing & Radii:** Snap all margins, padding, and gaps to the 4px/8px spacing tokens (`--space-1` through `--space-16`). Use only defined border-radius tokens (`--radius-sm` `4px`, `--radius-md` `8px`, `--radius-lg` `12px`, `--radius-pill` `9999px`).

### 2. Visual & Typographic Discipline
- **Font Stacks:** Use the defined system UI sans-serif stack for interface copy and the monospace stack with `font-variant-numeric: tabular-nums` for all metrics, timestamps, IDs, and financial/numeric columns.
- **Elevation & Borders:** Use crisp `1px solid var(--border-subtle)` hairline borders and subtle surface contrast (`--surface-elevated`) to separate containers. Do not use heavy drop shadows or decorative gradients.
- **Accent Restraint:** Keep ~90% of the viewport neutral. Reserve `var(--accent)` strictly for primary actions, active navigation states, and focus rings.

### 3. Artifact & Component Standards
- **Self-Contained Artifacts:** Single-file HTML artifacts must have zero external network dependencies (no Google Fonts, external CDNs, or remote image URLs). Use inline SVGs for all icons.
- **Complete UI States:** Every new view or data component must account for **Default**, **Hover/Focus** (`:focus-visible`), **Loading (Skeleton)**, **Disabled**, and **Error/Empty** states.
- **Realistic Copy:** Never use "Lorem ipsum" or placeholder names. Use authentic domain terminology and realistic edge-case data lengths.
- **Accessibility & Motion:** Include proper `aria-*` attributes, visible keyboard focus outlines, and respect `@media (prefers-reduced-motion: reduce)`.
