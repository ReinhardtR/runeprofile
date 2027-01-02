import type { Html } from "effect/ui/html";

import type { MembersWithoutProfile } from "@runeprofile/contract/site/clans";
import { boxClass } from "@runeprofile/ui/box";
import { formatDate } from "@runeprofile/ui/dates";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { clanRankIcon } from "@runeprofile/ui/sprites";
import { type TipParts, Tips } from "@runeprofile/ui/tips";

import { MoreButton } from "../components/more-button.ts";

/** A name that leads nowhere. Goes on the trigger of a tip. */
export const noProfileClass =
  "cursor-default! font-runescape font-bold text-muted-foreground solid-text-shadow";

export const NoProfileTip = <M>(h: Html.H<M>, tips: TipParts) =>
  tips
    .positioner(h.div)
    .children(tips.popup(h.div).children("No RuneProfile yet"));

/** As many as come at once. A clan has up to 500. */
export const PART = 60;

/** Names that lead nowhere, beside each other. */
export const NoProfileNames = <M>(
  h: Html.H<M>,
  members: MembersWithoutProfile["members"],
  options: { readonly hasRank: boolean },
) => {
  const prefix = h.id("without-profile", "");
  return Tips(h, {
    props: { delay: 150, closeOnClick: false },
    view: (tips) =>
      h.div.class("contents").children(
        h.ul
          .class(
            "grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-3 gap-y-1",
          )
          .children(
            members.map(({ name, icon, title }) =>
              h.li
                .key(name)
                .class("flex min-w-0")
                .children(
                  tips
                    .trigger(h.button.id(prefix + name).attr("type", "button"))
                    .class(
                      noProfileClass,
                      "inline-flex min-h-8 min-w-0 items-center gap-x-1.5 text-game",
                    )
                    .children(
                      options.hasRank &&
                        GameIcon(h, {
                          src: clanRankIcon(`${icon}`),
                          alt: title ?? "Clan rank",
                          size: 16,
                          class: "shrink-0 opacity-50",
                        }),
                      h.span.class("truncate").children(name),
                    ),
                ),
            ),
          ),
        NoProfileTip(h, tips),
      ),
  });
};

/** Who is in the clan in the game, but has nothing to click on here. */
export const WithoutProfile = <M>(
  h: Html.H<M>,
  options: {
    readonly roster: MembersWithoutProfile;
    /** The ones that the visitor looks for. */
    readonly found: MembersWithoutProfile["members"];
    readonly limit: number;
    readonly onMore: M;
  },
) => {
  const { roster, found, limit, onMore } = options;
  return h.section.class(boxClass, "mt-6").children(
    h.h3
      .class("text-title")
      .children(
        "No RuneProfile yet ",
        h.span
          .class("text-xs text-muted-foreground tabular-nums")
          .children(`${roster.members.length}`),
      ),
    roster.takenAt !== null &&
      h.p
        .class("mt-1 mb-4 text-xs text-muted-foreground")
        .children(
          `On the clan's member list in the game on ${formatDate(roster.takenAt)}.`,
        ),
    NoProfileNames(h, found.slice(0, limit), { hasRank: true }),
    found.length > limit &&
      h.div.class("mt-4").children(
        MoreButton(h, {
          onClick: onMore,
          label: `Show more (${found.length - limit})`,
        }),
      ),
  );
};
