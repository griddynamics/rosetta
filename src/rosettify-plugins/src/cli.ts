#!/usr/bin/env node
// FR-CLI-0001–0060 — commander wiring, flag parsing, exit-status aggregation
// FR-CLI-0020: --source (default: cwd) + per-source overrides (--instructionsSource, --pluginsSource, --hooksSource)

import { Command, InvalidArgumentError } from 'commander';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initLogger } from './logging.js';
import { generate } from './generate.js';
import { parseListArg, dedupe, resolveCustomizationRoots } from './cli-args.js';
import { resolveConfigPath, SET_FIELDS, VARIANT_FIELDS, MANIFEST_FIELDS } from './spec/plugin-sets.js';
import type { GenerateOptions, ResolvedSources } from './types.js';

// FR-CLI-0012: explicit boolean only; anything else is a usage error (exit ≠ 0)
function parseBooleanArg(value: string): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new InvalidArgumentError('Expected "true" or "false".');
}

// FR-CLI-0032: --profile is a name only, never a path; reject anything path-like
// (a path separator or a .json extension) before any output is written.
function parseProfileName(value: string): string {
  if (value.includes('/') || value.includes('\\') || value.endsWith('.json')) {
    throw new InvalidArgumentError('Expected a profile name (e.g. "lightweight"), not a path or filename.');
  }
  return value;
}

// Single source of truth for the reported version: package.json. A hardcoded literal here
// silently drifts the moment the package version is bumped, and `--version` then lies about
// which generator is running. Resolved relative to this module, so it works identically from
// `src/` under tsx and from `dist/` in the published package (both are one level below root).
const PACKAGE_VERSION: string = (
  JSON.parse(
    fs.readFileSync(new URL('../package.json', import.meta.url), 'utf-8'),
  ) as { version: string }
).version;

const program = new Command();

program
  .name('rosettify-plugins')
  .description('Generate Rosetta IDE plugins from instruction sources')
  .version(PACKAGE_VERSION)
  .option('--release <r>', 'Release name (e.g. r2, r3)', 'r3')
  .option('--domain <list>', 'Comma-separated instruction-folder filter over plugin sets (e.g. qe). Default: build every set available for the release')
  .option('--source <dir>', 'Source root directory (default: current directory)', process.cwd())
  .option('--instructionsSource <dir>', 'Override instruction source directory (default: <source>/instructions)')
  .option('--pluginsSource <dir>', 'Override preserved-files source directory (default: <source>/src/rosettify-plugins/plugins)')
  .option('--hooksSource <dir>', 'Override hooks source directory (default: <source>/src/hooks)')
  .option('--output <dir>', 'Output directory (default: <source>/plugins)')
  .option('--profile <name>', 'Build profile name (e.g. lightweight); name only, never a path; default: none active', parseProfileName)
  .option('--profileSource <dir>', 'Override profile source directory (default: <source>/src/rosettify-plugins/profiles)')
  .option('--config <path>', 'Override the plugin-set catalog location; a relative path resolves against --source (default: <source>/src/rosettify-plugins/plugins.json)')
  .option('--deterministic-hooks <bool>', 'Override the deterministic_hooks value (true|false); default: false regardless of release', parseBooleanArg)
  .option('--customizations <dir[,dir...]>', 'Customization root(s) layered over the main instruction source, in order, repeatable; a relative path resolves against --source, an absolute path is used verbatim', parseListArg)
  .option('--publish <name[,name...]>', 'Write only the named plugins (e.g. rosetta,rosetta-light), repeatable; others are still built and validated but not written. Default: write every built plugin', parseListArg)
  .option('--dry-run', 'Print what would be written, but do not write', false)
  .option('--verbose', 'Enable verbose logging', false);

program.addHelpText('after', `
Source model:
  --source sets the global source root; all input/output locations are derived from it.
  Individual overrides replace the corresponding <source>/... default:
    --instructionsSource  <source>/instructions
    --pluginsSource       <source>/src/rosettify-plugins/plugins
    --hooksSource         <source>/src/hooks
    --output              <source>/plugins
    --profileSource       <source>/src/rosettify-plugins/profiles
    --config              <source>/src/rosettify-plugins/plugins.json

Customizations (--customizations):
  --customizations <dir>[,<dir>...] names customization roots, each laid out as
  <root>/<release>/<folder>/... and layered over the main source in the order written
  (left to right, across repeats). A relative <dir> resolves against --source; an absolute
  <dir> is used verbatim. An empty value is a usage error. Without it, only the main
  instruction source is used.

Publish filter (--publish):
  --publish <name>[,<name>...] writes only the named plugins. A plugin name is a set's
  manifest name plus the variant's manifest-name suffix (e.g. rosetta, rosetta-light); one
  name covers that variant for every IDE target. All plugins are still loaded, validated and
  built, and errors in unnamed plugins still fail the run, but only named output folders are
  written; other declared output folders stay untouched. A name matching no declared plugin
  is a pre-flight error. Repeatable; empty value is a usage error. Default: write all.

Source structure:
  <instructionsSource>/<release>/<folder>/{rules,workflows,agents,skills,templates}/

Plugin sets (--config, --domain):
  A plugin SET is a named bundle of instruction folders shipped as one installable plugin,
  declared in plugins.json. ONE invocation expands  sets x variants x IDE targets  into every
  output folder, named  <set>-<ide>[<variantSuffix>].

    --domain <list>   Folder filter over sets: a set is built only when EVERY folder it layers
                       is named in the list. Omit it to build every set available for the
                       release. '--domain qe' therefore builds only the qe-* plugins.
    --config <path>   Override where the catalog is read from. A relative path resolves
                       against --source, not the current directory.

  A set descriptor in plugins.json carries exactly these fields:
    ${SET_FIELDS.join(', ')}
  A variant carries: ${VARIANT_FIELDS.join(', ')}
  A manifest carries: ${MANIFEST_FIELDS.join(', ')}
  Any other field is rejected when the catalog loads.

  Set availability is per release: instructions/r2 holds only core/, so r2 resolves to the one
  set built from it. A set naming an instruction folder or a template folder that does not
  exist is a pre-flight error — never a silent skip.

Directives (in filenames, tilde-separated, opening and closing tilde fence around the
token list: name~token[~token...]~.ext). There are four disjoint '-only' namespaces:
  file~overwrite~.md                 — overwrite earlier layers
  file~01~overwrite~.md              — OrderToken: a token matching [0-9][0-9a-z]{0,3} (e.g. 01, 2b);
                                        orders same-path files within one layer, sorted as text
                                        (pad with zeros: 01 before 10); at most one per filename,
                                        and it must be the first token
  file~target-claude-only~.md        — include only for that exact IDE target
                                        (claude, cursor, copilot, codex, antigravity,
                                        opencode, cursor-standalone, copilot-standalone)
  file~ide-copilot-only~.md          — include for every target of one IDE: claude, cursor,
                                        copilot, codex, antigravity, opencode. ide-copilot-only covers
                                        copilot AND copilot-standalone, while
                                        target-copilot-only covers only the former
  file~set-qe-only~.md               — include only when building that plugin set
  file~profile-lightweight-only~.md  — include only when the "lightweight" profile is active

Build profiles (--profile, --profileSource):
  Each set variant declares which profile it builds under. --profile OVERRIDES that for every
  variant in the run; it is a debugging path, not the normal one.

    --profile <name>       Activate the named profile; loads <profileSource>/<name>.json.
                            <name> must be a bare name, never a path (no "/" or "\\", no
                            ".json" extension) — such a value is rejected before anything
                            is generated.
    --profileSource <dir>  Override where profile descriptors are looked up (see Source
                            model above for the default).

  A profile descriptor is a JSON file with exactly one optional field:
    modelOverrides            per-target model-id remapping applied when normalizing
                               model/subagent-model fields
  An empty descriptor '{}' is valid; its only effect is to activate the matching
  profile-<name>-only filename directives. Output-folder and manifest suffixes are declared
  on a plugin-set VARIANT in plugins.json, not here.

  A file can be scoped to a single profile with the profile-<name>-only directive token
  (see Directives above): it is included in the build only while that profile is active,
  and excluded entirely otherwise.

Processor catalog:
  fileRead, fileApplyOverrides, fileBundle,
  fileNormalizeClaudeModels, fileNormalizeCursorModels, fileNormalizeCopilotModels, fileNormalizeCodexModels,
  fileRename, fileCodexAgentFormat, fileWorkflowToSkill,
  pluginCleanup, pluginCopy, pluginProcessSpecEntries, pluginRewriteReferences,
  pluginGenerateIndexes, pluginEmitDistributionRoot,
  pluginAssembleClaudeBootstrap, pluginAssembleCursorBootstrap, pluginAssembleCopilotBootstrap, pluginAssembleCodexBootstrap, pluginAssembleAntigravityBootstrap, pluginAssembleOpencodeBootstrap,
  pluginAntigravityReduceFrontmatter, pluginOpencodeReduceFrontmatter, pluginInheritSubagentModel,
  pluginNormalizeSubagentRequiredModel, pluginReplaceLiterals, pluginMirrorFiles,
  pluginRenderTemplates, pluginSyncBundles, pluginWrite

Spec model:
  Each output folder is a PluginSpec with specEntries, pluginProcessors, etc. 'spec.name' is the
  bare IDE identity; the set and variant live on 'spec.destination'.
  See plugins.json for the sets and src/spec/targets.ts for the eight IDE targets.
`);

async function main(): Promise<void> {
  program.parse(process.argv);
  const opts = program.opts();

  const sourceRoot = opts.source as string;
  const verbose = opts.verbose as boolean;
  const dryRun = opts.dryRun as boolean;

  // FR-CLI-0020/0033: derive each source from <source> unless individually overridden
  const sources: ResolvedSources = {
    instructionsSource: (opts.instructionsSource as string | undefined) ?? path.join(sourceRoot, 'instructions'),
    pluginsSource: (opts.pluginsSource as string | undefined) ?? path.join(sourceRoot, 'src', 'rosettify-plugins', 'plugins'),
    hooksSource: (opts.hooksSource as string | undefined) ?? path.join(sourceRoot, 'src', 'hooks'),
    outputDir: (opts.output as string | undefined) ?? path.join(sourceRoot, 'plugins'),
    profileSource: (opts.profileSource as string | undefined) ?? path.join(sourceRoot, 'src', 'rosettify-plugins', 'profiles'),
    configPath: resolveConfigPath(sourceRoot, opts.config as string | undefined),
  };

  initLogger(verbose);

  const options: GenerateOptions = {
    sources,
    release: opts.release as string,
    domain: opts.domain as string | undefined,
    dryRun,
    verbose,
    deterministicHooks: opts.deterministicHooks as boolean | undefined, // FR-CLI-0012
    profile: opts.profile as string | undefined, // FR-CLI-0032
    // FR-CLI-0035: relative roots resolve against <source>; consumed by generate() (S6b)
    customizations: opts.customizations === undefined
      ? undefined
      : resolveCustomizationRoots(sourceRoot, opts.customizations as string[]),
    // FR-CLI-0036: de-duplicated plugin names; absent = write all
    publish: opts.publish === undefined ? undefined : dedupe(opts.publish as string[]),
  };

  // A reader that closes the pipe early (e.g. `--dry-run | head`) takes no more output. That is
  // not a failure of the run, so the resulting EPIPE must not crash it.
  process.stdout.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code !== 'EPIPE') throw err;
  });

  const exitCode = await generate(options);
  // FR-CLI-0050: stdout writes to a pipe are asynchronous, so process.exit() here would drop the
  // --dry-run payload still queued. Set the code and let the process end once stdout has drained.
  process.exitCode = exitCode;
}

main().catch((err) => {
  process.stderr.write(`Fatal error: ${err.message ?? String(err)}\n`);
  process.exit(1);
});
