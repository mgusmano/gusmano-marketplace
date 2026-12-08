# Sencha Design System: token usage

Tokens are the single source of visual values. They live in [tokens.css](tokens.css). Components reference tokens with `var(--name)` and never contain raw values.

## Create a Claude Code Design Artifact

* Create a Claude Code Design Artifact with one artboard, Main.dc.html, at 1280×960 px, with expand set to "fill" so it's a fluid web page rather than a fixed frame. Use the Design type's artboard format: keep the support.js script tag in the head, use an <x-dc> root with a <helmet> style block, and include a classic-JS DCLogic component with one tweak prop.

## Files

- `tokens.css`: all custom properties. Light values on `:root`, dark values in two dark blocks.
- `design-system-styleguide.html`: the styleguide. It carries its own copy of the same token blocks so it works as a single file. If you change a token in `tokens.css`, make the same change in the HTML.

## Token groups

| Group | Prefix | Theme-aware | Where defined |
| --- | --- | --- | --- |
| Backgrounds and surfaces | `--bg-*`, `--surface-*` | Yes | `:root`, dark blocks |
| Text | `--text-*` | Yes | `:root`, dark blocks |
| Borders | `--border-*` | Yes | `:root`, dark blocks |
| Accent and focus | `--accent*`, `--focus-ring`, `--on-*` | Yes | `:root`, dark blocks |
| Status | `--success*`, `--warning*`, `--danger*` | Yes | `:root`, dark blocks |
| Shadows | `--shadow-*` | Yes | `:root`, dark blocks |
| Typography | `--font-*`, `--fs-*`, `--lh-*`, `--ls-*` | No | `:root` only |
| Spacing | `--space-*` | No | `:root` only |
| Radius | `--radius-*`, `--border-width` | No | `:root` only |
| Motion | `--dur-*`, `--ease-*` | No | `:root` only |

## Rules

1. **Use tokens for every value.** Colors, spacing, radii, font sizes, shadows, and durations come from `var(--…)`. Do not write hex, `rgb()`, or pixel values for these inside component rules.
2. **Pair surfaces with their text.** Use `--text-primary` on `--surface-primary` or `--bg-canvas`. Use `--text-secondary` or `--text-tertiary` only on surfaces listed in the contrast table in the styleguide.
3. **Use status tokens for meaning only.** `--success`, `--warning`, and `--danger` signal state. Never use them as decoration. Pair each with a text label or icon so meaning survives grayscale.
4. **Reserve the accent.** `--accent` marks primary actions, selection, and links. Keep most of the canvas neutral.
5. **Use `*-soft` tokens as fills behind status text.** Example: `--danger-soft` background with `--danger` text.
6. **Use `--focus-ring` for focus only.** Keyboard focus uses a 2px outline in `--focus-ring` with a 2px offset. Do not use it for hover.
7. **Do not hardcode theme values inside a dark block.** Dark blocks only redefine the color and shadow tokens listed above. Components never reference a dark-only literal.
8. **Keep spacing on the scale.** Use `--space-1` to `--space-16`. Do not introduce values between steps.
9. **Use the radius scale.** `--radius-sm` for inputs, `--radius-md` for buttons and alerts, `--radius-lg` for cards and tables, `--radius-pill` for badges and switches.
10. **Respect reduced motion.** Motion uses `--dur-fast`, `--dur-base`, and `--ease-standard`. Under `prefers-reduced-motion: reduce`, shorten or remove animation and transitions.

## Theming

Theme selection has three states:

- **System (default):** no `data-theme` attribute. The `prefers-color-scheme: dark` block applies unless `data-theme="light"` is set.
- **Light:** `data-theme="light"` on `<html>`. Bare `:root` values apply.
- **Dark:** `data-theme="dark"` on `<html>`. The `[data-theme="dark"]` block applies.

The dark block must match the `prefers-color-scheme` block exactly. Keep both in sync when you change a dark value.

## Adding or changing a token

1. Add the light value to the `:root` block in `tokens.css`.
2. If the token is theme-aware, add the dark value to both dark blocks.
3. Use the existing naming pattern: `--{group}-{role}` for colors, `--{group}-{step}` for scales.
4. Check text and surface pairs against WCAG AA (4.5:1 for text, 3:1 for UI borders and focus rings).
5. Update the styleguide HTML and any component that should use the new token.

## Contrast requirements

| Use | Minimum ratio |
| --- | --- |
| Body and small text | 4.5:1 |
| Large text (18px or 14px bold and up) | 3:1 |
| Borders, focus rings, and other UI parts | 3:1 |
