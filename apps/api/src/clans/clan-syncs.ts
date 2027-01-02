import { Clock, Context, Effect, Layer, Option } from "effect";

import type {
  ClanSyncChanges,
  ClanSyncs as Overview,
} from "@runeprofile/contract/site/customize";
import {
  type AccountNotFound,
  type Banned,
  ClanSyncGone,
  InvalidRoster,
  NotClanStaff,
} from "@runeprofile/contract/site/errors";
import type {
  ClanList,
  ClanSyncResult,
} from "@runeprofile/contract/site/plugin";
import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import { type RosterMember, nameKey } from "@runeprofile/domain/clan-roster";
import {
  type ClanChange,
  type Roster,
  type RosterProfile,
  isDrastic,
  isOnRoster,
  isValidRoster,
  leaversIn,
  namedMembers,
  planSync,
  planUndo,
} from "@runeprofile/domain/clan-sync";
import {
  type NameSearch,
  nextQuestion,
  searchFrom,
} from "@runeprofile/domain/name-search";

import * as ChecksPerMinute from "../hiscores/checks-per-minute.ts";
import * as Transactions from "../platform/transactions.ts";
import { Players } from "../players/players.ts";
import { ClanAccess, type ClanMandate } from "./clan-access.ts";
import { ClanRosters } from "./clan-rosters.ts";
import * as ClanSyncsSql from "./clan-syncs-sql.ts";

const KEPT_SYNCS = 10;

const countsOf = (changes: ReadonlyArray<ClanChange>) => {
  const leavers = leaversIn(changes).length;
  return { leavers, rankChanges: changes.length - leavers };
};

/**
 * Changes as the website shows them: with names, and never with an id. A rank
 * only of who is in the clan now, as the others can have turned sharing off.
 */
const showChanges = (
  changes: ReadonlyArray<ClanChange>,
  players: ReadonlyMap<AccountId, ClanSyncsSql.ChangedPlayer>,
): ClanSyncChanges => {
  const named = changes.flatMap(({ accountId, before, after }) => {
    const player = players.get(accountId);
    return player && (after === null || player.isInClan)
      ? [{ username: player.username, before, after }]
      : [];
  });
  const rankOf = ({ rank, icon, title }: ClanChange["before"]) => ({
    rank,
    icon,
    title,
  });
  return {
    leavers: named.flatMap(({ username, before, after }) =>
      after ? [] : [{ username, before: rankOf(before) }],
    ),
    rankChanges: named.flatMap(({ username, before, after }) =>
      after ? [{ username, before: rankOf(before), after: rankOf(after) }] : [],
    ),
  };
};

interface MyClan {
  /** Null for who may not run it. */
  readonly clan: Pick<ClanMandate, "clanName" | "role"> | null;
  readonly lastSyncAt: string | null;
  readonly syncTimes: ReadonlyArray<string>;
}

/** A list that waits until we know who has another name. */
export interface ListToCheck {
  readonly id: number;
  readonly clanId: number;
}

/** What there is to find out for one. */
interface Unexplained {
  readonly search: NameSearch;
  readonly missing: ReadonlyArray<RosterProfile>;
  /** Who is on it, and has no profile. */
  readonly unknown: ReadonlyArray<RosterMember>;
}

type Decision = (
  id: AccountId,
  syncId: number,
) => Effect.Effect<Overview, NotClanStaff | ClanSyncGone>;

/** Keeps a clan like the game says it is, by lists of its staff. */
export class ClanSyncs extends Context.Service<
  ClanSyncs,
  {
    /**
     * Applies a list. It waits for a yes when it is the first one, or when it
     * would remove many. Before that, when someone isn't on it, we look up if
     * they have another name now: the answer is what would happen without one.
     */
    readonly send: (
      id: AccountId,
      list: ClanList,
    ) => Effect.Effect<
      ClanSyncResult,
      AccountNotFound | Banned | NotClanStaff | InvalidRoster
    >;
    readonly overview: (id: AccountId) => Effect.Effect<Overview, NotClanStaff>;
    /**
     * These answer with how it is after that, also for who took themselves off.
     */
    readonly confirm: Decision;
    readonly dismiss: Decision;
    /** Gives back what one changed. The next list waits for a yes again. */
    readonly undo: Decision;
    /** What the plugin of any player asks now and then. */
    readonly mine: (id: AccountId) => Effect.Effect<MyClan>;
    readonly checking: Effect.Effect<ReadonlyArray<ListToCheck>>;
    /** None when a newer list came. */
    readonly unexplained: (
      id: number,
    ) => Effect.Effect<Option.Option<Unexplained>>;
    readonly saveSearch: (
      id: number,
      search: NameSearch,
    ) => Effect.Effect<void>;
    /** Goes on with a list: who isn't on it now has left. */
    readonly finishChecking: (list: ListToCheck) => Effect.Effect<void>;
  }
>()("runeprofile/ClanSyncs") {
  static readonly layer = Layer.effect(
    ClanSyncs,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* ClanSyncsSql.make;
      const access = yield* ClanAccess;
      const rosters = yield* ClanRosters;
      const players = yield* Players;
      const areChecksOn = (yield* ChecksPerMinute.make).pipe(
        Effect.map(Option.isSome),
        // Then the job finds out.
        Effect.orElseSucceed(() => true),
      );

      /** Runs a change by staff, who can't lose the clan meanwhile. */
      const asStaff = <A, E, R>(
        id: AccountId,
        change: (clan: ClanMandate) => Effect.Effect<A, E, R>,
      ) =>
        transaction(
          Effect.gen(function* () {
            const clan = yield* access.lock(id);
            if (Option.isNone(clan)) return yield* new NotClanStaff();
            return yield* change(clan.value);
          }),
        );

      /** For a transaction. Nobody in the clan can sync until it is over. */
      const lockProfiles = Effect.fnUntraced(function* (
        clanId: number,
        takenAt: Timestamp.Timestamp,
      ) {
        const members = yield* queries.lockMembers(clanId);
        const ids = members.map(({ id }) => id);
        return yield* queries.findProfiles({ clanId, takenAt, ids });
      });

      const apply = Effect.fnUntraced(function* (
        sync: Roster & {
          readonly clanId: number;
          readonly startedBy: AccountId | null;
          readonly takenAt: Timestamp.Timestamp;
        },
        changes: ReadonlyArray<ClanChange>,
      ) {
        const { clanId, members, titles, startedBy, takenAt } = sync;
        yield* rosters.save({
          clanId,
          members: namedMembers(members),
          titles,
          sentBy: startedBy,
          takenAt,
        });
        if (changes.length === 0) return;
        yield* queries.saveClans(
          changes.map(({ accountId, after }) => ({ accountId, clan: after })),
        );
        yield* queries.addApplied({
          clanId,
          changes,
          leavers: leaversIn(changes).map(({ accountId }) => accountId),
          startedBy,
          takenAt,
        });
        yield* queries.keepLatest({ clanId, count: KEPT_SYNCS });
      });

      const send = Effect.fn("ClanSyncs.send")(function* (
        id: AccountId,
        { clanName, members, titles, isAutomatic }: ClanList,
      ) {
        yield* players.get(id);
        const canLookUp = yield* areChecksOn;
        const sent = yield* asStaff(
          id,
          Effect.fnUntraced(function* (clan) {
            const { clanId } = clan;
            const roster = { members, titles };
            const isOther = nameKey(clanName) !== nameKey(clan.clanName);
            if (isOther || !isValidRoster(roster)) {
              return yield* new InvalidRoster();
            }
            const state = yield* queries.findState(clanId);
            if (isAutomatic && state.hadOneThisHour) {
              return { result: "too_soon", changes: [] } as const;
            }

            const takenAt = state.now;
            const profiles = yield* lockProfiles(clanId, takenAt);
            const sender = profiles.find(({ accountId }) => accountId === id);
            if (!sender || !isOnRoster(roster, sender)) {
              return yield* new InvalidRoster();
            }
            const { changes, missing } = planSync(
              roster,
              profiles,
              state.ownerId,
            );
            const sync = { ...roster, clanId, startedBy: id, takenAt };
            const needsYes =
              !state.hasRoster || isDrastic(changes, profiles.length);

            const search = searchFrom(
              Option.getOrUndefined(yield* queries.findSearch(clanId)),
              yield* Clock.currentTimeMillis,
            );
            yield* queries.removeOpen(clanId);
            const isUnexplained =
              canLookUp &&
              leaversIn(changes).length > 0 &&
              nextQuestion(
                search,
                missing,
                yield* rosters.withoutProfile(namedMembers(members)),
              ) !== null;
            if (isUnexplained) {
              yield* queries.addOpen({ ...sync, status: "checking", search });
              const result = needsYes ? "waiting" : "applied";
              return { result, changes } as const;
            }
            if (needsYes) {
              yield* queries.addOpen({ ...sync, status: "waiting", search });
              return { result: "waiting", changes } as const;
            }
            yield* apply(sync, changes);
            return {
              result: changes.length === 0 ? "unchanged" : "applied",
              changes,
            } as const;
          }),
        );
        const withoutProfile =
          sent.result === "too_soon"
            ? []
            : yield* rosters.withoutProfile(namedMembers(members));
        return {
          result: sent.result,
          ...countsOf(sent.changes),
          notOnRuneProfile: withoutProfile.length,
        };
      });

      /** What a list that waits would change now. */
      const planOf = Effect.fnUntraced(function* (
        clanId: number,
        waiting: Pick<ClanSyncsSql.Waiting, "members" | "titles" | "takenAt">,
      ) {
        const { ownerId } = yield* queries.findState(clanId);
        const profiles = yield* queries.findProfiles({
          clanId,
          takenAt: waiting.takenAt,
          ids: null,
        });
        const { changes, renamed, missing } = planSync(
          waiting,
          profiles,
          ownerId,
        );
        const isRenamed = new Set(renamed);
        return {
          changes,
          missing,
          names: new Set(profiles.map(({ username }) => username)),
          renamed: profiles
            .filter(({ accountId }) => isRenamed.has(accountId))
            .map(({ username }) => username),
        };
      });

      const overviewOf = Effect.fnUntraced(function* (clanId: number) {
        const found = Option.getOrNull(yield* queries.findWaiting(clanId));
        const plan = found && (yield* planOf(clanId, found));
        const checking = Option.getOrNull(
          yield* queries.findCheckingOf(clanId),
        );
        const done = yield* queries.findDone(clanId);

        const all = [plan ?? { changes: [] }, ...done];
        const ids = new Set(
          all.flatMap(({ changes }) =>
            changes.map(({ accountId }) => accountId),
          ),
        );
        const players = new Map(
          (yield* queries.findPlayers({ clanId, ids: [...ids] })).map(
            (player) => [player.id, player] as const,
          ),
        );
        return {
          checking: checking && {
            by: checking.by,
            takenAt: Timestamp.toIso(checking.takenAt),
          },
          waiting: found &&
            plan && {
              id: found.id,
              by: found.by,
              takenAt: Timestamp.toIso(found.takenAt),
              ...showChanges(plan.changes, players),
              renamed: plan.renamed,
              newNames: (found.search?.renamed ?? []).filter(({ now }) =>
                plan.names.has(now),
              ),
              listed: namedMembers(found.members).length,
              notOnRuneProfile: (yield* rosters.withoutProfile(
                namedMembers(found.members),
              )).length,
            },
          history: done.map(
            ({ id, status, by, takenAt, undoneAt, changes }) => ({
              id,
              status,
              by,
              takenAt: Timestamp.toIso(takenAt),
              undoneAt: undoneAt && Timestamp.toIso(undoneAt),
              ...showChanges(changes, players),
            }),
          ),
        };
      });

      const overview = Effect.fn("ClanSyncs.overview")(function* (
        id: AccountId,
      ) {
        const clan = yield* access.find(id);
        if (Option.isNone(clan)) return yield* new NotClanStaff();
        return yield* overviewOf(clan.value.clanId);
      });

      const decide =
        (
          change: (
            clan: ClanMandate,
            syncId: number,
          ) => Effect.Effect<void, ClanSyncGone>,
        ): Decision =>
        (id, syncId) =>
          asStaff(id, (clan) =>
            Effect.as(change(clan, syncId), clan.clanId),
          ).pipe(Effect.flatMap(overviewOf));

      const confirm = decide(
        Effect.fn("ClanSyncs.confirm")(function* ({ clanId }, syncId) {
          const waiting = yield* queries.findWaiting(clanId);
          if (Option.isNone(waiting) || waiting.value.id !== syncId) {
            return yield* new ClanSyncGone();
          }
          const sync = { ...waiting.value, clanId };
          const { ownerId } = yield* queries.findState(clanId);
          const profiles = yield* lockProfiles(clanId, sync.takenAt);
          yield* queries.removeOpen(clanId);
          yield* apply(sync, planSync(sync, profiles, ownerId).changes);
        }),
      );

      const dismiss = decide(
        Effect.fn("ClanSyncs.dismiss")(function* ({ clanId }, syncId) {
          const gone = yield* queries.dismiss({ id: syncId, clanId });
          if (Option.isNone(gone)) return yield* new ClanSyncGone();
          yield* queries.keepLatest({ clanId, count: KEPT_SYNCS });
        }),
      );

      const undo = decide(
        Effect.fn("ClanSyncs.undo")(function* ({ clanId, clanName }, syncId) {
          const undone = yield* queries.undo({ id: syncId, clanId });
          if (Option.isNone(undone)) return yield* new ClanSyncGone();
          const { changes } = undone.value;
          const ids = changes.map(({ accountId }) => accountId);
          yield* queries.lockPlayers(ids);
          const now = yield* queries.findNow(ids);
          yield* queries.saveClans(planUndo(clanName, changes, now));
          // Or the next one would do the same again.
          yield* rosters.undo(clanId);
        }),
      );

      const mine = Effect.fn("ClanSyncs.mine")(function* (id: AccountId) {
        const clan = Option.getOrNull(yield* access.find(id));
        const last = clan && (yield* queries.findLastSync(clan.clanId));
        const times = yield* queries.findSyncTimes(id);
        return {
          clan,
          lastSyncAt: last?.at ? Timestamp.toIso(last.at) : null,
          syncTimes: times.map(({ at }) => Timestamp.toIso(at)),
        };
      });

      const unexplained = Effect.fn("ClanSyncs.unexplained")(function* (
        id: number,
      ) {
        const found = yield* queries.findChecking(id);
        if (Option.isNone(found)) return Option.none();
        const list = found.value;
        const { missing } = yield* planOf(list.clanId, list);
        return Option.some({
          search: list.search,
          missing,
          unknown: yield* rosters.withoutProfile(namedMembers(list.members)),
        });
      });

      const finishChecking = Effect.fn("ClanSyncs.finishChecking")(function* ({
        id,
        clanId,
      }: ListToCheck) {
        yield* access.lockClan(clanId);
        const found = yield* queries.findChecking(id);
        if (Option.isNone(found)) return;
        const list = found.value;
        const state = yield* queries.findState(clanId);
        yield* queries.removeOpen(clanId);
        if (state.isBlocked) return;
        // They can have lost it since they sent the list.
        const sender =
          list.startedBy === null
            ? Option.none()
            : yield* access.find(list.startedBy);
        const isStaff = Option.exists(sender, (now) => now.clanId === clanId);
        const profiles = yield* lockProfiles(clanId, list.takenAt);
        const { changes } = planSync(list, profiles, state.ownerId);
        if (
          !isStaff ||
          !state.hasRoster ||
          isDrastic(changes, profiles.length)
        ) {
          const { members, titles, startedBy, takenAt, search } = list;
          return yield* queries.addOpen({
            status: "waiting",
            clanId,
            members,
            titles,
            startedBy,
            takenAt,
            search,
          });
        }
        yield* apply(list, changes);
      }, transaction);

      return ClanSyncs.of({
        send,
        overview,
        confirm,
        dismiss,
        undo,
        mine,
        checking: queries.findAllChecking(),
        unexplained,
        saveSearch: (id, search) => queries.saveSearch({ id, search }),
        finishChecking,
      });
    }),
  );
}
