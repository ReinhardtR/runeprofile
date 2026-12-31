import diariesIcon from "#assets/icons/achievement-diaries.png";
import combatAchievementsIcon from "#assets/icons/combat-achievements.png";
import questsIcon from "#assets/icons/quest.png";
import skillsIcon from "#assets/icons/skills.png";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Tabs } from "effect/ui/kit";

import { Profile } from "@runeprofile/contract/site/profiles";

import { PressAgain } from "../../browser/early-press.ts";
import { Panel } from "../../components/panel.ts";
import { Tips } from "../../components/tips.ts";
import { ProfileTab } from "../search.ts";
import { AchievementDiaries } from "./achievement-diaries.ts";
import { CombatAchievementTiers } from "./combat-achievement-tiers.ts";
import { QuestList } from "./quest-list.ts";
import { Skills } from "./skills.ts";

const TABS = [
  { value: "skills", label: "Skills", icon: skillsIcon, size: "size-7" },
  { value: "quests", label: "Quests", icon: questsIcon, size: "" },
  {
    value: "diaries",
    label: "Achievement Diaries",
    icon: diariesIcon,
    size: "",
  },
  {
    value: "cas",
    label: "Combat Achievements",
    icon: combatAchievementsIcon,
    size: "",
  },
] as const;

export const StatsPanelEvents = UiSchema.TaggedEnum({
  PickedTab: { tab: ProfileTab },
  PickedCaTier: { tierId: Schema.Finite },
});

const isTab = Schema.is(ProfileTab);

/** The skills, quests, diaries and combat achievements of a player, in tabs. */
export const StatsPanel = Html.component({
  name: "StatsPanel",
  props: Schema.Struct({
    profile: Profile,
    tab: ProfileTab,
    caTier: Schema.Finite,
  }),
  model: Schema.Null,
  message: StatsPanelEvents,
  events: StatsPanelEvents,
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { profile, tab, caTier } = h.props;
    return Tips(h, {
      props: {},
      view: (tips) =>
        Tabs(h, {
          props: {
            value: tab,
            tabs: TABS.map(({ value }) => ({ value })),
            activateOnFocus: true,
          },
          onEmit: {
            Selected: ({ value }) =>
              isTab(value)
                ? StatsPanelEvents.PickedTab({ tab: value })
                : undefined,
          },
          view: (tabs) =>
            tabs
              .root(h.div)
              .onMount(PressAgain())
              .children(
                Panel(h, {
                  name: "stats",
                  theme: profile.perks?.panelTheme,
                }).children(
                  tabs
                    .list(h.div)
                    .class(
                      "absolute inset-x-0 -top-4 z-30 flex justify-center gap-x-4",
                    )
                    .children(
                      TABS.map(({ value, label, icon, size }) =>
                        tips
                          .trigger(
                            tabs.tab({
                              element: h.button
                                .key(value)
                                .id(h.id("tab", value)),
                              value,
                            }),
                          )
                          .attr("aria-label", label)
                          .class(
                            "flex size-8 cursor-pointer items-center justify-center brightness-50 drop-shadow-solid outline-none hover:brightness-100 focus-visible:brightness-100 data-active:brightness-100",
                          )
                          .children(
                            h.img.attrs({ src: icon, alt: "" }).class(size),
                          ),
                      ),
                    ),
                  tabs
                    .panel({ element: h.div, value: tab })
                    ?.class("h-full")
                    .children(
                      tab === "skills"
                        ? Skills(h, { props: { skills: profile.skills } })
                        : tab === "quests"
                          ? QuestList(h, profile.quests)
                          : tab === "diaries"
                            ? AchievementDiaries(
                                h,
                                profile.achievementDiaryTiers,
                              )
                            : CombatAchievementTiers(h, {
                                profile,
                                selectedId: caTier,
                                onSelect: (tierId) =>
                                  StatsPanelEvents.PickedCaTier({ tierId }),
                              }),
                    ),
                  tips
                    .positioner(h.div)
                    .children(
                      tips
                        .popup(h.div)
                        .children(
                          TABS.find(
                            ({ value }) => h.id("tab", value) === tips.shownId,
                          )?.label,
                        ),
                    ),
                ),
              ),
        }),
    });
  },
});
