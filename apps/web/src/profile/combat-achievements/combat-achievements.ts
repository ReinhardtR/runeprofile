import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";
import {
  COMBAT_ACHIEVEMENT_TASKS,
  getCombatAchievementTierThresholds,
} from "@runeprofile/runescape";
import { CheckIcon } from "@runeprofile/ui/icons";

import { ProgressBar } from "../../components/progress-bar.ts";
import { BossList } from "./boss-list.ts";
import { CaFilterChanges, CaFilters } from "./filters.ts";
import { caAccount, caProgress } from "./progress.ts";
import { TaskFilters } from "./task-filters.ts";
import { TaskList } from "./task-list.ts";

const Message = UiSchema.TaggedEnum({
  TypedBoss: { query: Schema.String },
  Picked: { changes: CaFilterChanges },
});

export const CombatAchievementsEvents = UiSchema.TaggedEnum({
  ChangedFilters: { changes: CaFilterChanges },
});

/**
 * Tier counts have been synced for longer than individual tasks have, so an old
 * profile can have completions without saying which ones.
 */
const isMissingTasks = (profile: Profile) =>
  !profile.combatAchievementVarps &&
  profile.combatAchievementTiers.some(
    ({ completedCount }) => completedCount > 0,
  );

const MissingTasks = <M>(h: Html.H<M>) =>
  h.div
    .class("flex h-full items-center justify-center bg-black/90 p-8")
    .children(
      h.p
        .class("max-w-[320px] text-center text-[22px] leading-snug")
        .children(
          "This profile was last updated before individual task tracking was added. Update via the RuneLite plugin to view tasks.",
        ),
    );

/** The monster comes from the URL, and only this panel has the list of them. */
const knownFilters = (filters: CaFilters): CaFilters =>
  COMBAT_ACHIEVEMENT_TASKS.some(({ monster }) => monster === filters.monster)
    ? filters
    : { ...filters, monster: "all" };

const PointsBar = <M>(h: Html.H<M>, profile: Profile) => {
  const points = profile.totalCombatAchievementPoints ?? 0;
  const thresholds = getCombatAchievementTierThresholds(caAccount(profile));
  const next = thresholds.find((threshold) => threshold.points > points);
  return ProgressBar(h, {
    value: points,
    max: thresholds.at(-1)?.points ?? 0,
    tone: next ? "points" : "shimmer",
    class: "h-7 min-w-0 shrink-0 rounded-tag bg-black/60 @xl:flex-1",
    children: [
      h.span
        .class("truncate px-2 text-game text-osrs-white")
        .children(
          `Total Points: ${points}`,
          h.span
            .class("hidden @xl:inline")
            .children(
              next
                ? ` – Next unlock in ${next.points - points} points`
                : " – All tiers unlocked!",
            ),
        ),
    ],
  });
};

const HideCompleted = (h: Html.H<typeof Message.Type>, isOn: boolean) =>
  h.button
    .attrs({ type: "button", role: "checkbox", "aria-checked": `${isOn}` })
    .on(
      "click",
      Message.Picked({ changes: { bosses: isOn ? "all" : "incomplete" } }),
    )
    .class(
      "flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-tag border-2 border-black bg-black/60 px-2 text-[17px] leading-none outline-none hover:text-osrs-white focus-visible:text-osrs-white",
    )
    .children(
      h.span
        .class(
          "flex size-4 items-center justify-center border border-osrs-gray/60 bg-black/60 text-osrs-green",
        )
        .children(isOn && CheckIcon(h).class("size-3")),
      "Hide completed",
    );

/** A player's combat achievements, as a list of tasks or a grid of bosses. */
export const CombatAchievements = Html.component({
  name: "CombatAchievements",
  props: Schema.Struct({ profile: Profile, filters: CaFilters }),
  model: Schema.Struct({ bossQuery: Schema.String }),
  message: Message,
  events: CombatAchievementsEvents,
}).make({
  init: () => ({ bossQuery: "" }),
  update: {
    TypedBoss: (_, { query }) => ({ bossQuery: query }),
    Picked: ($, { changes }) =>
      $.emit(CombatAchievementsEvents.ChangedFilters({ changes })),
  },
  view: (h, { bossQuery }) => {
    const { profile } = h.props;
    const filters = knownFilters(h.props.filters);
    if (isMissingTasks(profile)) return MissingTasks(h);

    const isTaskView = filters.view === "tasks";
    return h.div.class("flex h-full flex-col").children(
      h.div.class("m-1.5 flex flex-col gap-1.5 @xl:flex-row").children(
        h.button
          .attr("type", "button")
          .on(
            "click",
            Message.Picked({
              changes: { view: isTaskView ? "bosses" : "tasks" },
            }),
          )
          .class(
            "h-7 shrink-0 cursor-pointer rounded-tag border-2 border-black bg-black/60 text-[17px] leading-none outline-none hover:text-osrs-white focus-visible:text-osrs-white @xl:w-[132px]",
          )
          .children(isTaskView ? "Boss List" : "Task List"),
        isTaskView
          ? PointsBar(h, profile)
          : h.div.class("flex min-w-0 gap-1.5 @xl:flex-1").children(
              h.input
                .attrs({
                  type: "search",
                  placeholder: "Search...",
                  "aria-label": "Search bosses",
                })
                .value(bossQuery)
                .on("input", ({ value }) => Message.TypedBoss({ query: value }))
                .class(
                  "h-7 min-w-0 flex-1 rounded-tag border-2 border-black bg-black/60 px-2 text-[17px] leading-none text-osrs-white outline-none placeholder:text-osrs-gray focus:border-osrs-orange/50",
                ),
              HideCompleted(h, filters.bosses === "incomplete"),
            ),
      ),
      isTaskView
        ? h.div
            .class(
              "flex min-h-0 flex-1 flex-col border-t-2 border-osrs-groove @xl:flex-row",
            )
            .children(
              TaskFilters(h, {
                props: { filters, theme: profile.perks?.panelTheme },
                onEmit: ({ changes }) => Message.Picked({ changes }),
              }),
              // A list per filter, so results start at the first one.
              TaskList(h, {
                key: Object.values(filters).join(),
                props: { profile, filters },
              }),
            )
        : BossList(h, {
            progress: caProgress(profile),
            query: bossQuery,
            hidesCompleted: filters.bosses === "incomplete",
            onPick: (monster) =>
              Message.Picked({ changes: { monster, view: "tasks" } }),
          }),
    );
  },
});
