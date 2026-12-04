#!/usr/bin/env node

// NFR-PERF-0001 — load only the frontend this invocation runs. The MCP frontend pulls in the MCP
// SDK and zod; importing it eagerly roughly doubled every CLI call's startup time and memory.

const args = process.argv.slice(2);

if (args.includes("--mcp")) {
  // Remove --mcp from args, verify no command args remain
  const filtered = args.filter((a) => a !== "--mcp");
  if (filtered.length > 0) {
    process.stderr.write(
      JSON.stringify({
        ok: false,
        error: "--mcp is mutually exclusive with commands",
        result: null,
        include_help: false,
      }) + "\n",
    );
    process.exit(1);
  }
  const { runMcp } = await import("../frontends/mcp.js");
  await runMcp();
} else {
  const { runCli } = await import("../frontends/cli.js");
  await runCli(args);
}
