// Upscaled from the thumbnail of the trailer.
import heroImage from "#assets/misc/fractured-archive-hero.webp";
// The trailer without its black intro and outro, upscaled to 1440p and muted.
import loopAv1 from "#assets/misc/fractured-archive-loop-av1.mp4";
import loopH264 from "#assets/misc/fractured-archive-loop-h264.mp4";
import logo from "#assets/misc/logo.webp";
import type { Html } from "effect/ui/html";

import {
  type FrontpageEvent,
  isFrontpageEventLive,
} from "@runeprofile/runescape/frontpage-event";

import { AppRoute } from "../routes.ts";
import { Countdown } from "./countdown.ts";
import { HeroLinks } from "./hero-links.ts";
import { Leaderboards } from "./leaderboards.ts";
import { Metrics, type MetricsResult } from "./metrics.ts";
import { VideoBackground } from "./video-background.ts";

const VIDEO = {
  sources: [
    { src: loopAv1, type: 'video/mp4; codecs="av01.0.08M.08"' },
    { src: loopH264, type: "video/mp4" },
  ],
  poster: heroImage,
};

const Logo = <M>(h: Html.H<M>) =>
  h.a
    .attr("href", AppRoute.Home.href())
    .class("flex w-fit items-center space-x-2 rounded-3xl bg-background/80 p-4")
    .children(
      h.img
        .attrs({ src: logo, alt: "Logo", width: "50", height: "50" })
        .class("drop-shadow"),
      h.p
        .class(
          "flex flex-col text-2xl font-black leading-none tracking-wide drop-shadow",
        )
        .children(
          h.span.class("text-primary").children("RUNE"),
          h.span.class("text-secondary-foreground").children("PROFILE"),
        ),
    );

/** The top of the front page during an event, with its leaderboards. */
export const EventHero = <M>(
  h: Html.H<M>,
  options: {
    readonly event: FrontpageEvent;
    readonly metrics: MetricsResult;
    readonly onSearch: M;
  },
) => {
  const { event, metrics, onSearch } = options;
  const { launchesAt } = event;
  return h.div.class("flex flex-1 flex-col").children(
    // The art runs from edge to edge, behind everything.
    h.div
      .class("absolute inset-0 z-20 overflow-hidden")
      .children(
        VideoBackground(h, { props: VIDEO }),
        h.div.class(
          "absolute inset-0 bg-gradient-to-r from-background/70 via-transparent via-40% to-transparent",
        ),
        h.div.class(
          "absolute inset-0 bg-gradient-to-t from-background/60 via-transparent via-30% to-transparent",
        ),
      ),
    h.div.class("z-30 flex flex-1 flex-col gap-4 p-4 lg:flex-row").children(
      h.div
        .class("flex flex-1 flex-col justify-between gap-y-8")
        .children(
          Logo(h),
          h.div
            .class("flex flex-col gap-y-4")
            .children(
              h.div
                .class("flex flex-row flex-wrap items-stretch gap-4")
                .children(
                  Metrics(h, { metrics }).class("w-fit"),
                  !isFrontpageEventLive(event) &&
                    launchesAt &&
                    Countdown(h, { props: { to: launchesAt } }),
                ),
              h.div
                .class(
                  "flex w-fit flex-row flex-wrap items-center gap-2 rounded-3xl bg-background/80 p-4",
                )
                .children(HeroLinks(h, { class: "rounded-2xl", onSearch })),
            ),
        ),
      // On a big screen the board fills the height of the hero instead of
      // making it higher, and scrolls.
      h.div
        .class("relative min-h-[640px] lg:min-h-0 lg:w-[520px]")
        .children(Leaderboards(h, { props: { event } })),
    ),
  );
};
