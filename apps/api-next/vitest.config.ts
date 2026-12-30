import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["../../packages/database/src/testing/globalSetup.ts"],
    coverage: {
      enabled: true,
      include: ["src/**/*.ts"],
      exclude: ["src/**/testing/**", "src/main.ts"],
      reporter: ["text"],
      thresholds: {
        // Nothing else checks a query against the real tables.
        "src/**/*Sql.ts": { 100: true },
      },
    },
  },
});
