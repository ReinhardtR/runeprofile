import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import { ClanLinks } from "@runeprofile/domain/clan";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { GetClan, GetClanMoments } from "../clan/queries.ts";
import { Spotlight } from "../clan/spotlight.ts";
import { GetExampleClan } from "../home/queries.ts";
import { containerClass } from "../layout/container.ts";
import { BrokenPreview } from "./customize-layout.ts";

const TryClanAgain = tryAgainFor(GetClan);
const TryExampleAgain = tryAgainFor(GetExampleClan);

/** The top of the clan's real page, or of our example without a clan. */
export const ClanPreview = Html.component({
  name: "ClanPreview",
  props: Schema.Struct({
    clanName: Schema.optional(Schema.String),
    logoUrl: Schema.optional(Schema.String),
    bannerUrl: Schema.optional(Schema.String),
    links: ClanLinks,
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    example: {
      query: GetExampleClan,
      args: ({ props }) => (props.clanName ? undefined : {}),
    },
    clan: {
      query: GetClan,
      args: ({ props }) =>
        props.clanName
          ? {
              params: { name: props.clanName },
              query: { limit: 5, direction: "next" as const },
            }
          : undefined,
    },
    moments: {
      query: GetClanMoments,
      args: ({ props }) =>
        props.clanName ? { params: { name: props.clanName } } : undefined,
    },
  },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { clanName, logoUrl, bannerUrl, links } = h.props;
    const { example, clan, moments } = h.queries;
    const shown = Option.getOrUndefined(AsyncResult.value(example));
    return h.div.class("contents").children(
      AsyncResult.isFailure(clan) || AsyncResult.isFailure(example)
        ? BrokenPreview(
            h,
            "Couldn't load the clan",
            clanName
              ? TryClanAgain(h, { props: { isAsking: clan.waiting } })
              : TryExampleAgain(h, { props: { isAsking: example.waiting } }),
          )
        : h.div.class(containerClass, "py-6").children(
            Spotlight(h, {
              props: {
                name: clanName ?? "The Pax",
                clan: clanName
                  ? Option.getOrUndefined(AsyncResult.value(clan))
                  : shown?.clan,
                moments: clanName
                  ? AsyncResult.isFailure(moments)
                    ? []
                    : Option.getOrUndefined(AsyncResult.value(moments))?.moments
                  : shown?.moments,
                branding: { logoUrl, bannerUrl, links },
                heading: "h1",
              },
            }),
          ),
    );
  },
});
