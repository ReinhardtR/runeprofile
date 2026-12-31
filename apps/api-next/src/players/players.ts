import { Array, Context, Effect, Layer, Option, Predicate } from "effect";

import { AccountNotFound, Banned } from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { BossProgress } from "@runeprofile/domain/boss-progress";
import { skillsOf } from "@runeprofile/domain/player-state";
import type { Progress } from "@runeprofile/domain/progress";

import { ModelFiles } from "../models/model-files.ts";
import * as Background from "../platform/background.ts";
import { Bucket } from "../platform/bucket.ts";
import { Kv } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import { progressKey } from "../syncs/progress-cache.ts";
import * as PlayersSql from "./players-sql.ts";

export interface LockedPlayer extends PlayersSql.LockedRow {
  readonly id: AccountId;
  readonly bosses: BossProgress | null;
}

/** Whoever the plugin says something about. */
export class Players extends Context.Service<
  Players,
  {
    readonly get: (
      id: AccountId,
    ) => Effect.Effect<PlayersSql.Player, Banned | AccountNotFound>;
    /**
     * For a transaction that changes a player: until it is over, no other one
     * can. So whatever is decided after this isn't decided twice.
     */
    readonly lock: (
      id: AccountId,
    ) => Effect.Effect<LockedPlayer, Banned | AccountNotFound>;
    /**
     * For a transaction about someone who may have no profile yet, as there is
     * nothing to lock then. Before `lock`.
     */
    readonly reserve: (id: AccountId) => Effect.Effect<void>;
    /** The ones we know the XP of. */
    readonly skills: (id: AccountId) => Effect.Effect<Progress["skills"]>;
    readonly setDefaultClogPage: (
      id: AccountId,
      page: string,
    ) => Effect.Effect<void, Banned>;
    /** Everything we have of them. */
    readonly remove: (id: AccountId) => Effect.Effect<void, AccountNotFound>;
  }
>()("runeprofile/Players") {
  static readonly layer = Layer.effect(
    Players,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* PlayersSql.make;
      const modelFiles = yield* ModelFiles;
      const bucket = yield* Bucket;
      const kv = yield* Kv;

      const get = Effect.fn("Players.get")(function* (id: AccountId) {
        const { isBanned, player } = yield* queries.find(id);
        if (isBanned) return yield* new Banned();
        return player ?? (yield* new AccountNotFound());
      });

      const lock = Effect.fn("Players.lock")(function* (id: AccountId) {
        const account = yield* queries.lock(id);
        // Whoever bans them has to wait for the lock too.
        const { isBanned, bosses } = yield* queries.findStanding(id);
        if (isBanned) return yield* new Banned();
        if (Option.isNone(account)) return yield* new AccountNotFound();
        return { ...account.value, id, bosses };
      });

      const skills = Effect.fn("Players.skills")(function* (id: AccountId) {
        const saved = yield* queries.findXp(id);
        return skillsOf(Option.isSome(saved) ? saved.value.xp : null);
      });

      const setDefaultClogPage = Effect.fn("Players.setDefaultClogPage")(
        function* (id: AccountId, page: string) {
          const { isBanned } = yield* queries.find(id);
          if (isBanned) return yield* new Banned();
          yield* queries.setDefaultClogPage({ id, page });
        },
      );

      const remove = Effect.fn("Players.remove")(function* (id: AccountId) {
        const background = yield* Background.Background;
        const { username, images } = yield* transaction(
          Effect.gen(function* () {
            const account = yield* queries.lock(id);
            if (Option.isNone(account)) return yield* new AccountNotFound();
            const page = yield* queries.findClanImages(id);
            yield* queries.removeProgress(id);
            yield* queries.remove(id);
            return {
              username: account.value.username,
              images: Option.match(page, {
                onNone: () => [],
                onSome: ({ logo, banner }) => [logo, banner],
              }).filter(Predicate.isNotNull),
            };
          }),
        );

        yield* Effect.ignore(modelFiles.remove(username), {
          log: "Error",
          message: "Removing models failed",
        });
        if (Array.isArrayNonEmpty(images)) {
          yield* bucket
            .remove(Array.map(images, (name) => `clan-images/${name}`))
            .pipe(
              Effect.ignore({
                log: "Error",
                message: "Removing clan images failed",
              }),
            );
        }
        yield* background.run(
          "Forgetting progress",
          kv.remove(progressKey(id)),
        );
      });

      return Players.of({
        get,
        lock,
        reserve: queries.reserve,
        skills,
        setDefaultClogPage,
        remove,
      });
    }),
  );
}
