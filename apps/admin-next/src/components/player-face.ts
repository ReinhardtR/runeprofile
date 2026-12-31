import type { Html } from "effect/ui/html";

import { Face } from "@runeprofile/ui/face";

export const PlayerFace = <M>(
  h: Html.H<M>,
  username: string,
  size: "small" | "large",
) =>
  Face(h, {
    username,
    size,
    picture: `/api/models/${encodeURIComponent(username)}/face`,
  });
