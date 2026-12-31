import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const pathOf = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const CHECKS = pathOf("../../packages/ui/src/testing/check-every-view.ts");

export default defineConfig({
  resolve: {
    alias: {
      "virtual:effect/ui/document": pathOf("./src/testing/document.ts"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    silent: "passed-only",
    setupFiles: [CHECKS],
    // A failure is about the test, not about the checks around it.
    onStackTrace: (_, { file }) => file !== CHECKS,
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
