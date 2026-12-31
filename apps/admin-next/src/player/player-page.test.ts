import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { example } from "../testing/example-answers.ts";
import { accountIdOf } from "../testing/rows.ts";
import {
  type Play,
  json,
  lost,
  refused,
  withApp,
} from "../testing/with-app.ts";

const { label, role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const soon = TestClock.adjust("1 second");
const accountId = example.id;
const page = { url: "/player/Example" };

describe("the page of a player", () => {
  it.effect("sends only what changed, and goes to the new name", () =>
    withApp(page, ({ answers, asked, play, url }) =>
      Effect.gen(function* () {
        yield* play.click(button("Edit"));
        yield* play
          .expect(Locator.text(/^Their next sync sets the name.* back/))
          .toExist();
        yield* play.type(label("Username"), "Ex Renamed");
        yield* play.type(label("Clan title"), "");
        answers.set(
          "/accounts/find",
          json({ ...example, username: "Ex Renamed", clanTitle: null }),
        );
        yield* play.click(button("Save"));
        yield* soon;
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/accounts/update")?.body,
          { accountId, changes: { username: "Ex Renamed", clanTitle: null } },
        );
        assert.strictEqual(url(), "/player/Ex%20Renamed");
        yield* play
          .expect(role("dialog", { name: "Edit Example" }))
          .toBeAbsent();
      }),
    ),
  );

  it.effect("doesn't send what can't be, and keeps it on the screen", () =>
    withApp(page, ({ done, play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Edit"));
        yield* play.type(label("Username"), "Much too long for a name");
        yield* play.click(button("Save"));
        yield* soon;
        assert.deepStrictEqual(done(), []);
        yield* play.expect(role("dialog", { name: "Edit Example" })).toExist();
      }),
    ),
  );

  it.effect("switches a perk at once", () =>
    withApp(page, ({ asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.click(role("switch", { name: /^Clan editor/ }));
        yield* soon;
        assert.deepStrictEqual(done(), ["/accounts/set-perk"]);
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/accounts/set-perk")?.body,
          { accountId, perk: "isClanEditor", isGranted: true },
        );
        yield* play
          .expect(Locator.text("Example has Clan editor now"))
          .toExist();
      }),
    ),
  );

  it.effect("deletes only after their name is typed", () =>
    withApp(page, ({ asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Ban or delete"));
        yield* play.click(role("menuitem", { name: "Delete…" }));
        yield* play.expect(button("Delete")).toBeDisabled();
        yield* play.type(label("Type Example to confirm"), "example");
        yield* play.expect(button("Delete")).toBeDisabled();
        yield* play.type(label("Type Example to confirm"), "Example");
        assert.deepStrictEqual(done(), []);
        yield* play.click(button("Delete"));
        yield* soon;
        assert.deepStrictEqual(done(), ["/accounts/remove"]);
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/accounts/remove")?.body,
          { accountId },
        );
      }),
    ),
  );

  it.effect("shows someone who is banned by the name they had", () =>
    withApp(
      {
        url: "/player/~hidden",
        answers: {
          "/accounts/find": json({
            ...example,
            username: "~hidden",
            bannedName: "Ex Banned",
          }),
          "/bans": json([
            {
              accountId,
              username: "Ex Banned",
              reason: "abuse",
              note: null,
              isAutomatic: false,
              createdAt: "1969-12-31 12:00:00",
              hiddenAs: "~hidden",
            },
          ]),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(role("heading", { name: /Ex Banned$/ })).toExist();
          yield* play.expect(Locator.text(/~hidden/)).toBeAbsent();
          yield* play.expect(button("Ask for a full sync")).toExist();
          yield* play.expect(button("Edit")).toBeAbsent();
          yield* play.click(button("Unban Ex Banned"));
          yield* play
            .expect(role("dialog", { name: "Unban Ex Banned?" }))
            .toExist();
        }),
    ),
  );

  it.effect("bans with the reason that was picked", () =>
    withApp(page, ({ asked, play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Ban or delete"));
        yield* play.click(role("menuitem", { name: "Ban…" }));
        yield* play.type(label("Note, only for you"), "  seen before  ");
        yield* play.click(button("Ban"));
        yield* soon;
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/bans/ban")?.body,
          {
            accountId,
            reason: "abuse",
            note: "seen before",
            deletesProfile: false,
          },
        );
      }),
    ),
  );

  it.effect("bans who was refused, as long as they have no profile", () =>
    withApp({ url: "/players?tab=refused" }, ({ asked, play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Ban Ex Refused"));
        yield* play.click(button("Ban"));
        yield* soon;
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/bans/ban")?.body,
          {
            accountId: accountIdOf("Ex Refused"),
            reason: "private_server",
            note: null,
            deletesProfile: false,
            expectsNoProfile: true,
          },
        );
      }),
    ),
  );

  it.effect("deletes the activities that are selected, and asks first", () =>
    withApp(page, ({ asked, done, play }) =>
      Effect.gen(function* () {
        yield* play.click(
          role("checkbox", { name: /^Select Reached level 99.*11:00:00$/ }),
        );
        yield* play.click(button("Delete 1 activity"));
        assert.deepStrictEqual(done(), []);
        yield* play.click(button("Yes, delete 1 activity"));
        yield* soon;
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/activities/remove")?.body,
          { accountId, activityIds: ["a3"] },
        );
      }),
    ),
  );

  it.effect("keeps a kind of activity in the address", () =>
    withApp(page, ({ asked, play, url }) =>
      Effect.gen(function* () {
        yield* play.click(role("combobox", { name: "Kind" }));
        yield* play.click(role("option", { name: "Level (3)" }));
        yield* soon;
        assert.strictEqual(url(), "/player/Example?type=level_up");
        assert.deepStrictEqual(
          asked.findLast(({ path }) => path === "/activities/list")?.body,
          { accountId, page: 1, type: "level_up" },
        );
      }),
    ),
  );

  it.effect("says why someone has no profile", () =>
    withApp(
      {
        url: "/player/ex%20banned",
        answers: {
          "/accounts/find": json(
            { _tag: "AccountNotFound", message: "Account not found." },
            404,
          ),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play
            .expect(role("heading", { name: "ex banned has no profile" }))
            .toExist();
          yield* play.expect(button(/^Unban/)).toExist();
        }),
    ),
  );

  for (const [what, path, act, title, look] of [
    [
      "ban",
      "/bans/ban",
      (play: Play) =>
        Effect.gen(function* () {
          yield* play.click(button("Ban or delete"));
          yield* play.click(role("menuitem", { name: "Ban…" }));
          yield* play.click(button("Ban"));
        }),
      ["Example may be banned", "Could not ban Example"],
      /Look in the list of bans before you try again\.$/,
    ],
    [
      "delete",
      "/accounts/remove",
      (play: Play) =>
        Effect.gen(function* () {
          yield* play.click(button("Ban or delete"));
          yield* play.click(role("menuitem", { name: "Delete…" }));
          yield* play.type(label("Type Example to confirm"), "Example");
          yield* play.click(button("Delete"));
        }),
      ["Example may be deleted", "Could not delete Example"],
      /Search for them before you try again\.$/,
    ],
    [
      "resend",
      "/activities/resend",
      (play: Play) =>
        Effect.gen(function* () {
          yield* play.click(
            role("checkbox", { name: /^Select Reached level 99.*11:00:00$/ }),
          );
          yield* play.click(button("Resend 1 to Discord"));
          yield* soon;
          yield* play.click(button("Send"));
        }),
      ["It may have been sent", "Could not send"],
      /Look in the channel before you send it again\.$/,
    ],
  ] as const) {
    it.effect(`says what a ${what} may have done when its answer is lost`, () =>
      Effect.gen(function* () {
        const [unsure, failed] = title;
        for (const answer of ["broken", lost] as const) {
          yield* withApp({ ...page, answers: { [path]: answer } }, ({ play }) =>
            Effect.gen(function* () {
              yield* act(play);
              yield* soon;
              yield* play.expect(Locator.text(unsure)).toExist();
              yield* play.expect(Locator.text(look)).toExist();
              yield* play.expect(Locator.text(failed)).toBeAbsent();
            }),
          );
        }
        yield* withApp(
          { ...page, answers: { [path]: refused("No.") } },
          ({ play }) =>
            Effect.gen(function* () {
              yield* act(play);
              yield* soon;
              yield* play.expect(Locator.text(failed)).toExist();
              yield* play.expect(Locator.text("No.")).toExist();
              yield* play.expect(Locator.text(unsure)).toBeAbsent();
            }),
        );
      }),
    );
  }

  it.effect("keeps a dialog open when it didn't work", () =>
    withApp(
      { ...page, answers: { "/accounts/update": refused("It is taken.") } },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Edit"));
          yield* play.type(label("Username"), "Ex Taken");
          yield* play.click(button("Save"));
          yield* soon;
          yield* play.expect(Locator.text("It is taken.")).toExist();
          yield* play.expect(label("Username")).toHaveValue("Ex Taken");
        }),
    ),
  );
});
