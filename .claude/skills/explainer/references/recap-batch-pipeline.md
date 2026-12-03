# Batch pipeline: one template → many personalized videos

The whole point of a Recap is scale: write the template once, render a unique MP4 for every row in a data table. This file covers turning a CSV/JSON of records into a folder of personalized videos, validating data, controlling concurrency, and fanning out to thousands.

## The shape of the pipeline

```
data table (CSV/DB)  →  rows  →  validate each (schema)  →  inputProps
                                                              →  renderMedia → out/recap-<id>.mp4
```

Every video is a pure function of one validated row. If a row fails validation, skip it and log — never render a half-filled Recap.

## CSV → rows

Keep one column per schema field. Nested fields (top-X arrays) are easiest as a JSON string in a single cell, parsed on load.

```ts
// load-rows.ts
import { parse } from "csv-parse/sync";
import { readFileSync } from "node:fs";
import { recapSchema, type RecapRow } from "./src/schema";

const ID = /^[a-z0-9-]+$/;  // the id becomes a file name: no path traversal
const json = (s: string) => { try { return JSON.parse(s); } catch { return undefined; } };

const raw: any[] = parse(readFileSync("users.csv"), { columns: true });
export const rows: (RecapRow & { id: string })[] = [];
raw.forEach((r, i) => {
  if (!ID.test(r.id ?? "")) { console.warn(`skip row ${i + 1}: invalid id`); return; }
  const res = recapSchema.safeParse({
    name: r.name,
    year: Number(r.year),
    prsMerged: Number(r.prs_merged),
    topRepos: json(r.top_repos), // '[{"rank":1,"label":"...","value":312}]'
    topLanguage: r.top_language,
    percentile: Number(r.percentile),
    accent: r.accent,
  });
  if (!res.success) {        // log the id and field names only, never the values
    console.warn("skip", r.id, "invalid:", res.error.issues.map((e) => e.path.join(".")).join(", "));
    return;
  }
  rows.push({ ...res.data, id: r.id });  // keep the PARSED row, not the raw one
});
```

## The render loop

Bundle once, then render each row. Reuse the same `serveUrl` across all renders — bundling is the slow part, so never re-bundle per row.

```ts
// render-all.ts  — npx tsx render-all.ts (ES module: top-level await; "type": "module" or a .mts file)
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { rows } from "./load-rows";   // validated rows only

const serveUrl = await bundle({ entryPoint: "./src/index.ts" });

for (const { id, ...props } of rows) {
  const composition = await selectComposition({ serveUrl, id: "Recap", inputProps: props });
  await renderMedia({
    composition, serveUrl, codec: "h264",
    inputProps: props,
    outputLocation: `out/recap-${id}.mp4`,
    crf: 18,                 // visually lossless for social
  });
  console.log("done", id);
}
```

## Concurrency

A single `renderMedia` already uses multiple threads for frames. To render multiple *videos* in parallel, cap concurrency to roughly the core count so machines don't thrash:

```ts
import pLimit from "p-limit";
const limit = pLimit(4); // tune to CPU cores
await Promise.all(rows.map((r) => limit(() => renderOne(serveUrl, r))));
```

For a no-code-loop alternative, the CLI renders one row at a time and is easy to script from bash:

```bash
npx remotion render src/index.ts Recap out/recap-42.mp4 \
  --props='{"name":"Ana","year":2026,"prsMerged":312,"percentile":97,"accent":"#0A84FF","topLanguage":"TypeScript","topRepos":[{"rank":1,"label":"checkout-service","value":96}]}'
```

```bash
# loop a JSONL file of rows, one render per line
while IFS= read -r row; do
  id=$(echo "$row" | jq -r .id)
  [[ $id =~ ^[a-z0-9-]+$ ]] || { echo "skip: invalid id" >&2; continue; }
  npx remotion render src/index.ts Recap "out/recap-$id.mp4" --props="$row"
done < users.jsonl
```

## Scaling to thousands

- **Remotion Lambda** (a cloud and paid service: consent first, and only data the person agreed to send) — `renderMediaOnLambda` fans frames across serverless functions; loop your rows and fire many renders concurrently for near-linear throughput. Best when you need 10k+ videos on a deadline (a launch day).
- **Dedupe** — hash each prop set; identical inputs (e.g. users with the same stats) render once and reuse.
- **Idempotent naming** — name outputs by a stable record id (`recap-<id>.mp4`) so reruns overwrite rather than duplicate, and failed rows can be re-driven by id.
- **Validate upstream** — run `recapSchema.safeParse` over the whole table before rendering anything; fix data once, not mid-batch.
- **Thumbnails** — also render a still (`renderStill`) of the share-card frame per user for previews and link unfurls.

## File naming & delivery

| Concern | Pattern |
|---|---|
| Output name | `recap-<recordId>.mp4` (stable, idempotent) |
| Share still | `recap-<recordId>.jpg` from the outro frame |
| Hosting | upload to object storage; map `recordId → signed URL` |
| Personalized link | `app.example.com/recap/<recordId>` resolves to that user's video |

## Pipeline checklist

- Bundle once, render many — never re-bundle per row.
- Validate every row against the schema; skip + log invalid rows.
- Cap parallel video renders to ~core count; let each render use its own threads.
- Stable per-record filenames so reruns are idempotent.
- Render a share-still per user alongside the MP4.
- For very large batches, move to Lambda and dedupe identical prop sets.

