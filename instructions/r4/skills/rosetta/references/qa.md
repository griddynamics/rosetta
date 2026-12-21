# Design or automate QA

Stop at the requested deliverable. A request for cases ends before automation. Triage reports failures. Export writes to a shared system and requires separate authority.

## Interactive software

For a local app use this section and the relevant automation guidance. Ticket reconciliation and export apply only to requested QA work.

1. Pick representative interactions and visible effects before coding. Reuse an existing harness. Keep a repeatable check for the behavior behind each important view.
2. Drive the real entry point. Inspect rendered output after each meaningful transition. For terminal UIs use a pseudo-terminal with known dimensions, capture a screen after control sequences have been applied and exercise input and exit. A separate snapshot renderer proves only its own output. A process exit code proves neither rendering nor key handling.
3. Check one adverse condition such as resize, invalid input or missing data. Compare the observed output with the user's example. Correct drift and repeat. If observation is unavailable, name the gap and propose a precise manual check or missing control.

For a village simulation, use a fixed seed and advance time. Assert gathering changes inventory, settlers reach the fire, sleep and wake. Inspect corresponding day, evening and night frames with distinct markers. If pause exists, compare the clock before and after input. Distinguish frame content from human judgments about legibility, color or pacing.

## Specialist requests only

For case generation or gap analysis use [test design](../playbooks/test-design.md). For runnable suites use [API](../playbooks/api-automation.md) or [browser](../playbooks/ui-automation.md). For failing suite reports and corrections use [triage](../expertise/qa-triage.md). Ordinary product checks need none of these unless the scope expands.

For external publication apply [export](../expertise/qa-export.md) before any writes.
