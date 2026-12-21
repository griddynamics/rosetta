# Contract checks for API automation

Derive the target set from named operations or linked cases. With no source of truth or target, ask for that narrow input. Start from the deployed contract version supplied for the task or the local route registration. Follow base path, method, version, middleware, auth, deserialization, validation, handler and response mapping. Record source locations and conflicts between schema, implementation and consumers. Distinguish declared routes from observed execution.

For each operation reconcile required headers, content type, path and query serialization, optional versus nullable fields, defaults, enum variants, bounds, response schemas and error envelope. Resolve referenced schemas and check discriminators. Do not copy sample credentials. Preserve numeric and time precision.

Reuse the project's client, fixture factories, setup and teardown. Keep a distinct test identity and isolate data per run. Mock external dependencies at a controlled boundary. Verify both the response and an independent resulting observation. Examples where the contract applies:

- An accepted asynchronous change can still fail. Follow its documented completion signal with a bounded wait, then verify the resource.
- On a protected operation cover a denied fixture and absence of state change. Check the agreed error shape separately.
- For idempotent submissions repeat the same synthetic request key and check one effect. Use distinct keys as a control.
- On list endpoints verify order, stable pagination and missing or duplicated records across page boundaries.

For each case preserve the expected outcome independently of the current response. If observed behavior conflicts with the contract, record the discrepancy before amending either side. Check teardown on failure as well as success.
