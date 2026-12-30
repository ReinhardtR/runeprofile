import { Array, Context, Effect, Layer } from "effect";

import { AccountNotFound } from "@runeprofile/contract/site/Errors";

import * as GroupsSql from "./GroupsSql.ts";
import type { MemberRow } from "./GroupsSql.ts";

/** A Group Ironman group is a name that players sync with, like a clan. */
export class Groups extends Context.Service<
  Groups,
  {
    /** Sorted by name. */
    readonly members: (
      group: string,
    ) => Effect.Effect<Array.NonEmptyReadonlyArray<MemberRow>, AccountNotFound>;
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

      return Groups.of({ members });
    }),
  );
}
