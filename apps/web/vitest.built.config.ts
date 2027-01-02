import { defineConfig } from "vitest/config";

// Of what `vite build` made, on Cloudflare's own runtime.
export default defineConfig({
  test: { include: ["built/*.test.ts"], testTimeout: 60_000 },
});
