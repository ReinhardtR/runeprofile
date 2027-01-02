import type { Html } from "effect/ui/html";

import { Face } from "@runeprofile/ui/face";

import { type Someone, knownAs } from "../accounts/known-as.ts";

export const PlayerFace = <M>(
  h: Html.H<M>,
  player: Someone,
  size: "small" | "normal" | "large",
) =>
  Face(h, {
    username: knownAs(player),
    size,
    picture: `/api/models/${encodeURIComponent(player.username)}/face`,
  });
