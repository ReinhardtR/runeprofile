import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { Badge, Cosmetics } from "@runeprofile/domain/perks";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { CharacterCard } from "../profile/character-card.ts";
import { ProfileView, ProfileViewEvents } from "../profile/profile-view.ts";
import { GetProfile, playerIn } from "../profile/queries.ts";
import { ProfileSearch } from "../profile/search.ts";
import { BrokenPreview, LoadingPreview } from "./customize-layout.ts";

const Resized = UiSchema.TaggedEnum({ Resized: { isWide: Schema.Boolean } });
const Message = Schema.Union([Resized, ProfileViewEvents]);

const TryAgain = tryAgainFor(GetProfile);

const BROKEN = "Couldn't load the profile";

/** A real profile, with a look that isn't saved yet. */
export const LookPreview = Html.component({
  name: "LookPreview",
  props: Schema.Struct({
    username: Schema.String,
    badge: Badge,
    look: Cosmetics,
  }),
  model: Schema.Struct({
    /** Left out until the browser has said it. */
    isWide: Schema.optional(Schema.Boolean),
    search: ProfileSearch,
  }),
  message: Message,
  queries: {
    profile: {
      query: GetProfile,
      args: ({ props }) =>
        Option.getOrUndefined(
          Option.map(playerIn(props), (params) => ({ params })),
        ),
      restore: false,
    },
  },
  restore: false,
}).make({
  init: () => ({ search: {} }),
  update: {
    Resized: ($, { isWide }) => $.evolve({ isWide }),
    ChangedSearch: ($, { change }) =>
      $.evolve({ search: { ...$.model.search, ...change } }),
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(min-width: 1024px)", (isWide) =>
      Resized.Resized({ isWide }),
    ),
  ],
  view: (h, { isWide, search }) => {
    const { look, badge } = h.props;
    // Someone who waits for their name has a placeholder, and no page.
    if (Option.isNone(playerIn(h.props))) {
      return BrokenPreview(
        h,
        BROKEN,
        h.p
          .class("text-muted-foreground")
          .children("It shows here once it has your name."),
      );
    }
    return h.div.class("contents").children(
      AsyncResult.builder(h.queries.profile)
        .onSuccess((saved) => {
          if (isWide === undefined) return LoadingPreview(h);
          const profile = { ...saved, perks: { ...look, badge } };
          // On a phone the whole profile would push the choices far out of
          // sight.
          return isWide
            ? ProfileView(h, {
                props: { profile, search },
                onEmit: (event) => event,
              })
            : h.div
                .class("flex justify-center py-6")
                .children(CharacterCard(h, { props: { profile } }));
        })
        .onFailure((_, { waiting }) =>
          BrokenPreview(
            h,
            BROKEN,
            TryAgain(h, { props: { isAsking: waiting } }),
          ),
        )
        .orElse(() => LoadingPreview(h)),
    );
  },
});
