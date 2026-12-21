# Formal requirements and traceability

Use the project's own contract. For a Rosetta requirement tree, resolve configured paths, scan the index, glossary, constraints and adjacent units. Keep authoring writes inside that tree. For a new set or restructuring settle intent, scope, non-goals, area abbreviations and file boundaries with the owner before drafting. Reuse earlier decisions.

## Author or revise

One independently testable outcome per unit. Check whether a group itself imposes a rule, such as all-or-nothing processing. Split actor actions and quality constraints. Put the governing rule, reach and exclusions in the statement. Keep rationale, rejected options and threshold provenance separate. For quality targets define metric, units, workload, population, conditions, time window, statistic, threshold and measurement method. If unknown, request a decision or baseline. Keep incomplete ideas as questions outside Draft.

Keep stable IDs forever, including retired ones. Use FR, INT or DATA plus area and four digits, or NFR with PERF, SEC, REL, USE, MAIN, PORT, COMP, FUNC or SAFE. Preserve existing criterion IDs. Match repository schema. For the r3 format use this field guide.
```xml
<req id="[FR|NFR|INT|DATA]-[AREA]-####" type="FR|NFR|INT|DATA" level="System|Subsystem|Component"
     subsystem="[name; required when level is Subsystem or Component; otherwise fill when known]"
     component="[name; required when level is Component; otherwise fill when known]"
     ticketId="[tracker key]" classification="business|technical"
     source="User|Inferred|Sources|Documentation"
     priority="Must|Should|Could|Wont" verification="Test|Analysis|Inspection|Demo"
     status="Draft|Approved|Deprecated|Removed" approved_by="[login or user name of the approver]" changed="[YYYY-MM-DD]"
     depends="[comma-separated IDs]"
     implementation="NotStarted|Implemented|Planned|ToBeModified|ToBeRemoved">
  <title>[the single outcome this unit governs; noun phrase, unique within the area]</title>
  <statement>[the governing rule: what shall hold, over which cases, with its limits and explicit exclusions. NOT an EARS sentence, NOT a restatement of the criteria]</statement>
  <rationale>[why this shape and not another: basis for each threshold, actor and boundary; alternatives rejected and why rejected]</rationale>
  <evidence>[reverse-engineering only: source-code path + the named symbol + artifact at it (function, class, const, type) per location. Source code ONLY - never a plan, discovery, TEMP or other working artifact. Line ranges drift on every edit, names do not]</evidence>
  <acceptance>
    <criteria id="[req-id].AC1" ears="ubiquitous" system="[whatever responds: actor or specific system/subsystem/component/etc]" shall="[outcome]"/>
    <criteria id="[req-id].AC2" ears="event" when="[trigger]" system="[responder]" shall="[outcome]"/>
    <criteria id="[req-id].AC3" ears="state" while="[state]" system="[responder]" shall="[outcome]"/>
    <criteria id="[req-id].AC4" ears="optional" where="[feature is present]" system="[responder]" shall="[outcome]"/>
    <criteria id="[req-id].AC5" ears="unwanted" if="[fault]" system="[responder]" shall="[mitigation]"/>
  </acceptance>
  <implementationNotes>[CONCISE: Implemented: aggregated files affected, NotStarted/Planned/ToBeRemoved: nothing, ToBeModified: what was originally documented but now dropped]</implementationNotes>
  <notes>[anything else; the rejection reason when status is Removed]</notes>
</req>
```

Use the matching EARS pattern per criterion, one trigger and one response. Include the near miss. A limit of 50 inclusive calls for 49, 50 and 51. Check conflicting mandatory clauses, synonyms, duplicate IDs, orphan links, circular dependencies, incompatible thresholds and missing actors, failures, interfaces or data rules. Walk the changed and unchanged behavior together from the user's perspective. Label inferred rules. In recovered specs cite source paths and symbols and check that every claim follows from evidence.

Keep complete pending units Draft. Obtain explicit approval of each unit, in named batches if useful, and final acceptance separately. Preserve attribution and dates. Never inherit approval for changed meaning. Record rejected units and reasons. Keep relative links, INDEX.md and the sole requirements change log CHANGES.md current. Keep revision commentary outside the rules.

## Use for delivery

Verify the controlling revision and status. Only Approved units drive formal implementation. Exclude Deprecated and Removed. Pause affected scope on drift, missing limits, priority changes or conflicts. Ask before reinterpretation or reducing coverage. Respect shall, should and may as required, preferred and permitted.

Maintain a two-way record as work proceeds. Link source → goal → ID and criterion → task → check → observed evidence and gap. Inspect the reverse path for extra work. In product code keep IDs in comments only. When authorized, update implementation and implementationNotes separately from approval. Report unproven criteria, untraceable changes and decisions pending acceptance.
