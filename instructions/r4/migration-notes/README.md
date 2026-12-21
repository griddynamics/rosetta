# r3 to rosetta-air 0.5.0

Maintainer index. The installed skill never reads r3. The tables track decisions by rule family. They do not certify behavioral parity for every sentence, example, vendor adapter or template. The source index below accounts for every r3 skill, workflow file, role and rule in this checkout, including lightweight variants.

- [Engineering](engineering.md) covers implementation, failure analysis, investigation and migration.
- [Product](product.md) covers formal contracts, design, planning, onboarding and records.
- [QA and safety](qa-security.md) covers testing, security review and connected actions.

## Cross-cutting decisions

| r3 | Preserved or adapted | Retired and why |
|---|---|---|
| rosetta, adhoc, coding-light | [Router](../skills/rosetta/SKILL.md) retains classification, explicit selection and scope. [Delivery](../skills/rosetta/references/delivery.md) tracks consequential changes. | Mandatory whole workflows, fixed phase ledgers and blanket preparation impose the same cost on a one-line fix. |
| help-flow | [Catalog](../skills/rosetta/catalog.md) offers goals, examples and named selection. | Listing commands alone hides specialist capability. |
| bootstrap-alwayson, local-files-mode, mcp-files-mode, plugin-files-mode | [Startup reminder](../hooks/hooks.json) and relative links in one local package. | No remote retrieval, generated shells or second bootstrap. Air has no MCP delivery mode. |
| speckit-integration-policy | [Requirements](../skills/rosetta/playbooks/requirements.md) retains on-request detection, precedence and a single set of artifacts. | Removed prescribed announcement and obsolete file aliases. |
| hitl, questioning, deviation | [Human decisions](../skills/rosetta/policies/decisions.md) preserves targeted clarification, scope, explicit authority, approval history, hold and recovery. Guardrails apply before side effects. | Fixed question counts, prescribed affirmative wording and approval after each routine phase conflicted with reversible autonomy. Required project gates remain. |
| orchestration, all ten roles and variants | [Roles](../skills/rosetta/expertise/orchestration.md) and [budget](../skills/rosetta/references/budget.md) retain ownership, tier selection, independence and reconciliation. | Fixed model slugs, file-count dispatch and mandatory teams ignore host capability, consent and cost. |
| subagent-directives | [Worker brief](../skills/rosetta/expertise/worker.md) carries scope, constraints, evidence and escalation across context boundaries. | Workers cannot rely on shared bootstrap, automatic controller state or parent history. |
| coding-agents-farm | [Farm](../skills/rosetta/expertise/farm.md) keeps separate checkouts, explicit cost approval, monitoring, partial-result recovery and integrated checks. | Removed permission bypasses and vendor-specific flags. They undermine host controls and drift across releases. |
| checklist, self-organization | [Recovery](../skills/rosetta/expertise/recovery.md) keeps acceptance distinct from progress, preserves unfinished work and invalidates stale proof. | Fixed context percentages, automatic splitting and mandatory new state files are unreliable across hosts. |
| self-learning, post-mortem | [Diagnosis](../skills/rosetta/playbooks/diagnose.md) and [learning](../skills/rosetta/expertise/learning.md) separate first divergence, competing causes and controlled replay. | No emotional inference from capitalization, automatic memory writes or persistent issue prompts. Protect private context and honor refusal. |
| reasoning, natural-writing | [Decision analysis](../skills/rosetta/expertise/reasoning.md) and [writing](../skills/rosetta/expertise/writing.md) preserve counterexamples, evidence and author intent. | No mandatory reasoning transcript or global punctuation rules. Match the actual audience. |
| harness | [Controls](../skills/rosetta/expertise/controls.md) and [verifier](../skills/rosetta/references/verifier.md) retain local isolation, action, observation, reset, proof and automation. | Host log dumps, automatic configuration and unrequested tooling create privacy or maintenance risks. |
| coding-agents-prompt-authoring, coding-agents-prompting-flow | [Authoring](../skills/rosetta/expertise/authoring.md) keeps trigger, extraction, hardening, porting and replay. | The r3 generator grammar, full template set and mandatory file outputs do not apply to a local skill. |
| coding-agents-hooks-authoring | [Event delivery](../skills/rosetta/expertise/hooks.md) keeps registration, event mapping, build and fresh-session checks. | Host version tables are snapshots. Check the actual target before relying on them. |
| solr-schema, solr-query, solr-semantic-search, solr-extending | [Solr](../skills/rosetta/references/solr.md) routes to four topic indexes and 34 r3 references. | Replaced skill aliases with relative links. Version-specific examples require local validation. |

## Source index

The destination is the first relevant Air asset. Consult the decision tables above for additional destinations and exclusions. Several source phases intentionally share a destination. Agent variants share the same role guidance.

### skills

| r3 source | Air destination |
|---|---|
| [backlog](../../r3/core/skills/backlog/SKILL.md) | [expertise/product-backlog](../skills/rosetta/expertise/product-backlog.md) |
| [checklist](../../r3/core/skills/checklist/SKILL.md) | [expertise/recovery](../skills/rosetta/expertise/recovery.md) |
| [codemap](../../r3/core/skills/codemap/SKILL.md) | [expertise/eng-codemap](../skills/rosetta/expertise/eng-codemap.md) |
| [coding](../../r3/core/skills/coding/SKILL.md) | [playbooks/feature](../skills/rosetta/playbooks/feature.md) |
| [coding-agents-farm](../../r3/core/skills/coding-agents-farm/SKILL.md) | [expertise/farm](../skills/rosetta/expertise/farm.md) |
| [coding-agents-hooks-authoring](../../r3/core/skills/coding-agents-hooks-authoring/SKILL.md) | [expertise/hooks](../skills/rosetta/expertise/hooks.md) |
| [coding-agents-prompt-authoring](../../r3/core/skills/coding-agents-prompt-authoring/SKILL.md) | [expertise/authoring](../skills/rosetta/expertise/authoring.md) |
| [dangerous-actions](../../r3/core/skills/dangerous-actions/SKILL.md) | [references/guardrails](../skills/rosetta/references/guardrails.md) |
| [data-collection](../../r3/core/skills/data-collection/SKILL.md) | [expertise/qa-sources](../skills/rosetta/expertise/qa-sources.md) |
| [debugging](../../r3/core/skills/debugging/SKILL.md) | [playbooks/debug](../skills/rosetta/playbooks/debug.md) |
| [design](../../r3/core/skills/design/SKILL.md) | [playbooks/design](../skills/rosetta/playbooks/design.md) |
| [deviation](../../r3/core/skills/deviation/SKILL.md) | [policies/decisions](../skills/rosetta/policies/decisions.md) |
| [discovery](../../r3/core/skills/discovery/SKILL.md) | [expertise/eng-discovery](../skills/rosetta/expertise/eng-discovery.md) |
| [harness](../../r3/core/skills/harness/SKILL.md) | [playbooks/harness](../skills/rosetta/playbooks/harness.md) |
| [hitl](../../r3/core/skills/hitl/SKILL.md) | [policies/decisions](../skills/rosetta/policies/decisions.md) |
| [large-workspace-handling](../../r3/core/skills/large-workspace-handling/SKILL.md) | [expertise/eng-codemap](../skills/rosetta/expertise/eng-codemap.md) |
| [load-project-context](../../r3/core/skills/load-project-context/SKILL.md) | [expertise/product-discovery](../skills/rosetta/expertise/product-discovery.md) |
| [natural-writing](../../r3/core/skills/natural-writing/SKILL.md) | [expertise/writing](../skills/rosetta/expertise/writing.md) |
| [orchestration](../../r3/core/skills/orchestration/SKILL.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [planning](../../r3/core/skills/planning/SKILL.md) | [playbooks/plan](../skills/rosetta/playbooks/plan.md) |
| [post-mortem](../../r3/core/skills/post-mortem/SKILL.md) | [playbooks/diagnose](../skills/rosetta/playbooks/diagnose.md) |
| [qa-knowledge](../../r3/core/skills/qa-knowledge/SKILL.md) | [references/qa](../skills/rosetta/references/qa.md) |
| [qa-structure](../../r3/core/skills/qa-structure/SKILL.md) | [expertise/qa-sources](../skills/rosetta/expertise/qa-sources.md) |
| [questioning](../../r3/core/skills/questioning/SKILL.md) | [policies/decisions](../skills/rosetta/policies/decisions.md) |
| [reasoning](../../r3/core/skills/reasoning/SKILL.md) | [expertise/reasoning](../skills/rosetta/expertise/reasoning.md) |
| [requirements-authoring](../../r3/core/skills/requirements-authoring/SKILL.md) | [expertise/product-contracts](../skills/rosetta/expertise/product-contracts.md) |
| [requirements-use](../../r3/core/skills/requirements-use/SKILL.md) | [expertise/product-contracts](../skills/rosetta/expertise/product-contracts.md) |
| [research](../../r3/core/skills/research/SKILL.md) | [playbooks/research](../skills/rosetta/playbooks/research.md) |
| [reverse-engineering](../../r3/core/skills/reverse-engineering/SKILL.md) | [expertise/eng-recovery](../skills/rosetta/expertise/eng-recovery.md) |
| [risk-assessment](../../r3/core/skills/risk-assessment/SKILL.md) | [references/guardrails](../skills/rosetta/references/guardrails.md) |
| [rosetta](../../r3/core/skills/rosetta/SKILL.md) | [SKILL](../skills/rosetta/SKILL.md) |
| [security](../../r3/core/skills/security/SKILL.md) | [references/security](../skills/rosetta/references/security.md) |
| [self-learning](../../r3/core/skills/self-learning/SKILL.md) | [expertise/learning](../skills/rosetta/expertise/learning.md) |
| [self-organization](../../r3/core/skills/self-organization/SKILL.md) | [expertise/recovery](../skills/rosetta/expertise/recovery.md) |
| [sensitive-data](../../r3/core/skills/sensitive-data/SKILL.md) | [references/guardrails](../skills/rosetta/references/guardrails.md) |
| [solr-extending](../../r3/core/skills/solr-extending/SKILL.md) | [references/solr](../skills/rosetta/references/solr.md) |
| [solr-query](../../r3/core/skills/solr-query/SKILL.md) | [references/solr](../skills/rosetta/references/solr.md) |
| [solr-schema](../../r3/core/skills/solr-schema/SKILL.md) | [references/solr](../skills/rosetta/references/solr.md) |
| [solr-semantic-search](../../r3/core/skills/solr-semantic-search/SKILL.md) | [references/solr](../skills/rosetta/references/solr.md) |
| [specflow-use](../../r3/core/skills/specflow-use/SKILL.md) | [expertise/product-specflow](../skills/rosetta/expertise/product-specflow.md) |
| [subagent-directives](../../r3/core/skills/subagent-directives/SKILL.md) | [expertise/worker](../skills/rosetta/expertise/worker.md) |
| [tech-specs](../../r3/core/skills/tech-specs/SKILL.md) | [expertise/product-spec](../skills/rosetta/expertise/product-spec.md) |
| [testing](../../r3/core/skills/testing/SKILL.md) | [expertise/eng-scenarios](../skills/rosetta/expertise/eng-scenarios.md) |

### workflows

| r3 source | Air destination |
|---|---|
| [adhoc-flow](../../r3/core/workflows/adhoc-flow.md) | [SKILL](../skills/rosetta/SKILL.md) |
| [api-aqa-flow-api-spec-analysis](../../r3/core/workflows/api-aqa-flow-api-spec-analysis.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [api-aqa-flow-data-collection](../../r3/core/workflows/api-aqa-flow-data-collection.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [api-aqa-flow-execution-and-report-analysis](../../r3/core/workflows/api-aqa-flow-execution-and-report-analysis.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [api-aqa-flow-gap-and-requirements-clarification](../../r3/core/workflows/api-aqa-flow-gap-and-requirements-clarification.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [api-aqa-flow-project-config-loading](../../r3/core/workflows/api-aqa-flow-project-config-loading.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [api-aqa-flow-test-case-specification](../../r3/core/workflows/api-aqa-flow-test-case-specification.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [api-aqa-flow-test-correction](../../r3/core/workflows/api-aqa-flow-test-correction.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [api-aqa-flow-test-implementation](../../r3/core/workflows/api-aqa-flow-test-implementation.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [api-aqa-flow](../../r3/core/workflows/api-aqa-flow.md) | [playbooks/api-automation](../skills/rosetta/playbooks/api-automation.md) |
| [aqa-flow](../../r3/core/workflows/aqa-flow.md) | [references/qa](../skills/rosetta/references/qa.md) |
| [arrange-workspace-flow-business-context](../../r3/core/workflows/arrange-workspace-flow-business-context.md) | [playbooks/configure](../skills/rosetta/playbooks/configure.md) |
| [arrange-workspace-flow-choose-workspace-layout](../../r3/core/workflows/arrange-workspace-flow-choose-workspace-layout.md) | [playbooks/configure](../skills/rosetta/playbooks/configure.md) |
| [arrange-workspace-flow-configure-ecosystem](../../r3/core/workflows/arrange-workspace-flow-configure-ecosystem.md) | [playbooks/configure](../skills/rosetta/playbooks/configure.md) |
| [arrange-workspace-flow-modernization](../../r3/core/workflows/arrange-workspace-flow-modernization.md) | [playbooks/configure](../skills/rosetta/playbooks/configure.md) |
| [arrange-workspace-flow-reference-source-code](../../r3/core/workflows/arrange-workspace-flow-reference-source-code.md) | [playbooks/configure](../skills/rosetta/playbooks/configure.md) |
| [arrange-workspace-flow-technical-context](../../r3/core/workflows/arrange-workspace-flow-technical-context.md) | [playbooks/configure](../skills/rosetta/playbooks/configure.md) |
| [arrange-workspace-flow](../../r3/core/workflows/arrange-workspace-flow.md) | [playbooks/configure](../skills/rosetta/playbooks/configure.md) |
| [code-analysis-flow](../../r3/core/workflows/code-analysis-flow.md) | [playbooks/analyze](../skills/rosetta/playbooks/analyze.md) |
| [coding-agents-prompting-flow](../../r3/core/workflows/coding-agents-prompting-flow.md) | [playbooks/create](../skills/rosetta/playbooks/create.md) |
| [coding-flow](../../r3/core/workflows/coding-flow.md) | [playbooks/feature](../skills/rosetta/playbooks/feature.md) |
| [coding-flow~profile-lightweight-only~overwrite~](../../r3/core/workflows/coding-flow~profile-lightweight-only~overwrite~.md) | [SKILL](../skills/rosetta/SKILL.md) |
| [coding-light-flow](../../r3/core/workflows/coding-light-flow.md) | [SKILL](../skills/rosetta/SKILL.md) |
| [external-lib-flow](../../r3/core/workflows/external-lib-flow.md) | [playbooks/dependency](../skills/rosetta/playbooks/dependency.md) |
| [help-flow](../../r3/core/workflows/help-flow.md) | [catalog](../skills/rosetta/catalog.md) |
| [init-workspace-flow-codegraph](../../r3/core/workflows/init-workspace-flow-codegraph.md) | [playbooks/onboard](../skills/rosetta/playbooks/onboard.md) |
| [init-workspace-flow-context](../../r3/core/workflows/init-workspace-flow-context.md) | [playbooks/onboard](../skills/rosetta/playbooks/onboard.md) |
| [init-workspace-flow-discovery](../../r3/core/workflows/init-workspace-flow-discovery.md) | [playbooks/onboard](../skills/rosetta/playbooks/onboard.md) |
| [init-workspace-flow-documentation](../../r3/core/workflows/init-workspace-flow-documentation.md) | [playbooks/onboard](../skills/rosetta/playbooks/onboard.md) |
| [init-workspace-flow-questions](../../r3/core/workflows/init-workspace-flow-questions.md) | [playbooks/onboard](../skills/rosetta/playbooks/onboard.md) |
| [init-workspace-flow-shells](../../r3/core/workflows/init-workspace-flow-shells.md) | [playbooks/onboard](../skills/rosetta/playbooks/onboard.md) |
| [init-workspace-flow-verification](../../r3/core/workflows/init-workspace-flow-verification.md) | [playbooks/onboard](../skills/rosetta/playbooks/onboard.md) |
| [init-workspace-flow](../../r3/core/workflows/init-workspace-flow.md) | [playbooks/onboard](../skills/rosetta/playbooks/onboard.md) |
| [modernization-flow-analysis](../../r3/core/workflows/modernization-flow-analysis.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [modernization-flow-crossproject](../../r3/core/workflows/modernization-flow-crossproject.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [modernization-flow-grouping](../../r3/core/workflows/modernization-flow-grouping.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [modernization-flow-implement](../../r3/core/workflows/modernization-flow-implement.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [modernization-flow-mapping](../../r3/core/workflows/modernization-flow-mapping.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [modernization-flow-reuse](../../r3/core/workflows/modernization-flow-reuse.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [modernization-flow-review](../../r3/core/workflows/modernization-flow-review.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [modernization-flow-testing](../../r3/core/workflows/modernization-flow-testing.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [modernization-flow](../../r3/core/workflows/modernization-flow.md) | [playbooks/modernize](../skills/rosetta/playbooks/modernize.md) |
| [requirements-authoring-flow](../../r3/core/workflows/requirements-authoring-flow.md) | [playbooks/requirements](../skills/rosetta/playbooks/requirements.md) |
| [research-flow](../../r3/core/workflows/research-flow.md) | [playbooks/research](../skills/rosetta/playbooks/research.md) |
| [security-flow-authorize](../../r3/core/workflows/security-flow-authorize.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [security-flow-deterministic-gates](../../r3/core/workflows/security-flow-deterministic-gates.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [security-flow-independent-review](../../r3/core/workflows/security-flow-independent-review.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [security-flow-inspect-and-test](../../r3/core/workflows/security-flow-inspect-and-test.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [security-flow-model-and-select](../../r3/core/workflows/security-flow-model-and-select.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [security-flow-normalize-and-triage](../../r3/core/workflows/security-flow-normalize-and-triage.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [security-flow-readiness](../../r3/core/workflows/security-flow-readiness.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [security-flow-report-and-package](../../r3/core/workflows/security-flow-report-and-package.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [security-flow](../../r3/core/workflows/security-flow.md) | [playbooks/security](../skills/rosetta/playbooks/security.md) |
| [testgen-flow-data-collection](../../r3/core/workflows/testgen-flow-data-collection.md) | [playbooks/test-design](../skills/rosetta/playbooks/test-design.md) |
| [testgen-flow-gap-and-contradiction-analysis](../../r3/core/workflows/testgen-flow-gap-and-contradiction-analysis.md) | [playbooks/test-design](../skills/rosetta/playbooks/test-design.md) |
| [testgen-flow-project-config-loading](../../r3/core/workflows/testgen-flow-project-config-loading.md) | [playbooks/test-design](../skills/rosetta/playbooks/test-design.md) |
| [testgen-flow-question-generation](../../r3/core/workflows/testgen-flow-question-generation.md) | [playbooks/test-design](../skills/rosetta/playbooks/test-design.md) |
| [testgen-flow-requirements-document-generation](../../r3/core/workflows/testgen-flow-requirements-document-generation.md) | [playbooks/test-design](../skills/rosetta/playbooks/test-design.md) |
| [testgen-flow-test-case-export](../../r3/core/workflows/testgen-flow-test-case-export.md) | [playbooks/test-design](../skills/rosetta/playbooks/test-design.md) |
| [testgen-flow-test-case-generation](../../r3/core/workflows/testgen-flow-test-case-generation.md) | [playbooks/test-design](../skills/rosetta/playbooks/test-design.md) |
| [testgen-flow](../../r3/core/workflows/testgen-flow.md) | [playbooks/test-design](../skills/rosetta/playbooks/test-design.md) |
| [ui-aqa-flow-code-analysis](../../r3/core/workflows/ui-aqa-flow-code-analysis.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |
| [ui-aqa-flow-data-collection](../../r3/core/workflows/ui-aqa-flow-data-collection.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |
| [ui-aqa-flow-requirements-clarification](../../r3/core/workflows/ui-aqa-flow-requirements-clarification.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |
| [ui-aqa-flow-selector-identification](../../r3/core/workflows/ui-aqa-flow-selector-identification.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |
| [ui-aqa-flow-selector-implementation](../../r3/core/workflows/ui-aqa-flow-selector-implementation.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |
| [ui-aqa-flow-test-correction](../../r3/core/workflows/ui-aqa-flow-test-correction.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |
| [ui-aqa-flow-test-implementation](../../r3/core/workflows/ui-aqa-flow-test-implementation.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |
| [ui-aqa-flow-test-report-analysis](../../r3/core/workflows/ui-aqa-flow-test-report-analysis.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |
| [ui-aqa-flow](../../r3/core/workflows/ui-aqa-flow.md) | [playbooks/ui-automation](../skills/rosetta/playbooks/ui-automation.md) |

### rules

| r3 source | Air destination |
|---|---|
| [bootstrap-alwayson](../../r3/core/rules/bootstrap-alwayson.md) | [SKILL](../skills/rosetta/SKILL.md) |
| [local-files-mode](../../r3/core/rules/local-files-mode.md) | [SKILL](../skills/rosetta/SKILL.md) |
| [mcp-files-mode](../../r3/core/rules/mcp-files-mode.md) | [SKILL](../skills/rosetta/SKILL.md) |
| [plugin-files-mode](../../r3/core/rules/plugin-files-mode.md) | [SKILL](../skills/rosetta/SKILL.md) |
| [speckit-integration-policy](../../r3/core/rules/speckit-integration-policy.md) | [playbooks/requirements](../skills/rosetta/playbooks/requirements.md) |

### agents

| r3 source | Air destination |
|---|---|
| [architect](../../r3/core/agents/architect.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [architect~profile-lightweight-only~overwrite~](../../r3/core/agents/architect~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [discoverer](../../r3/core/agents/discoverer.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [discoverer~profile-lightweight-only~overwrite~](../../r3/core/agents/discoverer~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [engineer](../../r3/core/agents/engineer.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [engineer~profile-lightweight-only~overwrite~](../../r3/core/agents/engineer~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [executor](../../r3/core/agents/executor.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [executor~profile-lightweight-only~overwrite~](../../r3/core/agents/executor~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [planner](../../r3/core/agents/planner.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [planner~profile-lightweight-only~overwrite~](../../r3/core/agents/planner~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [prompt-engineer](../../r3/core/agents/prompt-engineer.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [prompt-engineer~profile-lightweight-only~overwrite~](../../r3/core/agents/prompt-engineer~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [requirements-engineer](../../r3/core/agents/requirements-engineer.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [requirements-engineer~profile-lightweight-only~overwrite~](../../r3/core/agents/requirements-engineer~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [researcher](../../r3/core/agents/researcher.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [researcher~profile-lightweight-only~overwrite~](../../r3/core/agents/researcher~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [reviewer](../../r3/core/agents/reviewer.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [reviewer~profile-lightweight-only~overwrite~](../../r3/core/agents/reviewer~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [validator](../../r3/core/agents/validator.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
| [validator~profile-lightweight-only~overwrite~](../../r3/core/agents/validator~profile-lightweight-only~overwrite~.md) | [expertise/orchestration](../skills/rosetta/expertise/orchestration.md) |
