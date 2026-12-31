import { type PluginConfig, cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { type Plugin, defineConfig } from "vite";

/** Everything is on this computer, and `src/local/main.ts` lets everyone in. */
const local = (localConnectionString: string): PluginConfig => {
  const hyperdrive = [
    { binding: "HYPERDRIVE", id: "local", localConnectionString },
  ];
  return {
    remoteBindings: false,
    persistState: false,
    config: (config) => {
      config.main = "src/local/main.ts";
      config.hyperdrive = hyperdrive;
      config.vars = { ...config.vars, DISCORD_CHANNEL_ID: "1" };
      config.services?.push({
        binding: "LOCAL_API",
        service: "runeprofile-api",
      });
      // Vite serves the browser's code from its own paths.
      config.assets = {
        ...config.assets,
        run_worker_first: ["/*", "!/@*", "!/src/*", "!/node_modules/*"],
      };
    },
    auxiliaryWorkers: [
      {
        configPath: "../api-next/wrangler.jsonc",
        config: (config) => {
          config.main = "../api-next/src/testing/local/worker.ts";
          config.hyperdrive = hyperdrive;
          Object.assign(config.vars, {
            DISCORD_APPLICATION_ID: "1",
            DISCORD_PUBLIC_KEY: "00",
            DISCORD_TOKEN: "local",
            PATREON_CLIENT_SECRET: "local",
            PATREON_WEBHOOK_SECRET: "local",
            PATREON_CREATOR_REFRESH_TOKEN: "local",
          });
        },
      },
    ],
  };
};

/** Set by scripts/dev.ts, and never the one of production. */
const localDatabase = () => {
  const { LOCAL_DATABASE = "" } = process.env;
  if (!URL.canParse(LOCAL_DATABASE)) throw new Error("Start it with pnpm dev");
  const { hostname } = new URL(LOCAL_DATABASE);
  if (hostname !== "127.0.0.1" && hostname !== "localhost") {
    throw new Error(`${hostname} is not this computer`);
  }
  // From the shell or a .env it would go before `localConnectionString`.
  process.env["CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE"] =
    LOCAL_DATABASE;
  return LOCAL_DATABASE;
};

/** Fails the build when it would have the way in without a login. */
const noLocalLogin: Plugin = {
  name: "no-local-login",
  apply: "build",
  load(id) {
    if (id.includes("/src/local/")) {
      this.error(`${id} lets everyone in, so it can't be in a build`);
    }
  },
};

/** Throws when one of them moves, or nothing would be checked. */
const FOR_THE_SERVER = [
  "../../packages/database",
  "src/server",
  "src/platform",
].map((folder) => `${realpathSync(join(import.meta.dirname, folder))}/`);

/** Fails the build when the browser would get code that is for the server. */
const serverOnly: Plugin = {
  name: "server-only",
  apply: "build",
  applyToEnvironment: ({ name }) => name === "client",
  load(id) {
    if (
      FOR_THE_SERVER.some((folder) => id.startsWith(folder)) ||
      /-(sql|http)\.ts$/.test(id)
    ) {
      this.error(`${id} is for the server only`);
    }
  },
};

export default defineConfig(({ command }) => ({
  plugins: [
    htmlServer({ entry: "/src/main.ts", serverOutDir: "dist/server" }),
    cloudflare({
      viteEnvironment: { name: "ssr" },
      ...(command === "serve" && local(localDatabase())),
    }),
    tailwindcss(),
    noLocalLogin,
    serverOnly,
  ],
  // As in apps/site: the browser would wait forever for scripts made too early.
  server: { preTransformRequests: false },
  build: {
    // Its files are only for the admin, and don't have to be split further.
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      treeshake: {
        moduleSideEffects: [
          { test: /\/(packages\/runescape|zod)\//, sideEffects: false },
        ],
      },
    },
  },
  // As in apps/site: both plugins define buildApp, and only Effect's is right.
  builder: { buildApp: () => Promise.resolve() },
}));
