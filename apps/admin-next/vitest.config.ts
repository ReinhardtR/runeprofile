import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const pathOf = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "virtual:effect/ui/document": pathOf("./src/testing/document.ts"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    silent: "passed-only",
    globalSetup: [
      pathOf("../../packages/database/src/testing/global-setup.ts"),
    ],
    coverage: {
      enabled: true,
      reporter: ["text-summary"],
      include: ["src/**/*-sql.ts", "src/access/**"],
      thresholds: { "src/**/*-sql.ts": { 100: true } },
    },
  },
});
