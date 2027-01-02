import { Array, Context, Effect, Layer, Option, Order } from "effect";

import type { MembersWithoutProfile } from "@runeprofile/contract/site/clans";
import { Timestamp } from "@runeprofile/database";
import {
  type RosterMember,
  nameKey,
  spellingsOf,
} from "@runeprofile/domain/clan-roster";

import * as ClanRostersSql from "./clan-rosters-sql.ts";

const highestFirst = Array.sortBy<ReadonlyArray<RosterMember>>(
  Order.mapInput(Order.flip(Order.Number), ({ rank }: RosterMember) => rank),
  Order.mapInput(Order.String, ({ name }: RosterMember) => nameKey(name)),
);

type Queries = Effect.Success<typeof ClanRostersSql.make>;

/** The last list of the game that was applied to each clan. */
export class ClanRosters extends Context.Service<
  ClanRosters,
  {
    readonly save: Queries["save"];
    /**
     * As if the clan never had one, but competitions still know who was on it.
     */
    readonly undo: Queries["undo"];
    /**
     * Who of these has no profile. Someone who doesn't share their clan, or who
     * we banned, has one: nobody may find out about that here.
     */
    readonly withoutProfile: (
      members: ReadonlyArray<RosterMember>,
    ) => Effect.Effect<ReadonlyArray<RosterMember>>;
    /** Those of a clan, for its page. */
    readonly newcomers: (
      clanName: string,
    ) => Effect.Effect<MembersWithoutProfile>;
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
          members.flatMap(({ name }) => spellingsOf(name)),
        );
        const keys = new Set(taken.map(({ name }) => nameKey(name)));
        return members.filter(({ name }) => !keys.has(nameKey(name)));
      });

      const newcomers = Effect.fn("ClanRosters.newcomers")(function* (
        clanName: string,
      ) {
        const roster = Option.getOrUndefined(yield* queries.find(clanName));
        if (!roster) return { takenAt: null, members: [] };
        const { titles, takenAt } = roster;
        const members = yield* withoutProfile(roster.members);
        return {
          takenAt: Timestamp.toIso(takenAt),
          members: highestFirst(members).map(({ name, rank }) => ({
            name,
            icon: titles[rank]?.icon ?? null,
            title: titles[rank]?.title ?? null,
          })),
        };
      });

      return ClanRosters.of({
        save: queries.save,
        undo: queries.undo,
        withoutProfile,
        newcomers,
      });
    }),
  );
}
