// Step 0.3 wire contract. Only the fixed task checklist contributes to the fraction.
const VERIFICATION_STATUSES = ['implemented', 'partially', 'not implemented', 'not applicable'];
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
