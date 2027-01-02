import { Schema, Stream } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { CloseIcon } from "@runeprofile/ui/icons";
import { Note } from "@runeprofile/ui/note";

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
            h.div
              .key(id)
              .class(
                "relative animate-appear rounded-box bg-popover shadow-popup",
              )
              .children(
                Note(h, {
                  variant,
                  isAlert: true,
                  title,
                  children: text,
                }).class("pr-12"),
                h.button
                  .attrs({ type: "button", "aria-label": "Dismiss alert" })
                  .on("click", Message.Dismissed({ id }))
                  .class(
                    buttonClass({ variant: "ghost", size: "smallIcon" }),
                    "absolute top-1.5 right-2",
                  )
                  .children(CloseIcon(h).class("size-4")),
              ),
          ),
        ),
  })
  .pipe(Component.provide(DismissAlert.layer));
