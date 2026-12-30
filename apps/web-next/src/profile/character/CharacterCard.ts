import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Popover } from "effect/ui/kit";

import { SUPPORTER_BADGES, type SupporterBadge } from "@runeprofile/runescape";

import { Profile } from "../../api/Profile.ts";
import { DetailList } from "../../components/DetailList.ts";
import { GameIcon } from "../../components/GameIcon.ts";
import { Panel } from "../../components/Panel.ts";
import { Tips } from "../../components/Tips.ts";
import { InfoIcon, PauseIcon, PlayIcon } from "../../components/icons.ts";
import { accountTypeIcon, clanRankIcon } from "../../components/sprites.ts";
import { formatDate, formatRelativeTime } from "../../format/dates.ts";
import { SaveFlag, savedFlag } from "../../settings/flags.ts";
import { BadgeImage, badgeSpace } from "../../supporter/BadgeImage.ts";
import { StyledName } from "../../supporter/StyledName.ts";

const ANIMATION = "character-animation";

const BADGE_MEANINGS: Record<SupporterBadge, string> = {
  supporter: "Supports RuneProfile on Patreon",
  "early-supporter": "Supported RuneProfile before it was on Patreon",
};

const OVERLAY =
  "rounded-md border border-border bg-background/80 text-osrs-orange transition-colors hover:border-primary";

const Message = UiSchema.TaggedEnum({
  LoadedAnimation: { isAnimating: Schema.Boolean },
  ClickedAnimation: {},
  RequestedDates: { isOpen: Schema.Boolean },
});

const Name = <M>(h: Html.H<M>, { username, accountType, perks }: Profile) =>
  Tips(h, {
    key: "name",
    props: {},
    view: (tips) =>
      h.header
        .class(
          "pointer-events-none absolute inset-x-0 z-20 flex items-center justify-center gap-x-2 p-3 text-xl font-bold leading-none text-osrs-white",
        )
        .children(
          GameIcon(h, {
            src: accountTypeIcon(accountType.key),
            alt: accountType.name,
            size: 18,
            class: "drop-shadow-solid",
          }),
          h.h1.class("contents").children(
            StyledName(h, { username, effect: perks?.nameEffect }),
            perks &&
              tips
                .trigger(h.button.id(h.id("badge")))
                .attr("type", "button")
                .class("pointer-events-auto", badgeSpace)
                .style({ width: "18px" })
                .children(BadgeImage(h, { badge: perks.badge, size: 18 })),
          ),
          perks &&
            tips
              .positioner(h.div)
              .children(
                tips
                  .popup(h.div)
                  .children(
                    h.p
                      .class("text-sm font-semibold")
                      .children(SUPPORTER_BADGES[perks.badge]),
                    h.p
                      .class("text-muted-foreground")
                      .children(BADGE_MEANINGS[perks.badge]),
                  ),
              ),
        ),
  });

const Affiliation = <M>(
  h: Html.H<M>,
  options: {
    readonly name: string;
    readonly title: string;
    readonly href: string;
    readonly icon: string | undefined;
  },
) =>
  h.a
    .attrs({ href: options.href, title: options.title })
    .class(
      OVERLAY,
      "flex items-center gap-x-2 px-4 py-1 font-bold hover:bg-background hover:underline",
    )
    .children(
      GameIcon(h, { src: options.icon, alt: options.title, size: 16 }),
      h.span.class("truncate").children(options.name),
    );

const Affiliations = <M>(
  h: Html.H<M>,
  { accountType, groupName, clan }: Profile,
) =>
  h.div
    .class("absolute bottom-4 right-4 z-20 flex max-w-[180px] flex-col gap-y-1")
    .children(
      groupName &&
        Affiliation(h, {
          name: groupName,
          title: "Group",
          href: `/group/${encodeURIComponent(groupName)}`,
          icon: accountTypeIcon(accountType.key),
        }),
      clan &&
        Affiliation(h, {
          name: clan.name,
          title: clan.title,
          href: `/clan/${encodeURIComponent(clan.name)}`,
          icon: clanRankIcon(`${clan.icon}`),
        }),
    );

/** The player's 3D model with their name, and links to their clan and group. */
export const CharacterCard = Html.component({
  name: "CharacterCard",
  props: Schema.Struct({ profile: Profile }),
  model: Schema.Struct({
    isAnimating: Schema.Boolean,
    isShowingDates: Schema.Boolean,
  }),
  message: Message,
}).make({
  init: () => ({ isAnimating: true, isShowingDates: false }),
  update: {
    LoadedAnimation: ($, { isAnimating }) => $.evolve({ isAnimating }),
    ClickedAnimation: ($) => {
      const isAnimating = !$.model.isAnimating;
      return $.evolve({ isAnimating }).run(
        SaveFlag.make({ flag: ANIMATION, isOn: isAnimating }),
      );
    },
    RequestedDates: ($, { isOpen }) => $.evolve({ isShowingDates: isOpen }),
  },
  subscriptions: () => [
    savedFlag(ANIMATION, (isAnimating) =>
      Message.LoadedAnimation({ isAnimating }),
    ),
  ],
  view: (h, { isAnimating, isShowingDates }) => {
    const { profile } = h.props;
    const animationLabel = isAnimating ? "Pause animation" : "Play animation";
    return Panel(h, { name: "character", theme: profile.perks?.panelTheme })
      .class("flex h-[353px] w-[260px] flex-col")
      .children(
        // A faint vignette, so the player doesn't stand on a flat fill.
        h.div.class(
          "absolute inset-[7px] bg-[radial-gradient(ellipse_72%_66%_at_50%_52%,rgb(255_255_255/0.0175),transparent_45%,rgb(0_0_0/0.25))]",
        ),
        Name(h, profile),
        h.div
          .class("relative min-h-0 flex-1")
          .children(h.div.class("profile-unscaled absolute inset-0")),
        h.div
          .class("absolute bottom-4 left-4 z-20 flex flex-col gap-y-1")
          .children(
            Tips(h, {
              key: "animation",
              props: { side: "right" },
              view: (tips) =>
                h.div.class("contents").children(
                  tips
                    .trigger(h.button.id(h.id("animation")))
                    .attrs({ type: "button", "aria-label": animationLabel })
                    .class(OVERLAY, "cursor-pointer p-1")
                    .on("click", Message.ClickedAnimation())
                    .children(
                      (isAnimating ? PauseIcon(h) : PlayIcon(h)).class(
                        "size-4",
                      ),
                    ),
                  tips
                    .positioner(h.div)
                    .children(tips.popup(h.div).children(animationLabel)),
                ),
            }),
            Popover(h, {
              props: { open: isShowingDates, side: "top", sideOffset: 4 },
              onEmit: {
                RequestedOpen: () => Message.RequestedDates({ isOpen: true }),
                RequestedClose: () => Message.RequestedDates({ isOpen: false }),
                Settled: () => undefined,
              },
              view: (popover) =>
                h.div.class("contents").children(
                  popover
                    .trigger({ element: h.button })
                    .attrs({ type: "button", "aria-label": "Profile dates" })
                    .class(OVERLAY, "cursor-pointer p-1")
                    .children(InfoIcon(h).class("size-4")),
                  popover
                    .positioner(h.div)
                    ?.class("popup-layer")
                    .children(
                      popover
                        .popup(h.div)
                        .class(
                          "popup w-[260px] rounded-md border bg-popover px-2.5 py-1.5 text-popover-foreground shadow-md outline-none",
                        )
                        .children(
                          DetailList(h, [
                            {
                              label: "Created",
                              value: formatDate(profile.createdAt),
                            },
                            {
                              label: "Updated",
                              value: formatRelativeTime(profile.updatedAt),
                            },
                          ]),
                        ),
                    ),
                ),
            }),
          ),
        Affiliations(h, profile),
      );
  },
});
