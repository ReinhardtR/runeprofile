import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["../../packages/database/src/testing/global-setup.ts"],
    coverage: {
      enabled: true,
      include: ["src/**/*.ts"],
      exclude: ["src/**/testing/**", "src/main.ts"],
      reporter: ["text"],
      thresholds: {
        // Nothing else checks a query against the real tables.
        "src/**/*-sql.ts": { 100: true },
      },
    },
  },
});
