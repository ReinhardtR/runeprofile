import { afterEach, assert, it } from "@effect/vitest";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";
import {
  unstable_getMiniflareWorkerOptions as optionsOf,
  unstable_readConfig as readConfig,
} from "wrangler";

import { localApi } from "./local-api.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

const LOCAL = "postgresql://postgres:postgres@127.0.0.1:5432/postgres";

it.each(["CLOUDFLARE", "WRANGLER"])(
  "`pnpm dev` doesn't use the database that %s_… points at",
  (name) => {
    vi.stubEnv(
      `${name}_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`,
      "postgresql://someone:secret@production.test/live",
    );
    const { config: change, configPath } = localApi(LOCAL);
    const config = readConfig({
      config: fileURLToPath(new URL(`../${configPath}`, import.meta.url)),
    });
    change(config);
    const { hyperdrives } = optionsOf(config).workerOptions;
    assert.deepStrictEqual(hyperdrives, { HYPERDRIVE: LOCAL });
  },
);
