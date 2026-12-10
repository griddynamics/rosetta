/**
 * Data table of the claude store (FR-TRNS-0031, 0035, 0036, 0052, 0070, 0096). A new type, alias, tool kind, call role or path is a row edit, no code change.
 * Tables declare the roles; the dialects emit them (probes read the declared ones for `not_recorded`).
 * tests/unit/transcript/probes/table-roles.test.ts keeps the two consistent for claude and codex.
 * Type lists come from the local store
 * scan (agents/TEMP/transcript/formats-claude.md section 2, 8, 9).
 */
import { type AgentTable, type Metric, emptyTable } from "../dialects/types.js";
import type { Role } from "../types.js";

const meta = (...names: string[]): Record<string, Role> => Object.fromEntries(names.map((n) => [n, "metadata" as Role]));

function build(): AgentTable {
  const t = emptyTable();
  t.discriminators = [
    { path: "type" },
    { path: "subtype", when: { path: "type", value: "system" } },
    { path: "attachment.type", when: { path: "type", value: "attachment" } },
    { path: "message.content[].type" },
  ];
  t.knownTypes = {
    type: {
      assistant: "model_call", user: "prompt", attachment: "metadata", system: "metadata",
      ...meta(
        "api-request", "api-request-blob", "api-request-route", "api-request-shape", "queue-operation", "last-prompt",
        "atis-latch", "mode", "permission-mode", "ai-title", "session-owner", "pr-link", "file-history-snapshot",
        "file-history-delta", "custom-title", "tools-used", "agent-name", "cost-state", "isolation-latch", "fork-context-ref",
      ),
    },
    subtype: {
      turn_duration: "metadata", stop_hook_summary: "hook", compact_boundary: "compaction",
      ...meta("local_command", "scheduled_task_fire", "informational", "agents_killed"),
    },
    "attachment.type": {
      hook_success: "hook", async_hook_response: "hook", hook_additional_context: "hook", hook_cancelled: "hook",
      queued_command: "injected",
      ...meta(
        "environment", "model", "deferred_tools_delta", "deferred_tools_record", "agent_listing_delta",
        "mcp_instructions_delta", "skill_listing", "skill_mention", "invoked_skills", "auto_mode", "instructions",
        "nested_memory", "session_context", "date", "credential_org", "remote_session_change", "advisor_tool",
        "prompt_snapshot", "command_permissions", "silent_turn_reminder", "total_tokens_reminder", "task_reminder",
        "edited_text_file", "file", "compact_file_reference", "read_truncation_notice", "thinking_drop", "task_status",
        "ultrathink_effort",
      ),
    },
    // roles the dialect derives from record content, not from a type value (inert for the unknown-type check; read by probe `not_recorded`)
    "origin.kind": { peer: "message" },
    "tool.kind": { spawn: "spawn" },
    "message.content[].type": {
      thinking: "model_call", text: "model_call", tool_use: "tool_call", server_tool_use: "tool_call",
      advisor_tool_result: "tool_result", tool_addition: "metadata", tool_removal: "metadata", tool_result: "tool_result", image: "prompt",
    },
  };
  t.toolAliases = {};
  t.toolKinds = {
    Read: "read", Write: "write", Edit: "edit", NotebookEdit: "edit", Bash: "shell", bash: "shell", Glob: "list",
    Grep: "search", WebFetch: "fetch", WebSearch: "websearch", Skill: "skill", Agent: "spawn", Task: "spawn",
    SendMessage: "message", advisor: "other", TodoWrite: "plan", TaskCreate: "plan", TaskUpdate: "plan",
  };
  Object.assign(t.toolInputKeys, {
    read: ["file_path", "path"], write: ["file_path"], edit: ["file_path", "notebook_path"], search: ["pattern", "path"],
    list: ["pattern", "path"], shell: ["command"], fetch: ["url"], websearch: ["query"], skill: ["skill"],
    spawn: ["subagent_type", "prompt"], message: ["to"],
  });
  t.exclude = {
    overview: [
      "message.content[].signature", "message.content[].thinking", "params", "base", "tail", "requestDigest", "shape",
      "snapshot", "attachment.tools", "attachment.systemPrompt", "attachment.entries", "attachment.addedLines",
      "serverClassifierRequest", "serverClassifierContext", "requestRef", "wireToolInputs", "wireIngestContext",
    ],
    truncated: [
      "message.content[].signature", "params", "base", "tail", "attachment.tools", "attachment.systemPrompt",
      "attachment.entries", "serverClassifierRequest", "serverClassifierContext", "wireToolInputs", "wireIngestContext",
      // tool and schema definitions: not searched by lookup, not shown at truncated (instruction text stays searchable)
      "shape.tools", "attachment.addedNames", "attachment.addedLines", "compactMetadata.preCompactDiscoveredTools",
      // envelope and bookkeeping keys with no diagnostic value (iteration-2 dig noise list); content, tool input/result, usage tokens and refs stay
      "sessionId", "session_id", "version", "userType", "entrypoint", "isSidechain", "gitBranch", "parentUuid", "requestId",
      "apiBlockIndex", "requestedModel", "promptCacheRequested", "advisorModel", "perTurnEffort", "madeBy", "toolInputStreamMs",
      "promptId", "sourceToolAssistantUUID", "accountUuid", "organizationUuid", "leafUuid", "shapeHash", "querySource", "sandboxed",
      "thinkingDisplay", "atis", "cacheControl",
      "message.id", "message.type", "message.container", "message.stop_sequence", "message.stop_details", "message.input_transformations",
      "message.diagnostics", "message.context_management", "message.content[].caller",
      "message.usage.service_tier", "message.usage.inference_geo", "message.usage.iterations", "message.usage.cache_creation",
      "message.usage.server_tool_use", "message.usage.speed", "message.usage.fallback_credit",
    ],
    full: [],
  };
  t.opaquePaths = [
    "message.content[].signature", "message.content[].content.encrypted_content", "toolUseResult.file.base64",
    "message.content[].source.data", "message.content[].content[].source.data",
  ];
  t.injectedKinds = {
    peer: "peer", "task-notification": "task-notification", plugin: "plugin", coordinator: "coordinator",
    "auto-continuation": "auto-continuation", scheduled: "scheduled", system: "system", queued_command: "queued_command", queued_notification: "queued_notification",
    "system-reminder": "system-reminder", "local-command-caveat": "local-command", "command-name": "command",
    "bash-input": "local-command", "local-command-stdout": "local-command", skill: "skill", interrupt: "interrupt",
    meta: "meta",
  };
  t.callRoles = {
    Monitor: "wait", TaskOutput: "wait", AskUserQuestion: "ask_user", TodoWrite: "plan", TaskCreate: "plan", TaskUpdate: "plan",
    "shell:sleep": "sleep", Sleep: "sleep", BashOutput: "status", TaskList: "status", TaskGet: "status",
  };
  t.echoTypes = ["queue-operation", "api-request-blob"];
  t.instructionPaths = ["attachment.systemPrompt[]", "attachment.content", "attachment.files[].content"];
  t.notificationKinds = ["task-notification", "peer", "queued_notification"];
  const rec: Metric[] = [
    "tokens", "model", "model_calls", "per_call_input", "per_call_context", "timestamps", "tool_durations", "hooks",
    "per_call_failures", "tool_results", "tool_output_chars", "context_jumps", "time_breakdown", "cache_reuse", "interrupt",
    "rejected_call", "mid_turn_message", "permission_denial", "hook_block", "hook_context", "fork_mode", "assistant_text", "messages", "api_errors", "compactions",
  ];
  for (const m of rec) t.capabilities[m] = "recorded";
  // facts callers ask for that no record of the format holds (FR-TRNS-0070); named so an answer says "not recorded"
  t.partialNotRecorded = [
    { metric: "context_window_limit", reason: "no record holds the model's context-window size" },
    { metric: "tool_call_duration", reason: "no record holds a per-call duration; time.tool_s is derived from call and result timestamps" },
    { metric: "message_delivery", reason: "no read, acknowledgement, delivery status or delivery latency is recorded for messages between agents" },
  ];
  t.capabilities.spawn_depth = { switch: "include_subagent_meta" };
  t.capabilities.finished = { switch: "include_subagent_meta" };
  t.capabilities.request_shape = { switch: "include_subagent_meta" };
  t.capabilities.persisted_output = { switch: "include_tool_results" };
  t.subagentLink = "separate file <session>/subagents/agent-<agentId>.jsonl; each subagent record carries agentId and the parent sessionId; the parent Agent/Task tool_result carries toolUseResult.agentId, or (a nested subagent) an `agentId:` line in its text";
  return t;
}

export const claudeTable: AgentTable = build();
