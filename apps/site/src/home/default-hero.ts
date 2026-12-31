import achievementDiariesIcon from "#assets/icons/achievement-diaries.png";
import collectionLogIcon from "#assets/icons/collection-log.png";
import combatAchievementsIcon from "#assets/icons/combat-achievements.png";
import hiscoresIcon from "#assets/icons/hiscores.png";
import questsIcon from "#assets/icons/quest.png";
import skillsIcon from "#assets/icons/skills.png";
import heroImage from "#assets/misc/hero-image.avif";
import type { Html } from "effect/ui/html";

import { buttonClass } from "../components/button.ts";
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
        HeroLinks(h, {
          class: "transform rounded-full transition-all hover:scale-110",
          onSearch: options.onSearch,
        }),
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
        itemClass: "items-center justify-center",
      }),
      h.button
        .attr("type", "button")
        .on("click", options.onScroll)
        .class(
          buttonClass({ variant: "link" }),
          "text-foreground duration-[2000ms] animate-in fade-in-10",
        )
        .children("Scroll to Profile Example"),
    ),
  );
