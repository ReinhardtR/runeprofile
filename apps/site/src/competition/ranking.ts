import { Array, Order, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  Competitor,
  ManagedCompetitor,
} from "@runeprofile/contract/site/competitions";
import { listClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { formatDate } from "@runeprofile/ui/dates";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { formatAmount, formatNumber } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { type TipParts, Tips } from "@runeprofile/ui/tips";

import { NoProfileTip, noProfileClass } from "../clan/without-profile.ts";
import { PlayerName } from "../supporter/player-name.ts";
import { metricIcon, unitFor } from "./metrics.ts";

const MOST = 4;

const Message = UiSchema.TaggedEnum({
  Toggled: { username: Schema.String },
  ClickedTakeOut: { username: Schema.String },
});
type H = Html.H<typeof Message.Type>;

const Events = UiSchema.TaggedEnum({ TookOut: { username: Schema.String } });

const NO_PROFILE = "no-profile-";

const Ranked = Schema.Struct({
  ...Competitor.fields,
  /** For staff, when they came in under another name. */
  formerName: Schema.optional(ManagedCompetitor.fields.formerName),
});
interface Ranked extends Schema.Schema.Type<typeof Ranked> {}

const Name = (h: H, tips: TipParts, competitor: Ranked) => {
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
          noProfileClass,
          "ml-10 min-w-0 truncate text-left text-game-lg",
        )
        .children(username);
};

/** What someone gained most first, without what they didn't do. */
const gainsOf = (metrics: ReadonlyArray<string>, { gains }: Ranked) =>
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
    readonly competitor: Ranked;
    readonly isExpanded: boolean;
  },
) => {
  const { metrics, competitor, isExpanded } = options;
  const { username } = competitor;
  const gains = gainsOf(metrics, competitor);
  const shown = isExpanded ? gains : gains.slice(0, MOST);
  const hidden = gains.length - shown.length;
  return (
    shown.length > 0 &&
    h.ul
      .attr("aria-label", `Gained by ${username}`)
      // In columns, so that the same place is below each other in every row.
      .class(
        "flex flex-wrap items-center gap-x-1 gap-y-1 tabular-nums sm:gap-x-2 lg:min-w-(--gains)",
      )
      .style({
        "--gains": `${Math.min(metrics.length, MOST) * 4.5 + (metrics.length > MOST ? 2 : 0)}rem`,
      })
      .children(
        shown.map(({ name, gained }) =>
          h.li
            .key(name)
            .attr("title", `${name}: ${formatNumber(gained)}`)
            .class(
              "flex min-w-15 items-center gap-x-1 sm:min-w-16 sm:gap-x-1.5",
            )
            .children(
              GameIcon(h, { src: metricIcon(name), alt: name, size: 18 }),
              formatAmount(gained),
            ),
        ),
        gains.length > MOST &&
          h.li.key("more").children(
            h.button
              .attrs({
                type: "button",
                "aria-label": isExpanded
                  ? `Show less of ${username}`
                  : `Show ${hidden} more of ${username}`,
              })
              .on("click", Message.Toggled({ username }))
              .class(
                "-my-1.5 min-w-6 py-1.5 text-left font-semibold text-link hover:underline",
              )
              .children(isExpanded ? "Less" : `+${hidden}`),
          ),
      )
  );
};

const Remark = (h: H, competitor: Ranked, isProvisional: boolean) => {
  const { countedFrom, formerName = null, gained, isConfirmed } = competitor;
  const isUnsure = isProvisional && !isConfirmed && (gained ?? 0) > 0;
  return (
    (countedFrom !== null || formerName !== null || isUnsure) &&
    h.div
      .class("flex flex-wrap items-center gap-x-3 gap-y-1 max-lg:basis-full")
      .children(
        countedFrom !== null &&
          h.span
            .class("text-xs text-faint-foreground")
            .children(`Counted from ${formatDate(countedFrom)}`),
        formerName !== null && Tag(h, `Was ${formerName}`, "warning"),
        isUnsure && Tag(h, "Not checked yet"),
      )
  );
};

/** Nearest above them, without who has the same. */
const aheadOf = (
  players: ReadonlyArray<Ranked>,
  index: number,
): { readonly username: string; readonly by: number } | undefined => {
  const gained = players[index]?.gained ?? 0;
  const ahead =
    gained > 0 &&
    players.slice(0, index).findLast((player) => (player.gained ?? 0) > gained);
  return ahead
    ? { username: ahead.username, by: (ahead.gained ?? 0) - gained }
    : undefined;
};

const Gained = (
  h: H,
  options: {
    readonly gained: number | null;
    readonly ahead: ReturnType<typeof aheadOf>;
    readonly metrics: ReadonlyArray<string>;
  },
) => {
  const { gained, ahead, metrics } = options;
  if (gained === null) {
    return h.span.class("text-xs text-faint-foreground").children("No numbers");
  }
  const unit = unitFor(gained, metrics);
  return h.div.class("whitespace-nowrap").children(
    h.p
      .attr("title", `${formatNumber(gained)} ${unit}`)
      .class("font-semibold tabular-nums")
      .children(
        formatAmount(gained),
        h.span.class("font-medium text-muted-foreground").children(` ${unit}`),
      ),
    ahead &&
      h.p.class("text-xs text-muted-foreground").children(
        `${formatAmount(ahead.by)} behind`,
        // There is no room for a long name on a phone.
        h.span.class("max-sm:hidden").children(` ${ahead.username}`),
      ),
  );
};

/**
 * As long as what they gained, next to whoever gained most. It ends below the
 * name and the numbers, and fades behind them, as it can end anywhere.
 */
const Bar = (h: H, gained: number | null, most: number) =>
  gained !== null &&
  gained > 0 &&
  h.div
    .attr("aria-hidden", "true")
    .class(
      "absolute inset-y-0 left-0 min-w-1 bg-linear-to-r from-picked/0 via-picked/80 via-[max(50%,calc(100%-4rem))]",
      gained < most ? "to-picked/0" : "to-picked/80",
    )
    .style({ width: `${(gained / most) * 100}%` })
    .children(
      h.div.class(
        "absolute inset-x-0 bottom-0 h-0.5 bg-linear-to-r from-primary/0 to-primary",
      ),
    );

/** Most gained first, and at the end who we have no numbers of. */
export const Ranking = Html.component({
  name: "Ranking",
  props: Schema.Struct({
    metrics: Schema.Array(Schema.String),
    players: Schema.Array(Ranked),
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
    Toggled: ($, { username }) => ({
      expanded: $.model.expanded.includes(username)
        ? $.model.expanded.filter((name) => name !== username)
        : [...$.model.expanded, username],
    }),
    ClickedTakeOut: ($, { username }) => $.emit(Events.TookOut({ username })),
  },
  view: (h, { expanded }) => {
    const { metrics, players, isProvisional, takingOut } = h.props;
    const most = players[0]?.gained ?? 0;
    return Tips(h, {
      props: { closeOnClick: false },
      view: (tips) =>
        h.div.children(
          h.h2
            .class(takingOut ? "mb-2 text-title" : "sr-only")
            .children("Ranking"),
          h.ol
            .attr("aria-label", "Ranking")
            .class(listClass, "overflow-hidden")
            .children(
              players.map((competitor, index) => {
                const { username, rank } = competitor;
                return (
                  h.li
                    .key(username)
                    // On a phone what they gained goes below their name.
                    .class(
                      "group relative isolate grid min-h-15 grid-cols-[1.75rem_minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-1 px-3 py-2 sm:px-4 md:grid-cols-[1.75rem_15rem_minmax(0,1fr)_auto_auto]",
                    )
                    .children(
                      Bar(h, competitor.gained, most),
                      h.span
                        .class(
                          "relative text-right font-semibold tabular-nums",
                          rank !== null && rank <= 3
                            ? "text-mark"
                            : "text-faint-foreground",
                        )
                        .children(rank === null ? "–" : `${rank}`),
                      h.div
                        .class("relative flex min-w-0")
                        .children(Name(h, tips, competitor)),
                      h.div
                        .class(
                          "relative text-right md:col-start-4 md:row-start-1",
                        )
                        .children(
                          Gained(h, {
                            gained: competitor.gained,
                            ahead: aheadOf(players, index),
                            metrics,
                          }),
                        ),
                      h.div
                        .class(
                          "relative flex flex-wrap items-center gap-x-4 gap-y-1 max-md:col-start-2 md:col-start-3 md:row-start-1",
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
                            "relative -mr-2",
                          )
                          .children("Take out"),
                    )
                );
              }),
            ),
          NoProfileTip(h, tips),
        ),
    });
  },
});
