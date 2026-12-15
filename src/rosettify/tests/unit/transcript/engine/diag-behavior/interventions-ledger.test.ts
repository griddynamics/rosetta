/** Human interventions and task ledger. FR-TRNS-0084, 0086. */
import { describe, it, expect } from "vitest";
import { call, prompt, result, runDiag, tableB } from "./helpers.js";

const plan = (id: string, items: Array<[string, string]>) =>
  call(id, "TodoWrite", {}, { x: { plan: { mode: "snapshot", items: items.map(([text, status]) => ({ text, status })) }, call: {} as never } });

describe("0084 interventions", () => {
  it("AC1: a turn aborted with an interrupt fact -> one interrupt event with that ref, turn and method; stats and facet count it", async () => {
    const r = await runDiag([prompt(), prompt("q"), { type: "turn_end", intervention: { kind: "interrupt", method: "format" } }], { table: tableB() });
    const iv = r.state.diag!.interventions!;
    expect(iv.items).toEqual([{ kind: "interrupt", thread: "main", turn: 1, pos: "3", method: "format" }]);
    expect(r.state.stats!.counts.interventions).toEqual({ interrupt: 1 });
    expect(r.state.stats!.facets.intervention_kind.get("interrupt")).toBe(1);
  });
  it("AC2: an ask_user call with a non-error result -> user_question marked answered; error or no result -> not answered", async () => {
    const r = await runDiag([
      prompt(), call("1", "AskQuestion"), result("1"), call("2", "AskQuestion"), result("2", { isError: true }), call("3", "AskQuestion"),
      call("4", "Read"), result("4"),
    ]);
    const iv = r.state.diag!.interventions!;
    expect(iv.items.map((i) => [i.kind, i.pos, i.answered, i.method, i.turn])).toEqual([
      ["user_question", "2", true, "format", 0], ["user_question", "4", false, "format", 0], ["user_question", "6", false, "format", 0],
    ]);
    expect(r.state.stats!.counts.interventions).toEqual({ user_question: 3 });
    expect(r.state.stats!.facets.intervention_kind.get("user_question")).toBe(3);
  });
  it("rejected_call and mid_turn_message keep their methods; counts are complete while the list holds top_n; area limits events; none -> no stats object", async () => {
    const recs = [prompt(), ...[1, 2, 3].map(() => ({ type: "msg", intervention: { kind: "mid_turn_message" as const, method: "heuristic" as const } })),
      { type: "meta", intervention: { kind: "rejected_call" as const, method: "text-heuristic" as const } }];
    const r = await runDiag(recs, { params: { top_n: 2 } });
    const iv = r.state.diag!.interventions!;
    expect(iv.items).toHaveLength(2);
    expect(iv.counts).toEqual({ mid_turn_message: 3, rejected_call: 1 });
    const a = await runDiag(recs, { area: "main:5" });
    expect(a.state.diag!.interventions!.counts).toEqual({ rejected_call: 1 });
    const none = await runDiag([prompt()]);
    expect(none.state.stats!.counts.interventions).toBeUndefined();
  });
  it("a question is attributed to the right turn and thread", async () => {
    const r = await runDiag([{ id: "main", records: [prompt()] }, { id: "k", parent: "main", records: [prompt(), prompt("2"), call("1", "AskQuestion"), result("1")] }]);
    expect(r.state.diag!.interventions!.items[0]).toMatchObject({ thread: "k", turn: 1, answered: true });
  });
});

describe("FR-TRNS-0086 ledger", () => {
  it("AC1: the last TodoWrite lists 5 items, 3 completed -> 5 items, 3 completed, 2 open; stats follow", async () => {
    const r = await runDiag([prompt(), plan("1", [["a", "pending"], ["b", "pending"], ["c", "pending"], ["d", "pending"], ["e", "pending"]]),
      plan("2", [["a", "completed"], ["b", "completed"], ["c", "completed"], ["d", "in_progress"], ["e", "pending"]])]);
    const l = r.state.diag!.ledger!.threads.get("main")!;
    expect([l.created, l.completed, l.openAtEnd]).toEqual([5, 3, 2]);
    expect(l.timeline.slice(0, 5).map((e) => [e.item, e.status, e.ref.pos])).toEqual([["a", "pending", "2"], ["b", "pending", "2"], ["c", "pending", "2"], ["d", "pending", "2"], ["e", "pending", "2"]]);
    expect(l.timeline.slice(5).map((e) => [e.item, e.status, e.ref.pos])).toEqual([["a", "completed", "3"], ["b", "completed", "3"], ["c", "completed", "3"], ["d", "in_progress", "3"]]);
    expect(r.state.stats!.counts).toMatchObject({ ledgerItems: 5, ledgerCompleted: 3, ledgerOpenAtEnd: 2 });
  });
  it("AC2: a thread with no plan call has no ledger", async () => {
    const r = await runDiag([{ id: "main", records: [prompt(), plan("1", [["a", "pending"]])] }, { id: "k", parent: "main", records: [prompt(), call("1", "Read")] }]);
    expect([...r.state.diag!.ledger!.threads.keys()]).toEqual(["main"]);
  });
  it("event-style tools replay per event: create, update by id, unknown update, drop on delete; status keeps when an update has none", async () => {
    const ev = (id: string, op: "create" | "update", item: string, status?: string) =>
      ({ type: "call", id, tool: "TaskUpdate", x: { plan: { mode: "event", op, id: item, ...(status ? { status } : {}) } } }) as never;
    const r = await runDiag([prompt(), ev("1", "create", "t1", "pending"), ev("2", "create", "t2"), ev("3", "update", "t1", "completed"),
      ev("4", "update", "t2", "in_progress"), ev("5", "update", "t3", "deleted"), ev("6", "update", "t2")]);
    const l = r.state.diag!.ledger!.threads.get("main")!;
    expect([l.created, l.completed, l.openAtEnd]).toEqual([3, 1, 1]);
    expect(l.timeline.map((e) => `${e.item}:${e.status}`)).toEqual(["t1:pending", "t2:pending", "t1:completed", "t2:in_progress", "t3:deleted"]);
  });
  it("snapshots are diffed: an unchanged item adds no event, an item that leaves the list is no longer open, the timeline holds top_n per thread", async () => {
    const r = await runDiag([prompt(), plan("1", [["a", "pending"], ["b", "pending"]]), plan("2", [["a", "pending"], ["c", "Completed"]]), plan("3", [["c", "completed"]])], { params: { top_n: 3 } });
    const l = r.state.diag!.ledger!.threads.get("main")!;
    expect([l.created, l.completed, l.openAtEnd, l.events]).toEqual([3, 1, 0, 3]);
    expect(l.timeline).toHaveLength(3);
  });
  it("plan facts outside the area are replayed but not counted", async () => {
    const r = await runDiag([prompt(), plan("1", [["a", "pending"]]), plan("2", [["a", "completed"], ["b", "pending"]])], { area: "main:3" });
    const l = r.state.diag!.ledger!.threads.get("main")!;
    expect([l.created, l.completed, l.openAtEnd]).toEqual([1, 1, 1]);
  });
});
