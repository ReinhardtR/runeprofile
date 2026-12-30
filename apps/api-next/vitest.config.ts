import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["../../packages/database/src/testing/globalSetup.ts"],
  },
});
