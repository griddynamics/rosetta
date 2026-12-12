import { defineConfig } from "vitest/config";

// Perf gates (NFR-TRNS-0002). Run through `npm run test:perf`, which builds first because the
// measured children import dist/. Files end in `.perf.ts` so the default `npm test` never picks them up.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/perf/**/*.perf.ts"],
    globals: false,
    passWithNoTests: false,
    testTimeout: 600_000,
    hookTimeout: 600_000,
    fileParallelism: false,
    reporters: ["verbose"],
  },
});
