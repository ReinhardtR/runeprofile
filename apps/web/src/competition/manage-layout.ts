import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";
import { KeepPlace } from "@runeprofile/ui/keep-place";

import { AppRoute } from "../routes.ts";
import { BetaTag } from "./beta-tag.ts";
import { CompetitionLayout } from "./competition-layout.ts";

/** A page about one competition, with the way back to the others. */
export const ManageLayout = <
  M,
  const C extends View.Children<M>,
  const A extends View.Children<M> = readonly [],
>(
  h: Html.H<M>,
  options: {
    readonly clanName: string;
    readonly title: string;
    /** Next to the title. */
    readonly actions?: A;
    readonly children: C;
  },
) => {
  const { clanName, title, actions, children } = options;
  return CompetitionLayout(h, [
    h.div
      .class("flex flex-col gap-y-6")
      .onMount(KeepPlace())
      .children(
        h.header
          .class("flex flex-wrap items-end justify-between gap-x-6 gap-y-3")
          .children(
            h.div
              .class("min-w-0")
              .children(
                h.div
                  .class("flex items-center gap-2")
                  .children(
                    h.a
                      .attr("href", AppRoute.ManageCompetitions.href())
                      .class(linkClass, "font-semibold")
                      .children(`${clanName} competitions`),
                    BetaTag(h),
                  ),
                h.h1
                  .class("mt-1 text-page text-mark [overflow-wrap:anywhere]")
                  .children(title),
              ),
            actions && h.div.class("flex flex-wrap gap-2").children(actions),
          ),
        children,
      ),
  ]);
};
