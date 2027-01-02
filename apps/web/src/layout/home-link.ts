import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";

import { AppRoute } from "../routes.ts";

export const HomeLink = <M>(h: Html.H<M>) =>
  h.a
    .attr("href", AppRoute.Home.href())
    .class(buttonClass({ variant: "primary" }))
    .children("Home Teleport");
