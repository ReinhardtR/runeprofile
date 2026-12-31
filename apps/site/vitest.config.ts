import { defineConfig } from "vitest/config";

const CHECKS = "src/testing/check-every-view.ts";

// Without the build's plugins, which start a Workers runtime of their own.
export default defineConfig({
  test: {
    include: ["{src,scripts}/**/*.test.ts"],
    setupFiles: [CHECKS],
    // A failure is about the test, not about the checks around it.
    onStackTrace: (_, { file }) => !file.endsWith(CHECKS),
  },
});
