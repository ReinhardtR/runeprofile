import type { Html } from "effect/ui/html";

import type { Player } from "@runeprofile/ui/player-name";

import { PlayerFace } from "./player-face.ts";
import { PlayerLink } from "./player-link.ts";

/** Someone's face and name, to their page. */
export const Person = <M>(h: Html.H<M>, player: Player) =>
  h.span
    .class("inline-flex max-w-full min-w-0 items-center gap-2.5")
    .children(PlayerFace(h, player.username, "small"), PlayerLink(h, player));
