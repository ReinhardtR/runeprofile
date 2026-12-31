import { Context, Effect, Layer, Option, Schema } from "effect";

import { ListedClan } from "@runeprofile/contract/site/search";

import { runInBackground } from "../platform/background.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import * as ClansSql from "./clans-sql.ts";

const PAGE_SIZE = 50;

const KEY = "clan-list:v1";
const Counted = Schema.Array(ListedClan);

interface Page {
  readonly clans: ReadonlyArray<ListedClan>;
  readonly total: number;
  readonly nextPage: number | null;
}

/**
 * Every clan that is more than a few players, the one with the most active
 * members first. Counting reads all players, so that happens every hour and not
 * for a visitor.
 */
export class ClanList extends Context.Service<
  ClanList,
  {
    /** Counted from 1. The clans that support us are in a list of their own. */
    readonly page: (number: number) => Effect.Effect<Page>;
    readonly recount: Effect.Effect<void>;
  }
>()("runeprofile/ClanList") {
  static readonly layer = Layer.effect(
    ClanList,
    Effect.gen(function* () {
      const kv = yield* Kv;
      const queries = yield* ClansSql.make;

      const count = queries.countAll(undefined);
      // Kept until the next one, as an old list is better than none.
      const save = (counted: typeof Counted.Type) =>
        Effect.orDie(kv.put(KEY, Counted, counted));

      const page = Effect.fn("ClanList.page")(function* (number: number) {
        const { counted, supporting } = yield* Effect.all(
          {
            counted: orMiss(kv.get(KEY, Counted)),
            supporting: queries.findSupporting(undefined),
          },
          { concurrency: "unbounded" },
        );
        const names = new Set(supporting.map(({ name }) => name.toLowerCase()));
        const clans = (yield* Option.match(counted, {
          // Only before the first time ever.
          onNone: () =>
            Effect.tap(count, (counted) =>
              runInBackground("Saving the clans", save(counted)),
            ),
          onSome: Effect.succeed,
        })).filter(({ name }) => !names.has(name.toLowerCase()));
        const end = number * PAGE_SIZE;
        return {
          clans: clans.slice(end - PAGE_SIZE, end),
          total: clans.length,
          nextPage: end < clans.length ? number + 1 : null,
        };
      });

      return ClanList.of({
        page,
        recount: count.pipe(
          Effect.flatMap(save),
          Effect.withSpan("ClanList.recount"),
        ),
      });
    }),
  );
}
