---
title: How one Rosetta skill reaches your IDE
slug: plugin-delivery
type: explainer
audience: Engineers who install the Rosetta plugin and want to change an instruction. They know Git and their IDE; they have not read the plugin generator.
goal: Change a skill in the right file and know what makes the change reach the IDE.
core_idea: Instructions are written once in instructions/r3, turned into IDE-native plugin files at build time, and loaded locally on demand, so nothing is served at request time.
thread: The hitl skill, from instructions/r3/core/skills/hitl/SKILL.md to the moment an agent loads it.
shape: mechanism
sources:
  - {id: S1, ref: docs/ARCHITECTURE.md, date: 2026-12-03}
  - {id: S2, ref: docs/CONTEXT.md, date: 2026-12-03}
  - {id: S3, ref: instructions/r3/core/skills/hitl/SKILL.md}
status: approved
---

# How one Rosetta skill reaches your IDE

## One file, written once
<!-- id: source -->
**Claim:** A skill exists once, as a Markdown file under instructions/r3/core. [S1]

The hitl skill is one file: instructions/r3/core/skills/hitl/SKILL.md, with a name and a description that tell an agent when to use it. [S3] There is no per-IDE copy to keep in step.

**Visual:** The frontmatter of the hitl SKILL.md, shortened to fit the screen.

## Built into fourteen plugins
<!-- id: build -->
**Claim:** At build time the generator turns the instructions into fourteen IDE-native plugin folders. [S1]

The generator reads the folders plugins.json names, rewrites model names for each IDE, converts agents and workflows to each IDE's format, and bundles the hooks. Seven IDE targets, each in a standard and a light variant, give fourteen folders. [S1] This happens once, at build time, never when an agent runs.

**Visual:** instructions/r3/core and plugins.json feed the generator; it writes the plugin folders, the Claude Code and Cursor ones named, the rest summed up.
**Takeaway:** Edit instructions/, never plugins/: the plugins are regenerated. [S1]

## Loaded locally, only when needed
<!-- id: load -->
**Claim:** The installed plugin works from local files and loads a skill only when the task needs it. [S1]

At session start the agent reads the always-on bootstrap and exactly one mode file. The hitl skill loads only when the work calls for it. No server, no live connection, and Rosetta never sees the source code. [S1] [S2]

**Visual:** The engineer and the IDE; the bootstrap and the mode file load at start; hitl loads later, on demand; all inside the local plugin.

## What a change needs
<!-- id: change -->
1. Edit the file under instructions/r3.
2. Regenerate the plugins with the pre-commit script.
3. Bump the version, so the published plugin updates. [S1]

**Takeaway:** One source, generated per IDE, loaded on demand.
**Check:** You fixed a typo in plugins/rosetta-claude/skills/hitl/SKILL.md. Why will it disappear? (The next generation overwrites plugins/ from instructions/.)
