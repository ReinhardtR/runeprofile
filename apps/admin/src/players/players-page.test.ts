import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";

import {
  candidate,
  exampleAnswers,
  refusedProfile,
} from "../testing/example-answers.ts";
import { accountIdOf } from "../testing/rows.ts";
import { json, withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const soon = TestClock.adjust("1 second");

const [examplePage] = exampleAnswers["/clan-pages"] as ReadonlyArray<object>;

const refused = (username: string, more: object) => ({
  ...refusedProfile,
  accountId: accountIdOf(username),
  username,
  ...more,
});
const sent = (clanName: string, status: string) => ({
  ...examplePage,
  id: clanName.length,
  clanId: clanName.length,
  clanName,
  status,
});

const DENIED = { status: "denied", createdAt: "1969-12-31 12:00:00" };

const answers = {
  "/bans/refused": json([
    refused("Ex Waits", { isAllowed: false }),
    refused("Ex Allowed", { isAllowed: true }),
    refused("Ex Unbanned", { isAllowed: true, days: 0, sign: null }),
  ]),
  "/clan-owners": json([
    candidate,
    { ...candidate, clanName: "Denied", claim: DENIED },
    { ...candidate, clanName: "Left", isGameOwner: false },
    { ...candidate, clanName: "Ex Clan", isClanBlocked: true },
  ]),
  "/clan-pages": json([
    sent("Pending", "pending"),
    sent("Approved", "approved"),
    sent("Blocked", "blocked"),
  ]),
};

describe("what was decided", () => {
  const people = {
    "Ex Waits": "waits",
    "Ex Allowed": "decided",
    "Ex Unbanned": "decided",
  };
  const clans = {
    Pending: "waits",
    Approved: "decided",
    Blocked: "decided",
  };
  const claims = { "The Pax": "waits", Denied: "decided", Left: "decided" };
  for (const [url, page, names, shownAs] of [
    ["/", "waits", people, (name: string) => button(RegExp(`^${name} was`))],
    ["/", "waits", clans, (name: string) => button(RegExp(`^${name} has a`))],
    ["/", "waits", claims, (name: string) => button(RegExp(`claims ${name}`))],
    [
      "/players?tab=clans",
      "decided",
      claims,
      (name: string) => role("link", { name }),
    ],
    [
      "/players?tab=let-in",
      "decided",
      people,
      (name: string) => button(`Ban ${name}`),
    ],
    [
      "/players?tab=clan-pages",
      "decided",
      clans,
      (name: string) => role("link", { name }),
    ],
  ] as const) {
    const all = Object.entries(names);
    it.effect(`has at ${url} all of ${all.length} that belong there`, () =>
      withApp({ url, answers }, ({ play }) =>
        Effect.gen(function* () {
          for (const [name, where] of all) {
            yield* play
              .expect(shownAs(name))
              .toHaveCount(where === page ? 1 : 0);
          }
        }),
      ),
    );
  }

  it.effect("takes a clan back that went by itself", () =>
    withApp({ url: "/players?tab=clans-given" }, ({ asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Take Ex Given back from Ex Patient"));
        assert.deepStrictEqual(done(), []);
        yield* play.click(button("Yes, take it back"));
        yield* soon;
        assert.deepStrictEqual(done(), ["/clan-owners/take-back"]);
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/clan-owners/take-back")?.body,
          { clanName: "Ex Given", ownerId: accountIdOf("Ex Patient") },
        );
      }),
    ),
  );

  it.effect("gives a clan its name back, unless another one has it", () =>
    withApp({ url: "/players?tab=clans" }, ({ asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.expect(role("link", { name: "Ex Taken" })).toExist();
        yield* play.expect(button(/the name Ex Taken back$/)).toBeAbsent();
        yield* play.click(
          button("Give the clan of Ex Nameless the name Ex Free back"),
        );
        yield* soon;
        assert.deepStrictEqual(done(), ["/clan-owners/give-name-back"]);
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/clan-owners/give-name-back")
            ?.body,
          { clanId: 4, clanName: "Ex Free" },
        );
      }),
    ),
  );

  it.effect("loses who is refused again", () =>
    withApp({ url: "/players?tab=let-in", answers }, (admin) =>
      Effect.gen(function* () {
        const { answers, asked, play } = admin;
        answers.set(
          "/bans/refused",
          json([refused("Ex Allowed", { isAllowed: false })]),
        );
        yield* play.click(button("Undo letting in Ex Allowed"));
        yield* soon;
        yield* soon;
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/bans/refused/set-allowed")?.body,
          { accountId: accountIdOf("Ex Allowed"), isAllowed: false },
        );
        yield* play.expect(button("Ban Ex Allowed")).toBeAbsent();
      }),
    ),
  );
});
