import { Effect, Option } from "effect";

import { nameKey, spellingsOf } from "@runeprofile/domain/clan-roster";

import * as ClanRostersSql from "../clans/clan-rosters-sql.ts";
import * as CompetitionPlayersSql from "./competition-players-sql.ts";
import type { CompetitionPlayer } from "./competition-players-sql.ts";

export const make = Effect.gen(function* () {
  const queries = yield* CompetitionPlayersSql.make;
  const rosters = yield* ClanRostersSql.make;

  /**
   * The ones of these names that aren't free: someone with a profile has it or
   * waits for it, or we banned who had it.
   */
  const takenAmong = Effect.fnUntraced(function* (
    names: ReadonlyArray<string>,
  ) {
    if (names.length === 0) return new Set<string>();
    const taken = yield* rosters.findTakenNames(names.flatMap(spellingsOf));
    return new Set(taken.map(({ name }) => nameKey(name)));
  });

  /**
   * Without whoever is banned, or has a profile and doesn't share their clan.
   * That looks the same as leaving, but then they aren't on the next list.
   */
  const visible = Effect.fn("CompetitionPlayers.visible")(function* (
    competitionId: number,
  ) {
    const players = yield* queries.findAll(competitionId);
    const roster = Option.map(
      yield* queries.findRoster(competitionId),
      ({ names }) => new Set(names.map(nameKey)),
    );
    const taken = yield* takenAmong(
      players.flatMap(({ profile, username }) => (profile ? [] : [username])),
    );
    const isVisible = (player: CompetitionPlayer) => {
      const { profile } = player;
      // Without a list, only profiles can say who is in a clan.
      if (profile === null) {
        return Option.isSome(roster) && !taken.has(player.nameKey);
      }
      if (profile.isBanned) return false;
      if (profile.clanName) return true;
      if (profile.isRenamedSinceList) return false;
      const theirs = [
        player.nameKey,
        nameKey(profile.username),
        nameKey(profile.pendingUsername ?? ""),
      ];
      return Option.exists(
        roster,
        (names) => !theirs.some((name) => names.has(name)),
      );
    };
    return players.filter(isVisible);
  });

  return { visible, takenAmong };
});
