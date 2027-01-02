import {
  Array,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
} from "effect";

import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import { spellingsOf } from "@runeprofile/domain/clan-roster";
import {
  STALE_HOLDER_DAYS,
  isPlaceholderUsername,
  placeholderUsername,
} from "@runeprofile/runescape/usernames";

import * as ClanRostersSql from "../clans/clan-rosters-sql.ts";
import { Models } from "../models/models.ts";
import { ShareImages } from "../models/share-images.ts";
import * as Transactions from "../platform/transactions.ts";
import { type Claimant, NameProof } from "./name-proof.ts";
import * as NamesSql from "./names-sql.ts";
import type { Holder, Move, NameClaim, Seen as SeenName } from "./names-sql.ts";

/** Someone as they were when we decided about their name. */
type Seen = Pick<Holder, "id" | "updatedAt">;

export const isSameName = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/** Longer ones are left for the next sync of someone in them. */
const MAX_CHAIN = 10;
/** Moving files takes time, and a cron has only so much of it. */
const SWEEP_SIZE = 50;

interface NameDecision {
  readonly username: string;
  /** Their name in the game, when someone else keeps it for now. */
  readonly pendingUsername: string | null;
  /** The name they had, if nobody took it yet. */
  readonly freedName: string | null;
  /** Others that moved to make room. The files have to move in this order. */
  readonly moves: ReadonlyArray<Move>;
  /** Who has the name, when only proof can take it from them. */
  readonly holder: Holder | null;
}

interface ReportedName {
  readonly id: AccountId;
  readonly current: string;
  readonly reported: string;
  /** Someone who may lose their name, by proof or because we decided so. */
  readonly evictable?: Seen;
}

/**
 * Two players can't have the same name here, but a sync can say so: someone
 * else had it before, and hasn't synced since they changed theirs. Then the
 * name waits as `pending_username`, until the other one syncs with a new name.
 * When that one waits for a name too, and so on until a name that is free, they
 * all move at once. A swap is a circle of those.
 *
 * Nobody can take the name of an active player. Only of someone who hasn't
 * synced for `STALE_HOLDER_DAYS`, or sooner with proof.
 */
export class Names extends Context.Service<
  Names,
  {
    /**
     * Decides on the name of a player, and moves others for it. For a
     * transaction that has their account locked, and then saves the outcome.
     */
    readonly decide: (player: ReportedName) => Effect.Effect<NameDecision>;
    /** Once the moves are saved, for what isn't in the database. */
    readonly moveFiles: (moves: ReadonlyArray<Move>) => Effect.Effect<void>;
    /** Gives a name to who waits for it, and theirs to who waits for that. */
    readonly grantFreed: (name: string) => Effect.Effect<void>;
    /** Looks for proof, and takes the name with it. */
    readonly takeWithProof: (
      claim: NameClaim,
      claimant: Claimant,
      holder: Holder,
    ) => Effect.Effect<void>;
    /**
     * Because we decided so ourselves, also when the other one still plays.
     * Says if they got it: not when something changed since we looked.
     */
    readonly give: (
      claim: NameClaim,
      holder: Seen | null,
    ) => Effect.Effect<boolean>;
    /**
     * For who changed their name in the game and didn't sync since. Says if it
     * is theirs now: not when they synced meanwhile, or when someone has it,
     * waits for it or was banned with it, however it's written.
     */
    readonly rename: (player: SeenName, name: string) => Effect.Effect<boolean>;
    readonly sweepStaleClaims: Effect.Effect<void>;
  }
>()("runeprofile/Names") {
  static readonly layer = Layer.effect(
    Names,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* NamesSql.make;
      const rosters = yield* ClanRostersSql.make;
      const models = yield* Models;
      const shareImages = yield* ShareImages;
      const nameProof = yield* NameProof;

      const isStale = Effect.fnUntraced(function* ({ updatedAt }: Holder) {
        const idle = DateTime.distance(
          Timestamp.toDateTime(updatedAt),
          yield* DateTime.now,
        );
        return Duration.toDays(idle) >= STALE_HOLDER_DAYS;
      });

      const isSeen = (holder: Holder, seen: Seen | undefined) =>
        holder.id === seen?.id && holder.updatedAt === seen.updatedAt;

      /** Everyone who has to move for a name, the one who has it first. */
      const findChain = Effect.fnUntraced(function* (
        first: Holder,
        current: string,
        evictable: Seen | undefined,
      ) {
        const chain: Array.NonEmptyArray<Holder> = [first];
        while (chain.length <= MAX_CHAIN) {
          const last = Array.lastNonEmpty(chain);
          const wanted = last.pendingUsername;
          if (wanted === null) {
            return isSeen(last, evictable) || (yield* isStale(last))
              ? { chain, evicted: last, isCircle: false }
              : null;
          }
          if (isSameName(wanted, current)) {
            return { chain, evicted: null, isCircle: true };
          }
          const next = yield* queries.findHolder({
            name: wanted,
            except: last.id,
          });
          if (Option.isNone(next)) {
            return { chain, evicted: null, isCircle: false };
          }
          if (chain.some(({ id }) => id === next.value.id)) return null;
          chain.push(next.value);
        }
        return null;
      });

      const decide = Effect.fn("Names.decide")(function* ({
        id,
        current,
        reported,
        evictable,
      }: ReportedName) {
        const granted: NameDecision = {
          username: reported,
          pendingUsername: null,
          freedName: null,
          moves: [],
          holder: null,
        };
        if (isSameName(current, reported)) return granted;
        const freedName = isPlaceholderUsername(current) ? null : current;

        const holder = yield* queries.findHolder({
          name: reported,
          except: id,
        });
        if (Option.isNone(holder)) return { ...granted, freedName };

        const parked: NameDecision = {
          ...granted,
          username: current,
          pendingUsername: reported,
          holder: holder.value.pendingUsername === null ? holder.value : null,
        };
        const found =
          (yield* findChain(holder.value, current, evictable)) ??
          // They wait for a name themselves, that isn't coming.
          (isSeen(holder.value, evictable)
            ? { chain: [holder.value], evicted: holder.value, isCircle: false }
            : null);
        if (found === null) return parked;
        const { chain, evicted, isCircle } = found;
        const locked = yield* queries.lockUnchanged(chain);
        if (locked.length < chain.length) return parked;

        const moves: Array<Move> = [];
        if (evicted) {
          const to = yield* Effect.sync(placeholderUsername);
          yield* queries.archive({ id: evicted.id, username: to });
          moves.push({ id: evicted.id, from: evicted.username, to });
        }
        if (isCircle) {
          const username = yield* Effect.sync(placeholderUsername);
          yield* queries.rename({ id, username });
        }
        for (const { id, username: from, pendingUsername: to } of Array.reverse(
          chain,
        )) {
          if (to === null || id === evicted?.id) continue;
          yield* queries.givePending(id);
          moves.push({ id, from, to });
        }
        return { ...granted, freedName: isCircle ? null : freedName, moves };
      });

      const moveFiles = Effect.fn("Names.moveFiles")(
        (moves: ReadonlyArray<Move>) =>
          Effect.forEach(
            moves,
            Effect.fnUntraced(function* ({ from, to }) {
              yield* Effect.ignoreCause(models.rename(from, to), {
                log: "Error",
                message: "Renaming models failed",
              });
              if (from === to) return;
              yield* shareImages.purge(from);
              yield* shareImages.purge(to);
            }),
            { discard: true },
          ),
      );

      const grant = Effect.fnUntraced(function* (name: string) {
        const waiting = yield* queries.lockWaiting(name);
        if (Option.isSome(waiting))
          yield* queries.givePending(waiting.value.id);
        return waiting;
      }, transaction);

      const grantFreed = Effect.fn("Names.grantFreed")(
        function* (freed: string) {
          let name = freed;
          for (let step = 0; step < MAX_CHAIN; step++) {
            const granted = yield* grant(name);
            if (Option.isNone(granted)) return;
            yield* moveFiles([granted.value]);
            name = granted.value.from;
            if (isPlaceholderUsername(name)) return;
          }
        },
        // Someone can take the name first. The others keep waiting.
        Effect.ignoreCause({
          log: "Error",
          message: "Giving a name to who waits for it failed",
        }),
      );

      /** As if they synced again. Says if they got the name. */
      const settleClaim = Effect.fn("Names.settleClaim")(function* (
        claim: NameClaim,
        evictable?: Seen,
      ) {
        const { id, username, pendingUsername } = claim;
        const settled = yield* transaction(
          Effect.gen(function* () {
            const isStillThere = yield* queries.lockClaim(claim);
            if (Option.isNone(isStillThere)) return null;
            const decision = yield* decide({
              id,
              current: username,
              reported: pendingUsername,
              ...(evictable && { evictable }),
            });
            if (decision.pendingUsername !== null) return null;
            yield* queries.givePending(id);
            return decision;
          }),
        );
        if (settled === null) return false;
        yield* moveFiles([
          ...settled.moves,
          { id, from: username, to: settled.username },
        ]);
        if (settled.freedName !== null) yield* grantFreed(settled.freedName);
        return true;
      });

      const takeWithProof = Effect.fn("Names.takeWithProof")(function* (
        claim: NameClaim,
        claimant: Claimant,
        holder: Holder,
      ) {
        if (yield* nameProof.isOwner(claim.pendingUsername, claimant, holder)) {
          yield* settleClaim(claim, holder);
        }
      });

      const rename = Effect.fn("Names.rename")(function* (
        player: SeenName,
        name: string,
      ) {
        const { id, username } = player;
        const move = { id, from: username, to: name };
        const isTheirs = yield* transaction(
          Effect.gen(function* () {
            const locked = yield* queries.lockUnchanged([player]);
            if (locked.length === 0) return false;
            const taken = yield* rosters.findTakenNames(spellingsOf(name));
            if (taken.length > 0) return false;
            yield* queries.renameForGood(move);
            return true;
          }),
        );
        if (!isTheirs) return false;
        yield* moveFiles([move]);
        yield* grantFreed(username);
        return true;
      });

      const sweepStaleClaims = Effect.gen(function* () {
        const claims = yield* queries.findStaleClaims({ limit: SWEEP_SIZE });
        const results = yield* Effect.forEach(claims, (claim) =>
          Effect.catchCause(settleClaim(claim), (cause) =>
            Effect.as(Effect.logError("Settling a name failed", cause), false),
          ),
        );
        yield* Effect.logInfo("Swept the names that people wait for", {
          claims: claims.length,
          granted: results.filter(Boolean).length,
        });
      }).pipe(Effect.withSpan("Names.sweepStaleClaims"));

      return Names.of({
        decide,
        moveFiles,
        grantFreed,
        takeWithProof,
        rename,
        give: (claim, holder) => settleClaim(claim, holder ?? undefined),
        sweepStaleClaims,
      });
    }),
  );
}
