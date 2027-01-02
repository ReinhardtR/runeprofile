import combatAchievementsIcon from "#assets/icons/combat-achievements-small.png";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";
import {
  COLLECTION_LOG_TO_CA_BOSS_MAP,
  COMBAT_ACHIEVEMENT_BOSSES,
  getHiscoreLeaderboardForAccountType,
} from "@runeprofile/runescape";
import { Tips } from "@runeprofile/ui/tips";

import { itemAtlasQuery } from "../api/item-atlas.ts";
import { ItemGrid } from "../collection-log/item-grid.ts";
import { KillCounts, pageKillCounts } from "../collection-log/kill-counts.ts";
import { LogView } from "../collection-log/log-view.ts";
import {
  type OwnedItems,
  findPage,
  ownedItems,
} from "../collection-log/owned-items.ts";
import {
  ExtraPersonalBests,
  PersonalBests,
} from "../collection-log/personal-bests.ts";
import type { Hiscores } from "./queries.ts";
import { GetHiscores } from "./queries.ts";

/** With fewer items than this the log was most likely never synced. */
const MIN_ITEMS_FOR_LUCK = 10;

export const PlayerLogEvents = UiSchema.TaggedEnum({
  PickedPage: { pageName: Schema.String },
  PickedBoss: { bossName: Schema.String },
});

const bossOf = (pageName: string) => {
  const bossName = COLLECTION_LOG_TO_CA_BOSS_MAP[pageName] ?? pageName;
  return COMBAT_ACHIEVEMENT_BOSSES.find((boss) => boss === bossName);
};

const luckKillCounts = (owned: OwnedItems, hiscores: Hiscores | undefined) =>
  owned.size < MIN_ITEMS_FOR_LUCK
    ? undefined
    : new Map(
        hiscores?.activities
          .filter(({ score }) => score > 0)
          .map(({ name, score }) => [name, score]),
      );

const BossButton = (h: Html.H<typeof PlayerLogEvents.Type>, bossName: string) =>
  Tips(h, {
    key: "boss",
    props: {},
    view: (tips) =>
      h.div.class("absolute right-1 top-1 hidden @xl:block").children(
        tips
          .trigger(h.button.id(h.id("boss")))
          .attrs({
            type: "button",
            "aria-label": `View ${bossName} combat achievements`,
          })
          .class(
            "osrs-plate flex h-7 w-16 cursor-pointer items-center justify-center",
          )
          .on("click", PlayerLogEvents.PickedBoss({ bossName }))
          .children(
            h.img
              .attrs({ src: combatAchievementsIcon, alt: "" })
              .class("size-5 max-w-none"),
          ),
        tips
          .positioner(h.div)
          .children(tips.popup(h.div).children("View Combat Achievements")),
      ),
  });

/** The collection log of a player, open on one page. */
export const PlayerLog = Html.component({
  name: "PlayerLog",
  props: Schema.Struct({
    profile: Profile,
    pageName: Schema.optional(Schema.String),
  }),
  model: Schema.Null,
  message: PlayerLogEvents,
  events: PlayerLogEvents,
  queries: {
    atlas: itemAtlasQuery,
    hiscores: {
      query: GetHiscores,
      args: ({ props: { profile } }) => ({
        params: {
          username: profile.username,
          leaderboard: getHiscoreLeaderboardForAccountType(
            profile.accountType.id,
          ),
        },
      }),
      restore: false,
    },
  },
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { profile, pageName } = h.props;
    const selected = findPage(pageName, profile.defaultClogPage);
    if (!selected) return h.div;

    const { page } = selected;
    const owned = ownedItems(profile.items);
    const hiscores = Option.getOrUndefined(
      AsyncResult.value(h.queries.hiscores),
    );

    const personalBests = profile.personalBests.filter(
      (personalBest) => personalBest.page === page.name,
    );
    const bossName = bossOf(page.name);

    return LogView(h, {
      props: { pageName: page.name, items: profile.items },
      onEmit: ({ pageName }) => PlayerLogEvents.PickedPage({ pageName }),
      slots: {
        counts: h.div(
          KillCounts(
            h,
            pageKillCounts({
              page,
              hiscores,
              fromPlugin: profile.nonHiscoreKillCounts,
            }),
          ),
          PersonalBests(
            h,
            personalBests.filter(({ extra }) => !extra),
          ),
          bossName && BossButton(h, bossName),
        ),
        extra: ExtraPersonalBests(h, {
          page: page.name,
          personalBests: personalBests.filter(({ extra }) => extra),
          table: profile.personalBestTables.find(
            (table) => table.page === page.name,
          ),
        }),
        grid: ItemGrid(h, {
          page,
          owned,
          atlas: h.queries.atlas,
          killCounts: luckKillCounts(owned, hiscores),
        }),
      },
    });
  },
});
