/**
 * Data table of the cursor store (FR-TRNS-0031, 0035, 0036, 0052, 0070, 0096). A new type, alias, tool kind, call role or path is a row edit, no code change.
 * Tables declare the roles; the dialects emit them (probes read the declared ones for `not_recorded`).
 * tests/unit/transcript/probes/table-roles.test.ts keeps the two consistent for claude and codex.
 * Facts: agents/TEMP/transcript/formats-cursor.md sections 2, 4, 7, 8.
 * The JSONL has no ids, results, usage, models or hooks: every metric that needs them stays "not recorded".
 */
import { type AgentTable, type Metric, emptyTable } from "../dialects/types.js";
import type { Role } from "../types.js";

/** Wrapper tags Cursor puts in user text next to (or instead of) `<user_query>` (formats-cursor.md section 4, 11). */
const WRAPPER_TAGS = [
  "timestamp", "manually_attached_skills", "attached_files", "available_subagent_types", "available_subagent_models",
  "cursor_commands", "external_links", "git_status", "uploaded_documents", "subagent_delegation_context",
  "dynamic_tool_catalog", "dynamic_tool_namespaces", "agent_skills",
];

function build(): AgentTable {
  const t = emptyTable();
  t.discriminators = [
    { path: "role" },
    { path: "type" },
    { path: "message.content[].type" },
  ];
  t.knownTypes = {
    role: { user: "prompt", assistant: "model_call" },
    type: { turn_ended: "metadata" },
    "message.content[].type": { text: "model_call", tool_use: "tool_call" },
    // roles the dialect derives from user text, not from a type value (inert for the unknown-type check; read by probe `not_recorded`)
    "role+tag": { "wrapper-tag": "injected", "user_query": "prompt" } as Record<string, Role>,
  };
  t.toolAliases = {
    ReadFile: "Read", updateCurrentStep: "UpdateCurrentStep", ask_question: "AskQuestion", rg: "Grep",
    call_mcp_tool: "CallMcpTool", GetDynamicTool: "GetDynamicTools",
  };
  t.toolKinds = {
    Read: "read", Write: "write", StrReplace: "edit", Delete: "edit", ApplyPatch: "edit", Shell: "shell", Grep: "search",
    SemanticSearch: "search", Glob: "list", WebFetch: "fetch", WebSearch: "websearch", Task: "spawn", Subagent: "spawn",
    CallMcpTool: "mcp", CallDynamicTool: "mcp", TodoWrite: "plan",
  };
  Object.assign(t.toolInputKeys, {
    read: ["path"], write: ["path"], edit: ["path"], search: ["pattern", "path"], list: ["glob_pattern", "target_directory"],
    shell: ["command"], fetch: ["url"], websearch: ["search_term"], spawn: ["subagent_type", "prompt"], plan: ["todos"],
  });
  // large payload fields kept out of the overview view only: at truncated a tool input stays visible and a large value
  // follows the large-field rule (formats-cursor.md section 10, 11)
  const big = [
    "message.content[].input.contents", "message.content[].input.old_string", "message.content[].input.new_string",
    "message.content[].input.new_str",
  ];
  t.exclude = { overview: [...big, "message.content[].input.arguments"], truncated: [], full: [] };
  t.opaquePaths = [];
  t.injectedKinds = Object.fromEntries(WRAPPER_TAGS.map((n) => [n, n]));
  t.callRoles = { AskQuestion: "ask_user", TodoWrite: "plan", "shell:sleep": "sleep" };
  t.instructionPaths = [];
  t.notificationKinds = [];
  const rec: Metric[] = ["timestamps", "interrupt", "mid_turn_message", "assistant_text", "turn_status"];
  for (const m of rec) t.capabilities[m] = "recorded";
  t.partialNotRecorded = [{ metric: "timestamps(per entry)", reason: "the format records a time only in the <timestamp> tag of a prompt, to the minute; entries carry none" }];
  t.capabilities.model = { switch: "include_sqlite" };
  t.capabilities.tool_results = { switch: "include_sqlite" };
  t.capabilities.per_call_failures = { switch: "include_sqlite" };
  t.capabilities.context_pct = { switch: "include_sqlite" };
  t.subagentLink = "folder nesting only: <parent>/subagents/<id>.jsonl; no parent id key in the records";
  return t;
}

export const cursorTable: AgentTable = build();
