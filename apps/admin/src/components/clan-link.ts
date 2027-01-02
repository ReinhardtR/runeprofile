import type { Html } from "effect/ui/html";

import { AppRoute } from "../routes.ts";

/** The name of a clan, to its page. */
export const ClanLink = <M>(h: Html.H<M>, name: string) =>
  h.a
    .class("underline-offset-4 hover:underline")
    .attr("href", AppRoute.Clan.href({ params: { name } }))
    .children(name);
