# Reusable private library guidance

Locate the exact package root and version. Check redistribution constraints. Prefer approved public API documentation or a local, versioned signature index. Exclude implementation bodies, credentials, private data, generated noise, demos and unrelated projects. Keep private material out of external queries, uploads and commits.

For each relevant public entry record namespace, import path, signature, required setup, lifecycle, errors, extension points and version constraints. Distinguish supported APIs from internal symbols accidentally exported. Match overloads and generic constraints to real consumers. Inspect cancellation, cleanup, thread safety and retry ownership where relevant.

If asked to save an onboarding guide, give the package title, revision and search instructions. Keep a short route from initialization through one valid operation to cleanup. Link examples to searchable symbols. Verify a fresh reader can locate the declaration, choose the correct overload and identify a likely misuse. A compressed index can lose semantics. Mark what still requires verified source or a runnable consumer. Refresh only with authority when the package version changes.
