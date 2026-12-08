/** `/usage` screen parser (D12): Claude Code prints rounded values like "287.0k" — parsed
 *  back to an approximate integer token count (noted as rounded in report §8, per D12's
 *  "new known issue"). Returns the same shape as a `result`-event usage snapshot
 *  ({total_cost_usd, modelUsage, num_turns, session_id}) so lib/report.mjs's writers can
 *  stay agnostic of the source. */
export function parseUsageScreen(screen) {
  // R2: a real captured `/usage` screen uses `\r` as the line separator (raw PTY capture,
  // S0-SPIKE.md's usage-screen.txt sample), not `\n`; normalize both to the same split.
  const text = (screen || '').replace(/\r/g, '\n');
  // R2: the total must come from the "Total cost: $x" line specifically, not the first "$"
  // anywhere in the screen (a per-model "($x)" cost can appear before it in the real format).
  const totalMatch = /^[ \t]*Total cost[ \t]*:?[ \t]*\$[ \t]*([\d.]+)/im.exec(text);
  const total_cost_usd = totalMatch ? parseFloat(totalMatch[1]) : null;
  const modelUsage = {};
  // Claude Code's `/usage` lists one row per model. Two observed shapes (R2):
  // - real screen (S0-SPIKE.md sample): "<model>:  <in> input, <out> output, <cache read>
  //   cache read, <cache write> cache write ($<per-model cost>)", e.g.
  //   "claude-sonnet-5-5:  1.6k input, 755 output, 287.0k cache read, 41.0k cache write ($0.1622)".
  // - abbreviated (older captures): "<model>  <in> in, <out> out[, ... cache read][, ...
  //   cache write]" with no colon and no per-model cost.
  const keys = { in: 'inputTokens', input: 'inputTokens', out: 'outputTokens', output: 'outputTokens',
    'cache read': 'cacheReadInputTokens', 'cache write': 'cacheCreationInputTokens' };
  for (const line of text.split('\n')) {
    const row = /^\s*([\w.-]+):?\s+([\d(].*)$/.exec(line);
    if (!row) continue;
    const fields = { inputTokens: null, outputTokens: null, cacheReadInputTokens: null, cacheCreationInputTokens: null, costUSD: null };
    const metrics = /(?:^|,\s*)(\d+(?:\.\d+)?)([km]?)\s*(input|output|in|out|cache read|cache write)\b/gi;
    for (const [, number, suffix, label] of row[2].matchAll(metrics)) {
      const multiplier = { k: 1e3, m: 1e6, '': 1 }[suffix.toLowerCase()];
      fields[keys[label.toLowerCase()]] = Math.round(Number(number) * multiplier);
    }
    const cost = /\(\$\s*(\d+(?:\.\d+)?)\)/.exec(row[2]);
    if (cost) fields.costUSD = Number(cost[1]);
    if (Object.values(fields).some(Number.isFinite)) modelUsage[row[1]] = fields;
  }
  return { total_cost_usd, modelUsage, num_turns: null, session_id: null, raw: text };
}
