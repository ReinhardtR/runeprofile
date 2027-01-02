// @vitest-environment happy-dom
import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ClanSyncGone } from "@runeprofile/contract/site/errors";

import { ApiUrl } from "../api/api-url.ts";
import { GetItemAtlas } from "../api/item-atlas.ts";
import { Retries } from "../api/retry-reads.ts";
import { SiteClient } from "../api/site-client.ts";
import { GetClan, GetClanMoments } from "../clan/queries.ts";
import { AppRoute, type ManageClanRoute } from "../routes.ts";
import { examplePlayer } from "../testing/example-activities.ts";
import {
  clanLists,
  ownedClan,
  unclaimedClan,
} from "../testing/example-clan.ts";
import { exampleSite } from "../testing/example-site.ts";
import { CustomizeClanPage } from "./customize-clan-page.ts";

const member = (username: string) => ({
  ...examplePlayer,
  username,
  clan: { name: "The Pax", rank: 10, icon: 10, title: "Recruit" },
});
const ANSWERS = {
  ...exampleSite,
  "/customize/session": {
    username: "Example",
    badge: null,
    cosmetics: {},
    patreon: null,
  },
  "/customize/clan": ownedClan,
  "/customize/clan/syncs": clanLists,
  "/customize/clan/members": {
    members: ["Example", "Ex Iron", "Ex Maxed"].map(member),
  },
};
const { waiting, history } = clanLists;
const { id, by, takenAt, leavers, rankChanges } = waiting;
const applied = { id, by, takenAt, leavers, rankChanges };

/** The page, on an API that knows these paths and remembers what it was sent. */
const openPage = Effect.fnUntraced(function* (
  answers: Readonly<Record<string, unknown>> = {},
  route: typeof ManageClanRoute.Type = AppRoute.CustomizeClan(),
) {
  const all: Record<string, unknown> = { ...ANSWERS, ...answers };
  const sent: Array<readonly [path: string, body: unknown]> = [];
  const asked: Array<string> = [];
  const api = HttpClient.make(
    Effect.fnUntraced(function* (request, url) {
      const { method, body } = yield* Effect.orDie(
        HttpClientRequest.toWeb(request),
      );
      const { pathname } = url;
      if (method === "GET") asked.push(pathname);
      else {
        const text = yield* Effect.promise(() => new Response(body).text());
        sent.push([pathname, JSON.parse(text)]);
      }
      const answer = all[pathname];
      return HttpClientResponse.fromWeb(
        request,
        answer instanceof ClanSyncGone
          ? Response.json(
              { code: answer._tag, message: answer.message },
              { status: 409 },
            )
          : answer === undefined
            ? new Response(null, { status: 500 })
            : Response.json(answer),
      );
    }),
  );
  const play = yield* HtmlPlay.make(CustomizeClanPage, { route }).pipe(
    Effect.provide(
      Layer.mergeAll(
        GetClan.layer,
        GetClanMoments.layer,
        GetItemAtlas.layer,
      ).pipe(
        Layer.provideMerge(SiteClient.layer),
        Layer.provideMerge(
          Layer.mergeAll(
            Layer.succeed(ApiUrl, "http://api.test"),
            Layer.succeed(Retries, 0),
            Layer.succeed(HttpClient.HttpClient, api),
            Router.memory({ routes: AppRoute, url: "/customize/clan" }),
            KeyValueStore.layerMemory,
          ),
        ),
      ),
    ),
  );
  const wait = Effect.andThen(TestClock.adjust("1 second"), TestHost.settle);
  yield* wait;
  const click = (name: string) =>
    Effect.andThen(play.click(button(name)), wait);
  const shows = (text: string, count = 1) =>
    play.expect(Locator.text(text)).toHaveCount(count);
  const tab = (name: string) =>
    play.expect(HtmlLocator.role("link", { name })).toHaveCount(1);
  const hasButton = (name: string, count = 1) =>
    play.expect(button(name)).toHaveCount(count);
  const openTab = (route: typeof ManageClanRoute.Type) =>
    Effect.andThen(
      Effect.sync(() => play.root.setProps({ route })),
      wait,
    );
  /** While something runs, nothing else can be pressed. */
  const isFree = Effect.andThen(
    openTab(AppRoute.ManageStaff()),
    play.expect(button("Add staff")).toBeDisabled(false),
  );
  return {
    play,
    all,
    sent,
    asked,
    click,
    shows,
    tab,
    hasButton,
    openTab,
    isFree,
  };
});

/** Also in a list that is folded in, as tests can't unfold one. */
const button = (name: string) =>
  HtmlLocator.role("button", { name, hidden: true });
const QUESTION = "New member list of The Pax";
const STAFF = AppRoute.ManageStaff();

layer(TestHost.layer(), { buildPerTest: true })(
  "a list of the game that waits",
  (it) => {
    it.effect("says who leaves and whose rank changes, until it is used", () =>
      Effect.gen(function* () {
        const { all, sent, click, shows, tab, isFree } = yield* openPage();
        yield* shows(QUESTION);
        yield* shows("Leave", 2);
        yield* shows("New rank", 2);
        yield* shows("Ex Ultimate");
        yield* shows("Ex Casual");
        yield* tab("Members 1");
        yield* shows(
          "Ex Maxed probably has another name now, so they stay in the clan.",
        );

        all["/customize/clan/syncs/confirm"] = {
          checking: null,
          waiting: null,
          history: [
            { ...applied, status: "applied", undoneAt: null },
            ...history,
          ],
        };
        all["/customize/clan/members"] = { members: [member("Example")] };
        yield* click("Use this list");
        assert.deepStrictEqual(sent, [
          ["/customize/clan/syncs/confirm", { username: "Example", id: 3 }],
        ]);
        yield* shows("2 members in the game, 1 with a RuneProfile");
        yield* shows(QUESTION, 0);
        yield* shows("1 left, 1 new rank");
        yield* tab("Members");
        yield* isFree;
      }),
    );

    it.effect("can be left out", () =>
      Effect.gen(function* () {
        const { all, sent, click, shows, isFree } = yield* openPage();
        all["/customize/clan/syncs/dismiss"] = {
          checking: null,
          waiting: null,
          history,
        };
        yield* click("Don't use it");
        assert.deepStrictEqual(sent, [
          ["/customize/clan/syncs/dismiss", { username: "Example", id: 3 }],
        ]);
        yield* shows(QUESTION, 0);
        yield* isFree;
      }),
    );

    it.effect("is loaded again when it isn't the one on the screen", () =>
      Effect.gen(function* () {
        const gone = new ClanSyncGone();
        const { all, click, shows } = yield* openPage({
          "/customize/clan/syncs/confirm": gone,
        });
        all["/customize/clan/syncs"] = {
          checking: null,
          history,
          waiting: { ...waiting, id: 4, leavers: [], renamed: [] },
        };
        yield* click("Use this list");
        yield* shows(gone.message);
        yield* shows(QUESTION);
        yield* shows("Ex Ultimate", 0);
      }),
    );
  },
);

layer(TestHost.layer(), { buildPerTest: true })(
  "a list that just came",
  (it) => {
    it.effect("waits until we know who has another name", () =>
      Effect.gen(function* () {
        const SEARCHING = "New member list";
        const { all, shows, hasButton } = yield* openPage({
          "/customize/clan/syncs": {
            checking: { by, takenAt },
            waiting: null,
            history,
          },
        });
        yield* shows(SEARCHING);
        yield* hasButton("Use this list", 0);

        all["/customize/clan/syncs"] = clanLists;
        all["/customize/clan/members"] = { members: [member("Example")] };
        yield* TestClock.adjust("20 seconds");
        yield* TestHost.settle;
        yield* shows(SEARCHING, 0);
        yield* shows(QUESTION);
        yield* shows("Ex Pure is called Ex Casual now.");
        yield* shows("2 members in the game, 1 with a RuneProfile");
      }),
    );
  },
);

layer(TestHost.layer(), { buildPerTest: true })("the lists before it", (it) => {
  const UNDO = "Undo this member list?";

  it.effect("say what undoing them does before it happens", () =>
    Effect.gen(function* () {
      const list = {
        ...history[0],
        leavers: [],
        rankChanges: waiting.rankChanges,
      };
      const { all, sent, click, shows } = yield* openPage();
      yield* click("Undo");
      yield* shows(UNDO);
      yield* shows(
        "Who left comes back. Nothing changes for who synced since. Staff who left lost that role, and have to be picked again. The next list from the game then waits for a yes.",
      );
      yield* click("Cancel");
      yield* shows(UNDO, 0);
      assert.deepStrictEqual(sent, []);

      all["/customize/clan/syncs/confirm"] = {
        checking: null,
        waiting: null,
        history: [list],
      };
      yield* click("Use this list");
      yield* click("Undo");
      yield* shows(
        "Ranks go back to what they were. Nothing changes for who synced since. The next list from the game then waits for a yes.",
      );
    }),
  );

  it.effect("say in the question that they weren't undone", () =>
    Effect.gen(function* () {
      const gone = new ClanSyncGone();
      const { all, click, shows } = yield* openPage({
        "/customize/clan/syncs/undo": undefined,
      });
      yield* click("Undo");
      yield* click("Undo it");
      yield* shows(UNDO);
      yield* shows("Something unexpected went wrong");
      yield* click("Cancel");
      yield* click("Undo");
      yield* shows("Something unexpected went wrong", 0);

      all["/customize/clan/syncs/undo"] = gone;
      all["/customize/clan/syncs"] = {
        checking: null,
        waiting: null,
        history: [],
      };
      yield* click("Undo it");
      yield* shows(UNDO, 0);
      yield* shows(gone.message);
    }),
  );

  it.effect("can be undone when they were used", () =>
    Effect.gen(function* () {
      const { all, sent, click, hasButton, shows, isFree } = yield* openPage();
      yield* hasButton("Undo");
      all["/customize/clan/syncs/undo"] = {
        checking: null,
        waiting: null,
        history: [{ ...history[0], status: "undone", undoneAt: takenAt }],
      };
      yield* click("Undo");
      yield* click("Undo it");
      assert.deepStrictEqual(sent, [
        ["/customize/clan/syncs/undo", { username: "Example", id: 2 }],
      ]);
      yield* hasButton("Undo", 0);
      yield* shows(UNDO, 0);
      yield* shows("Undone");
      yield* isFree;
    }),
  );

  it.effect("don't have to be there", () =>
    Effect.gen(function* () {
      const { play, shows } = yield* openPage({
        "/customize/clan/syncs": { checking: null, waiting: null, history: [] },
      });
      yield* shows(QUESTION, 0);
      yield* shows("No lists yet");
      yield* play
        .expect(HtmlLocator.role("list", { name: "Earlier lists" }))
        .toHaveCount(0);
    }),
  );

  it.effect("say so when they can't be loaded", () =>
    Effect.gen(function* () {
      const { shows, tab } = yield* openPage({
        "/customize/clan/syncs": undefined,
      });
      yield* shows("Couldn't load the member lists");
      yield* tab("Members");
    }),
  );
});

layer(TestHost.layer(), { buildPerTest: true })("the staff of a clan", (it) => {
  it.effect("is picked from the other members", () =>
    Effect.gen(function* () {
      const { play, all, sent, click, hasButton, shows } = yield* openPage(
        {},
        STAFF,
      );
      const { management } = ownedClan;
      yield* click("Add staff");
      yield* play
        .expect(HtmlLocator.role("button", { name: /Recruit$/ }))
        .toHaveCount(1);
      all["/customize/clan/staff"] = {
        ...ownedClan,
        management: {
          ...management,
          staff: [
            ...management.staff,
            { username: "Ex Maxed", isInClan: true },
          ],
        },
      };
      yield* click("Ex Maxed Recruit");
      assert.deepStrictEqual(sent, [
        [
          "/customize/clan/staff",
          { username: "Example", member: "Ex Maxed", isStaff: true },
        ],
      ]);
      yield* hasButton("Remove Ex Maxed from staff");
      yield* shows("2 of 20");
    }),
  );

  it.effect("can be taken off by the owner", () =>
    Effect.gen(function* () {
      const { all, sent, click, shows } = yield* openPage({}, STAFF);
      all["/customize/clan/staff"] = {
        ...ownedClan,
        management: { ...ownedClan.management, staff: [] },
      };
      yield* click("Remove Ex Iron from staff");
      assert.deepStrictEqual(sent, [
        [
          "/customize/clan/staff",
          { username: "Example", member: "Ex Iron", isStaff: false },
        ],
      ]);
      yield* shows("0 of 20");
    }),
  );

  it.effect("decides on lists, and not on who is staff", () =>
    Effect.gen(function* () {
      const { hasButton, openTab, shows } = yield* openPage({
        "/customize/clan": {
          ...ownedClan,
          management: { ...ownedClan.management, role: "staff" },
        },
      });
      yield* hasButton("Use this list");
      yield* openTab(STAFF);
      yield* hasButton("Add staff", 0);
      yield* hasButton("Remove Ex Iron from staff", 0);
      yield* shows(
        "You are staff of The Pax. Only the owner can change who is.",
      );
    }),
  );
});

layer(TestHost.layer(), { buildPerTest: true })(
  "a clan that nobody claimed",
  (it) => {
    it.effect("is for its owner in the game to claim", () =>
      Effect.gen(function* () {
        const { all, sent, asked, click, hasButton, shows } = yield* openPage({
          "/customize/clan": unclaimedClan,
        });
        yield* shows("Staff", 0);
        yield* shows(QUESTION, 0);
        assert.notInclude(asked, "/customize/clan/syncs");
        all["/customize/clan/claim"] = ownedClan;
        yield* click("Claim The Pax");
        assert.deepStrictEqual(sent, [
          ["/customize/clan/claim", { username: "Example" }],
        ]);
        yield* hasButton("Claim The Pax", 0);
        yield* shows("Staff");
        yield* shows(QUESTION);
      }),
    );

    it.effect("says what happens to a claim", () =>
      Effect.gen(function* () {
        const { all, click, hasButton, shows } = yield* openPage({
          "/customize/clan": unclaimedClan,
        });
        all["/customize/clan/claim"] = {
          ...unclaimedClan,
          management: {
            ...unclaimedClan.management,
            canClaim: false,
            claim: "pending",
          },
        };
        yield* click("Claim The Pax");
        yield* hasButton("Claim The Pax", 0);
        yield* shows(
          "Claim sent in. We check that you own The Pax, because we couldn't tell from the profiles of your members.",
        );
      }),
    );

    it.effect("isn't for its other members", () =>
      Effect.gen(function* () {
        const { management } = unclaimedClan;
        const { asked, hasButton, shows } = yield* openPage({
          "/customize/clan": {
            ...unclaimedClan,
            management: { ...management, canClaim: false },
          },
        });
        yield* hasButton("Claim The Pax", 0);
        yield* shows("Staff", 0);
        assert.notInclude(asked, "/customize/clan/syncs");
      }),
    );
  },
);

layer(TestHost.layer(), { buildPerTest: true })("the tabs of a clan", (it) => {
  const page = AppRoute.ManageClanPage();
  const discord = HtmlLocator.label("Discord");

  it.effect("keep what is filled in", () =>
    Effect.gen(function* () {
      const { play, openTab } = yield* openPage({}, page);
      yield* play.type(discord, "https://discord.gg/example");
      yield* openTab(STAFF);
      yield* play.expect(discord).toBeAbsent();
      yield* openTab(page);
      yield* play.expect(discord).toHaveValue("https://discord.gg/example");
    }),
  );

  it.effect("keep it when the page can't be loaded again", () =>
    Effect.gen(function* () {
      const { play, all, click, shows, openTab } = yield* openPage({}, page);
      yield* play.type(discord, "https://discord.gg/example");
      yield* openTab(AppRoute.CustomizeClan());
      all["/customize/clan/syncs/confirm"] = {
        checking: null,
        waiting: null,
        history,
      };
      all["/customize/clan"] = undefined;
      yield* click("Use this list");
      yield* shows(QUESTION, 0);
      yield* openTab(page);
      yield* play.expect(discord).toHaveValue("https://discord.gg/example");
    }),
  );

  it.effect("don't make up how many members there are", () =>
    Effect.gen(function* () {
      const { shows } = yield* openPage({
        "/customize/clan/members": undefined,
      });
      yield* shows("Logged in as Example");
    }),
  );

  it.effect("say how many members there are", () =>
    Effect.gen(function* () {
      const { shows } = yield* openPage();
      yield* shows("4 members in the game, 3 with a RuneProfile");
    }),
  );

  it.effect("say that a change of the page waits", () =>
    Effect.gen(function* () {
      const { play, shows } = yield* openPage(
        {
          "/customize/clan": {
            ...ownedClan,
            waiting: {
              ...ownedClan.page,
              links: { discord: "https://discord.gg/waiting" },
            },
          },
        },
        page,
      );
      yield* shows("Your change waits for our approval");
      yield* play.expect(discord).toHaveValue("https://discord.gg/waiting");
    }),
  );

  it.effect("say that the new name is taken", () =>
    Effect.gen(function* () {
      const { shows, tab } = yield* openPage({
        "/customize/clan": {
          ...ownedClan,
          management: {
            ...ownedClan.management,
            isNameInUse: true,
            claim: "pending",
          },
        },
      });
      yield* shows("Another clan here has your new name");
      yield* tab("Competitions Beta");
    }),
  );

  it.effect("are only for who is logged in", () =>
    Effect.gen(function* () {
      const { asked, shows } = yield* openPage(
        { "/customize/session": null },
        STAFF,
      );
      yield* shows("Only the owner of a clan and their staff can do this");
      assert.notInclude(asked, "/customize/clan");
    }),
  );
});
