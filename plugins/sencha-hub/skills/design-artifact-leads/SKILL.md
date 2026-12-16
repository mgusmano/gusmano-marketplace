---
name: design-artifact-leads
description: Builds the "Leads" Design artifact exactly, with branding, a simulated plain-English query, a ranked lead grid with band filters, an outreach composer, a week calendar, and score charts. 
---

# Design Artifact: Leads

This skill creates a new design artifact in claude code artifacts.
The page is a light-mode sales dashboard with example data for the fictional company Fieldline. It includes a simulated plain-English query bar, a ranked lead grid with band filters, an outreach composer, a week calendar, and score charts.

## Rule 2: create the artifact

The page has these features. Build them as described:

* A working query bar with a one-second "Processing" state.
* Band filter buttons that work.
* A working grid, selection, and composer (tone, follow-up, regenerate, mark done).
* A week calendar.
* Charts.

These are present in the layout but **not functional yet**:

* **Calendar Day and Month buttons** are static. They don't change the view. Only Week is shown. Day and Month views do not exist in the reference file.
* **No dark mode.** The page is light mode only. Colors are hard-coded.
* **No export or download.** There is no download button on the page.

If a rebuild needs any of these, implement them as new work and note that they are additions, not part of the current design.

## Rule 3: Example data only

Every name, email, company, and metric is fictional. Label each section "Example data" or "Example data — fictional leads," as the reference does. Don't add lorem ipsum or invented statistics beyond what the layout needs.

## Page setup

* File: `Main.dc.html`, served as one artboard.
* Root: `<x-dc>` with a `<helmet>` block.
* Helmet links: Google Fonts `css2` for Inter 400/500/600/700 and Space Grotesk 500/600/700, with `display=swap`.
* Helmet styles (exact):

```css
body{margin:0;background:#F4F5F7;font-family:Inter,system-ui,sans-serif;color:#14181F}
a{color:#1F4FD1}a:hover{color:#163A9C}
*{box-sizing:border-box}
.lead-grid-scroll thead th{position:sticky;top:0;background:#F8F9FB;z-index:1;box-shadow:inset 0 -1px 0 #E3E6EB}
.nl-spin{width:16px;height:16px;border:2px solid rgba(255,255,255,.4);border-top-color:#FFFFFF;border-radius:50%;animation:nlspin .7s linear infinite;vertical-align:middle;margin-right:8px}
@keyframes nlspin{to{transform:rotate(360deg)}}
```

* Page wrapper: background `#F4F5F7`, min-height 100vh, font Inter. Inner: max-width 1280px, centered, padding 24px, column flex, gap 20px.
* Component class `Component extends DCLogic`. `accent` prop defaults to `#1F4FD1`, with options `#1F4FD1`, `#0F766E`, `#6D28D9`, `#14181F`. Preview size 1280×2280. Artboard `expand: fill`, `is_interactive: true`.

## Design tokens (used throughout)

| Token | Value | Use |
|---|---|---|
| Page background | `#F4F5F7` | Body |
| Card background | `#FFFFFF` | Sections |
| Card border | `#E3E6EB` (lead grid, calendar, composer), `#E2E5EA` (query bar) | 1px |
| Radius | 12px (cards), 14px (query bar), 10px (input), 8px (buttons, fields), 999px (pills) | |
| Ink | `#14181F` | Primary text |
| Muted | `#5A6270` (secondary), `#4A5361` (captions) | |
| Row divider | `#EEF0F3` | Table rows |
| Header tint | `#F8F9FB` | Table header |
| Accent | `#1F4FD1` (default, from prop) | Buttons, selected states |
| Hot | bg `#FFE9DA`, text `#8F3606`, bar `#C2560E` | Score ≥ 80 |
| Warm | bg `#E6EEFF`, text `#173EA6`, bar = accent | Score 50–79 |
| Cool | bg `#EEF0F3`, text `#3E4652`, bar `#8A93A1` | Score < 50 |
| Headings font | Space Grotesk, Inter fallback | h1 24px/600, h2 18px/600, KPI values 30px/600 |
| Body font | Inter, system-ui | 13–14px |
| Focus outline | none set (native) | Keep native focus |

## Layout, top to bottom

### 1. Header

* Left: Fieldline logo (exact SVG below), then a block with:
  * h1 "Leads": Space Grotesk, 24px, weight 600, letter-spacing -0.01em.
  * Badge "Example data — fictional leads": 12px, weight 600, text `#7A3A00`, background `#FFF3D6`, border 1px `#F1D48A`, padding 3px 8px, radius 999px.
  * Muted line: "Tuesday, December 1, 2026 · Jordan Lee, Account Executive · Fieldline (sample company)", 14px, `#5A6270`.
* Right: nothing. The toolbar (search, Import leads, Start power hour) was removed.

Fieldline logo, one lockup (exact):

```html
<svg role="img" aria-label="Fieldline logo" width="200" height="52" viewBox="0 0 200 52" style="flex: none; display: block"><text x="0" y="32" fill="#3D67C4" font-family="'Space Grotesk', Inter, sans-serif" font-size="31" font-weight="700" font-style="italic" letter-spacing="-0.6">Fieldline</text><path d="M2 43 q9 -5 18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0" fill="none" stroke="#8FA9E0" stroke-width="2" stroke-linecap="round"/><path d="M2 48 q9 -4 18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0 t18 0" fill="none" stroke="#8FA9E0" stroke-width="1.5" stroke-linecap="round" opacity="0.6"/><circle cx="170" cy="43" r="4.5" fill="#F08A3E"/></svg>
```

### 2. Ask-the-grid query bar

Section `aria-label="Ask the grid"`: white card, 1px `#E2E5EA`, radius 14px, padding 18px 20px, column flex, gap 12px.

* Form (flex, wrap, gap 10px, stretch). Submit runs the query.
  * Hidden label: "Ask a question about your leads".
  * Input wrapper: flex 999 1 420px, min-width 0, border 1.5px solid accent, radius 10px, padding 0 14px, background `#FBFBFD`. Includes a purple sparkle icon (`#5A3FC0`, 18px).
  * Input: `type="text"`, placeholder "Ask in plain English — e.g. Hot leads in logistics", 48px min height, 16px, no border.
  * Submit "Run query": flex 1 1 120px, min-height 50px, padding 0 22px, radius 10px, background accent, white, 600, 15px.
  * While running: shows a white spinner (`.nl-spin`, 16px) and "Processing…", cursor `progress`, `aria-busy="true"`.
* "Try" row: label "Try" (12px, 600, `#4A5361`). Five pill buttons (min-height 34px, padding 0 12px, border 1px `#D8DCE3`, radius 999px, background `#F6F7F9`, text `#283040`, 13px). Each pill fills the input and does not run the query:
  1. Hot leads in logistics
  2. leads with no reply in 7 days
  3. VPs who opened the last email
  4. pricing page visits this week
  5. Cool leads to route to self-serve
* "Interpreted as" row: top border 1px dashed `#E2E5EA`, padding-top 10px. Tag chips (12px mono, `#173A99` on `#E8EEFC`, padding 4px 10px, radius 6px). Right side: "N of 11 leads match" (13px, muted, auto margin-left).
* Placeholder before any query: "no filter · all 11 leads".

#### Query interpreter (simulated; runs after a 1-second delay)

`Run query` sets `running: true`, waits 1000 ms, then sets `applied` to the query and `running: false`. Clicks during the wait are ignored. The interpreter is `interpretQuery(q)`:

* Empty query: no filter.
* "all", "all leads", "show all", "show all leads", "everything": tag "showing all leads", no filter.
* Band words: `hot`, `warm`, `cool` → score band.
* Industries: `logistics`, `health` → Healthcare, `software|tech` → Software, `financ` → Financial services, `retail`, `biotech|life science` → Life sciences, `energy`, `insurance`.
* Titles: `vp`, `vps`, or "vice president" → title starts with VP or Vice President. `chief` or `c-level` → title contains Chief.
* Activity: `opened` → last touch contains "opened". `no reply` → "no reply". Otherwise `repl(y|ied)` → "replied". `pricing` → last touch or reasons contain "pricing".
* Stage: `stalled`, `trial`, `nurture`, `engaged`, `new` as whole words.
* Recency: "N days" sets N. "this week" sets 7. The last touch must be within N days ("Today" = 0, "Nd ago" = N).
* Anything else: tag "not understood · showing all leads", no filter.
* All active predicates must match (AND).

Expected results with the reference data:

| Query | Result |
|---|---|
| Hot leads in logistics | Priya Raman (L1), Daniel Whitfield (L9) |
| leads with no reply in 7 days | Kevin Adeyemi (L11) |
| VPs who opened the last email | Priya Raman (L1), Angela Moreau (L10) |
| pricing page visits this week | Priya Raman (L1), Daniel Whitfield (L9) |
| Cool leads to route to self-serve | Sofia Marquez (L7), Tom Becker (L8). "route to self-serve" is not simulated. |

The band filter (below) also applies, combined with AND.

### 3. KPI row

Four white cards in an auto-fit grid (minmax 200px, gap 12px). Each card: 1px `#E3E6EB`, radius 12px, padding 16px 18px, column flex, gap 6px. Caption 13px/500 `#5A6270`; value Space Grotesk 30px/600, letter-spacing -0.02em; delta next to the value; sub-caption 12px `#5A6270`.

Values come from the `kpis` array in the script. Read them from the reference file.

### 4. Prioritized leads grid

Card with a header row (padding 16px 20px, bottom border `#E3E6EB`, wraps):

* Left: h2 "Prioritized leads" (Space Grotesk 18px/600), and the line "Ranked by AI lead score (fit + intent + engagement + recency). Select a lead to see its score breakdown and draft." (13px, `#5A6270`).
* Right: band filter pills, role group "Filter by band". Four pills: All, Hot, Warm, Cool. Each reads "Label · count" (counts from the data: All 11, Hot 4, Warm 5, Cool 2). Height 36px, padding 0 12px, radius 999px, 13px.
  * Selected: border 1px `#14181F`, background `#14181F`, white text, weight 500.
  * Unselected: border 1px `#D9DDE3`, white background, ink text, weight 400.

The scroll box:

* A wrapper with class `lead-grid-scroll`, `overflow-x: auto; overflow-y: auto; height: 360px`. The height is fixed at about three rows. Column headers are sticky.
* Table: width 100%, min-width 1120px, border-collapse, 14px.
* Columns and widths: `#` (44px), Lead (230px), Score (150px), Why this score, Next best action (250px), Stage (110px), Last touch (120px). Header cells are 12px uppercase, weight 600, letter-spacing 0.04em, `#5A6270`, background `#F8F9FB`. Padding 10px 12px (first cell left 20px, last cell right 20px).
* Each row: top border 1px `#EEF0F3`. Background white, or `#F1F5FF` with an inset 3px accent bar when selected.
* Lead cell: a button (no chrome, min-height 44px) with name (600, `#14181F`), title (13px, muted), company (13px, muted). Clicking selects the lead.
* Score cell: a rounded pill (min-width 40px, height 28px, radius 6px, Space Grotesk 700 15px, tabular numbers, band background and text colors), plus a 100%-high bar, width = score %, radius 3px, band bar color.
* Why this score: the lead's reasons as chips.
* Next best action: a kind badge (11px uppercase, padding 2px 7px, radius 5px, colors from KIND_STYLE: Call `#E6EEFF/#173EA6`, Email `#FFEBDD/#8F3606`, Meeting `#E3F4EF/#0E5A47`, Nurture, Route, Internal `#EEF0F3/#3E4652`), then the label. Done leads show the label struck through, in muted color.
* Stage and last touch: 13px muted for last touch.

Footer strip (padding 10px 20px, top border `#E3E6EB`, 12px muted, space-between, wraps):

* Left: "Showing {shown} of {total} sample leads · 142 in your queue · Example data".
* Right: "Scores refresh every 15 min from CRM, web and email activity".

Clicking a row's lead updates the middle row.

### 5. Middle row (align-items: stretch, gap 20px, wraps)

Two cards: the outreach composer (flex 999 1 560px) and score explanation plus next best action (flex 1 side).

**Outreach composer**

* Header: h2 "Outreach composer" 18px/600, subline "Draft for {name} · {company}".
* Tone selector (a select over `consultative`, `direct`, `friendly`).
* Subject field (`input` bound to `subject`).
* Body textarea: `rows="9"`, padding 12px, border 1px `#D9DDE3`, radius 8px, 14px, line-height 1.55, white, vertical resize.
* Footer: "Regenerate" button (cycles the tone: consultative → direct → friendly, clears the edited body), a follow-up checkbox (accent-colored, 18px, default checked), and a "Schedule send" button (height 44px, radius 8px, accent background, white, 600).
* Draft text is built from the lead's `hook`, `value`, and `ask`, using the tone's `open`, `close`, and `sign`. The sign-off is "Jordan Lee / Account Executive, Fieldline". Edits are kept per lead in `state.edits`.

Tone definitions (exact):

| Tone | Open | Use hook | Close | Sign |
|---|---|---|---|---|
| consultative | (none) | yes | "If it’s easier, reply with a couple of times that work and I’ll send an invite." | Best, |
| direct | (none) | no | (none) | Thanks, |
| friendly | "Hope your week is off to a good start!" | yes | "No pressure either way — happy to help however is useful." | Cheers, |

**Score explanation and next best action**

* Big score pill: 56×56, radius 12px, Space Grotesk 700 24px, band colors.
* Four factor bars, labeled "Fit (firmographics)" (max 35), "Intent (buying signals)" (max 30), "Engagement" (max 25), "Recency" (max 10). Each lead's `f` values sum to its score.
* Reasons list.
* Next best action card: kind badge, due date, label, why, and impact line.
* Button "Mark done" / "Undo done" (height 44px, radius 8px, weight 600). When done, the button is outlined. Otherwise it's accent-filled white text.

### 6. Bottom row (align-items: stretch, gap 20px, wraps)

Two columns: the calendar (flex 999 1 640px) and a chart column (flex 1 340px, column, gap 20px).

**Calendar: "Outreach & follow-ups"**

* Header: h2 18px/600, subline "Week of Nov 30 – Dec 4, 2026 · Example data". Right side: legend swatches (Call, Email, Meeting, Internal, using KIND_STYLE colors), then a segmented view control, role group "Calendar view": **Day, Week, Month**, 36px high, 1px `#D9DDE3`, radius 8px, overflow hidden.
  * Week is selected (`aria-pressed="true"`, background `#14181F`, white text).
  * Day and Month are **static buttons. They do nothing.**
* Body: horizontal scroll box, inner min-width 720px, padding 0 20px 16px.
  * Grid: 56px hour column, then five day columns (Mon–Fri, Nov 30 – Dec 4, 2026).
  * Day headers: weekday uppercase 12px and day number Space Grotesk 20px/600. Today's header is highlighted by `d.headStyle`.
  * Hours: 8:00 onward. Each hour row is 52px (`HOUR_PX`). `DAY_START = 8`.
  * Events: absolute blocks placed by `s` and `e` (decimal hours), colored by `kind`, with title, sub-line, and time.
  * Now line: a 2px `#C2560E` line across today's column at the current time (`nowStyle`), shown only when today is in the week.

Events (exact, from the reference `EVENTS` array):

| Day | Time | Kind | Title | Sub |
|---|---|---|---|---|
| Mon | 10:00 | Call | Follow-up call | Elena Sokolova · Corvid |
| Mon | 2:00 | Email | Email block: 12 Warm leads | Sequence step 2 |
| Tue | 9:00 | Internal | Pipeline stand-up | Sales team |
| Tue | 10:30 | Call | ROI review call | Priya Raman · Halvorsen |
| Tue | 11:30 | Email | Trial check-in | Marcus Bell · Bluegate |
| Tue | 3:00 | Internal | Power hour: Hot leads | Calls + emails |
| Wed | 9:30 | Email | Case study send | David Okafor · Pinecrest |
| Wed | 1:00 | Meeting | Team demo | Corvid Analytics sales leads |
| Thu | 10:00 | Email | Referral ask | Hannah Fischer · Lumen |
| Thu | 2:30 | Call | Follow-up if no reply | Priya Raman · Halvorsen |
| Fri | 9:00 | Email | Breakup email | Raj Patel · Ardent |
| Fri | 11:00 | Meeting | Trial review | Marcus Bell · Bluegate |

**Charts**

*Score distribution card* (flex column, flex 1 auto, padding 20px):

* h2 "Score distribution", subline "142 open leads by score band · Example data".
* Bar chart: role img, aria-label "Bar chart: 0–19: 14 leads, 20–39: 28, 40–59: 41, 60–79: 33, 80–100: 26". Five columns, gap 10px, `align-items: end`, flex 1 auto, min-height 280px, bottom border 1px `#D9DDE3`.
  * Bar heights: `count / 41 × 250` px, rounded. Radius 4px 4px 0 0.
  * Colors: bins 0–19 and 20–39 `#A8B0BC`; 40–59 `#7C97E3`; 60–79 accent; 80–100 `#C2560E`.
  * Count label above each bar: 12px, weight 600, `#3E4652`, tabular numbers.
* Bin labels row below: 11px, `#5A6270`, centered.

*Conversion card* (padding 20px):

* h2 "Conversion by score band", subline "Lead → opportunity, last 90 days · Example data".
* Three rows, label (92px), track (14px high, radius 4px, background `#EEF0F3`), percent (44px, right, tabular):
  * Hot (80+): 31%, `#C2560E`. Width = 31/35 × 100%.
  * Warm (50–79): 14%, accent. Width = 14/35 × 100%.
  * Cool (<50): 3%, `#8A93A1`. Width = 3/35 × 100%.
* Note: "Working Hot leads first lifts expected opportunities per rep-hour by roughly 2.2× vs. working the queue in arrival order (example estimate)." 12px, line-height 1.45.

### 7. Footer

12px `#5A6270`, padding 4px 0 8px: "All people, companies, emails, scores and metrics on this page are fictional example data for design purposes."

## Lead data

`LEADS` is an array sorted by score, highest first. Rank is position + 1 and stays the same when filtered. Full field values for all 11 leads are in the reference file. Summary:

| ID | Name | Title | Company (industry) | Score | Band | Last touch |
|---|---|---|---|---|---|---|
| L1 | Priya Raman | VP Revenue Operations | Halvorsen Freight (Logistics, 1,200) | 94 | Hot | 2d ago · email opened 3× |
| L2 | Marcus Bell | Director of IT | Bluegate Health (Healthcare, 3,400) | 88 | Hot | Today · 4 users active |
| L9 | Daniel Whitfield | Chief Operating Officer | Northgate Freight Partners (Logistics, 2,400) | 86 | Hot | Today · visited pricing page twice |
| L3 | Elena Sokolova | Head of Sales | Corvid Analytics (Software, 450) | 81 | Hot | 1d ago · replied |
| L4 | David Okafor | Chief Operating Officer | Pinecrest Credit Union (Financial services, 900) | 74 | Warm | 6d ago · opened 2 of 5 |
| L10 | Angela Moreau | VP Sales | Brightline Healthcare (Healthcare, 800) | 72 | Warm | 1d ago · email opened 2× |
| L5 | Hannah Fischer | Operations Manager | Lumen Retail Group (Retail, 2,100) | 67 | Warm | 3d ago · download |
| L11 | Kevin Adeyemi | Director of Finance | Crescent Manufacturing (Manufacturing, 1,100) | 63 | Warm | 5d ago · no reply to last 3 emails |
| L6 | Raj Patel | Chief Financial Officer | Ardent Biotech (Life sciences, 600) | 58 | Warm | 14d ago · no reply |
| L7 | Sofia Marquez | Procurement Lead | Saltmarsh Energy (Energy, 5,000) | 46 | Cool | 21d ago · webinar reg. |
| L8 | Tom Becker | Junior Analyst | Kestrel Insurance (Insurance, 80) | 31 | Cool | 9d ago · blog visit |

Band from score: Hot ≥ 80, Warm 50–79, Cool < 50.

Each lead has: `id`, `name`, `first`, `title`, `company`, `industry`, `email`, `score`, `stage`, `lastTouch`, `goal`, `sendDate`, `sendTime`, `window`, `reasons` (3 strings), `f` (4 factor points summing to score), `notes` (4 strings), `nba` (`kind`, `due`, `label`, `why`, `impact`), `subject`, `hook`, `value`, `ask`.

## Rules for editing the data

* Add new leads in score order inside `LEADS`.
* Keep each `f` array summing to `score`.
* The lead count in the footer, band counts, and the match count all come from the data. Don't hard-code them.
* A new lead needs every field above, or the detail panel will break.
