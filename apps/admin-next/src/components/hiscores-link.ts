import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { ExternalIcon } from "@runeprofile/ui/icons";

import { outside } from "./profile-link.ts";

/** What Jagex says about whoever has this name. */
export const HiscoresLink = <M>(h: Html.H<M>, username: string) =>
  h.a
    .class(buttonClass({ variant: "ghost" }), "-mr-4")
    .attrs({
      href: `https://secure.runescape.com/m=hiscore_oldschool/hiscorepersonal?user1=${encodeURIComponent(username)}`,
      ...outside,
    })
    .children(ExternalIcon(h).class("size-4"), `${username} on the hiscores`);
