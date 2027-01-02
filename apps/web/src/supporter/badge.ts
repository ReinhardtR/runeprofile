import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Badge as BadgeName } from "@runeprofile/domain/perks";
import {
  SUPPORTER_BADGES,
  type SupporterBadge,
} from "@runeprofile/runescape/cosmetics";
import { BadgeImage, badgeSpace } from "@runeprofile/ui/badge-image";
import { Tips } from "@runeprofile/ui/tips";

const MEANINGS: Record<SupporterBadge, string> = {
  supporter: "Supports RuneProfile on Patreon",
  "early-supporter": "Supported RuneProfile before it was on Patreon",
};

/** The badge of a supporter, which says what it is for. */
export const Badge = Html.component({
  name: "Badge",
  props: Schema.Struct({ badge: BadgeName, size: Schema.Finite }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { badge, size } = h.props;
    return Tips(h, {
      // A click on it belongs to the link it is often in.
      props: { closeOnClick: false },
      view: (tips) =>
        h.span
          .class(badgeSpace)
          .style({ width: `${size}px` })
          .children(
            tips
              .trigger(h.button.id(h.id("badge")))
              .attrs({ type: "button", tabindex: "-1" })
              // Also where the name itself lets the pointer through.
              .class("pointer-events-auto block")
              .children(BadgeImage(h, { badge, size })),
            tips
              .positioner(h.div)
              .children(
                tips
                  .popup(h.div)
                  .class("pointer-events-none")
                  .children(
                    h.p
                      .class("text-sm font-semibold")
                      .children(SUPPORTER_BADGES[badge]),
                    h.p
                      .class("text-muted-foreground")
                      .children(MEANINGS[badge]),
                  ),
              ),
          ),
    });
  },
});
