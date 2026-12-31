import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noBrowserGlobalsInRender } from "./no-browser-globals-in-render.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const render = (name: string, where: string) => ({
  messageId: "render",
  data: { name, where },
});

new RuleTester().run("no-browser-globals-in-render", noBrowserGlobalsInRender, {
  valid: [
    {
      name: "in a mount and a Command",
      code: `
          const Measure = Mount.make("Measure", {}, () =>
            Effect.sync(() => window.innerWidth),
          );
          class Load extends Command.Service()("Load", {}) {
            static layer = this.toLayer(() => Effect.sync(() => localStorage.getItem("x")));
          }
        `,
    },
    {
      name: "in a Subscription",
      code: `
          Html.component({ name: "Page" }).make({
            subscriptions: () => [
              Subscription.make("hidden", () => Stream.sync(() => document.hidden)),
            ],
          });
        `,
    },
    {
      name: "in a function that something in the browser calls",
      code: `
          const element = (id) => document.getElementById(id);
          const isInUse = () => navigator.onLine;
        `,
    },
    {
      name: "in a function that is handed over while the file loads",
      code: `const store = storedIn(() => localStorage);`,
    },
    {
      name: "names of our own",
      code: `
          import { document } from "virtual:document";
          const Row = (h, { location }) => h.p(location.city, document(h));
        `,
    },
    {
      name: "a file that asks whether it is there",
      code: `const canShare = typeof navigator !== "undefined" && "share" in navigator;`,
    },
  ],
  invalid: [
    {
      name: "in init, update and view",
      code: `
          Html.component({ name: "Page" }).make({
            init: () => ({ isOpen: localStorage.getItem("open") === "yes" }),
            update: { Clicked: ($) => $.evolve({ width: window.innerWidth }) },
            view: (h) => h.p(names.map(() => location.hash)),
          });
        `,
      errors: [
        render("localStorage", "init"),
        render("window", "update"),
        render("location", "a view"),
      ],
    },
    {
      name: "in the arguments of a query",
      code: `
          Html.component({
            queries: { players: { query, args: () => ({ page: location.hash }) } },
          });
        `,
      errors: [render("location", "args")],
    },
    {
      name: "in a view function, even after asking",
      code: `const Row = (h) => h.p(typeof window === "undefined" ? "" : window.name);`,
      errors: [render("window", "a view")],
    },
    {
      name: "through globalThis",
      code: `const Row = (h) => h.p(globalThis.navigator.language);`,
      errors: [render("navigator", "a view")],
    },
    {
      name: "while the file loads",
      code: `const isMac = navigator.platform.startsWith("Mac");`,
      errors: [render("navigator", "the file itself")],
    },
  ],
});
