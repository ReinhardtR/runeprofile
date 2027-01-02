import combatAchievementsIcon from "#assets/icons/combat-achievements.png";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";
import { getCombatAchievementTierReached } from "@runeprofile/runescape";
import { caTierIcon } from "@runeprofile/ui/sprites";

import { PressAgain } from "../browser/early-press.ts";
import { brokenPart, page, preloading } from "../browser/page.ts";
import { LogCount } from "../collection-log/log-count.ts";
import {
  logProgress,
  ownedItems,
  progressClass,
} from "../collection-log/owned-items.ts";
import { clogRankAt } from "../collection-log/ranks.ts";
import { Panel, PanelCount } from "../components/panel.ts";
import { clogRankIcon } from "../components/sprites.ts";
import { CaFilterChanges, CaFilters } from "./combat-achievements/filters.ts";
import { caAccount, caProgress } from "./combat-achievements/progress.ts";
import { PlayerLog } from "./player-log.ts";
import { MainPanel as MainPanelName } from "./search.ts";

const CombatAchievements = page("CombatAchievements", () =>
  import("./combat-achievements/combat-achievements.ts").then(
    (module) => module.CombatAchievements,
  ),
);
const PreloadCombatAchievements = preloading(
  "PreloadCombatAchievements",
  CombatAchievements,
);

export const MainPanelEvents = UiSchema.TaggedEnum({
  SwitchedPanel: { panel: MainPanelName },
  PickedPage: { pageName: Schema.String },
  PickedBoss: { bossName: Schema.String },
  ChangedFilters: { changes: CaFilterChanges },
});

const CaCount = <M>(h: Html.H<M>, profile: Profile) => {
  const { completedCount, tasks } = caProgress(profile);
  const progress = { obtained: completedCount, total: tasks.length };
  const tierId = getCombatAchievementTierReached(
    profile.totalCombatAchievementPoints ?? 0,
    caAccount(profile),
  );
  return PanelCount(h, {
    icon: caTierIcon(`${tierId || 1}`),
    count: `${completedCount} / ${tasks.length}`,
    class:
      completedCount >= tasks.length ? "shimmer-text" : progressClass(progress),
  });
};

/** The big panel: the collection log or the combat achievements. */
export const MainPanel = Html.component({
  name: "MainPanel",
  props: Schema.Struct({
    profile: Profile,
    panel: MainPanelName,
    pageName: Schema.optional(Schema.String),
    filters: CaFilters,
  }),
  model: Schema.Null,
  message: MainPanelEvents,
  events: MainPanelEvents,
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { profile, panel, pageName, filters } = h.props;
    const theme = profile.perks?.panelTheme;
    const progress = logProgress(ownedItems(profile.items));
    const isClog = panel === "clog";

    return h.div
      .class("relative lg:w-full")
      .onMount(PressAgain())
      .children(
        isClog
          ? Panel(h, { name: "clog", theme, title: [LogCount(h, progress)] })
              .key("clog")
              .class(
                "@container text-osrs-orange max-lg:flex max-lg:h-auto max-lg:min-h-[353px] lg:h-[480px] lg:w-full",
              )
              .children(
                PlayerLog(h, {
                  props: { profile, pageName },
                  onEmit: (event) => event,
                }),
              )
          : Panel(h, { name: "cas", theme, title: [CaCount(h, profile)] })
              .key("cas")
              .class("@container text-osrs-orange lg:h-[480px] lg:w-full")
              .children(
                CombatAchievements(h, {
                  props: { profile, filters },
                  onEmit: (event) => event,
                  fallback: brokenPart(h, CombatAchievements),
                }),
              ),
        h.button
          .onMount(PreloadCombatAchievements())
          .attrs({
            type: "button",
            "aria-label": isClog
              ? "View combat achievements"
              : "View collection log",
          })
          .on(
            "click",
            MainPanelEvents.SwitchedPanel({ panel: isClog ? "cas" : "clog" }),
          )
          .class(
            "absolute -top-[14px] left-4 z-30 flex h-7 cursor-pointer items-center gap-1 px-1.5 font-runescape text-sm text-osrs-orange brightness-75 drop-shadow-game solid-text-shadow hover:brightness-100 lg:left-auto lg:right-4",
          )
          .children(
            h.span
              .class("hidden lg:inline")
              .children(isClog ? "View CAs" : "View Clog"),
            h.img
              .attrs({
                src: isClog
                  ? combatAchievementsIcon
                  : clogRankIcon(clogRankAt(progress.obtained)),
                alt: "",
              })
              .class("size-6 object-contain"),
          ),
      );
  },
});
