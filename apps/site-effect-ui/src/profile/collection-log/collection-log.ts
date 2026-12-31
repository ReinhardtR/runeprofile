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

import { itemAtlasQuery } from "../../api/item-atlas.ts";
import { Tips } from "../../components/tips.ts";
import type { Hiscores } from "../queries.ts";
import { GetHiscores } from "../queries.ts";
import { ItemGrid } from "./item-grid.ts";
import { KillCounts, pageKillCounts } from "./kill-counts.ts";
import {
  type LogPage,
  type OwnedItems,
  findPage,
  ownedItems,
  pageProgress,
  progressClass,
} from "./owned-items.ts";
import { PageList, TabList } from "./page-list.ts";
import { PageSelect } from "./page-select.ts";
import { ExtraPersonalBests, PersonalBests } from "./personal-bests.ts";

/** With fewer items than this the log was most likely never synced. */
const MIN_ITEMS_FOR_LUCK = 10;

export const CollectionLogEvents = UiSchema.TaggedEnum({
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

const BossButton = (
  h: Html.H<typeof CollectionLogEvents.Type>,
  bossName: string,
) =>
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
          .on("click", CollectionLogEvents.PickedBoss({ bossName }))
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

const PageHeader = (
  h: Html.H<typeof CollectionLogEvents.Type>,
  options: {
    readonly profile: Profile;
    readonly page: LogPage["page"];
    readonly owned: OwnedItems;
    readonly hiscores: Hiscores | undefined;
  },
) => {
  const { profile, page, owned, hiscores } = options;
  const progress = pageProgress(page, owned);
  const personalBests = profile.personalBests.filter(
    (personalBest) => personalBest.page === page.name,
  );
  const bossName = bossOf(page.name);

  return h.header
    .class("relative border-b-2 border-osrs-groove p-1 text-xl leading-none")
    .children(
      h.h3
        .class("hidden text-2xl font-bold leading-none @xl:block")
        .children(page.name),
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
      h.div.class("flex items-center justify-between").children(
        h.p(
          "Obtained: ",
          h.span
            .class(progressClass(progress) ?? "text-osrs-yellow")
            .children(`${progress.obtained}/${progress.total}`),
        ),
        ExtraPersonalBests(h, {
          page: page.name,
          personalBests: personalBests.filter(({ extra }) => extra),
          table: profile.personalBestTables.find(
            (table) => table.page === page.name,
          ),
        }),
      ),
      bossName && BossButton(h, bossName),
    );
};

/** The collection log of a player, open on one page. */
export const CollectionLog = Html.component({
  name: "CollectionLog",
  props: Schema.Struct({ profile: Profile, pageName: Schema.String }),
  model: Schema.Null,
  message: CollectionLogEvents,
  events: CollectionLogEvents,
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
    const selected = findPage(pageName);
    if (!selected) return h.div;

    const { page } = selected;
    const owned = ownedItems(profile.items);
    const hiscores = Option.getOrUndefined(
      AsyncResult.value(h.queries.hiscores),
    );
    const onPick = (pageName: string) =>
      CollectionLogEvents.PickedPage({ pageName });

    return h.div
      .class(
        "flex min-w-0 flex-1 flex-col px-1.5 pb-1 pt-2 lg:h-full @xl:px-0 @xl:pb-0 @xl:pt-0.5",
      )
      .children(
        PageSelect(h, {
          props: { pageName: page.name, items: profile.items },
          onEmit: ({ pageName }) => onPick(pageName),
        }),
        TabList(h, { selected, onPick }),
        h.div
          .class(
            "flex min-h-0 flex-1 border-2 border-osrs-groove @xl:border-x-0 @xl:border-b-0",
          )
          .children(
            PageList(h, { selected, owned, onPick }),
            h.div
              .class(
                "flex min-w-0 flex-1 flex-col border-osrs-groove @xl:border-l-2",
              )
              .children(
                PageHeader(h, { profile, page, owned, hiscores }),
                ItemGrid(h, {
                  page,
                  owned,
                  atlas: h.queries.atlas,
                  killCounts: luckKillCounts(owned, hiscores),
                }),
              ),
          ),
      );
  },
});
