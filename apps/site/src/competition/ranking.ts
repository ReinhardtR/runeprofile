import { Array, Order, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  Competitor,
  type Competitor as CompetitorData,
} from "@runeprofile/contract/site/competitions";
import { listClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { formatDate } from "@runeprofile/ui/dates";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { formatAmount, formatNumber } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { type TipParts, Tips } from "@runeprofile/ui/tips";

import { PlayerName } from "../supporter/player-name.ts";
import { isOverall, metricIcon, unitOf } from "./metrics.ts";

const MOST = 5;

const Message = UiSchema.TaggedEnum({
  Expanded: { username: Schema.String },
  ClickedTakeOut: { username: Schema.String },
});
type H = Html.H<typeof Message.Type>;

const Events = UiSchema.TaggedEnum({ TookOut: { username: Schema.String } });

const NO_PROFILE = "no-profile-";

const Name = (h: H, tips: TipParts, competitor: CompetitorData) => {
  const { username, profile } = competitor;
  return profile
    ? PlayerName(h, {
        username,
        ...profile,
        rank: { icon: null },
        hasFace: true,
      }).class("max-w-full text-game-lg")
    : tips
        .trigger(h.button.id(h.id(NO_PROFILE, username)))
        .attr("type", "button")
        .class(
          // Below the names that have a face in front of them.
          "ml-10 min-w-0 cursor-default! truncate text-left font-runescape text-game-lg font-bold text-faint-foreground solid-text-shadow",
        )
        .children(username);
};

/** What someone gained most first, without what they didn't do. */
const gainsOf = (metrics: ReadonlyArray<string>, { gains }: CompetitorData) =>
  Array.sortWith(
    metrics.flatMap((name, i) => {
      const gained = gains[i] ?? 0;
      return gained > 0 ? [{ name, gained }] : [];
    }),
    ({ gained }) => gained,
    Order.flip(Order.Number),
  );

const Gains = (
  h: H,
  options: {
    readonly metrics: ReadonlyArray<string>;
    readonly competitor: CompetitorData;
    readonly isExpanded: boolean;
  },
) => {
  const { metrics, competitor, isExpanded } = options;
  const { username } = competitor;
  const gains = gainsOf(metrics, competitor);
  const shown =
    isExpanded || gains.length <= MOST ? gains : gains.slice(0, MOST - 1);
  const hidden = gains.length - shown.length;
  return (
    shown.length > 0 &&
    h.ul
      .attr("aria-label", `Gained by ${username}`)
      .class("flex flex-wrap items-center gap-x-4 gap-y-1")
      .children(
        shown.map(({ name, gained }) =>
          h.li
            .key(name)
            .attr("title", `${name}: ${formatNumber(gained)}`)
            .class("flex items-center gap-x-1.5")
            .children(
              GameIcon(h, { src: metricIcon(name), alt: name, size: 18 }),
              formatAmount(gained),
            ),
        ),
        hidden > 0 &&
          h.li.key("more").children(
            h.button
              .attrs({
                type: "button",
                "aria-label": `Show ${hidden} more of ${username}`,
              })
              .on("click", Message.Expanded({ username }))
              .class("-my-1.5 py-1.5 font-semibold text-link hover:underline")
              .children(`+${hidden}`),
          ),
      )
  );
};

const Remark = (h: H, competitor: CompetitorData, isProvisional: boolean) => {
  const { countedFrom, gained, isConfirmed } = competitor;
  const isUnsure = isProvisional && !isConfirmed && (gained ?? 0) > 0;
  return (
    (countedFrom !== null || isUnsure) &&
    h.div
      .class("flex flex-wrap items-center gap-x-3 gap-y-1")
      .children(
        countedFrom !== null &&
          h.span
            .class("text-xs text-faint-foreground")
            .children(`Counted from ${formatDate(countedFrom)}`),
        isUnsure && Tag(h, "Not checked yet"),
      )
  );
};

const Gained = (
  h: H,
  { gained }: CompetitorData,
  metrics: ReadonlyArray<string>,
) => {
  const unit = unitOf(metrics);
  return gained === null
    ? h.span.class("text-xs text-faint-foreground").children("No numbers")
    : h.span
        .attr("title", `${formatNumber(gained)} ${unit}`)
        .class("font-semibold whitespace-nowrap tabular-nums")
        .children(
          formatAmount(gained),
          h.span
            .class("font-medium text-muted-foreground")
            .children(` ${unit}`),
        );
};

/** Most gained first, and at the end who we have no numbers of. */
export const Ranking = Html.component({
  name: "Ranking",
  props: Schema.Struct({
    metrics: Schema.Array(Schema.String),
    players: Schema.Array(Competitor),
    isProvisional: Schema.Boolean,
    /** For staff. Left out for everyone else. */
    takingOut: Schema.optional(Schema.Struct({ isDisabled: Schema.Boolean })),
  }),
  model: Schema.Struct({ expanded: Schema.Array(Schema.String) }),
  message: Message,
  events: Events,
}).make({
  init: () => ({ expanded: [] }),
  update: {
    Expanded: ($, { username }) => ({
      expanded: [...$.model.expanded, username],
    }),
    ClickedTakeOut: ($, { username }) => $.emit(Events.TookOut({ username })),
  },
  view: (h, { expanded }) => {
    const { metrics, players, isProvisional, takingOut } = h.props;
    return Tips(h, {
      props: { closeOnClick: false },
      view: (tips) =>
        h.div.children(
          h.ol
            .attr("aria-label", isOverall(metrics) ? "Overall" : "Ranking")
            .class(listClass)
            .children(
              players.map((competitor) => {
                const { username, rank } = competitor;
                return (
                  h.li
                    .key(username)
                    // On a phone what they gained goes below their name.
                    .class(
                      "group grid min-h-15 grid-cols-[1.75rem_minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-1 px-3 py-2 sm:px-4 md:grid-cols-[1.75rem_15rem_minmax(0,1fr)_auto_auto]",
                    )
                    .children(
                      h.span
                        .class(
                          "text-right font-semibold tabular-nums",
                          rank !== null && rank <= 3
                            ? "text-mark"
                            : "text-faint-foreground",
                        )
                        .children(rank === null ? "–" : `${rank}`),
                      h.div
                        .class("flex min-w-0")
                        .children(Name(h, tips, competitor)),
                      h.div
                        .class("text-right md:col-start-4 md:row-start-1")
                        .children(Gained(h, competitor, metrics)),
                      h.div
                        .class(
                          "flex flex-wrap items-center gap-x-6 gap-y-1 max-md:col-start-2 md:col-start-3 md:row-start-1",
                          !takingOut && "max-md:col-span-2",
                        )
                        .children(
                          metrics.length > 1 &&
                            Gains(h, {
                              metrics,
                              competitor,
                              isExpanded: expanded.includes(username),
                            }),
                          Remark(h, competitor, isProvisional),
                        ),
                      takingOut &&
                        h.button
                          .attrs({
                            type: "button",
                            "aria-label": `Take out ${username}`,
                          })
                          .disabled(takingOut.isDisabled)
                          .on("click", Message.ClickedTakeOut({ username }))
                          .class(
                            buttonClass({
                              variant: "rowDanger",
                              size: "small",
                            }),
                            "-mr-2",
                          )
                          .children("Take out"),
                    )
                );
              }),
            ),
          tips
            .positioner(h.div)
            .children(tips.popup(h.div).children("No RuneProfile yet")),
        ),
    });
  },
});
