import {
  Context,
  DateTime,
  Effect,
  Layer,
  Number,
  type Option,
  flow,
} from "effect";

import {
  AccountNotFound,
  Banned,
  CollectionLogPageNotFound,
} from "@runeprofile/contract/site/errors";
import type {
  AccountInfo,
  CollectionLogPage,
  Profile,
  ProfileSearchResult,
  Progress,
} from "@runeprofile/contract/site/profiles";
import { MOST_FOUND } from "@runeprofile/contract/site/search";
import type { AccountId } from "@runeprofile/domain/account";
import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";
import { inSearchOrder } from "@runeprofile/domain/search-order";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import * as CollectionLog from "./collection-log.ts";
import { profileOf } from "./profile.ts";
import * as ProfilesSql from "./profiles-sql.ts";
import { progressOf } from "./progress.ts";
import { allSkillsOf } from "./public-account.ts";

/** Reads something of the player with a name. Capitals don't matter in it. */
type ByUsername<A> = (username: string) => Effect.Effect<A, AccountNotFound>;
type SavedPart<Part extends keyof ProfilesSql.PlayerRow> = Pick<
  ProfilesSql.PlayerRow,
  Part
>;

const totalLevelOf = (xp: ProfilesSql.PlayerRow["xp"]) =>
  xp && Number.sumAll(allSkillsOf(xp).map(({ level }) => level));

const orNotFound = <A>(
  found: Effect.Effect<Option.Option<A>>,
): Effect.Effect<A, AccountNotFound> =>
  Effect.flatMap(
    found,
    Effect.fromOption(() => new AccountNotFound()),
  );

export class Profiles extends Context.Service<
  Profiles,
  {
    readonly get: ByUsername<Profile>;
    readonly progress: ByUsername<Progress>;
    readonly collectionLogPage: (
      username: string,
      page: string,
    ) => Effect.Effect<
      CollectionLogPage,
      AccountNotFound | CollectionLogPageNotFound
    >;
    /** The players whose name starts with this, in the order of a search. */
    readonly search: (
      start: string,
    ) => Effect.Effect<ReadonlyArray<ProfileSearchResult>>;
    readonly accountInfo: (
      id: AccountId,
    ) => Effect.Effect<AccountInfo, AccountNotFound | Banned>;

    /** Everything we saved, and parts of it. */
    readonly savedPlayer: ByUsername<ProfilesSql.PlayerRow>;
    readonly skills: ByUsername<SavedPart<"xp">>;
    readonly quests: ByUsername<SavedPart<"quests">>;
    readonly diaries: ByUsername<SavedPart<"diaries">>;
    readonly combatAchievements: ByUsername<
      SavedPart<"accountType" | "gimGroupSize" | "combatAchievements">
    >;
    readonly collectionLog: ByUsername<SavedPart<"items" | "records">>;
    readonly records: ByUsername<SavedPart<"records">>;
  }
>()("runeprofile/Profiles") {
  static readonly layer = Layer.effect(
    Profiles,
    Effect.gen(function* () {
      const queries = yield* ProfilesSql.make;
      const collectionLog = flow(queries.findCollectionLog, orNotFound);

      const get = Effect.fn("Profiles.get")(function* (username: string) {
        const now = yield* DateTime.now;
        const idleSince = DateTime.subtract(now, { days: 1 });
        const row = yield* orNotFound(
          queries.findProfile({ username, idleSince }),
        );
        return profileOf(row);
      });

      const progress = Effect.fn("Profiles.progress")(function* (
        username: string,
      ) {
        const row = yield* orNotFound(queries.findProgress(username));
        return progressOf(row, yield* DateTime.now);
      });

      const collectionLogPage = Effect.fn("Profiles.collectionLogPage")(
        function* (username: string, name: string) {
          const page = yield* Effect.fromOption(
            CollectionLog.findPageByChatName(name),
            () => new CollectionLogPageNotFound(),
          );
          return CollectionLog.fillPage(page, yield* collectionLog(username));
        },
      );

      const search = Effect.fn("Profiles.search")(function* (start: string) {
        if (start === "") return [];
        const found = (yield* queries.search({ start, limit: MOST_FOUND }))
          .filter(({ username }) => !isPlaceholderUsername(username))
          .map(({ clan, xp, ...player }) => ({
            ...player,
            clanName: clan?.name ?? null,
            totalLevel: totalLevelOf(xp),
          }));
        return inSearchOrder(found, start, ({ username, perks }) => ({
          name: username,
          isSupporter: perks !== null,
        })).slice(0, MOST_FOUND);
      });

      const accountInfo = Effect.fn("Profiles.accountInfo")(function* (
        id: AccountId,
      ) {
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
        accountInfo,
        savedPlayer: flow(queries.findPlayer, orNotFound),
        skills: flow(queries.findSkills, orNotFound),
        quests: flow(queries.findQuests, orNotFound),
        diaries: flow(queries.findDiaries, orNotFound),
        combatAchievements: flow(queries.findCombatAchievements, orNotFound),
        collectionLog,
        records: flow(queries.findRecords, orNotFound),
      });
    }),
  );
}
