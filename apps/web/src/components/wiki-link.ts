import type { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";
import { ExternalIcon } from "@runeprofile/ui/icons";

import { newTab, wikiUrl } from "./external-links.ts";

/** What a finger can do with what the tip is about, at the end of it. */
export const tipActionClass = `${linkClass} -mx-3 -mb-1.5 flex min-h-11 items-center gap-x-1.5 px-3 text-sm`;

/** For a finger: it gets the tip instead of the wiki. */
export const WikiLink = <M>(h: Html.H<M>, pageName: string) =>
  h.a
    .attrs({ href: wikiUrl(pageName), ...newTab })
    .class(tipActionClass)
    .children("Open on the wiki", ExternalIcon(h).class("size-3.5"));
