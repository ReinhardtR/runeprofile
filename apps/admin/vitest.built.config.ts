import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Of what `vite build` made, on Cloudflare's own runtime.
export default defineConfig({
  test: {
    include: ["built/*.test.ts"],
    testTimeout: 120_000,
    globalSetup: [
      fileURLToPath(
        new URL(
          "../../packages/database/src/testing/global-setup.ts",
          import.meta.url,
        ),
      ),
    ],
  },
});
