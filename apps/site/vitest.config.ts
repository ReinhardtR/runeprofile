import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const CHECKS = fileURLToPath(
  new URL("../../packages/ui/src/testing/check-every-view.ts", import.meta.url),
);

// Without the build's plugins, which start a Workers runtime of their own.
export default defineConfig({
  test: {
    include: ["{src,scripts}/**/*.test.ts"],
    setupFiles: [CHECKS],
    // A failure is about the test, not about the checks around it.
    onStackTrace: (_, { file }) => file !== CHECKS,
  },
});
