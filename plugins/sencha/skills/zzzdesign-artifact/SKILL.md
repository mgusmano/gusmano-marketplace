---
name: design-artifact
description: Implements a design artifact
---

# Design Artifact Expert

Use this skill to implement a design artifact

# **Create a design artifact

* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask for the name of the design artifact and store it in `<artifactName>` 

* Create a Design canvas titled `<artifactName>` with one artboard, Main.dc.html, at 1280×960 px, with expand set to "fill" so it's a fluid web page rather than a fixed frame. Use the Design type's artboard format: keep the support.js script tag in the head, use an <x-dc> root with a <helmet> style block, and include a classic-JS DCLogic component with one tweak prop.

* Content is placeholder data, labeled "Revenue operations · Example data". Use clearly generic values (for example, "$X.XM", "NN deals", "Rep name", "Region") or obviously sample figures, and don't add lorem ipsum or invented stats beyond what the layout needs.

* Theme: a `theme` prop (enum: "" | "light" | "dark", default "light", section "Appearance"). Apply it as data-theme on the root .sales element. Define colors as CSS variables on .sales, with a light default, a dark override under @media (prefers-color-scheme: dark) guarded by :not([data-theme="light"]), and a [data-theme="dark"] override.

* Palette
- Light: canvas #F5F6F8, surface #FFFFFF, subtle surface #F0F2F5, text #0F172A, secondary text #475569, tertiary text #5B6678, borders #E3E7ED / #C5CCD6, accent #2563EB (soft #E8EFFD), success #15803D (soft #E6F5EC), warning #A16207 (soft #FDF5DC), danger #B91C1C (soft #FDECEC).
- Dark: canvas #0A0E15, surface #0F1520, elevated #151D2B, subtle #121A26, text #F1F5F9 / #B4BFCE / #8C99AD, borders #1F2A3B / #33405A, accent #60A5FA (soft #14233D), success #4ADE80 (soft #11281B), warning #FBBF24 (soft #2A200C), danger #F87171 (soft #2E1414).

* Typography: system UI stack (-apple-system, Segoe UI, Roboto, sans-serif), 14/22 body. Numbers use a monospace stack with tabular-nums. Captions are 12px uppercase with 0.02em tracking. Cards are 12px radius, 1px border, 20px padding. Page padding is 24px 32px 32px.

* Pills have a 6px dot, 9999px radius, and use the matching soft background.

* Accessibility: text contrast at least 4.5:1, and the status colors must not rely on hue alone (the pills keep their text labels). Layout must work at phone width with no horizontal page scroll, so the grids should stack and the table should scroll inside its own box.

* Keep the placeholder figures internally consistent: row totals should sum to the summary totals, and stage totals should sum to the pipeline total.

* Header (flex, wraps, space-between)
  * Left: caption "Revenue operations · Example data"; h1 `<artifactName>` (24px/32px, weight 650, letter-spacing -0.02em); muted line with a period and a date.  Use real Date values.
  * Right: segmented control (role="group", aria-label="Period") with three options: the first selected, plus two others (for example, a prior quarter and a trailing 12-month range).

* KPI row: four equal cards (4-column grid, minmax(0,1fr), 16px gap). Each has a caption, a 28px mono value, and a status pill with a muted note:
  * Revenue metric — warn pill (e.g., percent of goal) — muted goal value
  * Count metric — ok pill (e.g., change vs prior period) — muted average value
  * Rate metric — crit pill (e.g., point change vs prior period) — muted comparison label
  * Pipeline metric — info pill (e.g., multiple of goal) — muted count of open items

* Main row: grid 3fr / 2fr, 24px gap.
  * Left card "Monthly revenue" with a subtitle like "$K, last 12 months". Build a 12-column bar chart, 240px tall. Bars are green (success) when the target is met and warning when missed; use a mix so both states appear. Vary bar heights across the 12 months. Overlay a 2px dark tick at each month's target line. Add a 12-label month axis (mono, 11px, tertiary text) and a legend: Met target (success), Missed target (warning), Target (text-primary).
  * Right card "Open pipeline by stage" with a total subtitle. Four rows, each with a label, a right-aligned mono muted value (count and amount), and an 8px rounded track with a fill whose width is a percentage of the largest stage. Use accent for the first three stages and success for the last.

* Sales team card (full width, margin-top 24px), with a subtitle for headcount and period. Scrollable table wrapper, with scoped th/td (uppercase headers, 12px padding). Columns: Rep, Region, Revenue (right), Quota (right), Attainment (pill), Deals won (right), Win rate (right). Use real names for Rep and Region. Use real <th scope="col"> elements. Include six placeholder rows, using a mix of ok, warn, and crit attainment pills.
