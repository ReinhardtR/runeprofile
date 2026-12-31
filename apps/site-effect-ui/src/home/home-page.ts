import achievementDiariesIcon from "#assets/icons/achievement-diaries.png";
import collectionLogIcon from "#assets/icons/collection-log.png";
import combatAchievementsIcon from "#assets/icons/combat-achievements.png";
import hiscoresIcon from "#assets/icons/hiscores.png";
import questsIcon from "#assets/icons/quest.png";
import skillsIcon from "#assets/icons/skills.png";
import heroImage from "#assets/misc/hero-image.png";
import runeLiteLogo from "#assets/misc/runelite-logo.png";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PATREON_URL, newTab } from "../components/external-links.ts";
import { BotIcon, PatreonIcon, SearchIcon } from "../components/icons.ts";
import { Footer } from "../layout/footer.ts";
import { canonical } from "../layout/head.ts";
import { AppRoute } from "../routes.ts";
import { PlayerSearch, PlayerSearchMessage } from "../search/player-search.ts";

const TRACKED = [
  { name: "Skills", icon: skillsIcon },
  { name: "Quests", icon: questsIcon },
  { name: "Achievement Diaries", icon: achievementDiariesIcon },
  { name: "Combat Achievements", icon: combatAchievementsIcon },
  { name: "Collection Log", icon: collectionLogIcon },
  { name: "Hiscores", icon: hiscoresIcon },
];

const PILL =
  "flex h-12 transform items-center justify-center gap-x-2 rounded-full border bg-black/75 px-4 py-1.5 font-medium shadow transition-all hover:scale-110";

const Title = <M>(h: Html.H<M>) =>
  h.div
    .class("mb-16 mt-12 flex flex-col items-center justify-center space-y-2")
    .children(
      h.h1
        .class(
          "text-5xl font-extrabold drop-shadow-solid md:text-6xl lg:text-7xl",
        )
        .children(
          h.span
            .class("text-secondary-foreground/90 solid-text-shadow")
            .children("RUNE"),
          h.span.class("text-primary solid-text-shadow").children("PROFILE"),
        ),
      h.p
        .class(
          "text-md font-medium text-light-gray drop-shadow-solid-sm md:text-lg lg:text-xl",
        )
        .children("Share your Old School RuneScape achievements"),
      h.div
        .class(
          "mb-6 flex items-center justify-center space-x-4 rounded-full bg-black/75 px-5 py-3 shadow",
        )
        .children(
          TRACKED.map(({ name, icon }) =>
            h.img
              .key(name)
              .attrs({ src: icon, alt: name, width: "32", height: "32" })
              .class("drop-shadow-solid-sm"),
          ),
        ),
    );

export const HomePage = Html.component({
  name: "HomePage",
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ PressedSearch: {} }),
  reads: { search: PlayerSearch },
}).make({
  init: () => null,
  update: ($) => $.send(PlayerSearch, PlayerSearchMessage.OpenedSearch()),
  head: () => [canonical(AppRoute.Home.href())],
  view: (h) =>
    h.div.children(
      h.div
        .class(
          "relative flex min-h-[max(100vh,700px)] flex-col border-b border-primary bg-background shadow shadow-accent",
        )
        .children(
          h.div
            .class(
              "z-30 flex flex-1 flex-col items-center justify-center gap-y-3 py-12",
            )
            .children(
              Title(h),
              h.button
                .attr("type", "button")
                .on("click", { _tag: "PressedSearch" })
                .class(PILL, "cursor-pointer border-primary")
                .children(
                  SearchIcon(h).class("mr-1 size-5"),
                  h.span("Search profiles"),
                ),
              h.a
                .attrs({ href: AppRoute.Guide.href() })
                .class(PILL, "border-secondary-foreground")
                .children(
                  h.img.attrs({
                    src: runeLiteLogo,
                    alt: "RuneLite",
                    width: "32",
                    height: "32",
                  }),
                  h.span("Plugin Guide"),
                ),
              h.a
                .attrs({ href: AppRoute.DiscordBot.href() })
                .class(PILL, "border-secondary-foreground")
                .children(BotIcon(h).class("size-5"), h.span("Discord Bot")),
              h.a
                .attrs({ href: PATREON_URL, ...newTab })
                .class(PILL, "border-secondary-foreground")
                .children(PatreonIcon(h).class("size-5"), h.span("Patreon")),
            ),
          h.div
            .class("absolute inset-0 z-20 bg-primary/90")
            .children(
              h.img
                .attrs({ src: heroImage, alt: "" })
                .class("size-full object-cover mix-blend-multiply"),
            ),
        ),
      Footer(h),
    ),
});
