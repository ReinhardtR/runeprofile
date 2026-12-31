import { Context, Effect, Layer, Option } from "effect";

import { AccountNotFound, Banned } from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { BossProgress } from "@runeprofile/domain/boss-progress";
import { knownSkillsOf } from "@runeprofile/domain/player-state";
import type { Progress } from "@runeprofile/domain/progress";

import { removeClanImages } from "../clans/clan-images.ts";
import { Models } from "../models/models.ts";
import { PlayerPictures } from "../models/player-pictures.ts";
import { ShareImages } from "../models/share-images.ts";
import { runInBackground } from "../platform/background.ts";
import { Bucket } from "../platform/bucket.ts";
import { Kv } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import { forgetDiscrepancy } from "../syncs/item-discrepancies.ts";
import { forgetProgress } from "../syncs/progress-cache.ts";
import * as PlayersSql from "./players-sql.ts";

export interface LockedPlayer extends PlayersSql.LockedRow {
  readonly id: AccountId;
  readonly bosses: BossProgress | null;
  /** Null when the next numbers of the plugin change nothing about it. */
  readonly hiscores: PlayersSql.HiscoreState | null;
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
    readonly lockId: (id: AccountId) => Effect.Effect<void>;
    /** The ones we know the XP of, also when it is 0. */
    readonly skills: (id: AccountId) => Effect.Effect<Progress["skills"]>;
    readonly setDefaultClogPage: (
      id: AccountId,
      page: string,
    ) => Effect.Effect<void, Banned | AccountNotFound>;
    /**
     * Everything we have of them, but the channels that follow them: they can
     * come back. Gives the name that is free now.
     */
    readonly remove: (id: AccountId) => Effect.Effect<string, AccountNotFound>;
  }
>()("runeprofile/Players") {
  static readonly layer = Layer.effect(
    Players,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* PlayersSql.make;
      const models = yield* Models;
      const playerPictures = yield* PlayerPictures;
      const shareImages = yield* ShareImages;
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
        const { isBanned, ...standing } = yield* queries.findStanding(id);
        if (isBanned) return yield* new Banned();
        if (Option.isNone(account)) return yield* new AccountNotFound();
        return { ...account.value, id, ...standing };
      });

      const skills = Effect.fn("Players.skills")(function* (id: AccountId) {
        const saved = yield* queries.findXp(id);
        return knownSkillsOf(Option.isSome(saved) ? saved.value.xp : null);
      });

      const setDefaultClogPage = Effect.fn("Players.setDefaultClogPage")(
        function* (id: AccountId, page: string) {
          yield* transaction(
            Effect.andThen(lock(id), queries.setDefaultClogPage({ id, page })),
          );
        },
      );

      const remove = Effect.fn("Players.remove")(function* (id: AccountId) {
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
              }),
            };
          }),
        );

        yield* Effect.ignoreCause(playerPictures.remove(username), {
          log: "Error",
          message: "Removing pictures failed",
        });
        yield* Effect.ignore(models.remove(username), {
          log: "Error",
          message: "Removing models failed",
        });
        yield* removeClanImages(bucket, images);
        yield* runInBackground("Forgetting progress", forgetProgress(kv, id));
        yield* runInBackground(
          "Forgetting an item discrepancy",
          forgetDiscrepancy(kv, id),
        );
        yield* shareImages.purge(username);
        return username;
      });

      return Players.of({
        get,
        lock,
        lockId: queries.lockId,
        skills,
        setDefaultClogPage,
        remove,
      });
    }),
  );
}
