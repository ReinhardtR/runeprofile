import type { Html } from "effect/ui/html";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { newTab, wikiUrl } from "../components/external-links.ts";
import type { TipParts } from "../components/tips.ts";
import { formatRelativeTime } from "../format/dates.ts";
import { ActivityPicture } from "./activity-picture.ts";
import type { Activity } from "./activity.ts";
import { PhraseText } from "./phrases.ts";
import type { Story } from "./stories.ts";

const CELL = "flex flex-col items-center hover:brightness-125";

interface StoryOptions {
  /** Unique on the page. */
  readonly id: string;
  readonly activity: Activity;
  readonly story: Story;
}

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
  const content = [
    h.span
      .class("flex items-center justify-center drop-shadow-solid-sm")
      .children(
        ActivityPicture(h, { activity, atlas, itemSize, iconSize: 36 }),
      ),
    h.span
      .class("sr-only")
      .children(story.sentence.map((phrase) => PhraseText(h, phrase))),
    story.label &&
      h.span
        .class("text-osrs-orange", story.isMilestone && "shimmer-text")
        .children(story.label),
  ];
  return story.wikiPage
    ? tips
        .trigger(h.a.id(id))
        .attrs({ href: wikiUrl(story.wikiPage), ...newTab })
        .class(CELL)
        .children(content)
    : tips
        .trigger(h.button.id(id))
        .attr("type", "button")
        .class(CELL, "cursor-default")
        .children(content);
};

/** The tooltip of whichever of the cells is pointed at. */
export const StoryTip = <M>(
  h: Html.H<M>,
  tips: TipParts,
  cells: ReadonlyArray<StoryOptions>,
) => {
  const shown = cells.find(({ id }) => id === tips.shownId);
  return tips.positioner(h.div).children(
    shown &&
      tips
        .popup(h.div)
        .class("max-w-[300px]")
        .children(
          h.p
            .class("text-sm font-semibold")
            .children(
              shown.story.sentence.map((phrase) => PhraseText(h, phrase)),
            ),
          shown.story.note &&
            h.p
              .class("mt-1 text-xs text-muted-foreground")
              .children(shown.story.note),
          h.p
            .class("mt-1 text-xs text-muted-foreground")
            .children(formatRelativeTime(shown.activity.createdAt)),
        ),
  );
};
