# Content page

Markdown with YAML frontmatter, readable and editable by people, parsed by every format asset. Default name `content.md` in the output folder.

## Frontmatter

Required: `title`, `audience` (who, and what they already know), `goal` (what they can do afterwards), `sources` (id, path or link, date when it matters), `status` (`draft` until the person agrees the content, then `approved`; a later change to what the page says sets it back to `draft`).

Useful when they help: `slug`, `type` (user guide, how-to, explainer, decision, training, …), `core_idea`, `thread`, `shape`, `classification` (highest of any source), `assumptions`, `open_questions`, `length`, `version`.

## Body

One `##` heading per section, and under it a stable id that never changes after the page is agreed — videos, pages and training link through it:

```markdown
## The point everyone assumes differently
<!-- id: divergence -->
```

An id uses lowercase letters, digits and `-`; `intro` and `outro` are reserved for the video's opening and closing.

Cite sources inline (`[S2]`); mark unsourced claims `[assumption]`.

Optional labelled lines, when a section or a target format needs them:

| Label | Becomes |
|---|---|
| `**Claim:**` | summary line · chapter subtitle · learning point |
| `**Visual:**` | what a picture shows, in the order the text mentions it; may point to a file (`diagrams/flow.drawio#page`, `img/screen.png`, `src/app.py:10-24`) |
| `**Takeaway:**` | callout · recap line · debrief point |
| `**Check:**` | a question that tests the goal, with the expected answer |
| `**Practice:**` | a short task and what done looks like |

## Example (an illustration, not a template)

```markdown
---
title: Why the daily report misses evening orders
slug: daily-report-utc-day
type: explainer
audience: Support leads who answer "my order is missing from the report". They read dashboards, not SQL.
goal: Tell a late-day order from a lost one in two minutes, and know which one to escalate.
core_idea: The report dated D+1 covers UTC day D, so an evening order west of UTC lands one report later than the customer expects.
thread: Order 88213, placed 20:30 local time (UTC-5) on 4 March, absent from the report dated 5 March.
sources:
  - {id: S1, ref: jobs/report/schedule.yaml, date: 2026-11-30}
  - {id: S2, ref: Ticket SUP-1194}
status: draft
---

# Why the daily report misses evening orders

## An order that is there and not there
<!-- id: trigger -->
**Claim:** Order 88213 exists, but the report dated 5 March does not list it. [S2]
**Visual:** A timeline from 4 March 18:00 to 5 March 03:00 UTC: the report window ends at 00:00 UTC, the order lands at 01:30 UTC.

## Whose day the report counts
<!-- id: divergence -->
**Claim:** The report dated 5 March covers 4 March 00:00-24:00 UTC, not the customer's local day. [S1]
...

## What to check
<!-- id: checklist -->
1. Convert the order time to UTC ...
**Takeaway:** An evening order west of UTC is in the next report. Still missing two reports later: escalate.
**Check:** An order placed at 22:00 on 6 March in UTC-5: which report lists it? (8 March: it is 03:00 UTC on 7 March.)
```
