// Step 0.3 wire contract. Only the fixed task checklist contributes to the fraction.
export const VERIFICATION_STATUSES = ['implemented', 'partially', 'not implemented', 'not applicable'];
const GROUPS = ['checklist', 'decisions', 'promises'];

export function verificationSchema() {
  const row = {
    type: 'object', additionalProperties: false,
    required: ['id', 'item', 'status', 'evidence', 'explanation'],
    properties: {
      id: { type: 'string', minLength: 1 }, item: { type: 'string', minLength: 1 },
      status: { type: 'string', enum: VERIFICATION_STATUSES },
      evidence: { type: 'string', minLength: 1 }, explanation: { type: 'string' },
    },
  };
  return {
    type: 'object', additionalProperties: false, required: GROUPS,
    properties: Object.fromEntries(GROUPS.map((g) => [g, { type: 'array', items: row }])),
  };
}

// Validate locally as well as asking the CLI for schema-constrained output. Missing or
// duplicate checklist items must never silently shrink the denominator.
export function summarizeStructuredVerification(data, expected) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { value: '', errors: ['Expected a verification object'] };
  for (const key of Object.keys(data)) if (!GROUPS.includes(key)) errors.push(`Unexpected group: ${key}`);
  for (const group of GROUPS) {
    if (!Array.isArray(data[group])) { errors.push(`Missing array: ${group}`); continue; }
    const seen = new Set();
    for (const row of data[group]) {
      const at = `${group}.${row?.id ?? '?'}`;
      if (!row || typeof row !== 'object' || Array.isArray(row)) { errors.push(`${at}: expected an object`); continue; }
      for (const key of ['id', 'item', 'status', 'evidence']) {
        if (typeof row[key] !== 'string' || !row[key].trim()) errors.push(`${at}: missing ${key}`);
      }
      if (typeof row.explanation !== 'string') errors.push(`${at}: missing explanation`);
      for (const key of Object.keys(row)) if (!['id', 'item', 'status', 'evidence', 'explanation'].includes(key)) errors.push(`${at}: unexpected ${key}`);
      if (!VERIFICATION_STATUSES.includes(row.status)) errors.push(`${at}: invalid status ${JSON.stringify(row.status)}`);
      if (seen.has(row.id)) errors.push(`${at}: duplicate ID`);
      seen.add(row.id);
      if (group === 'checklist') {
        const item = expected.find((x) => x.id === row.id);
        if (!item) errors.push(`${at}: unexpected checklist ID`);
        else if (row.item !== item.item) errors.push(`${at}: checklist text changed`);
      }
    }
    if (group === 'checklist') for (const item of expected) if (!seen.has(item.id)) errors.push(`checklist.${item.id}: missing item`);
  }
  if (errors.length) return { value: '', errors };
  const checked = data.checklist.filter((r) => r.status !== 'not applicable');
  return { value: checked.length ? `${checked.filter((r) => r.status === 'implemented').length}/${checked.length}` : '', errors };
}

// Explicit migration of an archived Markdown reply's Checklist section. Other tables
// cannot change the denominator. Unknown statuses stay errors, never guessed as passes.
export function legacyChecklistVerification(reply, expected) {
  const section = /^### Checklist\s*\n([\s\S]*?)(?=^### |$(?![\s\S]))/m.exec(reply)?.[1];
  const data = { checklist: [], decisions: [], promises: [] };
  if (!section) return { data, value: '', errors: ['No Checklist section'] };
  let columns;
  for (const line of section.split('\n')) {
    if (!line.trim().startsWith('|') || /^[\s|:-]+$/.test(line)) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((s) => s.trim().replace(/\\\|/g, '|'));
    if (cells.includes('status') && cells.includes('item')) { columns = cells; continue; }
    if (!columns) continue;
    const get = (name) => cells[columns.indexOf(name)] ?? '';
    const status = /^(implemented|partially|not implemented|not applicable)(?:\s*\((.*)\))?$/.exec(get('status'));
    const id = columns.includes('#') ? `C${get('#')}` : expected.find((r) => r.item === get('item'))?.id ?? '?';
    data.checklist.push({ id, item: get('item'), status: status?.[1] ?? get('status'), evidence: get('evidence'), explanation: status?.[2] ?? '' });
  }
  return { data, ...summarizeStructuredVerification(data, expected) };
}
