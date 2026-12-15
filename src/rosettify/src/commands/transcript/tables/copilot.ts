/**
 * Data tables of the two copilot stores (FR-TRNS-0031, 0035, 0036, 0052, 0070, 0096): the CLI `events.jsonl` and the
 * VS Code `chatSessions` replay. A new type, alias, tool kind, call role or path is a row edit, no code change.
 * Tables declare the roles; the dialects emit them (probes read the declared ones for `not_recorded`).
 * tests/unit/transcript/probes/table-roles.test.ts keeps the two consistent for claude and codex.
 * Type lists
 * come from the local store scan (agents/TEMP/transcript/formats-copilot.md S1 and S4).
 */
import { type AgentTable, type Metric, emptyTable } from "../dialects/types.js";
import type { Role, ToolKind } from "../types.js";

const roles = (role: Role, ...names: string[]): Record<string, Role> => Object.fromEntries(names.map((n) => [n, role]));
const kinds = (kind: ToolKind, ...names: string[]): Record<string, ToolKind> => Object.fromEntries(names.map((n) => [n, kind]));

function cliTable(): AgentTable {
  const t = emptyTable();
  t.store = "cli";
  t.discriminators = [{ path: "type" }];
  t.knownTypes = {
    type: {
      "user.message": "prompt", "system.message": "injected", "assistant.message": "model_call",
      "tool.execution_start": "tool_call", "tool.execution_complete": "tool_result",
      ...roles("hook", "hook.start", "hook.end"), "session.compaction_complete": "compaction", "subagent.started": "spawn",
      ...roles("metadata", "session.start", "session.resume", "session.shutdown", "session.model_change", "assistant.turn_start",
        "assistant.turn_end", "abort", "permission.requested", "permission.completed", "subagent.completed", "subagent.deselected",
        "session.usage_record", "session.usage_checkpoint", "session.auto_mode_resolved", "session.compaction_start",
        "subagent.configured", "subagent.selected", "skill.invoked", "skill.context_delivered_ref"),
    },
  };
  t.toolAliases = {};
  t.toolKinds = {
    ...kinds("read", "view"), ...kinds("write", "create"), ...kinds("edit", "edit", "apply_patch"), ...kinds("list", "glob"),
    ...kinds("search", "rg", "grep"), ...kinds("shell", "bash"), ...kinds("spawn", "task"), ...kinds("skill", "skill"),
    ...kinds("fetch", "web_fetch"), ...kinds("websearch", "web_search"),
    ...kinds("other", "sql", "lsp", "report_intent", "read_bash", "write_bash", "stop_bash", "ask_user"),
  };
  Object.assign(t.toolInputKeys, {
    read: ["path"], write: ["path"], edit: ["path"], list: ["path", "paths"], search: ["path", "paths"], shell: ["command"],
    fetch: ["url"], websearch: ["query"], skill: ["skill"], spawn: ["agent_type", "prompt"],
  });
  const noise = [
    "data.reasoningOpaque", "data.encryptedContent", "data.contentBlocks", "data.toolTelemetry.restrictedProperties",
    "data.candidateModels", "data.availableModels", "data.categoryScores",
  ];
  t.exclude = {
    overview: [
      ...noise, "data.result.detailedContent", "data.permissionRequest.promptRequest", "data.input.toolResult",
      "data.input.toolArgs", "data.modelCacheState", "data.promptCacheBreakState", "data.accountingSnapshot",
    ],
    truncated: noise,
    full: [],
  };
  t.opaquePaths = ["data.reasoningOpaque", "data.encryptedContent"];
  t.injectedKinds = { system: "system" };
  t.callRoles = { "shell:sleep": "sleep" };
  t.instructionPaths = ["data.content", "data.output"];
  t.notificationKinds = [];
  t.lifecycle = ["session.", "system.message", "hook:sessionStart", "hook:sessionEnd"];
  const rec: Metric[] = [
    "tokens", "model", "model_calls", "timestamps", "tool_durations", "hooks", "per_call_failures", "tool_results",
    "tool_output_chars", "time_breakdown", "interrupt", "permission_denial", "hook_context", "assistant_text", "turn_status",
    "workspace_folder", "compactions",
  ];
  for (const m of rec) t.capabilities[m] = "recorded";
  // facts callers ask for that no record of the format holds (FR-TRNS-0070); named so an answer says "not recorded"
  t.partialNotRecorded = [
    { metric: "per_call_input_tokens", reason: "assistant.message records output tokens only" },
    { metric: "per_subagent_input_tokens", reason: "session.shutdown modelMetrics aggregate per model, not per agent" },
    { metric: "context_window_limit", reason: "no record holds the model's context-window size" },
    { metric: "tool_call_duration", reason: "no record holds a per-call duration; time.tool_s is derived from tool.execution_start and tool.execution_complete timestamps" },
    { metric: "subagent_turns", reason: "no turn_start or turn_end event carries an agentId; subagent thread rows have no turns" },
  ];
  t.subagentTurnsNotRecorded = true;
  for (const m of ["session_name", "summary", "client"] as const) t.capabilities[m] = { switch: "include_workspace_meta" };
  t.subagentLink = "inline in the same events.jsonl; subagent events carry agentId and data.parentToolCallId = the parent task call's toolCallId";
  return t;
}

function vscodeTable(): AgentTable {
  const t = emptyTable();
  t.store = "vscode";
  t.discriminators = [{ path: "kind" }, { path: "toolSpecificData.kind" }];
  t.knownTypes = {
    // request-level entries carry kind `request`; a response part without `kind` is `markdown` (FR-TRNS-0036)
    kind: {
      request: "prompt", markdown: "model_call", thinking: "model_call", toolInvocationSerialized: "tool_call", hook: "hook",
      ...roles("metadata", "inlineReference", "prepareToolInvocation", "mcpServersStarting", "textEditGroup", "undoStop",
        "codeblockUri", "questionCarousel", "progressMessage", "warning", "command", "progressTaskSerialized", "elicitation",
        "disabledClaudeHooks"),
    },
    "toolSpecificData.kind": { ...roles("tool_call", "terminal", "todoList", "input"), subagent: "spawn" },
    // role the dialect derives from content, not from a type value: the result half of a completed tool part (inert for the unknown-type check; read by probe `not_recorded`)
    "part.result": { toolInvocationSerialized: "tool_result" },
  };
  t.toolAliases = {};
  t.toolKinds = {
    ...kinds("read", "copilot_readFile"), ...kinds("write", "copilot_createFile"),
    ...kinds("edit", "copilot_replaceString", "copilot_multiReplaceString", "copilot_insertEdit", "copilot_applyPatch"),
    ...kinds("list", "copilot_findFiles", "copilot_listDirectory"), ...kinds("search", "copilot_findTextInFiles", "copilot_searchCodebase"),
    ...kinds("shell", "run_in_terminal"), ...kinds("spawn", "runSubagent", "explore_subagent"), ...kinds("plan", "manage_todo_list"),
    ...kinds("fetch", "copilot_fetchWebPage", "vscode_fetchWebPage_internal"),
    ...kinds("other", "vscode_askQuestions", "get_terminal_output", "kill_terminal", "tool_search", "copilot_memory",
      "task_complete", "copilot_getErrors", "copilot_createDirectory"),
  };
  Object.assign(t.toolInputKeys, {
    read: ["filePath"], write: ["filePath"], edit: ["filePath"], list: ["path"], search: ["includePattern"], shell: ["command"],
    fetch: ["urls", "url"], spawn: ["agentName", "prompt"],
  });
  const noise = [
    "agent", "result.metadata.toolCallResults", "result.metadata.renderedUserMessage", "result.metadata.renderedGlobalContext",
    "result.metadata.cacheKey", "result.metadata.toolCallRounds[].thinking.encrypted", "modelState", "followups",
    "responseMarkdownInfo", "contentReferences", "codeCitations", "toolSpecificData.terminalTheme", "toolSpecificData.terminalCommandUri",
  ];
  t.exclude = {
    overview: [...noise, "toolSpecificData.commandLine.forDisplay", "toolSpecificData.commandLine.toolEdited", "toolSpecificData.confirmation", "source.instructions"],
    truncated: noise,
    full: [],
  };
  // `resultDetails.isError` exists on MCP tool parts only; other parts record no failure (FR-TRNS-0073)
  t.failureKinds = ["mcp"];
  t.opaquePaths = ["result.metadata.toolCallRounds[].thinking.encrypted"];
  t.injectedKinds = {};
  t.callRoles = { vscode_askQuestions: "ask_user", manage_todo_list: "plan", "shell:sleep": "sleep" };
  t.instructionPaths = ["variableData.variables[].value", "systemMessage"];
  t.notificationKinds = [];
  const rec: Metric[] = [
    "tokens", "model", "model_calls", "per_call_input", "per_call_context", "timestamps", "hooks", "per_call_failures",
    "tool_results", "tool_output_chars", "time_breakdown", "interrupt", "rejected_call", "hook_context", "assistant_text",
    "turn_status",
  ];
  for (const m of rec) t.capabilities[m] = "recorded";
  // facts callers ask for that no record of the format holds (FR-TRNS-0070); named so an answer says "not recorded"
  t.partialNotRecorded = [
    { metric: "per_round_tokens", reason: "tokens are recorded per request only" },
    { metric: "cache_tokens", reason: "no cache read or cache write tokens are recorded" },
    { metric: "context_window_limit", reason: "no record holds the model's context-window size" },
    { metric: "per_record_timestamps", reason: "only request.timestamp, modelState.completedAt and result.timings carry times" },
    { metric: "thinking_tokens", reason: "thinking text parts exist; no thinking token count is recorded" },
  ];
  t.capabilities.workspace_folder = { switch: "include_workspace_meta" };
  t.subagentLink = "inline in the same request; child tool parts carry subAgentInvocationId = the parent subagent part's toolCallId";
  return t;
}

export const copilotCliTable: AgentTable = cliTable();
export const copilotVscodeTable: AgentTable = vscodeTable();
