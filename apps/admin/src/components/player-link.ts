import type { Html } from "effect/ui/html";

import { type Player, PlayerName } from "@runeprofile/ui/player-name";

import { type Someone, knownAs } from "../accounts/known-as.ts";
import { AppRoute } from "../routes.ts";

export type AnyPlayer = Player & Someone;

/** Someone's name, to their page. */
export const PlayerLink = <M>(h: Html.H<M>, player: AnyPlayer) =>
  h.a
    .class("inline-flex min-w-0 underline-offset-4 hover:underline")
    .attr(
      "href",
      AppRoute.Player.href({ params: { username: player.username } }),
    )
    .children(PlayerName(h, { ...player, username: knownAs(player) }));
