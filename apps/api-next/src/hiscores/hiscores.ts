import { Context, Effect, Layer, type Option } from "effect";

import { HiscoreEntry } from "@runeprofile/domain/hiscores";
import {
  HISCORE_LEADERBOARDS,
  type HiscoreLeaderboardKey,
} from "@runeprofile/runescape/hiscores";

import { OtherSites, type SiteUnavailable } from "../platform/other-sites.ts";

export const hiscoresUrl = (
  leaderboard: HiscoreLeaderboardKey,
  username: string,
) =>
  `${HISCORE_LEADERBOARDS[leaderboard].url}?player=${encodeURIComponent(username)}`;

/** The official ones, of the game itself. */
export class Hiscores extends Context.Service<
  Hiscores,
  {
    /** None for a name that isn't on them. */
    readonly find: (
      username: string,
      leaderboard: HiscoreLeaderboardKey,
    ) => Effect.Effect<Option.Option<HiscoreEntry>, SiteUnavailable>;
  }
>()("runeprofile/Hiscores") {
  static readonly layer = Layer.effect(
    Hiscores,
    Effect.gen(function* () {
      const otherSites = yield* OtherSites;
      return Hiscores.of({
        find: (username, leaderboard) =>
          otherSites.get(hiscoresUrl(leaderboard, username), HiscoreEntry),
      });
    }),
  );
}
