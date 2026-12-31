import achievementDiariesIcon from "#assets/icons/achievement-diaries.png";
import collectionLogIcon from "#assets/icons/collection-log.png";
import combatAchievementsIcon from "#assets/icons/combat-achievements.png";
import hiscoresIcon from "#assets/icons/hiscores.png";
import questsIcon from "#assets/icons/quest.png";
import skillsIcon from "#assets/icons/skills.png";
import heroImage from "#assets/misc/hero-image.avif";
import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";

import { HeroLinks } from "./hero-links.ts";
import { Metrics, type MetricsResult } from "./metrics.ts";

const TRACKED = [
  { name: "Skills", icon: skillsIcon },
  { name: "Quests", icon: questsIcon },
  { name: "Achievement Diaries", icon: achievementDiariesIcon },
  { name: "Combat Achievements", icon: combatAchievementsIcon },
  { name: "Collection Log", icon: collectionLogIcon },
  { name: "Hiscores", icon: hiscoresIcon },
];

const Title = <M>(h: Html.H<M>) =>
  h.div
    .class("mt-12 mb-16 flex flex-col items-center gap-2 text-center")
    .children(
      h.h1
        .class("text-hero solid-text-shadow drop-shadow-game")
        .children(
          h.span.class("text-mark").children("RUNE"),
          h.span.class("text-link").children("PROFILE"),
        ),
      h.p
        .class("text-base font-medium drop-shadow-solid")
        .children("Share your Old School RuneScape achievements"),
      h.div
        .class(
          "mt-1 flex items-center justify-center gap-4 rounded-box bg-background/80 px-5 py-3",
        )
        .children(
          TRACKED.map(({ name, icon }) =>
            h.img
              .key(name)
              .attrs({ src: icon, alt: name, width: "32", height: "32" })
              .class("drop-shadow-solid"),
          ),
        ),
    );

/** The top of the front page when there is no event. */
export const DefaultHero = <M>(
  h: Html.H<M>,
  options: {
    readonly metrics: MetricsResult;
    readonly onSearch: M;
    readonly onScroll: M;
  },
) =>
  h.div.class("flex flex-1 flex-col justify-between").children(
    h.div
      .class(
        "z-30 flex flex-1 flex-col items-center justify-center gap-y-3 py-12",
      )
      .children(
        Title(h),
        h.div
          .class("flex flex-col gap-2 sm:flex-row")
          .children(HeroLinks(h, { onSearch: options.onSearch })),
      ),
    h.div
      .class("absolute inset-0 z-20 bg-primary/90")
      .children(
        h.img
          .attrs({ src: heroImage, alt: "" })
          .class("size-full object-cover mix-blend-multiply"),
      ),
    h.div.class("z-30 flex flex-col items-center gap-y-4 pb-8").children(
      Metrics(h, {
        metrics: options.metrics,
        itemClass: "items-center",
      }),
      h.button
        .attr("type", "button")
        .on("click", options.onScroll)
        .class(
          buttonClass({ variant: "ghost" }),
          "animate-appear text-foreground",
        )
        .children("Scroll to Profile Example"),
    ),
  );
