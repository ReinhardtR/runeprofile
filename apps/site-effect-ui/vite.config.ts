import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite";
import { type Plugin, defineConfig } from "vite";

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

export default defineConfig({
  plugins: [
    htmlServer({ entry: "/src/server/pages.ts", serverOutDir: "dist/server" }),
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    pagePreloads,
    serverOnly,
  ],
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
