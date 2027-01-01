import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import type { ProfileSearchResult } from "@runeprofile/contract/site/profiles";
import type {
  FoundClan,
  FoundGroup,
  ListedClan,
} from "@runeprofile/contract/site/search";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { foundPlayer } from "../testing/example-activities.ts";
import { exampleSite } from "../testing/example-site.ts";
import { FakeAnswers } from "../testing/fake-answers.ts";
import { fakeApi } from "../testing/fake-api.ts";

const player = (
  username: string,
  isSupporter = false,
): ProfileSearchResult => ({
  username,
  accountType: foundPlayer.accountType,
  clanName: null,
  totalLevel: 1500,
  perks: isSupporter ? foundPlayer.perks : null,
});
const PLAYERS = [
  player("Ex Heart", true),
  player("Ex"),
  player("Ex Iron"),
  player("Example", true),
];
const clan = (name: string): ListedClan => ({ name, members: 30, active: 12 });
const CLANS: ReadonlyArray<FoundClan> = [
  { name: "Ex Clan", members: 30, active: 12, isSupporter: false, logo: null },
];
const GROUPS: ReadonlyArray<FoundGroup> = [{ name: "Ex", members: 3 }];

const BROKEN_ANSWER = Effect.sync(() => new Response(null, { status: 500 }));

const siteAt = (
  url: string,
  options: {
    readonly players?: Effect.Effect<Response>;
    readonly clansAndGroups?: Effect.Effect<Response>;
  } = {},
) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    FakeAnswers(({ pathname, searchParams }) => {
      const start = searchParams.get("q")?.toLowerCase() ?? "";
      const starts = (name: string) => name.toLowerCase().startsWith(start);
      switch (pathname) {
        case "/profiles":
          return (
            options.players ??
            Effect.sync(() =>
              Response.json(PLAYERS.filter(({ username }) => starts(username))),
            )
          );
        case "/search/clans-and-groups":
          return (
            options.clansAndGroups ??
            Effect.sync(() =>
              Response.json({
                clans: CLANS.filter(({ name }) => starts(name)),
                groups: GROUPS.filter(({ name }) => starts(name)),
              }),
            )
          );
        case "/search/clan-list":
          return Effect.sync(() =>
            Response.json(
              searchParams.get("page") === "2"
                ? { clans: [clan("Ex Last")], nextPage: null }
                : {
                    clans: Array.makeBy(50, (n) => clan(`Ex Clan ${n}`)),
                    nextPage: 2,
                  },
            ),
          );
        default:
          return undefined;
      }
    }).pipe(Layer.provideMerge(fakeApi(exampleSite))),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

const field = HtmlLocator.role("combobox");
const option = (name: string | RegExp) => HtmlLocator.role("option", { name });
const tab = (name: string) => HtmlLocator.role("link", { name });

const openPage = Effect.gen(function* () {
  const router = yield* Router.Router;
  const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
  yield* TestClock.adjust("1 second");
  const address = () => router.location().url;
  const type = (text: string) =>
    play
      .type(field, text)
      .pipe(
        Effect.andThen(TestClock.adjust("1 second")),
        Effect.andThen(TestHost.settle),
      );
  const press = (key: string) =>
    Effect.andThen(play.keydown(field, key), TestHost.settle);
  return { play, router, address, type, press };
});

layer(siteAt("/search/players"), { buildPerTest: true })(
  "the page to search on",
  (it) => {
    it.effect("lists nobody before something is typed", () =>
      Effect.gen(function* () {
        const { play } = yield* openPage;
        yield* play.expect(option(/./)).toHaveCount(0);
        yield* play
          .expect(Locator.text("Type a name to find a player"))
          .toExist();
      }),
    );

    it.effect("starts with the exact name, and then who supports us", () =>
      Effect.gen(function* () {
        const { play, address, type } = yield* openPage;
        yield* type("ex");
        const options = Locator.all(play.root.container, option(/./));
        assert.deepStrictEqual(
          options.map(
            (node) => Locator.textOf(node).match(/Ex[A-Za-z ]*?(?=level)/)?.[0],
          ),
          ["Ex", "Ex Heart", "Example", "Ex Iron"],
        );
        assert.strictEqual(address(), "/search/players?q=ex");
      }),
    );

    it.effect("opens the first with Enter, and another with the arrows", () =>
      Effect.gen(function* () {
        const { router, address, type, press } = yield* openPage;
        yield* type("ex");
        yield* press("Enter");
        assert.strictEqual(address(), "/Ex");
        yield* router.back;
        yield* TestHost.settle;
        assert.strictEqual(address(), "/search/players?q=ex");
        yield* press("ArrowDown");
        yield* press("Enter");
        assert.strictEqual(address(), "/Ex%20Heart");
      }),
    );

    it.effect("says in each tab how many there are, and keeps the text", () =>
      Effect.gen(function* () {
        const { play, router, type } = yield* openPage;
        yield* type("ex");
        yield* play.expect(tab("Players 4")).toExist();
        yield* play.expect(tab("Groups 1")).toExist();
        yield* play
          .expect(tab("Clans 1"))
          .toHaveAttribute("href", "/search/clans?q=ex");
        yield* router.push(AppRoute.SearchClans({ search: { q: "ex" } }));
        yield* play.expect(field).toHaveValue("ex");
        yield* play.expect(option(/^Ex Clan/)).toExist();
      }),
    );
  },
);

layer(siteAt("/search/players", { clansAndGroups: Effect.never }))(
  "when the search for clans hangs",
  (it) => {
    it.effect("players are there all the same", () =>
      Effect.gen(function* () {
        const { play, type } = yield* openPage;
        yield* type("exa");
        yield* play.expect(option(/^Example/)).toExist();
      }),
    );
  },
);

layer(siteAt("/search/players", { players: BROKEN_ANSWER }))(
  "a search that breaks",
  (it) => {
    it.effect("doesn't say that nobody has that name", () =>
      Effect.gen(function* () {
        const { play, type } = yield* openPage;
        yield* type("exa");
        yield* play
          .expect(Locator.text("Couldn't search for players"))
          .toExist();
        yield* play.expect(tab("Players –")).toExist();
        yield* play.expect(tab("Clans 0")).toExist();
      }),
    );
  },
);

layer(siteAt("/search/clans"), { buildPerTest: true })(
  "the list of clans",
  (it) => {
    it.effect("starts with who supports us, and goes on when asked", () =>
      Effect.gen(function* () {
        const { play } = yield* openPage;
        const clanLink = (name: RegExp) => HtmlLocator.role("link", { name });
        yield* play.expect(clanLink(/^The Pax/)).toExist();
        yield* play.expect(clanLink(/^Ex Last/)).toBeAbsent();
        yield* play.click(HtmlLocator.role("button", { name: "Show more" }));
        yield* play.expect(clanLink(/^Ex Last/)).toExist();
      }),
    );

    it.effect("makes room for what someone searches", () =>
      Effect.gen(function* () {
        const { play, type } = yield* openPage;
        yield* type("ex");
        yield* play.expect(Locator.text("All clans")).toBeAbsent();
        yield* type("");
        yield* play.expect(Locator.text("All clans")).toExist();
      }),
    );
  },
);
