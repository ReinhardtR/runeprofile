import { Match, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";

import { inTurn } from "../browser/in-turn.ts";
import { ActivityStrip } from "./activities/activity-strip.ts";
import { CharacterCard } from "./character-card.ts";
import { filtersOf, searchOf } from "./combat-achievements/filters.ts";
import { MainPanel, MainPanelEvents } from "./main-panel.ts";
import { NameContested } from "./name-contested.ts";
import { ProfileSearch } from "./search.ts";
import { SideRail } from "./side-rail/side-rail.ts";
import { StatsPanel, StatsPanelEvents } from "./stats/stats-panel.ts";

const PROFILE_ID = "profile";

const CharacterCardInTurn = inTurn(PROFILE_ID, CharacterCard);
const StatsPanelInTurn = inTurn(PROFILE_ID, StatsPanel);
const MainPanelInTurn = inTurn(PROFILE_ID, MainPanel);
const ActivityStripInTurn = inTurn(PROFILE_ID, ActivityStrip);
const SideRailInTurn = inTurn(PROFILE_ID, SideRail);

const Message = Schema.Union([StatsPanelEvents, MainPanelEvents]);

/** What a choice changes in the search of the page. */
const searchChange = (
  message: typeof Message.Type,
  search: ProfileSearch,
): ProfileSearch => {
  const filters = filtersOf(search);
  return Match.valueTags(message, {
    PickedTab: ({ tab }) => ({ tab, "ca-panel": undefined }),
    PickedCaTier: ({ tierId }) => searchOf({ ...filters, tierId }),
    SwitchedPanel: ({ panel }) => ({ "ca-panel": panel }),
    PickedPage: ({ pageName }) => ({ page: pageName.toLowerCase() }),
    PickedBoss: ({ bossName }) => ({
      "ca-panel": "cas" as const,
      ...searchOf({ ...filters, view: "tasks", monster: bossName, tierId: 0 }),
    }),
    ChangedFilters: ({ changes }) => searchOf({ ...filters, ...changes }),
  });
};

const Panels = (
  h: Html.H<typeof Message.Type>,
  profile: Profile,
  search: ProfileSearch,
) => {
  const tab = search.tab ?? "skills";
  const filters = filtersOf(search);
  const theme = profile.perks?.panelTheme;
  return h.div
    .class(
      "profile-scale flex w-full min-w-0 flex-col items-center justify-center gap-8 py-16 xl:flex-row xl:gap-4",
    )
    .children(
      h.div.class("flex flex-wrap justify-center gap-4 xl:flex-col").children(
        CharacterCardInTurn(h, { props: { profile } }),
        StatsPanelInTurn(h, {
          props: { profile, tab, caTier: filters.tierId },
          onEmit: (event) => event,
        }),
      ),
      // As high as all three panels, so the first one doesn't move if the
      // browser paints before the other two have arrived.
      h.div
        .class(
          "flex flex-wrap items-center justify-center gap-6 lg:w-[680px] xl:min-h-[720px] xl:flex-col xl:flex-nowrap xl:justify-start",
        )
        .children(
          MainPanelInTurn(h, {
            props: {
              profile,
              // The task list comes along with the combat achievements tab,
              // unless the other panel was picked on purpose.
              panel: search["ca-panel"] ?? (tab === "cas" ? "cas" : "clog"),
              pageName: search.page,
              filters,
            },
            onEmit: (event) => event,
          }),
          ActivityStripInTurn(h, {
            key: "collections",
            props: {
              title: "Latest Collections",
              activities: profile.recentItems,
              itemSize: 54,
              theme,
            },
          }),
          ActivityStripInTurn(h, {
            key: "activities",
            props: {
              title: "Latest Activities",
              activities: profile.recentActivities,
              itemSize: 36,
              theme,
            },
          }),
        ),
    );
};

export const ProfileViewEvents = UiSchema.TaggedEnum({
  ChangedSearch: { change: ProfileSearch },
});

/** All panels of a profile, wherever its search is kept. */
export const ProfileView = Html.component({
  name: "ProfileView",
  props: Schema.Struct({ profile: Profile, search: ProfileSearch }),
  model: Schema.Null,
  message: Message,
  events: ProfileViewEvents,
}).make({
  init: () => null,
  update: ($, message) =>
    $.emit(
      ProfileViewEvents.ChangedSearch({
        change: searchChange(message, $.props.search),
      }),
    ),
  view: (h) => {
    const { profile, search } = h.props;
    return (
      // A grid, so the rail has its width before it has arrived.
      h.div
        .id(PROFILE_ID)
        .class(
          "relative grid min-h-screen grid-cols-[minmax(0,1fr)_4rem] overflow-x-clip",
        )
        .children(
          h.div
            .class("flex w-full min-w-0 flex-col")
            .children(
              profile.nameContested && NameContested(h, profile.username),
              Panels(h, profile, search),
            ),
          SideRailInTurn(h, {
            props: {
              username: profile.username,
              accountTypeId: profile.accountType.id,
            },
          }),
        )
    );
  },
});
