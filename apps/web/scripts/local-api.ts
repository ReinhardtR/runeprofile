import type { PluginConfig } from "@cloudflare/vite-plugin";

type AuxiliaryWorker = NonNullable<PluginConfig["auxiliaryWorkers"]>[number];

/**
 * The API, but nothing it asks for leaves this computer. That includes the
 * database: Cloudflare prefers the address in this variable, and in a shell or
 * `.env` that can be the one of production.
 */
export const localApi = (localConnectionString: string) => {
  process.env["CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE"] =
    localConnectionString;
  return {
    configPath: "../api-next/wrangler.jsonc",
    config: (config) => {
      config.main = "../api-next/src/testing/local/worker.ts";
      config.hyperdrive = [
        { binding: "HYPERDRIVE", id: "local", localConnectionString },
      ];
      Object.assign(config.vars, {
        DISCORD_APPLICATION_ID: "1",
        DISCORD_PUBLIC_KEY: "00",
        DISCORD_TOKEN: "local",
        PATREON_CLIENT_SECRET: "local",
        PATREON_WEBHOOK_SECRET: "local",
        PATREON_CREATOR_REFRESH_TOKEN: "local",
      });
    },
  } satisfies AuxiliaryWorker;
};
