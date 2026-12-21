# Design by dominant risk

Choose only checks whose failure would change the decision. Treat assumptions and regulatory examples as prompts to verify applicability. Apply stricter obligations where risks intersect.

- Delivery order or consistency across boundaries → [distributed systems](product-distributed-systems.md). Moving live traffic or state → [cutover](product-migration-cutover.md).
- Tenant isolation → [multi-tenancy](product-multi-tenancy.md). Authentication or permissions → [identity](product-identity-access.md). Retention or sensitive records → [regulated data](product-regulated-data.md).
- Charges and ledgers → [payments](product-payments.md). Cart, inventory and orders → [commerce](product-ecommerce.md).
- Pipelines → [data platforms](product-data-platform.md). Training and serving → [classic ML](product-classic-ml.md). Model-driven behavior → [AI features](product-ai-features.md).
- Infrastructure provisioning → [IaC](product-iac.md). Installed clients on older versions → [mobile](product-mobile.md). Browser and server interaction → [web apps](product-web-app.md).
