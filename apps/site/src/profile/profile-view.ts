import { Match, Schema } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";
import { LoadingNote } from "@runeprofile/ui/skeleton";

import { inTurn } from "../browser/in-turn.ts";
import { Panel } from "../components/panel.ts";
import { ActivityStrip } from "./activities/activity-strip.ts";
import { CharacterCard } from "./character-card.ts";
import { filtersOf, searchOf } from "./combat-achievements/filters.ts";
import { MainPanel, MainPanelEvents } from "./main-panel.ts";
import { ProfileSearch } from "./search.ts";
import { StatsPanel, StatsPanelEvents } from "./stats/stats-panel.ts";

export const PROFILE_ID = "profile";

const CharacterCardInTurn = inTurn(PROFILE_ID, CharacterCard);
const StatsPanelInTurn = inTurn(PROFILE_ID, StatsPanel);
const MainPanelInTurn = inTurn(PROFILE_ID, MainPanel);
const ActivityStripInTurn = inTurn(PROFILE_ID, ActivityStrip);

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

const Layout = <
  M,
  const Left extends View.Children<M>,
  const Right extends View.Children<M>,
>(
  h: Html.H<M>,
  parts: {
    readonly isWholePage: boolean;
    readonly left: Left;
    readonly right: Right;
  },
) =>
  h.div
    .class(
      "flex w-full min-w-0 flex-col items-center justify-center gap-8 py-16 xl:flex-row xl:gap-4",
    )
    .class(parts.isWholePage && "profile-scale")
    .children(
      h.div
        .class("flex flex-wrap justify-center gap-4 xl:flex-col")
        .children(parts.left),
      // As high as all three panels, so the first one doesn't move if the
      // browser paints before the other two have arrived.
      h.div
        .class(
          "flex flex-wrap items-center justify-center gap-6 lg:w-[680px] xl:min-h-[720px] xl:flex-col xl:flex-nowrap xl:justify-start",
        )
        .children(parts.right),
    );

const LATEST = {
  collections: "Latest Collections",
  activities: "Latest Activities",
};

/** The panels of a profile that is still loading, with nothing in them. */
export const ProfileSkeleton = <M>(h: Html.H<M>) => {
  const Empty = (name: string, title?: string) =>
    Panel(h, { name, theme: undefined, title: [title] });
  return Layout(h, {
    isWholePage: true,
    left: [LoadingNote(h), Empty("character"), Empty("stats")],
    right: [
      Empty("clog").class("lg:h-[480px] lg:w-full"),
      Empty("collections", LATEST.collections).class("xl:h-24 xl:w-full"),
      Empty("activities", LATEST.activities).class("xl:h-24 xl:w-full"),
    ],
  });
};

const Panels = (
  h: Html.H<typeof Message.Type>,
  profile: Profile,
  search: ProfileSearch,
  isWholePage: boolean,
) => {
  const tab = search.tab ?? "skills";
  const filters = filtersOf(search);
  const theme = profile.perks?.panelTheme;
  return Layout(h, {
    isWholePage,
    left: [
      CharacterCardInTurn(h, {
        props: { profile, isPageTitle: isWholePage },
      }),
      StatsPanelInTurn(h, {
        props: { profile, tab, caTier: filters.tierId },
        onEmit: (event) => event,
      }),
    ],
    right: [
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
          title: LATEST.collections,
          activities: profile.recentItems,
          itemSize: 54,
          theme,
        },
      }),
      ActivityStripInTurn(h, {
        key: "activities",
        props: {
          title: LATEST.activities,
          activities: profile.recentActivities,
          itemSize: 36,
          theme,
        },
      }),
    ],
  }).id(PROFILE_ID);
};

export const ProfileViewEvents = UiSchema.TaggedEnum({
  ChangedSearch: { change: ProfileSearch },
});

/** The panels of a profile, wherever its search is kept. */
export const ProfileView = Html.component({
  name: "ProfileView",
  props: Schema.Struct({
    profile: Profile,
    search: ProfileSearch,
    /** Larger on a big window, with the name as its title. */
    isWholePage: Schema.optionalKey(Schema.Boolean),
  }),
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
  view: (h) =>
    Panels(h, h.props.profile, h.props.search, h.props.isWholePage ?? false),
});
