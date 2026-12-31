import { defineConfig } from "vitest/config";

const CHECKS = "src/testing/check-every-view.ts";

export default defineConfig({
  test: {
    setupFiles: [CHECKS],
    // A failure is about the test, not about the checks around it.
    onStackTrace: (_, { file }) => !file.endsWith(CHECKS),
  },
});
