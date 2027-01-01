import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import type { Html } from "effect/ui/html";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import {
  example,
  exampleAnswers,
  nameClaim,
} from "../testing/example-answers.ts";
import { accountIdOf } from "../testing/rows.ts";
import { json, later, refused, withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const question = (name: string) => role("heading", { name });
const soon = TestClock.adjust("1 second");

const SECOND_CLICK: Html.ClickPayload = {
  button: 0,
  x: 0,
  y: 0,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId: 1,
  pointerType: "mouse",
  clickCount: 2,
};

const CLAIMS = [
  nameClaim("Ex One", "First"),
  nameClaim("Ex Two", "Second"),
  nameClaim("Ex Three", "Third"),
];
const names = { url: "/?show=names", answers: { "/names": json(CLAIMS) } };

describe("the front page", () => {
  it.effect("opens the newest, and keeps what is open in the address", () =>
    withApp({ url: "/" }, ({ play, url }) =>
      Effect.gen(function* () {
        yield* play.expect(question("Who is Ex Old?")).toExist();
        yield* play.click(button(/^The Pax has a new page/));
        yield* play.expect(question("Is this fine for The Pax?")).toExist();
        assert.strictEqual(
          decodeURIComponent(url()).replaceAll("+", " "),
          "/?open=clan-pages: The Pax",
        );
      }),
    ),
  );

  it.effect("opens nothing until every list is there", () =>
    withApp(
      {
        url: "/",
        answers: { "/clan-pages": later(3, exampleAnswers["/clan-pages"]) },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(button(/^Ex Iron wants/)).toExist();
          yield* play.expect(question("Who is Ex Old?")).toBeAbsent();
          yield* TestClock.adjust("3 seconds");
          yield* play.expect(question("Who is Ex Old?")).toExist();
        }),
    ),
  );

  it.effect("keeps what is open when something newer comes in", () =>
    withApp({ url: "/", answers: { "/names": "broken" } }, (admin) =>
      Effect.gen(function* () {
        const { answers, play } = admin;
        yield* play.expect(question("Is this fine for The Pax?")).toExist();
        answers.set("/names", json(exampleAnswers["/names"]));
        yield* play.click(button("Try again"));
        yield* soon;
        yield* play.expect(button(/^Ex Iron wants/)).toExist();
        yield* play.expect(question("Is this fine for The Pax?")).toExist();
      }),
    ),
  );

  it.effect("says of each list that it didn't load", () =>
    withApp(
      { url: "/", answers: { "/names": "broken", "/clan-pages": "broken" } },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(Locator.text(/^Names didn't load/)).toExist();
          yield* play.expect(Locator.text(/^Clan pages didn't/)).toExist();
        }),
    ),
  );

  it.effect("goes on with what takes the place of what is done", () =>
    withApp(names, ({ answers, asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.click(button(/^Ex Two wants/));
        answers.set("/names", json([CLAIMS[0], CLAIMS[2]]));
        yield* play.click(button("Second keeps it"));
        yield* soon;
        assert.deepStrictEqual(done(), ["/accounts/clear-name"]);
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/accounts/clear-name")?.body,
          { accountId: CLAIMS[1]?.accountId, name: "Second" },
        );
        yield* play.expect(question("Who is Third?")).toExist();
        yield* play
          .expect(
            Locator.text(
              "Second keeps it, and Ex Two doesn't wait for it anymore",
            ),
          )
          .toExist();
      }),
    ),
  );

  it.effect("keeps what wasn't done, and says why", () =>
    withApp(
      {
        ...names,
        answers: {
          ...names.answers,
          "/accounts/give-name": refused("Something changed."),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Give it to Ex One"));
          yield* play.expect(Locator.text("Something changed.")).toExist();
          yield* play.expect(question("Who is First?")).toExist();
        }),
    ),
  );

  it.effect("does something once, however often it is clicked", () =>
    withApp(
      {
        ...names,
        answers: { ...names.answers, "/accounts/give-name": "slow" },
      },
      ({ done, play }) =>
        Effect.gen(function* () {
          const give = button("Give it to Ex One");
          yield* play.click(give);
          yield* play.expect(give).toBeDisabled();
          assert.deepStrictEqual(done(), ["/accounts/give-name"]);
        }),
    ),
  );

  it.effect("does nothing to the next one with the end of a double click", () =>
    withApp(names, ({ answers, done, play }) =>
      Effect.gen(function* () {
        const keeps = button(/ keeps it$/);
        answers.set("/names", json(CLAIMS.slice(1)));
        yield* play.click(keeps);
        yield* soon;
        yield* play.expect(question("Who is Second?")).toExist();
        yield* play.fire(keeps, "click", SECOND_CLICK);
        yield* play.expectIgnored();
        yield* soon;
        assert.deepStrictEqual(done(), ["/accounts/clear-name"]);
      }),
    ),
  );

  it.effect("asks before a name goes against the hiscores", () =>
    withApp(
      {
        ...names,
        answers: {
          ...names.answers,
          "/names/check": json({
            hiscores: "known",
            claimant: { totalLevel: 1000, fit: "mismatch" },
            holder: { totalLevel: 2000, fit: "match" },
          }),
        },
      },
      ({ done, play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Give it to Ex One"));
          const dialog = role("dialog", { name: "Give First to Ex One?" });
          yield* play.expect(dialog).toExist();
          assert.deepStrictEqual(done(), []);
          yield* play.click(button("Yes, give it to Ex One"));
          assert.deepStrictEqual(done(), ["/accounts/give-name"]);
        }),
    ),
  );

  const evidence = [
    ["match", "mismatch", "Give it to Ex One"],
    ["mismatch", "match", "First keeps it"],
    ["close", "mismatch", null],
    ["match", "match", null],
  ] as const;
  for (const [claimant, holder, filled] of evidence) {
    it.effect(
      `fills ${filled ?? "neither"} for ${claimant} and ${holder}`,
      () =>
        withApp(
          {
            ...names,
            answers: {
              ...names.answers,
              "/names/check": json({
                hiscores: "known",
                claimant: { totalLevel: 1000, fit: claimant },
                holder: { totalLevel: 2000, fit: holder },
              }),
            },
          },
          ({ play }) =>
            Effect.gen(function* () {
              for (const name of ["Give it to Ex One", "First keeps it"]) {
                const look = name === filled ? "bg-primary" : "bg-secondary";
                yield* play
                  .expect(button(name))
                  .toHaveAttribute("class", new RegExp(look));
              }
            }),
        ),
    );
  }

  it.effect("says what the next full log does after an item is deleted", () =>
    Effect.gen(function* () {
      for (const [url, checkbox] of [
        ["/?show=items", /^Select the wrong Abyssal whip/],
        ["/player/Example?tab=items", /^Select Abyssal whip/],
      ] as const) {
        yield* withApp({ url }, ({ play }) =>
          Effect.gen(function* () {
            yield* play.click(role("checkbox", { name: checkbox }));
            yield* play.click(button(/^Delete 1 item/));
            yield* play
              .expect(
                Locator.text(/log.* takes away every other item that isn't in/),
              )
              .toExist();
          }),
        );
      }
    }),
  );

  it.effect("counts only what happens, and calls it the same all along", () =>
    withApp({ url: "/?show=items" }, ({ play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Use the game's items"));
        yield* play
          .expect(role("dialog", { name: "Use the game's items for Example?" }))
          .toExist();
        yield* play
          .expect(
            Locator.text(
              "What happens: 2 items deleted, 1 activity deleted. This can't be undone.",
            ),
          )
          .toExist();
        yield* play.click(button("Yes, use the game's items"));
        yield* soon;
        yield* play
          .expect(
            Locator.text(
              "Used the game's items for Example: 2 items deleted, 1 activity deleted",
            ),
          )
          .toExist();
      }),
    ),
  );

  it.effect("is calm when nothing waits", () =>
    withApp(
      {
        url: "/",
        answers: {
          "/names": json([]),
          "/clan-owners": json([]),
          "/clan-pages": json([]),
          "/bans/refused": json([]),
          "/discrepancies": json([]),
        },
      },
      ({ play }) =>
        play.expect(Locator.text("Nothing waits for you")).toExist(),
    ),
  );
});

describe("doing the same to all of them", () => {
  const start = button("Give free names");
  const confirm = button("Give 3 names");

  it.effect("goes one by one, and says who was left out and why", () =>
    withApp(
      {
        ...names,
        answers: {
          ...names.answers,
          "/accounts/give-name": refused("Something changed."),
        },
      },
      ({ asked, done, play }) =>
        Effect.gen(function* () {
          yield* play.click(start);
          assert.deepStrictEqual(done(), []);
          yield* soon;
          yield* play.click(confirm);
          yield* soon;
          assert.deepStrictEqual(
            asked.flatMap(({ body, path }) =>
              path === "/accounts/give-name"
                ? [Reflect.get(Object(body), "username")]
                : [],
            ),
            ["Ex One", "Ex Two", "Ex Three"],
          );
          yield* play
            .expect(role("dialog", { name: "0 done, 3 not" }))
            .toExist();
          yield* play
            .expect(
              Locator.text("Ex Two didn't get Second: Something changed."),
            )
            .toExist();
        }),
    ),
  );

  it.effect("counts who got the name along with another one", () =>
    withApp(
      {
        ...names,
        answers: {
          ...names.answers,
          "/accounts/give-name": refused("Something changed."),
          "/accounts/find": json({
            ...example,
            id: accountIdOf("Ex Two"),
            username: "Second",
          }),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.click(start);
          yield* soon;
          yield* play.click(confirm);
          yield* soon;
          yield* play
            .expect(role("dialog", { name: "1 done, 2 not" }))
            .toExist();
          yield* play.expect(Locator.text(/^Ex One didn't get/)).toExist();
          yield* play.expect(Locator.text(/^Ex Two didn/)).toBeAbsent();
        }),
    ),
  );

  it.effect("stops after the one that is on its way", () =>
    withApp(
      {
        ...names,
        answers: { ...names.answers, "/accounts/give-name": "slow" },
      },
      ({ done, play }) =>
        Effect.gen(function* () {
          yield* play.click(start);
          yield* soon;
          yield* play.click(confirm);
          yield* play.click(button("Stop"));
          yield* play.expect(button("Stop")).toBeDisabled();
          yield* soon;
          assert.deepStrictEqual(done(), ["/accounts/give-name"]);
        }),
    ),
  );
});
