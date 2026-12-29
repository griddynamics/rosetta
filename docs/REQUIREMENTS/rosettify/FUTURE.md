# Future Commands — Starting Requirements

Requirements TBD. Starting points from user input for future batches.

## FR-INST-0001 install (Placeholder)

<req id="FR-INST-0001" type="FR" level="System">
  <title>Install Rosetta for specified coding agents</title>
  <statement>rosettify install SHALL accept one or more coding agent names (comma-separated or space-separated) and install Rosetta configuration in the current repository for those agents. Example: rosettify install windsurf,claudecode. This is a human-friendly command (not AI-first).</statement>
  <rationale>User request</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <notes>Full requirements in future batch. Human-friendly (not AI-first).</notes>
</req>

## FR-INST-0002 uninstall (Placeholder)

<req id="FR-INST-0002" type="FR" level="System">
  <title>Uninstall Rosetta from current repository</title>
  <statement>rosettify uninstall SHALL remove Rosetta configuration from the current repository for specified coding agents. This is a dangerous command — requires --force flag (FR-ARCH-0015). This is a human-friendly command.</statement>
  <rationale>Counterpart to install. Destructive action requires explicit confirmation.</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <notes>Full requirements in future batch. Human-friendly (not AI-first).</notes>
</req>

## FR-INST-0003 upgrade (Placeholder)

<req id="FR-INST-0003" type="FR" level="System">
  <title>Upgrade Rosetta in current repository</title>
  <statement>rosettify upgrade SHALL upgrade Rosetta configuration in the current repository to the latest version. This is a human-friendly command.</statement>
  <rationale>User request</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <notes>Full requirements in future batch. Human-friendly (not AI-first).</notes>
</req>

## FR-GEN-0001 generate plugin (Placeholder)

<req id="FR-GEN-0001" type="FR" level="System">
  <title>Generate Rosetta plugin artifacts</title>
  <statement>rosettify generate plugin SHALL generate special artifacts (hooks, rules, skills, subagents, commands, workflows) for coding agents. Superseded by `npx -y rosettify-plugins@latest`.</statement>
  <rationale>User request</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <notes>Full requirements in future batch. Plugin generation is now handled by `npx -y rosettify-plugins@latest` (`src/rosettify-plugins/`).</notes>
</req>

## FR-UX-0001 Human Progress Feedback (Placeholder)

<req id="FR-UX-0001" type="FR" level="System">
  <title>Identify if human-friendly commands need progress feedback</title>
  <statement>Evaluate whether human-friendly commands (install, uninstall, upgrade) need progress feedback (e.g., to stderr). Currently all commands produce no intermediate output (FR-ARCH-0009). If progress is needed, define the mechanism in a future batch.</statement>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Could</priority>
  <status>Draft</status>
  <notes>AI-first is primary. Human usage is secondary. Evaluate during implementation of install/uninstall/upgrade.</notes>
</req>

## FR-HOOK-0001 handle hook (Placeholder)

<req id="FR-HOOK-0001" type="FR" level="System">
  <title>Handle IDE hook events</title>
  <statement>rosettify handle hook SHALL process IDE hook events (SessionStart, before tool call, after tool call, after file edit, etc.) to integrate Rosetta into coding agent lifecycle. Example: rosettify handle hook SessionStart. Today only plan and help commands are handled.</statement>
  <rationale>User request</rationale>
  <source>User</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Must</priority>
  <status>Draft</status>
  <notes>Full requirements in future batch. Initially only plan and help commands handled via hooks.</notes>
</req>

## FR-TRNS-0201 Groups of sessions (Placeholder)

<req id="FR-TRNS-0201" type="FR" level="System">
  <title>Compare groups of sessions</title>
  <statement>For sessions the caller puts into groups, stats SHALL give per group and value the median, spread and number of runs, and lookup SHALL give the pass rate per probe over several sessions.</statement>
  <rationale>Asked for by an agent that analysed about 38 sessions. `stats --also` (FR-TRNS-0140) gives one row per session; the caller computes over them.</rationale>
  <source>Inferred</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Could</priority>
  <status>Draft</status>
  <notes>Not approved by the user. Full requirements in a future batch.</notes>
</req>

## FR-TRNS-0203 Rework of written lines (Placeholder)

<req id="FR-TRNS-0203" type="FR" level="System">
  <title>Rework of written lines</title>
  <statement>stats SHALL tell which lines were written in one round and changed again in a later one, and whether a check ran after the last edit.</statement>
  <rationale>Asked for by the same agent and by a review of public session-review guides. `lookup --what file:<name>` lists who touched a file today (FR-TRNS-0139).</rationale>
  <source>Inferred</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Could</priority>
  <status>Draft</status>
  <notes>Not approved by the user. Full requirements in a future batch.</notes>
</req>

## FR-TRNS-0204 Antigravity and Gemini CLI sessions (Placeholder)

<req id="FR-TRNS-0204" type="FR" level="System">
  <title>Antigravity and Gemini CLI sessions</title>
  <statement>transcript SHALL read Antigravity `transcript_full.jsonl` files, and Gemini CLI chat files once a sample with model messages exists.</statement>
  <rationale>User names both products (2026-12-24). Known shapes: assets/transcript-formats.md, Product coverage. FR-TRNS-0002 limits the command to four agents (User).</rationale>
  <source>Inferred</source>
  <ticketId>CTORNDGAIN-1333</ticketId>
  <priority>Could</priority>
  <status>Draft</status>
  <notes>Not approved by the user. Full requirements in a future batch.</notes>
</req>
