import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GroupMember } from "@runeprofile/contract/site/groups";
import { MAX_LOOKED_UP } from "@runeprofile/contract/site/hiscores";
import { Username } from "@runeprofile/contract/site/players";
import { withCommas } from "@runeprofile/ui/numbers";
import { Tips } from "@runeprofile/ui/tips";

import { itemAtlasQuery } from "../api/item-atlas.ts";
import { ItemGrid } from "../collection-log/item-grid.ts";
import { LogCount } from "../collection-log/log-count.ts";
import { LogView } from "../collection-log/log-view.ts";
import {
  findPage,
  logProgress,
  ownedItems,
} from "../collection-log/owned-items.ts";
import { type Detail, DetailList } from "../components/detail-list.ts";
import { Panel } from "../components/panel.ts";
import { GetGroupHiscores } from "./queries.ts";
import {
  type Share,
  favoritePage,
  itemShares,
  killCountShares,
  sharedItems,
} from "./shared-log.ts";

const UNKNOWN = "?";

/** Not for the placeholder of someone who waits for their name. */
const canBeOnHiscores = Schema.is(Username);

const detailOf = ({ username, count }: Share): Detail => ({
  label: username,
  value: count === null ? UNKNOWN : withCommas(count),
});

const KillCounts = <M>(
  h: Html.H<M>,
  killCounts: ReturnType<typeof killCountShares>,
) =>
  Tips(h, {
    key: "kill-counts",
    props: {},
    view: (tips) => {
      const lines = killCounts.map(({ label, shares }) => ({
        id: h.id("kill-count", label),
        label,
        value: shares.some(({ count }) => count !== null)
          ? withCommas(
              shares.reduce((total, { count }) => total + (count ?? 0), 0),
            )
          : UNKNOWN,
        shares,
      }));
      const shown = lines.find(({ id }) => id === tips.shownId);
      return h.div.children(
        lines.map(({ id, label, value }) =>
          tips
            .trigger(h.button.key(label).id(id))
            .attrs({ type: "button", tabindex: "-1" })
            .class("block cursor-default text-left leading-none")
            .children(
              `${label}: `,
              h.span
                .class(value === UNKNOWN ? "text-osrs-gray" : "text-osrs-white")
                .children(value),
            ),
        ),
        tips
          .positioner(h.div)
          .children(
            shown &&
              tips
                .popup(h.div)
                .children(
                  DetailList(h, [shown, ...shown.shares.map(detailOf)]),
                ),
          ),
      );
    },
  });

const Message = UiSchema.TaggedEnum({ Picked: { pageName: Schema.String } });

/** The collection logs of all members in one, showing who has what. */
export const GroupLog = Html.component({
  name: "GroupLog",
  props: Schema.Struct({
    members: Schema.Array(GroupMember),
    /** Only where it starts. */
    pageName: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ pageName: Schema.String }),
  message: Message,
  queries: {
    atlas: itemAtlasQuery,
    hiscores: {
      query: GetGroupHiscores,
      args: ({ props }) => {
        const usernames = props.members
          .map(({ username }) => username)
          .filter(canBeOnHiscores)
          .slice(0, MAX_LOOKED_UP);
        return usernames.length === 0
          ? undefined
          : { payload: { usernames, leaderboard: "normal" as const } };
      },
    },
  },
}).make({
  init: ({ props }) => ({
    pageName: props.pageName || favoritePage(props.members) || "",
  }),
  update: { Picked: (_, { pageName }) => ({ pageName }) },
  view: (h, { pageName }) => {
    const { members } = h.props;
    const selected = findPage(pageName);
    if (!selected) return h.div;

    const { page } = selected;
    const items = sharedItems(members);
    const owned = ownedItems(items);
    const hiscores = Option.getOrElse(
      AsyncResult.value(h.queries.hiscores),
      () => ({}),
    );
    return Panel(h, {
      name: "clog",
      theme: undefined,
      title: [LogCount(h, logProgress(owned))],
    })
      .class(
        "@container flex text-osrs-orange max-md:mx-auto max-md:h-auto max-md:min-h-[353px] md:h-[480px] md:w-full",
      )
      .children(
        LogView(h, {
          props: { pageName: page.name, items },
          onEmit: ({ pageName }) => Message.Picked({ pageName }),
          slots: {
            counts: KillCounts(h, killCountShares(page, hiscores)),
            grid: ItemGrid(h, {
              page,
              owned,
              atlas: h.queries.atlas,
              sharesOf: (id) => itemShares(members, id)?.map(detailOf),
            }),
          },
        }),
      );
  },
});
