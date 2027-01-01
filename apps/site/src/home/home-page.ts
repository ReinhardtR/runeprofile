import { Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { FRONTPAGE_EVENT } from "@runeprofile/runescape/frontpage-event";

import { Models } from "../api/models.ts";
import { brokenPart, page } from "../browser/page.ts";
import { whenNear } from "../browser/when-near.ts";
import { Footer } from "../layout/footer.ts";
import { canonical } from "../layout/head.ts";
import { AppRoute } from "../routes.ts";
import { DefaultHero } from "./default-hero.ts";
import { EventHero } from "./event-hero.ts";
import { GetMetrics } from "./queries.ts";

const PROFILE_ID = "example-profile";
const CLAN_ID = "example-clan";

// Both are in the first HTML, and only need their code once they are seen. The
// profile starts right under the fold, so it waits for the first bit of scroll.
const ExampleProfile = page("ExampleProfile", () =>
  whenNear(PROFILE_ID, "-1px")
    .then(() => import("./example-profile.ts"))
    .then((module) => module.ExampleProfile),
);
const ExampleClan = page("ExampleClan", () =>
  whenNear(CLAN_ID, "300px")
    .then(() => import("./example-clan.ts"))
    .then((module) => module.ExampleClan),
);

const Example = Html.ref("Example", "div");

const Message = UiSchema.TaggedEnum({ PressedScroll: {} });

export const HomePage = Html.component({
  name: "HomePage",
  model: Schema.Null,
  message: Message,
  queries: { metrics: { query: GetMetrics, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      PressedScroll: ($) =>
        $.run(
          HtmlCommand.ScrollIntoView.make({
            ref: Example,
            options: { behavior: "smooth" },
          }).pipe(Command.asNoop),
        ),
    },
    head: () => [canonical(AppRoute.Home.href())],
    view: (h) => {
      const { metrics } = h.queries;
      return h.div.children(
        h.main.class("flex flex-col").children(
          h.div
            .class(
              "relative flex min-h-[max(100vh,700px)] flex-col border-b bg-background",
            )
            .children(
              FRONTPAGE_EVENT
                ? EventHero(h, { event: FRONTPAGE_EVENT, metrics })
                : DefaultHero(h, {
                    metrics,
                    onScroll: Message.PressedScroll(),
                  }),
            ),
          h.div
            .id(PROFILE_ID)
            .ref(Example)
            .class("flex min-h-screen")
            .children(
              ExampleProfile(h, { fallback: brokenPart(h, ExampleProfile) }),
            ),
          h.div
            .id(CLAN_ID)
            .children(ExampleClan(h, { fallback: brokenPart(h, ExampleClan) })),
        ),
        Footer(h),
      );
    },
  })
  .pipe(Component.provide([Models.layer]));
