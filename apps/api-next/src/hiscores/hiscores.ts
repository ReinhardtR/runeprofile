import { Context, Effect, Layer, type Option } from "effect";

import { Hiscores as Entry } from "@runeprofile/domain/hiscores";
import {
  HISCORE_LEADERBOARDS,
  type HiscoreLeaderboardKey,
} from "@runeprofile/runescape/hiscores";

import { OtherSites, type SiteUnavailable } from "../platform/other-sites.ts";

export const hiscoresUrl = (board: HiscoreLeaderboardKey, username: string) =>
  `${HISCORE_LEADERBOARDS[board].url}?player=${encodeURIComponent(username)}`;

/** The official ones, of the game itself. */
export class Hiscores extends Context.Service<
  Hiscores,
  {
    /** None for a name that isn't on them. */
    readonly find: (
      username: string,
      board: HiscoreLeaderboardKey,
    ) => Effect.Effect<Option.Option<Entry>, SiteUnavailable>;
  }
>()("runeprofile/Hiscores") {
  static readonly layer = Layer.effect(
    Hiscores,
    Effect.gen(function* () {
      const otherSites = yield* OtherSites;
      return Hiscores.of({
        find: (username, board) =>
          otherSites.get(hiscoresUrl(board, username), Entry),
      });
    }),
  );
}
