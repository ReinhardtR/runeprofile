import { Match, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Profile } from "@runeprofile/contract/site/profiles";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { Models } from "../api/models.ts";
import { ErrorPage } from "../layout/error-page.ts";
import { Footer } from "../layout/footer.ts";
import { PlayerNotFound } from "../layout/player-not-found.ts";
import { AppRoute, ProfileRoute } from "../routes.ts";
import { ActivityStrip } from "./activities/activity-strip.ts";
import { CharacterCard } from "./character/character-card.ts";
import { filtersOf, searchOf } from "./combat-achievements/filters.ts";
import { profileHead } from "./head.ts";
import { MainPanel, MainPanelEvents } from "./main-panel.ts";
import { NameContested } from "./name-contested.ts";
import { PROFILE_END_ID } from "./profile-end.ts";
import { GetHiscores, GetProfile, ListActivities } from "./queries.ts";
import { type ProfileSearch } from "./search.ts";
import { SideRail } from "./side-rail/side-rail.ts";
import { StatsPanel, StatsPanelEvents } from "./stats/stats-panel.ts";

const MAX_USERNAME_LENGTH = 12;

const Message = Schema.Union([StatsPanelEvents, MainPanelEvents]);

/** What a choice on the page changes in its URL. */
const searchChange = (
  message: typeof Message.Type,
  search: ProfileSearch,
): Partial<ProfileSearch> => {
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
        CharacterCard(h, { props: { profile } }),
        StatsPanel(h, {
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
          MainPanel(h, {
            props: {
              profile,
              // The task list comes along with the combat achievements tab,
              // unless the other panel was picked on purpose.
              panel: search["ca-panel"] ?? (tab === "cas" ? "cas" : "clog"),
              pageName: search.page ?? profile.defaultClogPage ?? "",
              filters,
            },
            onEmit: (event) => event,
          }),
          ActivityStrip(h, {
            key: "collections",
            props: {
              title: "Latest Collections",
              activities: profile.recentItems,
              itemSize: 54,
              theme,
            },
          }),
          ActivityStrip(h, {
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

export const ProfilePage = Html.component({
  name: "ProfilePage",
  props: Schema.Struct({ route: ProfileRoute }),
  model: Schema.Null,
  message: Message,
  queries: {
    profile: {
      query: GetProfile,
      args: ({ props }) => {
        const { username } = props.route.params;
        return username.length > MAX_USERNAME_LENGTH
          ? undefined
          : { params: { username } };
      },
      // Otherwise every tab the player opens saves the profile in history.
      restore: false,
    },
  },
})
  .make({
    init: () => null,
    update: ($, message) => {
      const { route } = $.props;
      return $.run(
        Router.patchSearch(
          AppRoute,
          route,
          searchChange(message, route.search),
          {
            history: "push",
            scroll: false,
          },
        ).pipe(Command.asNoop),
      );
    },
    head: ({ props, queries }) =>
      profileHead(
        AsyncResult.isSuccess(queries.profile)
          ? queries.profile.value.username
          : props.route.params.username,
      ),
    view: (h) => {
      const { params, search } = h.props.route;
      const { username } = params;
      if (username.length > MAX_USERNAME_LENGTH) {
        return PlayerNotFound(h, { username });
      }
      return AsyncResult.builder(h.queries.profile)
        .onSuccess((profile) =>
          h.div.children(
            // A grid, so the rail has its width before it has arrived.
            h.div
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
                SideRail(h, {
                  props: {
                    username: profile.username,
                    accountTypeId: profile.accountType.id,
                  },
                }),
              ),
            // After the profile, not around it: Chrome stops waiting as soon as
            // the element opens.
            h.div.id(PROFILE_END_ID).attr("hidden", ""),
            Footer(h),
          ),
        )
        .onErrorTag("AccountNotFound", () => PlayerNotFound(h, { username }))
        .onFailure(() => ErrorPage(h))
        .orElse(() => h.div.class("min-h-screen"));
    },
  })
  .pipe(
    Component.provide([
      GetHiscores.layer,
      ListActivities.layer,
      GetItemAtlas.layer,
      Models.layer,
    ]),
  );
