---
name: design-styleguide
description: Implements a design system style guide
---

# Design System Style Guide Expert

Use this skill to implement a design system style guide

Create a self-contained, single-file HTML design system styleguide artifact at `design-system-styleguide.html` (and open it as an interactive artifact).

### Technical & CSP Constraints
- **Zero external dependencies:** No external fonts, CDN scripts, or remote images. Use modern system font stacks (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` for UI and `ui-monospace, "SF Mono", Menlo, Consolas, monospace` for code/tabular data), inline SVGs for all icons, and vanilla CSS + JavaScript in a single `.html` file.
- **Token-first architecture:** Define all colors, spacing, radii, typography, borders, and transitions as CSS custom properties under `:root` (Light Mode) and `[data-theme="dark"]` (Dark Mode). Never hardcode hex values inside component rules.

### Aesthetic Direction
- **Style:** [High-craft, restrained editorial & developer-tool aesthetic — crisp hairline borders (`1px solid`), subtle surface elevation, zero heavy drop shadows, high-contrast typography].
- **Accent:** [Refined cobalt/indigo `#2563EB` in light mode, `#60A5FA` in dark mode], keeping 90% of the canvas neutral.

### Interactive Controls (Sticky Top Bar)
Include a sticky top utility header with:
1. **Theme Toggle:** Live switcher between Light Mode and Dark Mode (updating `data-theme` and showing current active token values).
2. **Global State Switcher:** Interactive buttons to toggle all components simultaneously across **Default**, **Hover/Focus**, **Loading (Skeleton)**, **Disabled**, and **Error** states.
3. **Click-to-Copy Tokens:** Clicking any color swatch, spacing block, or typography specimen copies its CSS variable name (e.g., `var(--surface-elevated)`) to the clipboard and triggers a non-intrusive toast notification.

### Styleguide Sections to Include
1. **Color Tokens & Contrast:**
   - Semantic swatches grouped by *Backgrounds & Surfaces* (`--bg-canvas`, `--surface-primary`, `--surface-elevated`, `--surface-subtle`), *Text* (`--text-primary`, `--text-secondary`, `--text-tertiary`), *Borders* (`--border-subtle`, `--border-strong`), and *Semantic Status* (`--accent`, `--success`, `--warning`, `--danger`).
   - Display each swatch's CSS variable name, resolved hex value for the active theme, and WCAG contrast ratio badge.
2. **Typography Scale:**
   - Specimens from Display (`32px`, tight `-0.025em` tracking) down to Micro/Caption (`12px`), plus a Monospace tabular-numeral (`font-variant-numeric: tabular-nums`) specimen showing aligned financial/metric figures.
   - Show font size, line height, weight, and letter-spacing metadata next to each specimen.
3. **Spacing & Border Radii:**
   - Visual 4px/8px scale bars (`4px` through `64px`) and radius cards (`4px`, `8px`, `12px`, `9999px`).
4. **Core Interactive Components (All Responding to the Global State Switcher):**
   - **Buttons:** Primary, Secondary, Ghost, and Destructive variants across Small, Medium, and Large sizes (with inline SVG icons and loading spinners).
   - **Form Inputs:** Text input, select dropdown, search field with clear button, checkbox, radio group, and toggle switch—showing helper text, focus rings (`:focus-visible`), and inline validation error messages.
   - **Data Display & Feedback:** Status badges/pills, metric KPI cards with trend indicators, an alert banner, a compact data table with sortable headers and tabular numbers, and an Empty State card with a clear primary action.
5. **Accessibility & Motion Check:**
   - Respect `@media (prefers-reduced-motion: reduce)` and ensure all interactive controls have visible keyboard focus outlines and proper `aria-*` attributes.

### create design system
1. Extract the :root and [data-theme='dark'] variables from 
2. design-system-styleguide.html into tokens.css 
3. document the usage rules in DESIGN_SYSTEM.md

Use realistic domain data (e.g., an API & Deployment Telemetry Platform) rather than "Lorem ipsum." Ensure clean alignment, generous breathing room, and zero horizontal overflow on desktop or narrow viewports.