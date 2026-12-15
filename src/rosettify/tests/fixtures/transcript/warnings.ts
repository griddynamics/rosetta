/** Test view of warnings: a grouped `not_recorded` warning (`a, b are not recorded: <reason>`, FR-TRNS-0120) as one warning per metric. */
const GROUP = /^(.+?) are not recorded: ([\s\S]*)$/;

export function expandNotRecorded<W extends { code: string; message: string }>(list: readonly W[]): W[] {
  const out: W[] = [];
  for (const w of list) {
    const m = w.code === "not_recorded" ? GROUP.exec(w.message) : null;
    if (!m) { out.push(w); continue; }
    for (const name of (m[1] as string).split(", ")) out.push({ ...w, message: `${name} is not recorded: ${m[2] as string}` });
  }
  return out;
}
