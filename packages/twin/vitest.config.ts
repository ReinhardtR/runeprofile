import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["../database/src/testing/global-setup.ts"],
    sequence: { concurrent: true },
    maxConcurrency: 6,
    // The first test builds a worker and starts Cloudflare's runtime.
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
