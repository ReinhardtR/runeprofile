import { type PluginConfig, cloudflare } from "@cloudflare/vite-plugin";
import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite";
import { createHash } from "node:crypto";
import { type Plugin, defineConfig, loadEnv } from "vite";

type AuxiliaryWorker = NonNullable<PluginConfig["auxiliaryWorkers"]>[number];

/** Set by scripts/dev.ts. Without it the site uses the live API. */
const { LOCAL_DATABASE } = process.env;

/** The API, but nothing it asks for leaves this computer. */
const localApi = (localConnectionString: string): AuxiliaryWorker => ({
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
});

/** Where agents find the devtools, when the usual port is taken. */
const { DEVTOOLS_PORT = "4774" } = loadEnv(
  "development",
  import.meta.dirname,
  "DEVTOOLS_",
);

/**
 * Adds a preload link to the document for each page that has its own chunk.
 * The server keeps the one for the page it renders, see src/server/document.ts.
 */
const pagePreloads: Plugin = {
  name: "page-preloads",
  transformIndexHtml: {
    order: "post",
    handler: (html, { bundle = {} }) =>
      Object.values(bundle).flatMap((chunk) => {
        if (chunk.type !== "chunk" || !chunk.isDynamicEntry) return [];
        if (!chunk.name.endsWith("-page")) return [];
        const files = [chunk.fileName, ...chunk.imports];
        return files
          .filter((file) => !html.includes(file))
          .map((file) => ({
            tag: "link",
            attrs: {
              rel: "modulepreload",
              href: `/${file}`,
              "data-page": chunk.name,
            },
            injectTo: "head" as const,
          }));
      }),
  },
};

/**
 * Makes a file of every icon in the sheets of src/components/sprites.ts, so a
 * page only loads the ones it shows.
 */
const iconFiles: Plugin = {
  name: "icon-files",
  apply: "build",
  enforce: "pre",
  transform: {
    filter: { id: /\/assets\/[a-z-]*icons(-large)?\.json$/ },
    handler(code) {
      const files = Object.entries(JSON.parse(code)).map(([name, icon]) => {
        const source = Buffer.from(String(icon), "base64");
        const hash = createHash("sha256").update(source).digest("hex");
        const fileName = `assets/icon-${hash.slice(0, 10)}.png`;
        if (this.environment.name === "client") {
          this.emitFile({ type: "asset", fileName, source });
        }
        return [name, `/${fileName}`];
      });
      return { code: JSON.stringify(Object.fromEntries(files)), map: null };
    },
  },
};

/** Fails the build when the browser would get code that is for the server. */
const serverOnly: Plugin = {
  name: "server-only",
  applyToEnvironment: ({ name }) => name === "client",
  load(id) {
    if (/\/(src\/server|packages\/image-renderer)\//.test(id)) {
      this.error(`${id} is for the server only`);
    }
  },
};

/** Fails the build when it isn't one for production, see Effect issue 11411. */
const noDevChecks: Plugin = {
  name: "no-dev-checks",
  apply: "build",
  load(id) {
    if (/\/effect\/.*\/(dev|hot)On\./.test(id)) {
      this.error("Effect's checks for development would be shipped");
    }
  },
};

/**
 * Tells the page where the devtools are. They do so themselves too, but only
 * once they run, and Cloudflare's plugin has read the document by then.
 */
const devtoolsAddress: Plugin = {
  name: "devtools-address",
  apply: "serve",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: {
        name: "effect-ui-devtools",
        content: JSON.stringify({
          url: `http://127.0.0.1:${DEVTOOLS_PORT}`,
          size: 1000,
        }),
      },
    },
  ],
};

export default defineConfig({
  plugins: [
    htmlServer({ entry: "/src/server/pages.ts", serverOutDir: "dist/server" }),
    cloudflare({
      viteEnvironment: { name: "ssr" },
      ...(LOCAL_DATABASE && {
        auxiliaryWorkers: [localApi(LOCAL_DATABASE)],
        remoteBindings: false,
        persistState: false,
      }),
    }),
    tailwindcss(),
    pagePreloads,
    iconFiles,
    serverOnly,
    noDevChecks,
    devtoolsAddress,
    DevToolsVite.plugin({
      port: Number(DEVTOOLS_PORT),
      dispatch: true,
      workbench: {
        cases: "/src/**/*.cases.ts",
        setup: "/src/styles/global.css",
      },
    }),
  ],
  // The document is read before Vite knows its prepared packages. Preparing the
  // scripts in it that early leaves the browser waiting for them forever.
  server: { preTransformRequests: false },
  // What the plugins add is not found by itself, and would reload the first page.
  optimizeDeps: { include: ["@effect/ui-devtools"] },
  environments: {
    ssr: { optimizeDeps: { include: ["effect/ui/html/HtmlServer"] } },
  },
  build: {
    rolldownOptions: {
      treeshake: {
        // Its index exports every table and schema. Only bundle what is used.
        moduleSideEffects: [
          { test: /\/(packages\/runescape|zod)\//, sideEffects: false },
        ],
        manualPureFunctions: ["z", "pick", "link", "COLLECTION_LOG_TABS"],
      },
    },
  },
  // Both plugins define buildApp, and Cloudflare's builds the server before the
  // document it needs exists. An empty one here turns Cloudflare's off.
  builder: { buildApp: () => Promise.resolve() },
});
