import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";
import { formatDate, formatRelativeTime } from "@runeprofile/ui/dates";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { InfoIcon } from "@runeprofile/ui/icons";
import { Popup } from "@runeprofile/ui/popup";
import { accountTypeIcon, clanRankIcon } from "@runeprofile/ui/sprites";
import { StyledName } from "@runeprofile/ui/styled-name";
import { Tips } from "@runeprofile/ui/tips";

import { MissingPart } from "../browser/page.ts";
import { DetailList } from "../components/detail-list.ts";
import { PauseIcon, PlayIcon } from "../components/icons.ts";
import { Panel } from "../components/panel.ts";
import { AppRoute } from "../routes.ts";
import { PlayerScene } from "../scene/player-scene.ts";
import { SaveFlag, savedFlag } from "../settings/flags.ts";
import { Badge } from "../supporter/badge.ts";

const ANIMATION = "character-animation";

const OVERLAY =
  "rounded-control border bg-background/80 text-osrs-orange transition-colors hover:border-border-strong";

const Message = UiSchema.TaggedEnum({
  LoadedAnimation: { isAnimating: Schema.Boolean },
  ClickedAnimation: {},
  MissedCode: {},
});

const Name = <M>(
  h: Html.H<M>,
  { username, accountType, perks }: Profile,
  isPageTitle: boolean,
) =>
  h.header
    .class(
      "pointer-events-none absolute inset-x-0 z-20 flex items-center justify-center gap-x-2 p-3 text-game-lg font-bold leading-none text-osrs-white",
    )
    .children(
      GameIcon(h, {
        src: accountTypeIcon(accountType.key),
        alt: accountType.name,
        size: 18,
        class: "drop-shadow-game",
      }),
      (isPageTitle ? h.h1 : h.h2)
        .class("contents")
        .children(
          StyledName(h, { username, effect: perks?.nameEffect }),
          perks &&
            Badge(h, { key: "badge", props: { badge: perks.badge, size: 18 } }),
        ),
    );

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
          href: AppRoute.Group.href({ params: { name: groupName } }),
          icon: accountTypeIcon(accountType.key),
        }),
      clan &&
        Affiliation(h, {
          name: clan.name,
          title: clan.title,
          href: AppRoute.Clan.href({ params: { name: clan.name } }),
          icon: clanRankIcon(`${clan.icon}`),
        }),
    );

/** The player's 3D model with their name, and links to their clan and group. */
export const CharacterCard = Html.component({
  name: "CharacterCard",
  props: Schema.Struct({
    profile: Profile,
    /** The name, where nothing else is the title. */
    isPageTitle: Schema.optionalKey(Schema.Boolean),
  }),
  model: Schema.Struct({
    isAnimating: Schema.Boolean,
    isCodeMissing: Schema.Boolean,
  }),
  message: Message,
}).make({
  init: () => ({ isAnimating: true, isCodeMissing: false }),
  update: {
    LoadedAnimation: ($, { isAnimating }) => $.evolve({ isAnimating }),
    ClickedAnimation: ($) => {
      const isAnimating = !$.model.isAnimating;
      return $.evolve({ isAnimating }).run(
        SaveFlag.make({ flag: ANIMATION, isOn: isAnimating }),
      );
    },
    MissedCode: ($) => $.evolve({ isCodeMissing: true }),
  },
  subscriptions: () => [
    savedFlag(ANIMATION, (isAnimating) =>
      Message.LoadedAnimation({ isAnimating }),
    ),
  ],
  view: (h, { isAnimating, isCodeMissing }) => {
    const { profile, isPageTitle = false } = h.props;
    const animationLabel = isAnimating ? "Pause animation" : "Play animation";
    return Panel(h, { name: "character", theme: profile.perks?.panelTheme })
      .class("flex flex-col")
      .children(
        // A faint vignette, so the player doesn't stand on a flat fill.
        h.div.class(
          "absolute inset-[7px] bg-[radial-gradient(ellipse_72%_66%_at_50%_52%,rgb(255_255_255/0.0175),transparent_45%,rgb(0_0_0/0.25))]",
        ),
        Name(h, profile, isPageTitle),
        h.div.class("relative min-h-0 flex-1").children(
          isCodeMissing
            ? MissingPart(h)
            : h.div.class("profile-unscaled absolute inset-0").children(
                PlayerScene(
                  h,
                  {
                    username: profile.username,
                    backdrop: profile.perks?.backdrop,
                    isAnimating,
                    framing: "card",
                  },
                  () => Message.MissedCode(),
                ),
              ),
        ),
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
                    .class(OVERLAY, "p-1")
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
            Popup(h, {
              props: { side: "top" },
              view: (popover) =>
                h.div.class("contents").children(
                  popover
                    .trigger({ element: h.button })
                    .attrs({ type: "button", "aria-label": "Profile dates" })
                    .class(OVERLAY, "p-1")
                    .children(InfoIcon(h).class("size-4")),
                  popover.portal(h.div)?.children(
                    popover.positioner(h.div).children(
                      popover
                        .popup(h.div)
                        .class("w-65 px-3 py-1.5")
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
                ),
            }),
          ),
        Affiliations(h, profile),
      );
  },
});
