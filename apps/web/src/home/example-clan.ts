import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";

import { Spotlight } from "../clan/spotlight.ts";
import { containerClass } from "../layout/container.ts";
import { AppRoute } from "../routes.ts";
import { playerModels } from "../scene/preload-player.ts";
import { GetExampleClan } from "./queries.ts";

/** Shown while loading. The API decides which clan it really is. */
const PLACEHOLDER_NAME = "The Pax";

/** What a page of a clan looks like, with a real one. */
export const ExampleClan = Html.component({
  name: "ExampleClan",
  model: Schema.Null,
  message: Schema.Never,
  queries: { example: { query: GetExampleClan, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { example } = h.queries;
      const loaded = Option.getOrUndefined(AsyncResult.value(example));
      if (AsyncResult.isFailure(example) || loaded?.clan.total === 0) {
        return h.div;
      }
      const name = loaded?.clan.name ?? PLACEHOLDER_NAME;
      return h.section.class(containerClass, "pt-16 pb-40").children(
        h.div
          .class(
            "mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3",
          )
          .children(
            h.div.children(
              h.h2
                .class("text-page text-mark")
                .children("Clans have a page too"),
              h.p
                .class("mt-1 text-muted-foreground")
                .children(
                  "See the week's best moments and what everyone has been up to.",
                ),
            ),
            h.a
              .attr("href", AppRoute.Clan.href({ params: { name } }))
              .class(buttonClass())
              .children(`View ${name}`),
          ),
        Spotlight(h, {
          props: {
            name,
            clan: loaded?.clan,
            moments: loaded?.moments,
            heading: "h3",
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetExampleClan.layer, playerModels]));
