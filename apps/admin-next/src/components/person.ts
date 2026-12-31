import type { Html } from "effect/ui/html";

import { Face } from "@runeprofile/ui/face";
import type { Player } from "@runeprofile/ui/player-name";

import { PlayerLink } from "./player-link.ts";

/** Someone's face and name, to their page. */
export const Person = <M>(h: Html.H<M>, player: Player) =>
  h.span
    .class("inline-flex max-w-full min-w-0 items-center gap-2.5")
    .children(
      Face(h, { username: player.username, size: "small" }),
      PlayerLink(h, player),
    );
