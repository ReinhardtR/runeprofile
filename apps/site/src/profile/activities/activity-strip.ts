import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Tips } from "@runeprofile/ui/tips";

import { Activity } from "../../activities/activity.ts";
import { storyOf } from "../../activities/stories.ts";
import { StoryCell, StoryTip } from "../../activities/story-cell.ts";
import { itemAtlasQuery } from "../../api/item-atlas.ts";
import { Panel } from "../../components/panel.ts";
import { PanelTheme } from "../../supporter/cosmetics.ts";

/** The ten latest in a row, or all of them in a grid on a narrow screen. */
export const ActivityStrip = Html.component({
  name: "ActivityStrip",
  props: Schema.Struct({
    title: Schema.String,
    activities: Schema.Array(Activity),
    itemSize: Schema.Finite,
    theme: Schema.optional(PanelTheme),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { atlas: itemAtlasQuery },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { title, activities, itemSize, theme } = h.props;
    const { atlas } = h.queries;
    const cells = activities.flatMap((activity, index) => {
      const story = storyOf(activity);
      return story ? [{ id: h.id("cell", `${index}`), activity, story }] : [];
    });
    const panel = Panel(h, { name: title, theme, title: [title] }).class(
      "xl:h-24 xl:w-full",
    );
    if (cells.length === 0) {
      return panel.children(
        h.p
          .class(
            "flex h-full items-center justify-center text-game-lg text-osrs-gray",
          )
          .children("None tracked yet"),
      );
    }

    return Tips(h, {
      // A tap shows the story, and there is nothing else a click could do.
      props: { closeOnClick: false },
      view: (tips) =>
        panel.children(
          h.ul
            .class(
              "grid h-full grid-cols-3 content-evenly items-center justify-items-center px-1 xl:grid-cols-10 xl:[&>:nth-child(n+11)]:hidden",
            )
            .children(
              cells.map((cell) =>
                h.li
                  .key(cell.id)
                  .children(StoryCell(h, tips, { ...cell, atlas, itemSize })),
              ),
            ),
          StoryTip(h, tips, cells),
        ),
    });
  },
});
