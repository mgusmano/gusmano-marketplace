# Shared Design System

Apply these visual and interaction rules consistently across UI artifacts that use this shared system. Scope theme variables to each artifact's root element; use `.sales` for the sales dashboard.

## Theme

- Use a light theme by default and support an explicit dark theme. For automatic dark mode, add a `@media (prefers-color-scheme: dark)` override guarded by `:not([data-theme="light"])`, along with an explicit `[data-theme="dark"]` override.
- Put theme selection on the artifact root as `data-theme`. In the sales dashboard, expose this through a `theme` prop with enum `"" | "light" | "dark"`, default `"light"`, in the `"Appearance"` section.
- Define the color variables on the artifact root (for example, `.sales` in the sales dashboard).

## Color palette

| Token | Light | Dark |
|---|---|---|
| Canvas | `#F5F6F8` | `#0A0E15` |
| Surface | `#FFFFFF` | `#0F1520` |
| Elevated surface | — | `#151D2B` |
| Subtle surface | `#F0F2F5` | `#121A26` |
| Primary text | `#0F172A` | `#F1F5F9` |
| Secondary text | `#475569` | `#B4BFCE` |
| Tertiary text | `#5B6678` | `#8C99AD` |
| Borders (subtle / strong) | `#E3E7ED` / `#C5CCD6` | `#1F2A3B` / `#33405A` |
| Accent (soft) | `#2563EB` (`#E8EFFD`) | `#60A5FA` (`#14233D`) |
| Success (soft) | `#15803D` (`#E6F5EC`) | `#4ADE80` (`#11281B`) |
| Warning (soft) | `#A16207` (`#FDF5DC`) | `#FBBF24` (`#2A200C`) |
| Danger (soft) | `#B91C1C` (`#FDECEC`) | `#F87171` (`#2E1414`) |

## Typography and components

- Use the system UI stack: `-apple-system, Segoe UI, Roboto, sans-serif`.
- Set body text to 14px with 22px line height.
- Use a monospace stack with tabular numerals for numbers.
- Style captions at 12px, uppercase, with `0.02em` letter spacing.
- Cards use a 12px radius, 1px border, and 20px padding.
- Use 24px 32px 32px page padding.
- Status pills use a 6px dot, 9999px radius, and the matching soft status background.

## Accessibility and responsive behavior

- Maintain at least 4.5:1 text contrast.
- Never communicate status through color alone; retain readable status labels in pills.
- Support phone-width layouts without horizontal page scrolling: stack grids and keep any wide table scrolling within its own container.
