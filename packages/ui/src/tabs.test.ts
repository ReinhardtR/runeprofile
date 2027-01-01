// @vitest-environment happy-dom
import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Route, Router, UiSchema } from "effect/ui";
import { BrowserHost, BrowserRouter, Html } from "effect/ui/html";

import { TabLinks } from "./tabs.ts";

const PageRoute = Route.union({
  Fruit: Route.make("/fruit"),
  Trees: Route.make("/trees"),
  NotFound: Route.make("/*"),
});
type PageRoute = typeof PageRoute.Type;

const Message = UiSchema.TaggedEnum({ ChangedRoute: { route: PageRoute } });

const Page = Html.component({
  name: "Page",
  props: Schema.Struct({ route: PageRoute }),
  model: Schema.Struct({ route: PageRoute }),
  message: Message,
}).make({
  init: ({ props: { route } }) => ({ route }),
  update: (_, { route }) => ({ route }),
  subscriptions: ({ model }) => [
    Router.subscription(PageRoute, model.route, (route) =>
      Message.ChangedRoute({ route }),
    ),
  ],
  view: (h, { route }) =>
    h.div.children(
      TabLinks(h, {
        label: "What to look at",
        tabs: (["Fruit", "Trees"] as const).map((tag) => ({
          label: tag,
          href: PageRoute[tag].href(),
          isOpen: route._tag === tag,
        })),
      }),
      h.a.attr("href", PageRoute.Trees.href()).children("Elsewhere"),
      h.h1.children(route._tag),
    ),
});

layer(BrowserRouter.layer({ routes: PageRoute }), {
  excludeTestServices: true,
})("following a link", (it) => {
  it.effect("keeps the focus on a tab, and on nothing else", () =>
    Effect.gen(function* () {
      const container = document.createElement("div");
      document.body.replaceChildren(container);
      yield* BrowserHost.mountEffect(Page, Router.props(PageRoute), container);
      yield* Effect.sleep("20 millis");

      const follow = Effect.fnUntraced(function* (selector: string) {
        const link = container.querySelector<HTMLElement>(selector);
        link?.focus();
        link?.click();
        yield* Effect.sleep("50 millis");
        const page = container.querySelector("h1")?.textContent;
        return { page, hasFocus: document.activeElement === link };
      });

      assert.deepStrictEqual(yield* follow("div > a"), {
        page: "Trees",
        hasFocus: false,
      });
      assert.deepStrictEqual(yield* follow("nav a"), {
        page: "Fruit",
        hasFocus: true,
      });
    }),
  );
});
