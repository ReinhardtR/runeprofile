import { Schema } from "effect";
import { Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { ToastList } from "./components/toast-list.ts";
import { AppRoute } from "./routes.ts";

const Message = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute } });

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: Message,
}).make({
  init: ($) => ({ route: $.props.route }),
  update: { ChangedRoute: (_, { route }) => ({ route }) },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      Message.ChangedRoute({ route }),
    ),
  ],
  head: () => [
    Head.titleTemplate((title) => `${title} · RuneProfile admin`),
    HtmlHead.lang("en"),
  ],
  view: (h, { route }) =>
    ToastList(h, {
      children: [
        h.main.class("page").children(
          AppRoute.match(route, {
            Home: () => h.h1.class("title").children("RuneProfile admin"),
            NotFound: () =>
              h.h1.class("title").children("This page doesn't exist"),
          }),
        ),
      ],
    }),
});
