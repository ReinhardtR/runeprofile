import type { Html } from "effect/ui/html";

import { ExternalIcon } from "@runeprofile/ui/icons";

/** To another site, that isn't told where the link was. */
export const outside = { target: "_blank", rel: "noopener noreferrer" };

export const ProfileLink = <M>(h: Html.H<M>, username: string) =>
  h.a
    .class("inline-flex shrink-0 text-muted-foreground hover:text-foreground")
    .attrs({
      href: `https://runeprofile.com/${encodeURIComponent(username)}`,
      "aria-label": `${username} on RuneProfile`,
      title: "Open the profile",
      ...outside,
    })
    .children(ExternalIcon(h).class("size-3.5"));
