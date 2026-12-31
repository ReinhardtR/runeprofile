import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite";
import { type Plugin, defineConfig } from "vite";

const LOCAL_MAIN = "src/local/main.ts";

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

/** Fails the build when the browser would get code that is for the server. */
const serverOnly: Plugin = {
  name: "server-only",
  apply: "build",
  applyToEnvironment: ({ name }) => name === "client",
  load(id) {
    if (
      /\/(packages\/database|apps\/admin-next\/src\/(server|platform))\//.test(
        id,
      ) ||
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
      config:
        command === "serve"
          ? {
              main: LOCAL_MAIN,
              // Vite serves the browser's code from its own paths.
              assets: {
                run_worker_first: ["/*", "!/@*", "!/src/*", "!/node_modules/*"],
              },
            }
          : {},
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
