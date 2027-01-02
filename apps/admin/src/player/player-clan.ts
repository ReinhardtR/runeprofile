import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { UsersIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";

import type { Account } from "../accounts/account.ts";
import type { SentPage } from "../clan-pages/clan-pages-api.ts";
import { SentPageBox } from "../clan-pages/sent-page-view.ts";
import { AppRoute } from "../routes.ts";

const rankText = ({ clanRank, clanTitle }: Account) =>
  clanRank === null
    ? (clanTitle ?? "No rank")
    : `${clanTitle ?? "No title"}, rank ${clanRank}`;

/** Where they are, and the page of that clan. */
export const PlayerClan = <M>(
  h: Html.H<M>,
  options: {
    readonly account: Account;
    readonly pages: ReadonlyArray<SentPage>;
  },
) => {
  const { account, pages } = options;
  const { clanName } = account;
  return h.div.class("flex max-w-3xl flex-col gap-4").children(
    clanName === null
      ? Nothing(h, "Not in a clan", { icon: UsersIcon }).key("none")
      : h.div
          .key("clan")
          .class("flex items-center justify-between gap-4")
          .children(
            h.div.children(
              h.h2.class("text-title").children(clanName),
              h.p.class("text-muted-foreground").children(rankText(account)),
            ),
            h.a
              .class(buttonClass())
              .attr("href", AppRoute.Clan.href({ params: { name: clanName } }))
              .children("See the clan"),
          ),
    pages.length === 0
      ? clanName !== null &&
          h.p
            .key("no-page")
            .class("text-muted-foreground")
            .children("Its page has no logo, banner or links.")
      : pages.map((page) => SentPageBox(h, page)),
  );
};
