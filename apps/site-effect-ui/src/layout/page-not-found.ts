import type { Html } from "effect/ui/html";

import { HomeLink } from "./home-link.ts";
import { markStatus } from "./page-status.ts";

export const PageNotFound = <M>(h: Html.H<M>) =>
  markStatus(h, 404)
    .class("flex flex-col gap-y-4 items-center justify-center min-h-screen")
    .children(
      h.p.class("text-2xl text-primary-foreground").children("Page not found."),
      HomeLink(h),
    );
