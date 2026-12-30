import {
  Clock,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  Schema,
} from "effect";

import { ClanMoment } from "@runeprofile/domain/clan";
import { MomentEvent, pickClanMoments } from "@runeprofile/domain/clan-moments";

import { Background } from "../platform/background.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import { RequestLog } from "../platform/request-log.ts";
import * as ClansSql from "./clans-sql.ts";

const WEEK = Duration.toMillis("7 days");
/** Moments younger than this are served as they are. */
const FRESH_FOR = Duration.toMillis("10 minutes");
/** Up to this age they are still served, while newer ones are worked out. */
const SERVE_STALE_FOR = Duration.toMillis("1 hour");
/** Reading the whole week again picks up deleted activities. */
const REBUILD_AFTER = Duration.toMillis("1 day");
/** Reads a little further back, for activities saved during the last refresh. */
const OVERLAP = Duration.toMillis("5 minutes");

const CachedMoments = Schema.Struct({
  refreshedAt: Schema.Finite,
  moments: Schema.Array(ClanMoment),
});

/** Holds account ids, so it must never leave the server. */
const CachedWeek = Schema.Struct({
  refreshedAt: Schema.Finite,
  rebuiltAt: Schema.Finite,
  events: Schema.Array(MomentEvent),
});

const momentsKey = (clan: string) => `clan-moments:v3:${clan}`;
const weekKey = (clan: string) => `clan-week:v1:${clan}`;

/**
 * This week's standouts in a clan. A week of a busy clan takes seconds to read,
 * so the week is kept in KV and a refresh only reads what is new since.
 */
export class ClanMoments extends Context.Service<
  ClanMoments,
  {
    readonly get: (clan: string) => Effect.Effect<ReadonlyArray<ClanMoment>>;
  }
>()("runeprofile/ClanMoments") {
  static readonly layer = Layer.effect(
    ClanMoments,
    Effect.gen(function* () {
      const kv = yield* Kv;
      const queries = yield* ClansSql.make;

      const refresh = Effect.fn("ClanMoments.refresh")(function* (
        clan: string,
        now: number,
      ) {
        const known = Option.filter(
          yield* orMiss(kv.get(weekKey(clan), CachedWeek)),
          (week) => now - week.rebuiltAt < REBUILD_AFTER,
        );
        const since = Option.match(known, {
          onNone: () => now - WEEK,
          onSome: (week) => week.refreshedAt - OVERLAP,
        });

        const { added, members } = yield* Effect.all(
          {
            added: queries.findMomentEvents({
              clan,
              since: DateTime.makeUnsafe(since),
            }),
            members: queries.findMembersById(clan),
          },
          { concurrency: "unbounded" },
        );
        // Keeps made-up names out of KV.
        if (members.length === 0) return [];

        const addedIds = new Set(added.map((event) => event.id));
        const older = Option.match(known, {
          onNone: () => [],
          onSome: (week) => week.events.filter(({ id }) => !addedIds.has(id)),
        });
        const events = [...added, ...older].filter(
          (event) => event.at >= now - WEEK,
        );
        const moments = pickClanMoments(
          events,
          new Map(members.map(({ id, ...member }) => [id, member])),
        );

        const week = {
          refreshedAt: now,
          rebuiltAt: Option.match(known, {
            onNone: () => now,
            onSome: ({ rebuiltAt }) => rebuiltAt,
          }),
          events,
        };
        const options = { expiresIn: "1 day" } as const;
        const save = Effect.all(
          [
            kv.put(weekKey(clan), CachedWeek, week, options),
            kv.put(
              momentsKey(clan),
              CachedMoments,
              { refreshedAt: now, moments },
              options,
            ),
          ],
          { concurrency: "unbounded", discard: true },
        );
        const background = yield* Background;
        yield* background.run("Caching clan moments", save);

        return moments;
      });

      const get = Effect.fn("ClanMoments.get")(function* (name: string) {
        const background = yield* Background;
        const log = yield* RequestLog;
        const clan = name.toLowerCase();
        const now = yield* Clock.currentTimeMillis;
        const cached = yield* orMiss(kv.get(momentsKey(clan), CachedMoments));

        if (Option.isSome(cached)) {
          const { refreshedAt, moments } = cached.value;
          const age = now - refreshedAt;
          if (age < FRESH_FOR) {
            yield* log.add({ cache_status: "fresh" });
            return moments;
          }
          if (age < SERVE_STALE_FOR) {
            yield* log.add({ cache_status: "stale" });
            yield* background.run(
              "Refreshing clan moments",
              refresh(clan, now),
            );
            return moments;
          }
        }
        yield* log.add({ cache_status: "miss" });
        return yield* refresh(clan, now);
      }, Effect.orDie);

      return ClanMoments.of({ get });
    }),
  );
}
