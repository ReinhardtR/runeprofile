import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import { insert } from "@runeprofile/database/testing";

import { changesOf } from "../testing/changes.ts";
import { accountIdOf, insertAccount } from "../testing/rows.ts";
import { withWorker } from "../testing/worker.ts";
import { isRefusalWaiting } from "../waiting/is-waiting.ts";

const [ALICE, BOB] = [accountIdOf("Alice"), accountIdOf("Bob")];

describe("bans", () => {
  it.live("hide the profile, or delete it", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice");
        yield* insertAccount("Bob");
        yield* insertAccount("Example");
        outside.files.set("alice", "model").set("bob", "model");
        const hide = yield* changesOf(
          client.bans.ban({
            payload: {
              accountId: ALICE,
              reason: "abuse",
              note: "Told twice",
              deletesProfile: false,
            },
          }),
        );
        assert.deepStrictEqual(Object.keys(hide.changes).toSorted(), [
          "accounts",
          "bans",
        ]);
        assert.deepStrictEqual(
          hide.changes["accounts"]?.went.map(({ id }) => id),
          [ALICE],
        );
        yield* client.bans.ban({
          payload: {
            accountId: BOB,
            reason: "private_server",
            note: null,
            deletesProfile: true,
          },
        });
        const hidden = hide.changes["accounts"]?.came[0]?.["username"];
        assert.notStrictEqual(hidden, "Alice");
        const bans = yield* client.bans.list();
        assert.deepStrictEqual(
          bans.map(({ createdAt: _, ...ban }) => ban as unknown),
          [
            {
              accountId: BOB,
              username: "Bob",
              reason: "private_server",
              note: null,
              isAutomatic: false,
              hiddenAs: null,
            },
            {
              accountId: ALICE,
              username: "Alice",
              reason: "abuse",
              note: "Told twice",
              isAutomatic: false,
              hiddenAs: hidden,
            },
          ],
        );
        assert.isFalse(outside.files.has("bob"));

        const again = yield* Effect.flip(
          client.bans.ban({
            payload: {
              accountId: BOB,
              reason: "abuse",
              note: null,
              deletesProfile: true,
            },
          }),
        );
        assert.deepInclude(again, { message: "Account not found." });
      }),
    ),
  );

  it.live("do nothing to who got a profile since they were refused", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice");
        const ban = client.bans.ban({
          payload: {
            accountId: ALICE,
            reason: "private_server",
            note: null,
            deletesProfile: false,
            expectsNoProfile: true,
          },
        });
        const { changes, result } = yield* changesOf(Effect.flip(ban));
        assert.deepStrictEqual(changes, {});
        assert.match(result.message, /Nothing was done/);
      }),
    ),
  );

  it.live("end, and let a new profile in when the old one is gone", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice");
        for (const username of ["Alice", "Bob", "Example"]) {
          yield* insert("bans", {
            accountId: accountIdOf(username),
            username,
            reason: "abuse",
          });
        }
        const unban = (accountId: typeof ALICE) =>
          client.bans.unban({ payload: { accountId } });
        const withProfile = yield* changesOf(unban(ALICE));
        assert.deepStrictEqual(Object.keys(withProfile.changes), ["bans"]);
        assert.deepStrictEqual(
          withProfile.changes["bans"]?.went.map((ban) => ban["account_id"]),
          [ALICE],
        );

        const { changes } = yield* changesOf(unban(BOB));
        const { bans, refused_profiles, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(
          bans?.went.map((ban) => ban["account_id"]),
          [BOB],
        );
        assert.deepInclude(refused_profiles?.came[0], {
          account_id: BOB,
          username: "Bob",
          days: 0,
          is_allowed: true,
        });
        const again = yield* changesOf(Effect.flip(unban(BOB)));
        assert.deepStrictEqual(again.changes, {});
      }),
    ),
  );
});

describe("refused profiles", () => {
  it.live("are allowed one by one, and refused again", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        for (const [username, day] of [
          ["Alice", 1],
          ["Bob", 2],
        ] as const) {
          yield* insert("refused_profiles", {
            accountId: accountIdOf(username),
            username,
            sign: null,
            days: day,
            lastRefusedAt: `2026-01-0${day} 00:00:00`,
          });
        }
        const set = (accountId: typeof ALICE, isAllowed: boolean) =>
          client.bans.setAllowed({ payload: { accountId, isAllowed } });
        const { changes } = yield* changesOf(set(BOB, true));
        const { refused_profiles, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(refused_profiles?.came, [
          { ...refused_profiles?.went[0], is_allowed: true },
        ]);
        const refused = yield* client.bans.listRefused();
        assert.deepStrictEqual(
          refused.map(({ isAllowed, username }) => [username, isAllowed]),
          [
            ["Alice", false],
            ["Bob", true],
          ],
        );
        yield* set(BOB, false);
        assert.isFalse((yield* client.bans.listRefused())[0]?.isAllowed);
        const nobody = yield* Effect.flip(set(accountIdOf("nobody"), true));
        assert.strictEqual(nobody._tag, "NotDone");
      }),
    ),
  );

  it.live("always wait for a decision or are decided, and never both", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insert("refused_profiles", {
          accountId: BOB,
          username: "Bob",
          sign: "skills_set_to_99",
        });
        const places = Effect.gen(function* () {
          const refused = yield* client.bans.listRefused();
          const bans = yield* client.bans.list();
          return [
            ...refused.map((one) =>
              isRefusalWaiting(one) ? "waits" : "let in",
            ),
            ...bans.map(() => "banned"),
          ];
        });
        const set = (isAllowed: boolean) =>
          client.bans.setAllowed({ payload: { accountId: BOB, isAllowed } });
        const ban = client.bans.ban({
          payload: {
            accountId: BOB,
            reason: "private_server",
            note: null,
            deletesProfile: false,
            expectsNoProfile: true,
          },
        });
        const unban = client.bans.unban({ payload: { accountId: BOB } });
        assert.deepStrictEqual(yield* places, ["waits"]);
        for (const [act, place] of [
          [set(true), "let in"],
          [set(false), "waits"],
          [ban, "banned"],
          [unban, "let in"],
        ] as const) {
          yield* act;
          assert.deepStrictEqual(yield* places, [place]);
        }
      }),
    ),
  );
});
