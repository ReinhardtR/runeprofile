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
import { AppRoute } from "../routes.ts";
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
  "/clans/The%20Pax/members": {
    members: ["Example", "Ex Iron", "Ex Maxed"].map(member),
  },
};
const { waiting, history } = clanLists;
const { id, by, takenAt, leavers, rankChanges } = waiting;
const applied = { id, by, takenAt, leavers, rankChanges };

/** The page, on an API that knows these paths and remembers what it was sent. */
const openPage = Effect.fnUntraced(function* (
  answers: Readonly<Record<string, unknown>> = {},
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
  const play = yield* HtmlPlay.make(CustomizeClanPage, {}).pipe(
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
  const hasButton = (name: string, count = 1) =>
    play.expect(button(name)).toHaveCount(count);
  /** While something runs, nothing else can be pressed. */
  const isFree = play.expect(button("Add staff")).toBeDisabled(false);
  return { play, all, sent, asked, click, shows, hasButton, isFree };
});

/** Also in a list that is folded in, as tests can't unfold one. */
const button = (name: string) =>
  HtmlLocator.role("button", { name, hidden: true });
const QUESTION = "Is this list of The Pax right?";

layer(TestHost.layer(), { buildPerTest: true })(
  "a list of the game that waits",
  (it) => {
    it.effect("says who leaves and whose rank changes, until it is used", () =>
      Effect.gen(function* () {
        const { all, sent, click, shows, isFree } = yield* openPage();
        yield* shows(QUESTION);
        yield* shows("1 member will leave the clan");
        yield* shows("1 member will get another rank");
        yield* shows(
          "Ex Maxed probably has another name now, so they stay in the clan.",
        );

        all["/customize/clan/syncs/confirm"] = {
          waiting: null,
          history: [
            { ...applied, status: "applied", undoneAt: null },
            ...history,
          ],
        };
        yield* click("Yes, use this list");
        assert.deepStrictEqual(sent, [
          ["/customize/clan/syncs/confirm", { username: "Example", id: 3 }],
        ]);
        yield* shows(QUESTION, 0);
        yield* shows("1 left, 1 new rank");
        yield* isFree;
      }),
    );

    it.effect("can be left out", () =>
      Effect.gen(function* () {
        const { all, sent, click, shows, isFree } = yield* openPage();
        all["/customize/clan/syncs/dismiss"] = { waiting: null, history };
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
          history,
          waiting: { ...waiting, id: 4, leavers: [], renamed: [] },
        };
        yield* click("Yes, use this list");
        yield* shows(gone.message);
        yield* shows(QUESTION);
        yield* shows("1 member will leave the clan", 0);
      }),
    );
  },
);

layer(TestHost.layer(), { buildPerTest: true })("the lists before it", (it) => {
  it.effect("can be undone when they were used", () =>
    Effect.gen(function* () {
      const { all, sent, click, hasButton, shows, isFree } = yield* openPage();
      yield* hasButton("Undo");
      all["/customize/clan/syncs/undo"] = {
        waiting: null,
        history: [{ ...history[0], status: "undone", undoneAt: takenAt }],
      };
      yield* click("Undo");
      assert.deepStrictEqual(sent, [
        ["/customize/clan/syncs/undo", { username: "Example", id: 2 }],
      ]);
      yield* hasButton("Undo", 0);
      yield* isFree;
      yield* shows("Undone");
    }),
  );

  it.effect("don't have to be there", () =>
    Effect.gen(function* () {
      const { play, shows } = yield* openPage({
        "/customize/clan/syncs": { waiting: null, history: [] },
      });
      yield* shows(QUESTION, 0);
      yield* shows("Members");
      yield* play
        .expect(HtmlLocator.role("list", { name: "Earlier lists" }))
        .toHaveCount(0);
    }),
  );

  it.effect("say so when they can't be loaded", () =>
    Effect.gen(function* () {
      const { shows } = yield* openPage({ "/customize/clan/syncs": undefined });
      yield* shows("Couldn't load the member lists");
      yield* shows("Staff");
    }),
  );
});

layer(TestHost.layer(), { buildPerTest: true })("the staff of a clan", (it) => {
  it.effect("is picked from the other members", () =>
    Effect.gen(function* () {
      const { play, all, sent, click, hasButton, shows } = yield* openPage();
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
      const { all, sent, click, shows } = yield* openPage();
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
      const { hasButton, shows } = yield* openPage({
        "/customize/clan": {
          ...ownedClan,
          management: { ...ownedClan.management, role: "staff" },
        },
      });
      yield* hasButton("Yes, use this list");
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
