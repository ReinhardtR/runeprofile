import { Context, Effect, Layer } from "effect";

import {
  type RosterMember,
  nameKey,
  spellingsOf,
} from "@runeprofile/domain/clan-roster";

import * as ClanRostersSql from "./clan-rosters-sql.ts";

type Queries = Effect.Success<typeof ClanRostersSql.make>;

/** The last list of the game that was applied to each clan. */
export class ClanRosters extends Context.Service<
  ClanRosters,
  {
    readonly save: Queries["save"];
    /** As if the clan never had one. */
    readonly remove: Queries["remove"];
    /**
     * Who of these has no profile. Someone who doesn't share their clan, or who
     * we banned, has one: nobody may find out about that here.
     */
    readonly withoutProfile: (
      members: ReadonlyArray<RosterMember>,
    ) => Effect.Effect<ReadonlyArray<RosterMember>>;
  }
>()("runeprofile/ClanRosters") {
  static readonly layer = Layer.effect(
    ClanRosters,
    Effect.gen(function* () {
      const queries = yield* ClanRostersSql.make;

      const withoutProfile = Effect.fn("ClanRosters.withoutProfile")(function* (
        members: ReadonlyArray<RosterMember>,
      ) {
        const taken = yield* queries.findTakenNames(
          members.flatMap(({ name }) => spellingsOf(nameKey(name))),
        );
        const keys = new Set(taken.map(({ name }) => nameKey(name)));
        return members.filter(({ name }) => !keys.has(nameKey(name)));
      });

      return ClanRosters.of({
        save: queries.save,
        remove: queries.remove,
        withoutProfile,
      });
    }),
  );
}
