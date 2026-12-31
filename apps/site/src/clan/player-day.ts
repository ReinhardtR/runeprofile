import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ClanActivity } from "@runeprofile/contract/site/clans";

import { StoryCell, StoryTip } from "../activities/story-cell.ts";
import { itemAtlasQuery } from "../api/item-atlas.ts";
import { Tips } from "../components/tips.ts";
import { formatDate, formatRelativeTime } from "../format/dates.ts";
import { PlayerName } from "../supporter/player-name.ts";
import { dayEntries } from "./day-entries.ts";

const MAX_ICONS = 11;

const Message = UiSchema.TaggedEnum({ Expanded: {} });

/** Who on the left, everything they did that day on the right. */
export const PlayerDay = Html.component({
  name: "PlayerDay",
  props: Schema.Struct({ activities: Schema.NonEmptyArray(ClanActivity) }),
  model: Schema.Struct({ isExpanded: Schema.Boolean }),
  message: Message,
  queries: { atlas: itemAtlasQuery },
}).make({
  init: () => ({ isExpanded: false }),
  update: { Expanded: () => ({ isExpanded: true }) },
  view: (h, { isExpanded }) => {
    const { activities } = h.props;
    const { account, createdAt } = activities[0];
    const cells = dayEntries(activities).map((entry) => ({
      ...entry,
      id: h.id("cell", entry.activity.id),
    }));
    const shown =
      isExpanded || cells.length <= MAX_ICONS
        ? cells
        : cells.slice(0, MAX_ICONS - 1);
    const hidden = cells.length - shown.length;
    const Time = () =>
      h.time
        .attr("title", formatDate(createdAt))
        .class("shrink-0 whitespace-nowrap text-xs text-muted-foreground")
        .children(formatRelativeTime(createdAt));

    return Tips(h, {
      props: { closeOnClick: false },
      view: (tips) =>
        h.div
          .class(
            "flex min-h-[60px] items-center gap-x-6 gap-y-1.5 px-4 py-2 max-sm:flex-col max-sm:items-stretch",
          )
          .children(
            h.div
              .class("flex shrink-0 items-center justify-between sm:w-56")
              .children(
                PlayerName(h, {
                  ...account,
                  rank: { icon: account.clanIcon },
                  hasFace: true,
                }).class("max-w-full text-xl"),
                h.span.class("sm:hidden").children(Time()),
              ),
            h.ul
              .class(
                "flex flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 font-runescape solid-text-shadow",
              )
              .children(
                shown.map((cell) =>
                  h.li
                    .key(cell.id)
                    .class("flex min-w-[46px] justify-center")
                    .children(
                      StoryCell(h, tips, {
                        ...cell,
                        atlas: h.queries.atlas,
                        itemSize: 36,
                      }),
                    ),
                ),
                hidden > 0 &&
                  h.li.children(
                    h.button
                      .attrs({
                        type: "button",
                        "aria-label": `Show ${hidden} more of ${account.username} on ${formatDate(createdAt)}`,
                      })
                      .on("click", Message.Expanded())
                      .class(
                        "h-9 min-w-[46px] cursor-pointer text-lg text-osrs-yellow hover:brightness-125",
                      )
                      .children(`+${hidden}`),
                  ),
              ),
            h.span.class("max-sm:hidden").children(Time()),
            StoryTip(h, tips, shown),
          ),
    });
  },
});
