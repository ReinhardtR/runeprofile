import type { Html } from "effect/ui/html";

import { CopyButton } from "../components/copy-button.ts";
import { ProfileLink } from "../components/profile-link.ts";
import { AppRoute } from "../routes.ts";
import type { Account } from "./account.ts";

export const PlayerName = <M>(
  h: Html.H<M>,
  options: { readonly account: Account; readonly href?: string },
) => {
  const { bannedName, id, username } = options.account;
  return h.div(
    h.div.class("row").children(
      options.href === undefined
        ? h.span(username)
        : h.a.class("link").attr("href", options.href).children(username),
      CopyButton(h, {
        key: `name-${id}`,
        props: { label: "Copy the name", value: username },
      }),
      ProfileLink(h, username),
    ),
    bannedName !== null &&
      h.a
        .class("link error")
        .attr("href", AppRoute.Bans.href({ search: { q: bannedName } }))
        .children(`${bannedName}, banned`),
  );
};
