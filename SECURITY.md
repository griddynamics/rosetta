# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Rosetta, **please report it privately**. Do not open a public GitHub issue.

**Email:** [rosetta-support@griddynamics.com](mailto:rosetta-support@griddynamics.com)  
**Subject line:** `[SECURITY] <brief description>`

Please include:

- A description of the vulnerability and its potential impact
- Steps to reproduce or a proof of concept
- Affected component(s) (e.g., plugins, instructions, hooks)
- Your suggested severity (Critical / High / Medium / Low)

### Response Commitment

| Milestone | Target |
|---|---|
| Acknowledgment of report | 3 business days |
| Initial triage and severity assessment | 7 business days |
| Patch or mitigation available | Best effort, dependent on severity |
| Public disclosure (coordinated) | After fix is released, or 90 days from report — whichever comes first |

We follow coordinated disclosure. We ask reporters to give us reasonable time to investigate and remediate before any public disclosure. We will credit reporters in the advisory unless they prefer to remain anonymous.

### Safe Harbor

We consider security research conducted in good faith to be authorized and will not pursue legal action against researchers who comply with this policy.

---

## Supported Versions

Security fixes are applied to the **current release and one prior release (N-1)** of each release. Older releases do not receive backports.

| Component | Package | Supported |
|---|---|---|
| Instructions and plugins | Published via GitHub Releases | Current and N-1 |

---

## Security Architecture

> Plugin mode runs no server and makes no network calls at request time.

### Design Principles

Rosetta is designed around a strict separation: it only provides instructions and knowledge to AI coding agents and **never receives, processes, or stores the source code or project data**.

### Data Boundary

- Client source code and project files remain entirely within the IDE and the local agent runtime.

---

## Security considerations

This section outlines the security architecture of Rosetta and the protocols designed to protect proprietary data and system integrity.

### Instruction Integrity

Grid Dynamics ensures the integrity of Rosetta instructions through the following architectural and procedural controls:
- **Rigorous Governance**: All Rosetta instructions undergo formal governance, peer review, and comprehensive testing prior to publication.
- **Versioned Lifecycle**: Instructions follow a structured, version-controlled release lifecycle that includes mandatory change-review gates.
- **Pipeline Isolation**: The instruction delivery pipeline is restricted to authenticated sources and does not accept dynamic or user-supplied inputs at runtime.

For custom implementations, we recommend the following best practices:
- **Standardized Review**: Subject all custom instructions or extensions to the same rigorous review and approval protocols applied to core Rosetta instructions.
- **Source Verification**: Prohibit the introduction of unverified or dynamically generated instruction sources into the production pipeline to mitigate injection risks.
- **Version Pinning**: Explicitly pin instruction versions in production environments to ensure execution consistency and prevent "silent" updates from introducing vulnerabilities.

### Supply Chain Security

**Risk:** Compromise of published releases or their dependencies.

**Mitigations:**
- Releases are published via automated CI/CD pipelines with controlled access.
- The repository uses GitHub Actions with defined workflows for builds and releases.

**Deployer Responsibility:**
- Pin dependency versions in production deployments.
- Verify release integrity using checksums or signatures when available.
- Monitor dependencies for known vulnerabilities using tools such as `pip-audit`, Dependabot, or equivalent.
- Review the project's `requirements.txt` and transitive dependencies before deploying in sensitive environments.

---

## AI-Generated Output and Coding Agents

While agentic coding accelerates development, it introduces the inherent risk of AI agents producing unsafe, vulnerable, or logically incorrect code. Rosetta addresses this through a combination of structural safeguards and required human-in-the-loop validation.

### Rosetta's Built-In Guardrails
Rosetta is designed to constrain erratic agent behavior and enforce safe execution paths:
- **Structured Workflows**: Agents are guided through a strict, deterministic execution model (Prepare → Research → Plan → Act → Validate) to enforce logical consistency and prevent unprompted actions.
- **Approval Gates & Risk Assessment**: Critical actions trigger automated risk assessment prompts and require explicit approval gates, significantly reducing the likelihood of unsafe autonomous operations.
- **Contextual Limitations**: While Rosetta provides robust guardrails and rich context, it is a guidance engine, not a deterministic compiler. AI-generated outputs can still contain security vulnerabilities or logical flaws regardless of the instructions provided.

### Shared Responsibility: Human-in-the-Loop Controls
To maintain a secure software supply chain, custom deployments and end-users must implement the following operational controls:
- **Mandatory Code Review**: Treat all AI-generated output as an untrusted third-party contribution. Thoroughly review, test, and validate all generated code before execution, commit, or deployment.
- **Audit High-Risk Operations**: Continuously audit the tool calls executed by coding agents. Apply maximum scrutiny to operations that write data, modify state, or interact with external integrations.
- **Zero-Trust Assumption**: Never assume the inherent safety, correctness, or security of AI-generated output.

---

## General Security Recommendations

- Follow defense-in-depth principles: do not rely on a single layer of protection.
- Apply least-privilege access controls across all components and integrations.
- Regularly audit configurations, access policies, and network exposure.
- Keep all dependencies, base images, and infrastructure components up to date.
- Perform a security review before any production deployment.
- Use separate environments (development, staging, production) with appropriate access controls for each.

---

## Scope and Limitations

This policy covers the Rosetta open-source project as published at [github.com/griddynamics/rosetta](https://github.com/griddynamics/rosetta), including the published instruction sets and plugins.

This policy does **not** cover:
- Hosted or managed Rosetta deployments operated by Grid Dynamics or third parties (these may have their own security policies).
- Third-party integrations, LLM providers, or IDE platforms used alongside Rosetta.

---

## Disclaimer

Rosetta is provided under the [Apache License 2.0](LICENSE) on an "AS IS" basis, without warranties or conditions of any kind. The threat model and mitigations described in this document represent best-effort guidance. Deployers are responsible for conducting their own security assessments appropriate to their environment, compliance requirements, and risk tolerance. Nothing in this document constitutes legal advice or a guarantee of security.
