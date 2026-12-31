import { Schema, Stream } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Alert } from "../components/alert.ts";
import { CloseIcon } from "../components/icons.ts";
import { ALERTS, DismissAlert, SiteAlerts, openAlerts } from "./alerts.ts";

const Message = UiSchema.TaggedEnum({
  Loaded: { alerts: SiteAlerts },
  Dismissed: { id: Schema.String },
});

export const AlertBanner = Html.component({
  name: "AlertBanner",
  model: Schema.Struct({ alerts: SiteAlerts }),
  message: Message,
  restore: false,
})
  .make({
    init: () => ({ alerts: [] }),
    update: {
      Loaded: (_, { alerts }) => ({ alerts }),
      Dismissed: ($, { id }) =>
        $.set({
          alerts: $.model.alerts.filter((alert) => alert.id !== id),
        }).run(DismissAlert.make({ id })),
    },
    subscriptions: () => [
      Subscription.make("openAlerts", null, () =>
        Stream.fromEffect(openAlerts(ALERTS)).pipe(
          Stream.map((alerts) => Message.Loaded({ alerts })),
        ),
      ),
    ],
    view: (h, { alerts }) =>
      h.div
        .class("fixed bottom-3 right-18 z-[60] flex max-w-md flex-col gap-2")
        .children(
          alerts.map(({ id, variant, title, text }) =>
            Alert(h, {
              variant,
              title,
              text,
              children: [
                h.button
                  .attrs({ type: "button", "aria-label": "Dismiss alert" })
                  .on("click", Message.Dismissed({ id }))
                  .class(
                    "absolute right-2 top-2 rounded-md p-1 opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
                  )
                  .children(CloseIcon(h).class("size-5")),
              ],
            })
              .key(id)
              .class(
                "animate-in fade-in slide-in-from-top-2 duration-300 pr-10",
              ),
          ),
        ),
  })
  .pipe(Component.provide(DismissAlert.layer));
