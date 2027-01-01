import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { TooManyCompetitions } from "@runeprofile/contract/site/errors";

import { AppRoute } from "../routes.ts";
import { ApiFake } from "../testing/api-fake.ts";
import {
  exampleCompetition,
  listedCompetition,
} from "../testing/example-site.ts";
import { ManageCompetitionPage } from "./manage-competition-page.ts";
import { ManageCompetitionsPage } from "./manage-competitions-page.ts";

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
  competitions: [listedCompetition],
};
const ownOne = {
  username: "Example",
  competition: {
    ...exampleCompetition,
    players: exampleCompetition.players.map((player) => ({
      ...player,
      formerName: null,
    })),
  },
  removed: ["Ex Gone"],
};

/** What was sent, as `["POST /path", body]`. */
type Sent = Array<readonly [string, unknown]>;

const siteWith = (
  answers: Readonly<Record<string, unknown>>,
  sent: Sent = [],
) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: LIST }),
    Layer.effect(
      HttpClient.HttpClient,
      Effect.succeed(
        HttpClient.make((request, { pathname }) =>
          Effect.gen(function* () {
            const { method } = request;
            const web = yield* Effect.orDie(HttpClientRequest.toWeb(request));
            if (method === "POST") {
              const body = yield* Effect.promise(() => web.json());
              sent.push([`POST ${pathname}`, body]);
            }
            const answer = answers[`${method} ${pathname}`];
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
    ).pipe(Layer.provideMerge(ApiFake([]))),
  ).pipe(Layer.provideMerge(TestHost.layer()));

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const fillIn = Effect.fnUntraced(function* () {
  const play = yield* HtmlPlay.make(ManageCompetitionsPage, {});
  yield* play.click(button("New competition"));
  yield* play.type(HtmlLocator.label("Title"), " Example race ");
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
  it.effect("sends what was filled in and goes to its page", () =>
    Effect.gen(function* () {
      const play = yield* fillIn();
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
        const play = yield* HtmlPlay.make(ManageCompetitionsPage, {});
        yield* play.click(button("New competition"));
        yield* play.expect(Locator.text("Give it a title.")).toBeAbsent();
        yield* play.click(button("Create"));
        yield* play.expect(Locator.text("Give it a title.")).toExist();
        yield* play.expect(Locator.text("Pick at least one skill.")).toExist();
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
        yield* play.expect(button("Create")).toExist();
      }),
    );
  },
);

layer(siteWith({ [`GET ${LIST}`]: null, [`GET ${ONE}`]: null }), {
  buildPerTest: true,
})("someone who isn't staff", (it) => {
  const reason = Locator.text(
    "Only the owner of a clan and their staff can do this",
  );

  it.effect("can't make a competition", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(ManageCompetitionsPage, {});
      yield* play.expect(reason).toExist();
      yield* play.expect(button("New competition")).toBeAbsent();
    }),
  );

  it.effect("can't change one", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(ManageCompetitionPage, props);
      yield* play.expect(reason).toExist();
      yield* play.expect(button(/Change|Delete|Take out/)).toBeAbsent();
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
        yield* play.click(button("Take out Ex Hiscores"));
        yield* play.click(button("Put back Ex Gone"));
        yield* play.click(button("Delete"));
        yield* play.expect(Locator.text("Delete Example race?")).toExist();
        yield* play.submit(Locator.tag("form"));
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
  it.effect("can't change what counts", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(ManageCompetitionPage, props);
      yield* play.click(button("Change"));
      yield* play.expect(button("Attack")).toBeAbsent();
      yield* play.expect(button("Later")).toBeAbsent();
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
        yield* play.expect(button("Change")).toBeAbsent();
        yield* play.expect(button("Delete")).toExist();
      }),
    );
  },
);
