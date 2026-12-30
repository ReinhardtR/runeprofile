import { Context, DateTime, Effect, Layer, Option } from "effect";

import {
  AccountNotFound,
  Banned,
  CollectionLogPageNotFound,
} from "@runeprofile/contract/site/errors";
import type {
  AccountInfo,
  CollectionLogPage,
  Found,
  Profile,
  Progress,
} from "@runeprofile/contract/site/profiles";
import type { AccountId } from "@runeprofile/domain/account";
import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";

import * as CollectionLog from "./collection-log.ts";
import { profileOf } from "./profile.ts";
import * as ProfilesSql from "./profiles-sql.ts";
import { progressOf } from "./progress.ts";

/** Reads something of the player with a name. Capitals don't matter in it. */
type Read<A> = (username: string) => Effect.Effect<A, AccountNotFound>;
type Row<Part extends keyof ProfilesSql.PlayerRow> = Pick<
  ProfilesSql.PlayerRow,
  Part
>;

const orNotFound =
  <A>(find: (username: string) => Effect.Effect<Option.Option<A>>): Read<A> =>
  (username) =>
    Effect.flatMap(
      find(username),
      Option.match({
        onNone: () => Effect.fail(new AccountNotFound()),
        onSome: Effect.succeed,
      }),
    );

export class Profiles extends Context.Service<
  Profiles,
  {
    readonly get: Read<Profile>;
    readonly progress: Read<Progress>;
    readonly collectionLogPage: (
      username: string,
      page: string,
    ) => Effect.Effect<
      CollectionLogPage,
      AccountNotFound | CollectionLogPageNotFound
    >;
    /** The players whose name starts with this. */
    readonly search: (start: string) => Effect.Effect<ReadonlyArray<Found>>;
    readonly account: (
      id: AccountId,
    ) => Effect.Effect<AccountInfo, AccountNotFound | Banned>;

    /** Everything we saved, and parts of it. */
    readonly player: Read<ProfilesSql.PlayerRow>;
    readonly skills: Read<Row<"xp">>;
    readonly quests: Read<Row<"quests">>;
    readonly diaries: Read<Row<"diaries">>;
    readonly combatAchievements: Read<
      Row<"accountType" | "gimGroupSize" | "combatAchievements">
    >;
    readonly collectionLog: Read<Row<"items" | "records">>;
    readonly records: Read<Row<"records">>;
  }
>()("runeprofile/Profiles") {
  static readonly layer = Layer.effect(
    Profiles,
    Effect.gen(function* () {
      const queries = yield* ProfilesSql.make;
      const findProgress = orNotFound(queries.findProgress);
      const collectionLog = orNotFound(queries.findCollectionLog);

      const get = Effect.fn("Profiles.get")(function* (username: string) {
        const now = yield* DateTime.now;
        const idleSince = DateTime.subtract(now, { days: 1 });
        const find = orNotFound((username) =>
          queries.findProfile({ username, idleSince }),
        );
        return profileOf(yield* find(username));
      });

      const progress = Effect.fn("Profiles.progress")(function* (
        username: string,
      ) {
        return progressOf(yield* findProgress(username), yield* DateTime.now);
      });

      const collectionLogPage = Effect.fn("Profiles.collectionLogPage")(
        function* (username: string, name: string) {
          const page = CollectionLog.findPage(name);
          if (Option.isNone(page))
            return yield* new CollectionLogPageNotFound();
          return CollectionLog.pageOf(
            page.value,
            yield* collectionLog(username),
          );
        },
      );

      const search = Effect.fn("Profiles.search")((start: string) =>
        start === "" ? Effect.succeed([]) : queries.search(start),
      );

      const account = Effect.fn("Profiles.account")(function* (id: AccountId) {
        const { isBanned, account } = yield* queries.findAccount(id);
        // Without a profile too, or the plugin would offer to make one.
        if (isBanned) return yield* new Banned();
        if (account === null) return yield* new AccountNotFound();
        const { username, clanName, createdAt, updatedAt } = account;
        const isOwner = account.clanRank === CLAN_OWNER_RANK;
        return {
          username,
          accountType: account.accountType.name,
          clanName,
          canCustomizeClan: !!clanName && (isOwner || account.isClanEditor),
          createdAt,
          updatedAt,
        };
      });

      return Profiles.of({
        get,
        progress,
        collectionLogPage,
        search,
        account,
        player: orNotFound(queries.findPlayer),
        skills: orNotFound(queries.findSkills),
        quests: orNotFound(queries.findQuests),
        diaries: orNotFound(queries.findDiaries),
        combatAchievements: orNotFound(queries.findCombatAchievements),
        collectionLog,
        records: orNotFound(queries.findRecords),
      });
    }),
  );
}
