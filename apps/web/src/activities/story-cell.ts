import type { Html } from "effect/ui/html";

import { formatRelativeTime } from "@runeprofile/ui/dates";
import type { TipParts } from "@runeprofile/ui/tips";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { newTab, wikiUrl } from "../components/external-links.ts";
import { WikiLink } from "../components/wiki-link.ts";
import { ActivityPicture } from "./activity-picture.ts";
import type { Activity } from "./activity.ts";
import { PlainSentence, thingsIn } from "./phrases.ts";
import type { Story } from "./stories.ts";

const CELL = "flex flex-col items-center hover:brightness-125";

interface StoryOptions {
  /** Unique on the page. */
  readonly id: string;
  readonly activity: Activity;
  readonly story: Story;
}

const wikiPageOf = (story: Story) =>
  thingsIn(story.sentence).find(({ isLinked }) => isLinked)?.thing;

/** The picture of an activity, that tells its story in a tooltip. */
export const StoryCell = <M>(
  h: Html.H<M>,
  tips: TipParts,
  options: StoryOptions & {
    readonly atlas: ItemAtlasResult;
    readonly itemSize: number;
  },
) => {
  const { id, activity, story, atlas, itemSize } = options;
  const wikiPage = wikiPageOf(story);
  const isMilestone = thingsIn(story.sentence).some(
    ({ isMilestone }) => isMilestone,
  );
  const content = [
    h.span
      .class("flex items-center justify-center drop-shadow-solid")
      .children(
        ActivityPicture(h, { activity, atlas, itemSize, iconSize: 36 }),
      ),
    h.span.class("sr-only").children(PlainSentence(h, story.sentence)),
    " ",
    story.label &&
      h.span
        .class("text-osrs-orange", isMilestone && "shimmer-text")
        .children(story.label),
  ];
  return wikiPage
    ? tips
        .trigger(h.a.id(id))
        .attrs({ href: wikiUrl(wikiPage), ...newTab })
        .class(CELL)
        .children(content)
    : tips
        .trigger(h.button.id(id))
        .attr("type", "button")
        .class(CELL, "cursor-default")
        .children(content);
};

/** The tooltip of whichever of the cells is pointed at, or tapped. */
export const StoryTip = <M>(
  h: Html.H<M>,
  tips: TipParts,
  cells: ReadonlyArray<StoryOptions>,
) => {
  const shown = cells.find(({ id }) => id === tips.shownId);
  const wikiPage = shown && tips.isTapped && wikiPageOf(shown.story);
  return tips.positioner(h.div).children(
    shown &&
      tips
        .popup(h.div)
        .class("max-w-[300px]")
        .children(
          h.p
            .class("text-sm font-semibold")
            .children(PlainSentence(h, shown.story.sentence)),
          shown.story.note &&
            h.p
              .class("mt-1 text-xs text-muted-foreground")
              .children(shown.story.note),
          h.p
            .class("mt-1 text-xs text-muted-foreground")
            .children(formatRelativeTime(shown.activity.createdAt)),
          wikiPage && WikiLink(h, wikiPage),
        ),
  );
};
