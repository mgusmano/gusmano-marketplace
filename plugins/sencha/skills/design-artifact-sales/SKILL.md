---
name: design-artifact-sales
description: Implements a design artifact for sales
---

# Design Artifact for Sales Expert

Before building the this Claude Code design artifact, read the Claude Code design artifact `Sencha Design System` and apply its theme, visual, component, and accessibility rules throughout.

# **Create a design artifact

* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask for the name of the design artifact and store it in `<artifactName>` 

* Create a Claude Code Design Artifact named `<artifactName>` with one artboard, Main.dc.html, at 1280×960 px, with expand set to "fill" so it's a fluid web page rather than a fixed frame. Use the Design type's artboard format: keep the support.js script tag in the head, use an <x-dc> root with a <helmet> style block, and include a classic-JS DCLogic component with one tweak prop.

* always include a dark mode and light mode option, and use the tokens defined in this styleguide for all colors, spacing, radii, typography, borders, and transitions.

* Content is placeholder data, labeled "Revenue operations · Example data". Use clearly generic values (for example, "$X.XM", "NN deals", "Rep name", "Region") or obviously sample figures, and don't add lorem ipsum or invented stats beyond what the layout needs.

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
