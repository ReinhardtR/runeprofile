import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { KeyValueStore } from "effect/persistence";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { TooManyCompetitions } from "@runeprofile/contract/site/errors";

import { SiteClient } from "../api/site-client.ts";
import { AppRoute } from "../routes.ts";
import { ApiFake } from "../testing/api-fake.ts";
import {
  exampleCompetition,
  exampleSite,
  listedCompetition,
} from "../testing/example-site.ts";
import { manageLayer } from "./manage-api.ts";
import { ManageCompetitionPage } from "./manage-competition-page.ts";
import { NewCompetitionPage } from "./new-competition-page.ts";
import { OwnCompetitions } from "./own-competitions.ts";

const LIST = "/customize/competitions";
const ONE = `${LIST}/1`;
const props = { route: AppRoute.ManageCompetition({ params: { id: "1" } }) };
const LAST_PAGE = {
  nextCursor: null,
  prevCursor: null,
  hasMore: false,
  hasPrev: false,
};

const own = {
  ...LAST_PAGE,
  username: "Example",
  isPaused: false,
  clanName: "The Pax",
  open: [listedCompetition],
  ended: [],
};
const full = {
  ...own,
  open: [1, 2, 3].map((id) => ({
    ...listedCompetition,
    id,
    title: `Race ${id}`,
  })),
};
const ownOne = {
  username: "Example",
  competition: {
    ...exampleCompetition,
    players: exampleCompetition.players.map((player, index) => ({
      ...player,
      formerName: index === 1 ? "Ex Before" : null,
    })),
  },
  removed: ["Ex Gone"],
};

/** What was sent, as `["POST /path", body]`. */
type Sent = Array<readonly [string, unknown]>;

const siteWith = (
  answers: Readonly<Record<string, unknown>>,
  sent: Sent = [],
) => {
  const all: Readonly<Record<string, unknown>> = {
    "GET /customize/clan/members": exampleSite["/clans/The%20Pax/members"],
    "GET /clans/The%20Pax/without-profile":
      exampleSite["/clans/The%20Pax/without-profile"],
    ...answers,
  };
  return Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: LIST }),
    KeyValueStore.layerMemory,
    SiteClient.layer.pipe(
      Layer.provideMerge(
        Layer.effect(
          HttpClient.HttpClient,
          Effect.succeed(
            HttpClient.make((request, { pathname }) =>
              Effect.gen(function* () {
                const { method } = request;
                const web = yield* Effect.orDie(
                  HttpClientRequest.toWeb(request),
                );
                if (method === "POST") {
                  const body = yield* Effect.promise(() => web.json());
                  sent.push([`POST ${pathname}`, body]);
                }
                const answer = all[`${method} ${pathname}`];
                return HttpClientResponse.fromWeb(
                  request,
                  answer instanceof TooManyCompetitions
                    ? Response.json(
                        { code: answer._tag, message: answer.message },
                        { status: 409 },
                      )
                    : answer === undefined
                      ? new Response(null, { status: 204 })
                      : Response.json(answer),
                );
              }),
            ),
          ),
        ),
      ),
      Layer.provideMerge(ApiFake([])),
    ),
  ).pipe(Layer.provideMerge(TestHost.layer()));
};

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });
const title = HtmlLocator.label("Title");
const List = OwnCompetitions.pipe(Component.provide([manageLayer]));

const fillIn = Effect.fnUntraced(function* () {
  const play = yield* HtmlPlay.make(NewCompetitionPage, {});
  yield* play.type(title, " Example race ");
  yield* play.click(button("Attack"));
  yield* play.click(button("Strength"));
  yield* play.click(button("Attack"));
  return play;
});

const created: Sent = [];
layer(
  siteWith(
    { [`GET ${LIST}`]: own, [`POST ${LIST}`]: { ...listedCompetition, id: 7 } },
    created,
  ),
)("making a competition", (it) => {
  it.effect("shows what the clan will see, sends it and goes to its page", () =>
    Effect.gen(function* () {
      const play = yield* fillIn();
      yield* play.expect(Locator.text("What your clan will see")).toExist();
      yield* play.expect(Locator.text("Example race")).toExist();
      yield* play.click(button("Create"));
      const [[path, body] = []] = created;
      assert.strictEqual(path, `POST ${LIST}`);
      assert.deepInclude(body, {
        username: "Example",
        title: "Example race",
        metrics: ["Strength"],
        startsAt: null,
      });
      const router = yield* Router.Router;
      assert.strictEqual(router.location().url, `${LIST}/7`);
    }),
  );
});

const unsent: Sent = [];
layer(siteWith({ [`GET ${LIST}`]: own }, unsent))(
  "a competition without a title",
  (it) => {
    it.effect("isn't sent", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(NewCompetitionPage, {});
        yield* play.expect(Locator.text("Give it a title.")).toBeAbsent();
        yield* play.click(button("Create"));
        yield* play.expect(Locator.text("Give it a title.")).toExist();
        yield* play.expect(Locator.text("Pick at least one skill.")).toExist();
        yield* play
          .expect(
            Locator.text(
              "Not saved yet. Pick at least one skill. Give it a title.",
            ),
          )
          .toExist();
        assert.lengthOf(unsent, 0);
      }),
    );
  },
);

const refusal = new TooManyCompetitions();
layer(siteWith({ [`GET ${LIST}`]: own, [`POST ${LIST}`]: refusal }))(
  "a competition that the API refuses",
  (it) => {
    it.effect("stays as it was filled in, with the reason", () =>
      Effect.gen(function* () {
        const play = yield* fillIn();
        yield* play.click(button("Create"));
        yield* play.expect(Locator.text(refusal.message)).toExist();
        yield* play.expect(title).toHaveValue(" Example race ");
        yield* play.expect(button("Create")).toBeDisabled(false);
      }),
    );
  },
);

const PAUSED = "No new competitions right now";
const newLink = HtmlLocator.role("link", { name: "New competition" });

for (const [name, answer, reason] of [
  ["while the checks are off", { ...own, isPaused: true }, PAUSED],
  ["when three are open", full, /^A clan can have 3 planned or running/],
] as const) {
  layer(siteWith({ [`GET ${LIST}`]: answer }), { buildPerTest: true })(
    name,
    (it) => {
      it.effect("the list says why there can't be another one", () =>
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(List, {});
          yield* play.expect(Locator.text(reason)).toExist();
          yield* play.expect(newLink).toBeAbsent();
        }),
      );

      it.effect("nothing can be made", () =>
        Effect.gen(function* () {
          const play = yield* fillIn();
          yield* play.expect(Locator.text(reason)).toExist();
          yield* play.expect(button("Create")).toBeDisabled();
        }),
      );
    },
  );
}

layer(siteWith({ [`GET ${LIST}`]: null, [`GET ${ONE}`]: null }), {
  buildPerTest: true,
})("someone who isn't staff", (it) => {
  const reason = Locator.text(
    "Only the owner of a clan and their staff can do this",
  );

  it.effect("can't make a competition", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(NewCompetitionPage, {});
      yield* play.expect(reason).toExist();
      yield* play.expect(button("Create")).toBeAbsent();
    }),
  );

  it.effect("can't change one", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(ManageCompetitionPage, props);
      yield* play.expect(reason).toExist();
      yield* play.expect(button(/Save|Delete|Take out/)).toBeAbsent();
    }),
  );
});

const changed: Sent = [];
layer(siteWith({ [`GET ${ONE}`]: ownOne }, changed))(
  "the staff of a clan",
  (it) => {
    it.effect("can take someone out, put them back, and delete it", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(ManageCompetitionPage, props);
        yield* play.expect(Locator.text("Was Ex Before")).toHaveCount(1);
        yield* play.click(button("Take out Ex Hiscores"));
        yield* play.click(button("Put back Ex Gone"));
        yield* play.click(button("Delete Example race"));
        yield* play.expect(Locator.text("Delete Example race?")).toExist();
        yield* play.expect(Locator.text(/^It's gone for good then/)).toExist();
        assert.lengthOf(changed, 2);
        yield* play.click(button("Delete for good"));
        const username = "Example";
        assert.deepStrictEqual(changed, [
          [
            `POST ${ONE}/players`,
            { username, player: "Ex Hiscores", isRemoved: true },
          ],
          [
            `POST ${ONE}/players`,
            { username, player: "Ex Gone", isRemoved: false },
          ],
          [`POST ${ONE}/delete`, { username }],
        ]);
      }),
    );
  },
);

const renamed: Sent = [];
layer(
  siteWith(
    { [`GET ${ONE}`]: ownOne, [`POST ${ONE}`]: listedCompetition },
    renamed,
  ),
)("a competition that started", (it) => {
  it.effect("can't change what counts, only its title and end", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(ManageCompetitionPage, props);
      yield* play.expect(button("Attack")).toBeAbsent();
      yield* play.expect(HtmlLocator.label("Starts")).toBeAbsent();
      yield* play.type(title, "Another race");
      yield* play.click(button("Save"));
      const [[path, body] = []] = renamed;
      assert.strictEqual(path, `POST ${ONE}`);
      assert.deepInclude(body, { title: "Another race" });
      yield* play
        .expect(button("Saved"))
        .toHaveAttribute("aria-disabled", "true");
      yield* play.click(button("Saved"));
      assert.lengthOf(renamed, 1);
    }),
  );
});

const started = ownOne.competition.players.map((player) => ({
  ...player,
  rank: null,
  gained: 0,
}));
layer(
  siteWith({
    [`GET ${ONE}`]: {
      ...ownOne,
      competition: { ...ownOne.competition, players: started },
    },
  }),
)("a competition that just started", (it) => {
  it.effect("has no places yet", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(ManageCompetitionPage, props);
      yield* play.expect(Locator.text("What your clan will see")).toExist();
      yield* play.expect(Locator.text("null")).toBeAbsent();
    }),
  );
});

const over = { ...ownOne.competition, status: "final" };
layer(siteWith({ [`GET ${ONE}`]: { ...ownOne, competition: over } }))(
  "a competition that is over",
  (it) => {
    it.effect("can't be changed, only deleted", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(ManageCompetitionPage, props);
        yield* play.expect(title).toBeAbsent();
        yield* play.expect(button("Delete Example race")).toExist();
      }),
    );
  },
);
