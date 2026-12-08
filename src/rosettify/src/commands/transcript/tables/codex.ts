/**
 * Data table of the codex store (FR-TRNS-0031, 0035, 0036, 0052, 0070, 0096). A new type, alias, tool kind, call role or path is a row edit, no code change.
 * Tables declare the roles; the dialects emit them (probes read the declared ones for `not_recorded`).
 * tests/unit/transcript/probes/table-roles.test.ts keeps the two consistent for claude and codex.
 * Type lists come from the local store
 * scan (agents/TEMP/transcript/formats-codex.md sections 2, 7, 8, 9, 11).
 */
import { type AgentTable, type Metric, emptyTable } from "../dialects/types.js";
import type { Role } from "../types.js";

const roles = (role: Role, ...names: string[]): Record<string, Role> => Object.fromEntries(names.map((n) => [n, role]));

function build(): AgentTable {
  const t = emptyTable();
  t.discriminators = [
    { path: "type" },
    { path: "payload.type" },
    { path: "payload.item.type", when: { path: "payload.type", value: "item_completed" } },
  ];
  t.knownTypes = {
    type: {
      event_msg: "metadata", response_item: "metadata", ...roles("metadata", "session_meta", "turn_context", "world_state",
        "token_usage_record", "inter_agent_communication_metadata", "retained_context"),
      compacted: "compaction",
    },
    // roles the dialect derives from record content, not from a type value (inert for the unknown-type check; read by probe `not_recorded`)
    "payload.role+tag": { "developer-or-tagged-user": "injected" },
    "tool.kind": { spawn: "spawn" },
    "payload.type": {
      ...roles("metadata", "task_started", "task_complete", "turn_aborted", "token_count", "thread_settings_applied",
        "item_completed", "user_message", "thread_goal_updated", "verified_answer", "additional_tools", "compaction", "reasoning"),
      message: "model_call", agent_message: "message", function_call: "tool_call", custom_tool_call: "tool_call",
      web_search_call: "tool_call", tool_search_call: "tool_call", function_call_output: "tool_result",
      custom_tool_call_output: "tool_result", tool_search_output: "tool_result",
    },
    "payload.item.type": { UserMessage: "prompt", ...roles("metadata", "AgentMessage", "Reasoning", "Plan", "SubAgentActivity",
      "CollabAgentToolCall", "ContextCompaction", "FunctionCallOutput", "Extension") },
  };
  Object.assign(t.knownTypes["payload.item.type"] as Record<string, Role>, {
    ...roles("tool_call", "CommandExecution", "FileChange", "McpToolCall", "ImageView", "WebSearch"), HookPrompt: "hook",
  });
  t.toolAliases = {};
  t.toolKinds = {
    exec_command: "shell", write_stdin: "other", exec: "other", apply_patch: "edit", view_image: "read",
    spawn_agent: "spawn", send_message: "message", followup_task: "message", send_input: "message",
    wait_agent: "other", wait: "other", list_agents: "other", close_agent: "other", interrupt_agent: "other",
    update_plan: "plan", request_user_input: "other", web_search: "websearch", tool_search: "other",
    CommandExecution: "shell", FileChange: "edit", ImageView: "read", WebSearch: "websearch",
  };
  Object.assign(t.toolInputKeys, {
    read: ["path"], shell: ["cmd", "command"], fetch: ["url"], websearch: ["query"], spawn: ["agent_type", "task_name", "message"],
    message: ["target", "id"], plan: ["plan"],
  });
  t.exclude = {
    overview: [
      "payload.encrypted_content", "payload.content[].encrypted_content", "payload.base_instructions", "payload.state",
      "payload.rate_limits", "payload.replacement_history", "payload.guardian_history", "payload.collaboration_mode",
      "payload.internal_chat_message_metadata_passthrough", "payload.output[].image_url", "payload.content[].image_url",
      "payload.item.content[].image_url", "payload.item.stdout", "payload.item.formatted_output", "payload.item.aggregated_output",
      "payload.thread_settings", "payload.tools",
    ],
    truncated: [
      "payload.encrypted_content", "payload.content[].encrypted_content", "payload.base_instructions", "payload.state",
      "payload.rate_limits", "payload.replacement_history", "payload.guardian_history", "payload.collaboration_mode",
      "payload.output[].image_url", "payload.content[].image_url", "payload.item.content[].image_url",
      "payload.tools",
    ],
    full: [],
  };
  t.opaquePaths = [
    "payload.encrypted_content", "payload.content[].encrypted_content", "payload.output[].image_url",
    "payload.content[].image_url", "payload.item.content[].image_url", "payload.item.result.content[].data",
    "payload.replacement_history[].encrypted_content",
  ];
  t.injectedKinds = {
    environment_context: "environment_context", turn_aborted: "turn_aborted", subagent_notification: "subagent_notification",
    recommended_plugins: "recommended_plugins", skill: "skill", codex_delegation: "codex_delegation",
    user_shell_command: "user_shell_command", hook_prompt: "hook_prompt", codex_internal_context: "codex_internal_context",
    permissions: "permissions", collaboration_mode: "collaboration_mode", skills_instructions: "skills_instructions",
    apps_instructions: "apps_instructions", plugins_instructions: "plugins_instructions", multi_agent_mode: "multi_agent_mode",
    multi_agent_role: "multi_agent_role", "app-context": "app_context", model_switch: "model_switch",
    image_resize_notice: "image_resize_notice", developer: "developer", mid_turn_user: "mid_turn_user",
  };
  t.callRoles = {
    wait_agent: "wait", wait: "wait", list_agents: "status", request_user_input: "ask_user", update_plan: "plan", "shell:sleep": "sleep",
  };
  t.instructionPaths = [
    "payload.base_instructions.text", "payload.content[].text", "payload.collaboration_mode.settings.developer_instructions",
  ];
  t.notificationKinds = ["subagent_notification"];
  t.lifecycle = ["session_meta", "thread_settings_applied"];
  t.waitFromTurnEnd = true;
  t.nativeFormatTools = ["CommandExecution", "FileChange"];
  const rec: Metric[] = [
    "tokens", "model", "model_calls", "per_call_input", "per_call_context", "timestamps", "tool_durations", "per_call_failures",
    "tool_results", "tool_output_chars", "context_jumps", "time_breakdown", "cache_reuse", "interrupt", "agent_definition",
    "fork_mode", "assistant_text", "messages", "turn_status", "compactions",
  ];
  for (const m of rec) t.capabilities[m] = "recorded";
  // facts callers ask for that no record of the format holds (FR-TRNS-0070); named so an answer says "not recorded"
  t.partialNotRecorded = [
    { metric: "reasoning_text", reason: "reasoning is recorded only as encrypted_content and summary" },
    { metric: "tool_call_duration", reason: "function calls record no duration; only `Wall time` text in exec outputs and CommandExecution item durations; time.tool_s is derived from timestamps" },
  ];
  t.subagentLink = "separate rollout file per thread; the child session_meta carries parent_thread_id (forked_from_id for forks) and source.subagent";
  return t;
}

export const codexTable: AgentTable = build();
