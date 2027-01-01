import { Layer, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AlertBanner } from "./alerts/alert-banner.ts";
import { GetItemAtlas } from "./api/item-atlas.ts";
import { SiteClient } from "./api/site-client.ts";
import { brokenPage, page } from "./browser/page.ts";
import { GetClan, GetClanMoments, ListClanActivities } from "./clan/queries.ts";
import { GetCompetition, ListCompetitions } from "./competition/queries.ts";
import {
  GetGroup,
  GetGroupActivities,
  GetGroupHiscores,
} from "./group/queries.ts";
import { GetEventLeaderboards, GetMetrics } from "./home/queries.ts";
import { siteHead } from "./layout/head.ts";
import { LoadingPage } from "./layout/loading-page.ts";
import { GetProfile } from "./profile/queries.ts";
import { GetProgress } from "./progress/queries.ts";
import { AppRoute, type ManageClanRoute, SearchRoute } from "./routes.ts";
import {
  ListClans,
  ListSupportingClans,
  SearchClansAndGroups,
  SearchPlayers,
} from "./search/queries.ts";
import { searchShortcut } from "./search/shortcut.ts";
import { settings } from "./settings/flags.ts";

const HomePage = page("HomePage", () =>
  import("./home/home-page.ts").then((module) => module.HomePage),
);
const ProfilePage = page("ProfilePage", () =>
  import("./profile/profile-page.ts").then((module) => module.ProfilePage),
);

const SearchPage = page("SearchPage", () =>
  import("./search/search-page.ts").then((module) => module.SearchPage),
);
/** So it is there at once, from wherever someone searches. */
export const preloadSearch = () => SearchPage.preload();

const GuidePage = page("GuidePage", () =>
  import("./info/guide-page.ts").then((module) => module.GuidePage),
);
const DiscordBotPage = page("DiscordBotPage", () =>
  import("./info/discord-bot-page.ts").then((module) => module.DiscordBotPage),
);
const AliasesPage = page("AliasesPage", () =>
  import("./info/aliases-page.ts").then((module) => module.AliasesPage),
);
const ClanPage = page("ClanPage", () =>
  import("./clan/clan-page.ts").then((module) => module.ClanPage),
);
const GroupPage = page("GroupPage", () =>
  import("./group/group-page.ts").then((module) => module.GroupPage),
);
const ProgressPage = page("ProgressPage", () =>
  import("./progress/progress-page.ts").then((module) => module.ProgressPage),
);
const CustomizePage = page("CustomizePage", () =>
  import("./customize/customize-page.ts").then(
    (module) => module.CustomizePage,
  ),
);
const CustomizeClanPage = page("CustomizeClanPage", () =>
  import("./customize/customize-clan-page.ts").then(
    (module) => module.CustomizeClanPage,
  ),
);
const CompetitionPage = page("CompetitionPage", () =>
  import("./competition/competition-page.ts").then(
    (module) => module.CompetitionPage,
  ),
);
const NewCompetitionPage = page("NewCompetitionPage", () =>
  import("./competition/new-competition-page.ts").then(
    (module) => module.NewCompetitionPage,
  ),
);
const ManageCompetitionPage = page("ManageCompetitionPage", () =>
  import("./competition/manage-competition-page.ts").then(
    (module) => module.ManageCompetitionPage,
  ),
);
const NotFoundPage = page("NotFoundPage", () =>
  import("./layout/not-found-page.ts").then((module) => module.NotFoundPage),
);
const TermsPage = page("TermsPage", () =>
  import("./legal/terms-page.ts").then((module) => module.TermsPage),
);
const PrivacyPage = page("PrivacyPage", () =>
  import("./legal/privacy-page.ts").then((module) => module.PrivacyPage),
);

/**
 * What pages load themselves is asked for as soon as someone points at a link
 * to them, so it can't wait for the code of the page.
 */
const pageQueries = Layer.mergeAll(
  GetItemAtlas.layer,
  GetProfile.layer,
  GetProgress.layer,
  GetClan.layer,
  GetClanMoments.layer,
  ListClanActivities.layer,
  GetCompetition.layer,
  ListCompetitions.layer,
  SearchPlayers.layer,
  SearchClansAndGroups.layer,
  ListSupportingClans.layer,
  ListClans.layer,
  GetGroup.layer,
  GetGroupActivities.layer,
  GetGroupHiscores.layer,
  GetMetrics.layer,
  GetEventLeaderboards.layer,
).pipe(Layer.provideMerge(SiteClient.layer));

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  PressedSearch: {},
});

const isSearching = Schema.is(SearchRoute);

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage,
})
  .make({
    init: ($) => ({ route: $.props.route }),
    update: {
      ChangedRoute: (_, { route }) => ({ route }),
      PressedSearch: ($) =>
        $.run(
          Router.push(AppRoute, AppRoute.SearchPlayers({ search: {} })).pipe(
            Command.asNoop,
          ),
        ),
    },
    subscriptions: ({ model }) => [
      Router.subscription(AppRoute, model.route, (route) =>
        AppMessage.ChangedRoute({ route }),
      ),
      Router.prefetch(AppRoute, {
        Home: () => [Router.page(HomePage)],
        Profile: (route) => [Router.page(ProfilePage, { route })],
        Guide: () => [Router.page(GuidePage)],
        DiscordBot: () => [Router.page(DiscordBotPage)],
        Aliases: () => [Router.page(AliasesPage)],
        Terms: () => [Router.page(TermsPage)],
        Privacy: () => [Router.page(PrivacyPage)],
        Customize: () => [Router.page(CustomizePage)],
        CustomizeClan: (route) => [Router.page(CustomizeClanPage, { route })],
        ManageStaff: (route) => [Router.page(CustomizeClanPage, { route })],
        ManageClanPage: (route) => [Router.page(CustomizeClanPage, { route })],
        ManageCompetitions: (route) => [
          Router.page(CustomizeClanPage, { route }),
        ],
        NewCompetition: () => [Router.page(NewCompetitionPage)],
        ManageCompetition: (route) => [
          Router.page(ManageCompetitionPage, { route }),
        ],
        Competition: (route) => [Router.page(CompetitionPage, { route })],
        SearchPlayers: (route) => [Router.page(SearchPage, { route })],
        SearchClans: (route) => [Router.page(SearchPage, { route })],
        SearchGroups: (route) => [Router.page(SearchPage, { route })],
        Clan: (route) => [Router.page(ClanPage, { route })],
        Group: (route) => [Router.page(GroupPage, { route })],
        Progress: (route) => [Router.page(ProgressPage, { route })],
        NotFound: () => [Router.page(NotFoundPage)],
      }),
      // That page does something else with it.
      !isSearching(model.route) && searchShortcut(AppMessage.PressedSearch()),
    ],
    head: () => siteHead,
    view: (h, { route }) => {
      const fallbackOf = (page: Parameters<typeof brokenPage>[1]) =>
        brokenPage(h, page, LoadingPage(h));
      // One page, so the field keeps its text and focus on another tab.
      const search = (route: typeof SearchRoute.Type) =>
        SearchPage(h, {
          key: "search",
          props: { route },
          fallback: fallbackOf(SearchPage),
        });
      // One page, so what is filled in on a tab stays.
      const clan = (route: typeof ManageClanRoute.Type) =>
        CustomizeClanPage(h, {
          key: "customize-clan",
          props: { route },
          fallback: fallbackOf(CustomizeClanPage),
        });
      return h.div.children(
        AlertBanner(h, {}),
        AppRoute.match(route, {
          Home: () =>
            HomePage(h, { key: "home", fallback: fallbackOf(HomePage) }),
          Profile: (route) =>
            ProfilePage(h, {
              key: AppRoute.printPath(route),
              props: { route },
              fallback: fallbackOf(ProfilePage),
            }),
          Guide: () =>
            GuidePage(h, { key: "guide", fallback: fallbackOf(GuidePage) }),
          DiscordBot: () =>
            DiscordBotPage(h, {
              key: "discord-bot",
              fallback: fallbackOf(DiscordBotPage),
            }),
          Aliases: () =>
            AliasesPage(h, {
              key: "aliases",
              fallback: fallbackOf(AliasesPage),
            }),
          Terms: () =>
            TermsPage(h, { key: "terms", fallback: fallbackOf(TermsPage) }),
          Privacy: () =>
            PrivacyPage(h, {
              key: "privacy",
              fallback: fallbackOf(PrivacyPage),
            }),
          Customize: () =>
            CustomizePage(h, {
              key: "customize",
              fallback: fallbackOf(CustomizePage),
            }),
          CustomizeClan: clan,
          ManageStaff: clan,
          ManageClanPage: clan,
          ManageCompetitions: clan,
          NewCompetition: () =>
            NewCompetitionPage(h, {
              key: "new-competition",
              fallback: fallbackOf(NewCompetitionPage),
            }),
          ManageCompetition: (route) =>
            ManageCompetitionPage(h, {
              key: AppRoute.printPath(route),
              props: { route },
              fallback: fallbackOf(ManageCompetitionPage),
            }),
          Competition: (route) =>
            CompetitionPage(h, {
              key: AppRoute.printPath(route),
              props: { route },
              fallback: fallbackOf(CompetitionPage),
            }),
          SearchPlayers: search,
          SearchClans: search,
          SearchGroups: search,
          Clan: (route) =>
            ClanPage(h, {
              key: AppRoute.printPath(route),
              props: { route },
              fallback: fallbackOf(ClanPage),
            }),
          Group: (route) =>
            GroupPage(h, {
              key: AppRoute.printPath(route),
              props: { route },
              fallback: fallbackOf(GroupPage),
            }),
          Progress: (route) =>
            ProgressPage(h, {
              key: AppRoute.printPath(route),
              props: { route },
              fallback: fallbackOf(ProgressPage),
            }),
          NotFound: () =>
            NotFoundPage(h, {
              key: "not-found",
              fallback: fallbackOf(NotFoundPage),
            }),
        }),
      );
    },
  })
  .pipe(Component.provide([pageQueries, settings]));
