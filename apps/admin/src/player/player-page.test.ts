import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { afterEach, beforeEach, vi } from "vitest";

import { AppRoute } from "../routes.ts";
import { ban, example, refusedProfile } from "../testing/example-answers.ts";
import { accountIdOf } from "../testing/rows.ts";
import {
  type Play,
  json,
  later,
  lost,
  refused,
  withApp,
} from "../testing/with-app.ts";

const { label, role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const soon = TestClock.adjust("1 second");
const accountId = example.id;
const page = { url: "/player/Example" };
const nobody = json(
  { _tag: "AccountNotFound", message: "Account not found." },
  404,
);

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
        yield* play.click(role("switch", { name: /^Free clan perks/ }));
        yield* soon;
        assert.deepStrictEqual(done(), ["/accounts/set-perk"]);
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/accounts/set-perk")?.body,
          { accountId, perk: "hasFreeClanPerks", isGranted: true },
        );
        yield* play
          .expect(Locator.text("Example has Free clan perks now"))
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
              note: "Told twice",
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
          yield* play
            .expect(role("heading", { name: "Banned for abuse" }))
            .toExist();
          // The box says it, so what is below it doesn't say it again.
          yield* play.expect(Locator.text("Told twice")).toHaveCount(1);
          yield* play.expect(Locator.text(/^Banned$/)).toBeAbsent();
          for (const useless of ["Edit", "Ask for a full sync"]) {
            yield* play.expect(button(useless)).toBeAbsent();
          }
          yield* play
            .expect(role("link", { name: "On the site" }))
            .toBeAbsent();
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
    withApp({ url: "/?show=refused" }, ({ asked, play }) =>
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

  it.effect("forgets what was selected of a page that is gone", () =>
    withApp(page, ({ answers, play }) =>
      Effect.gen(function* () {
        const activity = (id: string) => ({
          id,
          type: "level_up",
          data: { name: "Fishing", level: 50 },
          createdAt: "1969-12-31 12:00:00",
        });
        answers.set(
          "/activities/list",
          later(1, {
            activities: [activity("b1")],
            counts: [{ type: "level_up", count: 3 }],
          }),
        );
        yield* play.click(role("combobox", { name: "Show" }));
        yield* play.click(role("option", { name: "Level (3)" }));
        // Still on the screen, until the answer is there.
        yield* play.click(
          role("checkbox", { name: /^Select Reached level 99.*11:00:00$/ }),
        );
        yield* play.expect(button("Delete 1 activity")).toExist();
        yield* Effect.repeat(soon, { times: 2 });
        yield* play.expect(role("checkbox", { name: /50/ })).toExist();
        yield* play.expect(button(/^Delete 1 activity/)).toBeAbsent();
        yield* play.expect(button(/^Resend/)).toBeAbsent();
      }),
    ),
  );

  it.effect("has nothing to click of the player before this one", () =>
    withApp(page, ({ answers, play, url }) =>
      Effect.gen(function* () {
        const copy = button("Copy Example");
        yield* play.expect(copy).toExist();
        answers.set("/accounts/find", later(5, example));
        yield* play.click(button(/^Find a player or clan/));
        yield* play.type(role("combobox", { name: /^Find a/ }), "ex iron");
        yield* soon;
        yield* play.click(role("option", { name: /Ex Iron/ }));
        yield* soon;
        yield* play.expect(role("dialog")).toBeAbsent();
        assert.strictEqual(url(), "/player/Ex%20Iron");
        yield* play.expect(copy).toBeAbsent();
        yield* play.expect(button("Edit")).toBeAbsent();
      }),
    ),
  );

  it.effect("keeps a kind of activity in the address", () =>
    withApp(page, ({ asked, play, url }) =>
      Effect.gen(function* () {
        yield* play.click(role("combobox", { name: "Show" }));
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
        for (const [answer, reason] of [
          [refused("No."), "No."],
          // How Cloudflare Access says it.
          [json(null, 401), "Your login has ended. Reload to log in again."],
        ] as const) {
          yield* withApp({ ...page, answers: { [path]: answer } }, ({ play }) =>
            Effect.gen(function* () {
              yield* act(play);
              yield* soon;
              yield* play.expect(Locator.text(failed)).toExist();
              yield* play.expect(Locator.text(reason)).toExist();
              yield* play.expect(Locator.text(unsure)).toBeAbsent();
            }),
          );
        }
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

  it.effect("puts items in another order, and keeps that in the address", () =>
    withApp({ url: "/player/Example?tab=items" }, ({ play, url }) =>
      Effect.gen(function* () {
        yield* play.click(role("combobox", { name: "Order" }));
        yield* play.click(role("option", { name: "Oldest first" }));
        yield* soon;
        assert.strictEqual(url(), "/player/Example?tab=items&sort=oldest");
      }),
    ),
  );
});

describe("names and ids", () => {
  const copied = new Array<string>();
  beforeEach(() => {
    copied.length = 0;
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: (text: string) => Promise.resolve(copied.push(text)),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.effect("can be copied on the page of a player", () =>
    withApp(page, ({ play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Copy Example"));
        yield* play.click(button("Copy the ID of Example"));
        yield* soon;
        assert.deepStrictEqual(copied, ["Example", accountId]);
      }),
    ),
  );

  for (const [url, name] of [
    ["/players", "Ex Banned"],
    ["/player/Ex%20Banned", "Ex Banned"],
    ["/player/Ex%20Refused", "Ex Refused"],
    ["/?show=refused", "Ex Refused"],
  ] as const) {
    it.effect(`can be copied at ${url}, without a profile`, () =>
      withApp({ url, answers: { "/accounts/find": nobody } }, (admin) =>
        Effect.gen(function* () {
          const { play } = admin;
          const id = accountIdOf(name);
          yield* play.expect(Locator.text(id)).toExist();
          yield* play.click(button(`Copy ${name}`));
          yield* play.click(button(`Copy the ID of ${name}`));
          yield* soon;
          assert.deepStrictEqual(copied, [name, id]);
          assert.notInclude(admin.url(), id);
        }),
      ),
    );
  }

  it.effect("are there for all who came with the same name", () =>
    withApp(
      {
        url: "/player/Ex%20Banned",
        answers: {
          "/accounts/find": nobody,
          "/bans/refused": json(
            (
              [
                [ban.accountId, "EX BANNED"],
                [accountIdOf("Another"), "ex banned"],
              ] as const
            ).map(([accountId, username]) => ({
              ...refusedProfile,
              accountId,
              username,
            })),
          ),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play
            .expect(button(/^Copy the ID of ex banned/i))
            .toHaveCount(3);
          yield* play
            .expect(Locator.text(accountIdOf("Another")))
            .toHaveCount(1);
        }),
    ),
  );

  it.effect("are the name they had, for someone who is banned", () =>
    withApp(
      {
        url: "/players",
        answers: { "/bans": json([{ ...ban, hiddenAs: "~hidden" }]) },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Copy Ex Banned"));
          yield* soon;
          assert.deepStrictEqual(copied, ["Ex Banned"]);
          yield* play.expect(button(/^Copy the ID/)).toBeAbsent();
        }),
    ),
  );
});

describe("the model of a name", () => {
  it.effect("can be asked for without a profile", () =>
    withApp(
      {
        url: "/models",
        answers: {
          "/accounts/find": nobody,
          "/models/find": json(
            {
              _tag: "ModelNotFound",
              message: "Nobody never uploaded a model.",
            },
            404,
          ),
        },
      },
      ({ asked, play, url }) =>
        Effect.gen(function* () {
          yield* play.expect(button("Show their model")).toBeDisabled();
          // An address is no place for an id.
          yield* play.type(label("Name of a player"), accountId);
          yield* play.expect(button("Show their model")).toBeDisabled();
          yield* play.type(label("Name of a player"), " Ex Nobody ");
          yield* play.click(button("Show their model"));
          yield* soon;
          assert.strictEqual(url(), "/player/Ex%20Nobody?tab=model");
          yield* play
            .expect(role("heading", { name: "Ex Nobody has no profile" }))
            .toExist();
          yield* soon;
          assert.deepStrictEqual(
            asked
              .filter(({ path }) => path === "/models/find")
              .map(({ body }) => body),
            [
              { username: "Ex Nobody", kind: "player" },
              { username: "Ex Nobody", kind: "pet" },
            ],
          );
          yield* play
            .expect(Locator.text("Nobody never uploaded a model."))
            .toExist();
        }),
    ),
  );

  it.effect("isn't asked for before someone wants to see it", () =>
    withApp(
      { url: "/player/Ex%20Refused", answers: { "/accounts/find": nobody } },
      ({ asked, play }) =>
        Effect.gen(function* () {
          yield* play
            .expect(role("link", { name: "Look at the model of this name" }))
            .toHaveAttributes({
              href: AppRoute.Player.href({
                params: { username: "Ex Refused" },
                search: { tab: "model" },
              }),
            });
          assert.isUndefined(asked.find(({ path }) => path === "/models/find"));
        }),
    ),
  );
});
