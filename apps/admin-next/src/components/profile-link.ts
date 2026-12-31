import type { Html } from "effect/ui/html";

export const ProfileLink = <M>(h: Html.H<M>, username: string) =>
  h.a
    .class("link")
    .attrs({
      href: `https://runeprofile.com/${encodeURIComponent(username)}`,
      target: "_blank",
      rel: "noopener noreferrer",
    })
    .children("Profile ↗");
