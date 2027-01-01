import { Array, Context, Effect, Layer } from "effect";

import { AccountNotFound } from "@runeprofile/contract/site/errors";
import type { FoundGroup } from "@runeprofile/contract/site/search";

import * as GroupsSql from "./groups-sql.ts";
import type { MemberRow } from "./groups-sql.ts";

/** A Group Ironman group is a name that players sync with, like a clan. */
export class Groups extends Context.Service<
  Groups,
  {
    /** Sorted by name. */
    readonly members: (
      group: string,
    ) => Effect.Effect<Array.NonEmptyReadonlyArray<MemberRow>, AccountNotFound>;
    /** The groups whose name starts with this, in the order of a search. */
    readonly search: (
      start: string,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<FoundGroup>>;
  }
>()("runeprofile/Groups") {
  static readonly layer = Layer.effect(
    Groups,
    Effect.gen(function* () {
      const queries = yield* GroupsSql.make;

      const members = Effect.fn("Groups.members")(function* (group: string) {
        const found = yield* queries.findMembers(group);
        return Array.isReadonlyArrayNonEmpty(found)
          ? found
          : yield* new AccountNotFound();
      });

      const search = Effect.fn("Groups.search")(function* (
        start: string,
        limit: number,
      ) {
        if (start === "") return [];
        return yield* queries.search({ start, limit });
      });

      return Groups.of({ members, search });
    }),
  );
}
