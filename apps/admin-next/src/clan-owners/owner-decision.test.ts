import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { candidate, exampleAnswers } from "../testing/example-answers.ts";
import { accountIdOf } from "../testing/rows.ts";
import { json, refused, withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const soon = TestClock.adjust("1 second");
const claims = { url: "/?show=clan-claims" };
const clan = { url: "/clan/The%20Pax" };
const evidence = exampleAnswers["/clan-owners/check"] as object;
const { accountId, clanName } = candidate;

describe("the claim on a clan", () => {
  it.effect("is granted with everything that was on the screen", () =>
    withApp(claims, ({ asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.expect(Locator.text("2 of 5 needed")).toExist();
        yield* play.expect(Locator.text("1")).toExist();
        yield* play
          .expect(
            Locator.text(
              "1 staff member synced lately without naming an owner.",
            ),
          )
          .toExist();
        yield* play.click(button("Make Ex Claimer the owner"));
        yield* play
          .expect(role("dialog", { name: /^Make Ex Claimer the owner of/ }))
          .toExist();
        yield* play.expect(Locator.text(/^Ex Owner loses the clan/)).toExist();
        assert.deepStrictEqual(done(), []);
        yield* play.click(button("Yes, make Ex Claimer the owner"));
        yield* soon;
        assert.deepStrictEqual(done(), ["/clan-owners/give"]);
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/clan-owners/give")?.body,
          { accountId, clanName, ownerId: accountIdOf("Ex Owner"), evidence },
        );
        yield* play
          .expect(Locator.text("Ex Claimer owns The Pax now"))
          .toExist();
      }),
    ),
  );

  it.effect("is turned down by when it was made, once confirmed", () =>
    withApp(claims, ({ asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.click(
          button("Turn down the claim of Ex Claimer on The Pax"),
        );
        yield* play
          .expect(
            Locator.text(
              "Ex Claimer can't claim The Pax again. You can still make them the owner yourself, on the page of the clan.",
            ),
          )
          .toExist();
        assert.deepStrictEqual(done(), []);
        yield* play.click(button("Yes, turn down"));
        yield* soon;
        assert.deepStrictEqual(done(), ["/clan-owners/deny"]);
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/clan-owners/deny")?.body,
          { accountId, clanName, createdAt: candidate.claim.createdAt },
        );
      }),
    ),
  );

  it.effect("says what giving it changes for their own clan", () =>
    withApp(
      {
        ...claims,
        answers: {
          "/clan-owners": json([{ ...candidate, owner: null, owns: "Ex Pax" }]),
          "/clan-owners/check": json({ ...evidence, renamedFrom: "Ex Pax" }),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play
            .expect(Locator.text(/^This looks like the new name of Ex Pax/))
            .toExist();
          yield* play.click(button("Give their clan this name"));
          yield* play
            .expect(Locator.text(/^Ex Pax gets this name, and keeps its page/))
            .toExist();
          yield* play.expect(button(/^Yes, give their clan/)).toExist();
        }),
    ),
  );

  it.effect("says that another clan has the name, and what a yes does", () =>
    withApp(
      {
        ...claims,
        answers: {
          "/clan-owners": json([
            { ...candidate, isClanBlocked: true, owns: "Ex Pax" },
          ]),
          "/clan-owners/check": json({
            ...evidence,
            renamedFrom: "Ex Pax",
            isNameInUse: true,
          }),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play
            .expect(Locator.text(/now\. Another clan here has that name\.$/))
            .toExist();
          yield* play
            .expect(Locator.text(/^You blocked the clan that has this/))
            .toExist();
          yield* play.click(button("Give their clan this name"));
          yield* play
            .expect(Locator.text(/The clan of Ex Owner keeps its own too/))
            .toExist();
        }),
    ),
  );

  it.effect("can't be granted without an answer about the members", () =>
    withApp(
      { ...claims, answers: { "/clan-owners/check": refused("Not anymore.") } },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(Locator.text(/Not anymore\.$/)).toExist();
          yield* play.expect(button("Make Ex Claimer the owner")).toBeAbsent();
          yield* play.expect(button(/^Turn down the claim/)).toExist();
        }),
    ),
  );
});

describe("the page of a clan", () => {
  it.effect("takes it back from who has it, once that is confirmed", () =>
    withApp(clan, ({ asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Take The Pax back from Ex Owner"));
        assert.deepStrictEqual(done(), []);
        yield* play.click(button("Yes, take it back"));
        yield* soon;
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/clan-owners/take-back")?.body,
          { clanName, ownerId: accountIdOf("Ex Owner") },
        );
      }),
    ),
  );

  it.effect("blocks it, and allows it again without a question", () =>
    Effect.gen(function* () {
      const found = exampleAnswers["/clan-owners/find"] as object;
      const blocked = json({ ...found, blockedAt: "1969-12-31 12:00:00" });
      yield* withApp(clan, ({ answers, asked, done, play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Block The Pax"));
          answers.set("/clan-owners/find", blocked);
          yield* play.click(button("Yes, block"));
          yield* soon;
          yield* play.expect(Locator.text("Blocked")).toExist();
          yield* play.click(button("Allow The Pax again"));
          yield* soon;
          assert.deepStrictEqual(done(), [
            "/clan-owners/set-blocked",
            "/clan-owners/set-blocked",
          ]);
          assert.deepStrictEqual(
            asked
              .filter(({ path }) => path === "/clan-owners/set-blocked")
              .map(({ body }) => body),
            [
              { clanId: 1, clanName, isBlocked: true },
              { clanId: 1, clanName, isBlocked: false },
            ],
          );
        }),
      );
    }),
  );

  it.effect("offers it only to who can have it", () =>
    Effect.gen(function* () {
      const found = exampleAnswers["/clan-owners/find"] as object;
      for (const [more, why] of [
        [{ isGameOwner: false }, /^Ex Claimer isn't in the clan/],
        [
          { isGameOwner: false, bannedName: "Ex Banned" },
          /^Ex Banned is banned/,
        ],
      ] as const) {
        const answers = {
          "/clan-owners/find": json({
            ...found,
            candidates: [{ ...candidate, ...more }],
          }),
        };
        yield* withApp({ ...clan, answers }, ({ asked, play }) =>
          Effect.gen(function* () {
            yield* play.expect(Locator.text(why)).toExist();
            yield* play.expect(button(/^Make .* the owner$/)).toBeAbsent();
            assert.isUndefined(
              asked.find(({ path }) => path === "/clan-owners/check"),
            );
          }),
        );
      }
    }),
  );
});
