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
import { TAP } from "../testing/tap.ts";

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
    readonly players?: (start: string) => Effect.Effect<Response>;
    readonly clansAndGroups?: Effect.Effect<Response>;
    readonly supporting?: number;
    readonly isBroken?: () => boolean;
  } = {},
) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    FakeAnswers(({ pathname, searchParams }) => {
      if (options.isBroken?.()) return BROKEN_ANSWER;
      const start = searchParams.get("q")?.toLowerCase() ?? "";
      const starts = (name: string) => name.toLowerCase().startsWith(start);
      switch (pathname) {
        case "/profiles":
          return (
            options.players?.(start) ??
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
        case "/search/supporting-clans":
          return Effect.sync(() =>
            Response.json({
              clans: Array.makeBy(options.supporting ?? 1, (n) => ({
                name: `Ex Pal ${n + 1}`,
                members: 30,
                active: 12,
                logo: null,
                banner: null,
              })),
            }),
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

const slowly = (start: string) =>
  Effect.sync(() =>
    Response.json(
      PLAYERS.filter(({ username }) => username.toLowerCase().startsWith(start))
        // The server finds one more for a longer name.
        .filter(({ username }) => username !== "Ex Iron" || start.length > 3),
    ),
  ).pipe(Effect.delay("2 seconds"));

layer(siteAt("/search/players", { players: slowly }), { buildPerTest: true })(
  "Enter before the answer is there",
  (it) => {
    const later = TestClock.adjust("5 seconds").pipe(
      Effect.andThen(TestHost.settle),
    );

    it.effect("opens the first once it is", () =>
      Effect.gen(function* () {
        const { play, address, press } = yield* openPage;
        yield* play.type(field, "ex");
        yield* press("Enter");
        assert.strictEqual(address(), "/search/players?q=ex");
        yield* later;
        assert.strictEqual(address(), "/Ex");
      }),
    );

    it.effect("is forgotten when the text changes", () =>
      Effect.gen(function* () {
        const { play, address, press } = yield* openPage;
        yield* play.type(field, "ex");
        yield* press("Enter");
        yield* play.type(field, "ex ");
        yield* later;
        assert.strictEqual(address(), "/search/players?q=ex+");
      }),
    );

    it.effect("doesn't open who is left of the last answer", () =>
      Effect.gen(function* () {
        const { play, address, press } = yield* openPage;
        yield* play.type(field, "ex");
        yield* later;
        yield* play.type(field, "ex i");
        yield* press("Enter");
        yield* later;
        assert.strictEqual(address(), "/Ex%20Iron");
      }),
    );

    it.effect("doesn't wait for a name that is there already", () =>
      Effect.gen(function* () {
        const { play, address, press } = yield* openPage;
        yield* play.type(field, "ex");
        yield* later;
        yield* play.type(field, "example");
        yield* press("Enter");
        assert.strictEqual(address(), "/Example");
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

layer(siteAt("/search/players", { players: () => BROKEN_ANSWER }))(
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
        yield* play.expect(clanLink(/^Ex Pal 1/)).toExist();
        yield* play.expect(clanLink(/^Ex Last/)).toBeAbsent();
        yield* play.click(HtmlLocator.role("button", { name: "Show more" }));
        yield* play.expect(clanLink(/^Ex Last/)).toExist();
      }),
    );

    it.effect("is marked in the top bar", () =>
      Effect.gen(function* () {
        const { play, router } = yield* openPage;
        const marked = Locator.and(
          HtmlLocator.role("link", { name: "Clans" }),
          Locator.attr("aria-current", "page"),
        ).pipe(Locator.inside(Locator.tag("header")));
        yield* play.expect(marked).toExist();
        yield* router.push(AppRoute.SearchGroups());
        yield* play.expect(marked).toBeAbsent();
      }),
    );

    it.effect("makes room for what someone searches", () =>
      Effect.gen(function* () {
        const { play, type } = yield* openPage;
        yield* type("ex");
        yield* play.expect(Locator.text("Other clans")).toBeAbsent();
        yield* type("");
        yield* play.expect(Locator.text("Other clans")).toExist();
      }),
    );
  },
);

layer(siteAt("/search/players?q=ex"), { buildPerTest: true })(
  "another tab",
  (it) => {
    it.effect("leaves the cursor in the field", () =>
      Effect.gen(function* () {
        const { play } = yield* openPage;
        yield* play.expect(field).toBeFocused(false);
        yield* play.click(tab("Clans 1"));
        yield* play.expect(field).toBeFocused();
      }),
    );

    it.effect("brings up no keyboard for a finger", () =>
      Effect.gen(function* () {
        const { play } = yield* openPage;
        yield* play.fire(tab("Clans 1"), "click", TAP);
        yield* play.expectIgnored();
        yield* play.expect(field).toBeFocused(false);
      }),
    );
  },
);

let isBroken = true;
layer(siteAt("/search/clans", { isBroken: () => isBroken }))(
  "when the clans can't be loaded",
  (it) => {
    it.effect("trying again also brings who supports us", () =>
      Effect.gen(function* () {
        const { play } = yield* openPage;
        yield* TestClock.adjust("1 minute");
        isBroken = false;
        yield* play.click(HtmlLocator.role("button", { name: "Try again" }));
        yield* TestClock.adjust("1 second");
        for (const name of [/^Ex Clan 49/, /^Ex Pal 1/]) {
          const clan = HtmlLocator.role("link", { name });
          yield* play.expect(clan).toExist();
        }
      }),
    );
  },
);

layer(siteAt("/search/clans", { supporting: 8 }))(
  "more supporting clans than fit",
  (it) => {
    it.effect("have pages", () =>
      Effect.gen(function* () {
        const { play } = yield* openPage;
        const pals = HtmlLocator.role("link", { name: /^Ex Pal/ });
        yield* play.expect(pals).toHaveCount(6);
        yield* play.expect(Locator.text("Page 1 of 2")).toExist();
        yield* play.click(HtmlLocator.role("button", { name: "Next page" }));
        yield* play.expect(pals).toHaveCount(2);
        yield* play.expect(Locator.text("Page 2 of 2")).toExist();
      }),
    );
  },
);

layer(siteAt("/search/clans", { supporting: 6 }))(
  "as many supporting clans as fit",
  (it) => {
    it.effect("have no pages", () =>
      Effect.gen(function* () {
        const { play } = yield* openPage;
        yield* play
          .expect(HtmlLocator.role("link", { name: /^Ex Pal/ }))
          .toHaveCount(6);
        yield* play.expect(HtmlLocator.label("Next page")).toBeAbsent();
      }),
    );
  },
);
