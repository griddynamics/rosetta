#!/usr/bin/env python3
"""Final Saleor benchmark view: total cost, leagues, and two SVG diagrams.

Inputs: reports/runs.csv (run data) and reports/final-extra.csv (feature bugs,
breakages, and no-result runs, taken from the run reports).
Outputs: reports/final-cost-time.svg, reports/final-quality.svg, and the league
tables in Markdown on stdout.

Cost model (tech call 2026-11-13): total cost = AI cost + person time x rate.
"""
import csv
import html
import os

HERE = os.path.dirname(os.path.abspath(__file__))
REPORTS = os.path.join(HERE, "..", "reports")

# --- Parameters of the cost model (change here, then re-run) ---------------
PERSON_USD_PER_HOUR = 50.0   # one hour of a person (tech call 2026-11-13)
USD_PER_AI_CREDIT = 0.01     # GitHub AI credit (docs.github.com, Copilot billing)
MIN_PER_QUESTION = 1.0       # person minutes to answer one agent question
MIN_PER_FOLLOWUP = 5.0       # person minutes to check the result and write one follow-up

# --- League rules ------------------------------------------------------------
# Zero risk tolerance: no feature bug, no breakage, no judge blocker, all checks pass,
#   missed requirements <= MAX_MISSED_ZERO (they are added by follow-ups, counted in cost).
# Low risk tolerance: bugs + breakages <= MAX_ISSUES_LOW, at most 1 failed check, no judge blocker.
# High risk tolerance: everything else, and runs with no result.
MAX_MISSED_ZERO = {"small": 2, "large": 3}
MAX_ISSUES_LOW = {"small": 2, "large": 3}

NAMES = {
    "rosetta-skills": "Rosetta",
    "superpowers": "Superpowers",
    "spec-kit": "Spec Kit",
    "grill-with-docs": "Grill-with-docs",
    "aws-ai-dlc": "AWS AI-DLC",
}
BASELINE_NAME = {"claude-code": "Claude Code", "copilot": "Copilot CLI"}
RUNNER_NAME = {"claude-code": "Claude Code", "copilot": "Copilot CLI"}
TASK_NAME = {"small": "Small task", "large": "Large task"}
CELLS = [("small", "claude-code"), ("small", "copilot"), ("large", "claude-code"), ("large", "copilot")]
LEAGUES = ["Zero risk tolerance", "Low risk tolerance", "High risk tolerance"]


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def load():
    runs = {}
    with open(os.path.join(REPORTS, "runs.csv"), newline="") as f:
        for r in csv.DictReader(f):
            if r["_kind"] == "run" and r["run_id"]:
                runs[r["run_id"]] = r
    rows = []
    with open(os.path.join(REPORTS, "final-extra.csv"), newline="") as f:
        for e in csv.DictReader(f):
            r = runs.get(e["run_id"], {})
            done = r.get("status") == "done"
            row = {
                "id": e["run_id"],
                "task": e["task"],
                "runner": e["runner"],
                "method": e["method"],
                "name": BASELINE_NAME[e["runner"]] if e["method"] == "baseline" else NAMES[e["method"]],
                "result": done,
                "note": e["what_happened"],
            }
            if done:
                usd = num(r["t2_cost_usd"])
                if usd is None:
                    usd = num(r["t2_ai_credits"]) * USD_PER_AI_CREDIT
                q, fu = int(r["questions_total"] or 0), int(r["followups"] or 0)
                row.update(
                    ai_usd=usd,
                    questions=q,
                    followups=fu,
                    agent_min=num(r["total_min"]),
                    req_total=int(r["hidden_total"]),
                    req_ai=int(r["hidden_total"]) - int(r["hidden_missed"]),
                    missed=int(r["hidden_missed"]),
                    bugs=int(e["feature_bugs"]),
                    broken=int(e["broken"]),
                    checks_ok=int(r["done_checks_passed"]),
                    checks=int(r["done_checks_total"]),
                    judge=num(r["judge_total"]),
                    blockers=int(r["judge_blockers"]),
                    majors=int(r["judge_majors"]),
                    minors=int(r["judge_minors"]),
                )
            else:
                q = int(e["no_result_questions"] or 0)
                row.update(
                    ai_usd=num(e["no_result_cost_usd"]),
                    questions=q,
                    followups=0,
                    agent_min=num(e["no_result_agent_min"]),
                )
            pm = row["questions"] * MIN_PER_QUESTION + row["followups"] * MIN_PER_FOLLOWUP
            if row["ai_usd"] is None:  # no usage data: no cost and no person time
                row.update(person_min=None, person_usd=None, total_usd=None)
            else:
                row.update(person_min=pm, person_usd=pm / 60 * PERSON_USD_PER_HOUR)
                row["total_usd"] = row["ai_usd"] + row["person_usd"]
            row["league"] = league(row)
            rows.append(row)
    return rows


def league(r):
    if not r["result"]:
        return LEAGUES[2]
    issues = r["bugs"] + r["broken"]
    failed = r["checks"] - r["checks_ok"]
    if r["blockers"] == 0 and issues == 0 and failed == 0 and r["missed"] <= MAX_MISSED_ZERO[r["task"]]:
        return LEAGUES[0]
    if r["blockers"] == 0 and issues <= MAX_ISSUES_LOW[r["task"]] and failed <= 1:
        return LEAGUES[1]
    return LEAGUES[2]


def cell_rows(rows, task, runner, key):
    sel = [r for r in rows if r["task"] == task and r["runner"] == runner]
    return sorted(sel, key=key)


# --- SVG ---------------------------------------------------------------------
FONT = "font-family='-apple-system,Segoe UI,Helvetica,Arial,sans-serif'"
C_AI, C_PERSON = "#2f6fb3", "#e3923b"
C_JUDGE, C_SERIOUS, C_MINOR = "#5b7a99", "#b3261e", "#e8a19c"
C_TEXT, C_MUTED, C_GRID = "#1f2328", "#59636e", "#d0d7de"


def t(x, y, s, size=13, anchor="start", color=C_TEXT, weight="normal"):
    return (f"<text x='{x:.1f}' y='{y:.1f}' {FONT} font-size='{size}' text-anchor='{anchor}' "
            f"fill='{color}' font-weight='{weight}'>{html.escape(str(s))}</text>")


def rect(x, y, w, h, color):
    return f"<rect x='{x:.1f}' y='{y:.1f}' width='{max(w, 0):.1f}' height='{h:.1f}' fill='{color}'/>"


def svg_doc(w, h, body):
    return (f"<svg xmlns='http://www.w3.org/2000/svg' width='{w}' height='{h}' viewBox='0 0 {w} {h}'>"
            f"<rect width='{w}' height='{h}' fill='#ffffff'/>" + "".join(body) + "</svg>\n")


def money(v):
    return "–" if v is None else f"${v:,.0f}" if v >= 100 else f"${v:,.2f}"


def cost_time_svg(rows):
    W, LBL, BAR_X, BAR_W, ROW, PAD = 980, 140, 150, 430, 24, 40
    body, y = [], 28
    body.append(t(16, y, "Total cost = AI cost + person time; time; requirements the AI did itself", 16, weight="bold"))
    y += 22
    body += [rect(16, y - 10, 12, 12, C_AI), t(34, y, "AI cost"),
             rect(110, y - 10, 12, 12, C_PERSON),
             t(128, y, f"Person time at ${PERSON_USD_PER_HOUR:.0f}/h (questions x {MIN_PER_QUESTION:g} min, follow-ups x {MIN_PER_FOLLOWUP:g} min)")]
    y += 16
    for task, runner in CELLS:
        sel = cell_rows(rows, task, runner, lambda r: (r["total_usd"] is None, r["total_usd"] or 0))
        top = max(r["total_usd"] or 0 for r in sel)
        y += PAD - 10
        body.append(t(16, y, f"{TASK_NAME[task]} · {RUNNER_NAME[runner]}", 14, weight="bold"))
        body.append(t(BAR_X + BAR_W + 20, y, "Total", 12, color=C_MUTED))
        body.append(t(BAR_X + BAR_W + 90, y, "Agent / person time", 12, color=C_MUTED))
        body.append(t(BAR_X + BAR_W + 245, y, "Done by AI", 12, color=C_MUTED))
        y += 8
        for r in sel:
            y += ROW
            body.append(t(BAR_X - 8, y, r["name"], 13, "end", weight="bold" if r["method"] == "rosetta-skills" else "normal"))
            if r["total_usd"] is None:
                body.append(t(BAR_X, y, "no cost data", 12, color=C_MUTED))
            else:
                wa = r["ai_usd"] / top * BAR_W
                wp = r["person_usd"] / top * BAR_W
                body += [rect(BAR_X, y - 13, wa, 16, C_AI), rect(BAR_X + wa, y - 13, wp, 16, C_PERSON)]
                body.append(t(BAR_X + BAR_W + 20, y, money(r["total_usd"])))
            am = "–" if r["agent_min"] is None else f"{r['agent_min']:.0f}"
            pmin = "–" if r["person_min"] is None else f"{r['person_min']:.0f}"
            body.append(t(BAR_X + BAR_W + 90, y, f"{am} / {pmin} min"))
            done = f"{r['req_ai']} of {r['req_total']}" if r["result"] else "no result"
            body.append(t(BAR_X + BAR_W + 245, y, done, color=C_TEXT if r["result"] else C_MUTED))
        y += 6
    return svg_doc(W, y + 20, body)


def quality_svg(rows):
    W, MID, NEG_W, POS_W, ROW, PAD = 980, 500, 200, 400, 24, 40
    body, y = [], 28
    body.append(t(16, y, "Errors found by the judge (left) and judge score 0–100 (right)", 16, weight="bold"))
    y += 22
    body += [rect(16, y - 10, 12, 12, C_SERIOUS), t(34, y, "Blockers + majors"),
             rect(170, y - 10, 12, 12, C_MINOR), t(188, y, "Minors"),
             rect(260, y - 10, 12, 12, C_JUDGE), t(278, y, "Judge score")]
    y += 16
    max_err = max(r["blockers"] + r["majors"] + r["minors"] for r in rows if r["result"])
    for task, runner in CELLS:
        sel = cell_rows(rows, task, runner, lambda r: -(r.get("judge") or 0))
        y += PAD - 10
        body.append(t(16, y, f"{TASK_NAME[task]} · {RUNNER_NAME[runner]}", 14, weight="bold"))
        y += 8
        top_y = y + 6
        for r in sel:
            y += ROW
            body.append(t(150, y, r["name"], 13, "end", weight="bold" if r["method"] == "rosetta-skills" else "normal"))
            if not r["result"]:
                body.append(t(MID + 8, y, "no result", 12, color=C_MUTED))
                continue
            ws = (r["blockers"] + r["majors"]) / max_err * NEG_W
            wm = r["minors"] / max_err * NEG_W
            body += [rect(MID - ws, y - 13, ws, 16, C_SERIOUS), rect(MID - ws - wm, y - 13, wm, 16, C_MINOR)]
            body.append(t(MID - ws - wm - 6, y, f"−{r['blockers'] + r['majors'] + r['minors']} ({r['blockers']}/{r['majors']}/{r['minors']})", 12, "end"))
            wj = r["judge"] / 100 * POS_W
            body.append(rect(MID, y - 13, wj, 16, C_JUDGE))
            body.append(t(MID + wj + 6, y, f"{r['judge']:.1f}"))
        body.append(f"<line x1='{MID}' y1='{top_y}' x2='{MID}' y2='{y + 6}' stroke='{C_TEXT}' stroke-width='1'/>")
        y += 6
    body.append(t(16, y + 16, "Errors: blockers / majors / minors from the diff judge v2.", 11, color=C_MUTED))
    return svg_doc(W, y + 30, body)


# --- Markdown ----------------------------------------------------------------
def league_tables(rows):
    out = []
    for task in ("small", "large"):
        out.append(f"### {TASK_NAME[task]}\n")
        out.append("| League | Runner | Method | Total cost | Agent / person time, min | Done by AI | Bugs / breakages | What happened |")
        out.append("|---|---|---|---:|---|---|---|---|")
        for lg in LEAGUES:
            sel = [r for r in rows if r["task"] == task and r["league"] == lg]
            sel.sort(key=lambda r: (r["total_usd"] is None, r["total_usd"] or 0))
            if not sel:
                out.append(f"| {lg} | – | no run | | | | | |")
            for r in sel:
                am = "–" if r["agent_min"] is None else f"{r['agent_min']:.0f}"
                pmin = "–" if r["person_min"] is None else f"{r['person_min']:.0f}"
                done = f"{r['req_ai']} of {r['req_total']}" if r["result"] else "no result"
                issues = f"{r['bugs']} / {r['broken']}" if r["result"] else "–"
                out.append(f"| {lg} | {RUNNER_NAME[r['runner']]} | {r['name']} | {money(r['total_usd'])} | "
                           f"{am} / {pmin} | {done} | {issues} | {r['note']} |")
        out.append("")
    return "\n".join(out)


def main():
    rows = load()
    with open(os.path.join(REPORTS, "final-cost-time.svg"), "w") as f:
        f.write(cost_time_svg(rows))
    with open(os.path.join(REPORTS, "final-quality.svg"), "w") as f:
        f.write(quality_svg(rows))
    print(league_tables(rows))


if __name__ == "__main__":
    main()
