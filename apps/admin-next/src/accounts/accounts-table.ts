import type { Html } from "effect/ui/html";

import { toMinute } from "../api/timestamp.ts";
import { CopyButton } from "../components/copy-button.ts";
import { AppRoute } from "../routes.ts";
import { AccountActions } from "./account-actions.ts";
import type { Account } from "./account.ts";
import { PlayerName } from "./player-name.ts";
import { WantedNameCell } from "./wanted-name-cell.ts";

const HEADINGS = [
  "Player",
  "Clan",
  "Last updated (UTC)",
  "Name conflict",
  "Actions",
];

const rankOf = ({ clanRank, clanTitle }: Account) =>
  [clanTitle, clanRank === null ? null : `Rank ${clanRank}`]
    .filter((part) => part !== null)
    .join(" · ");

export const AccountsTable = <M>(
  h: Html.H<M>,
  options: {
    readonly accounts: ReadonlyArray<Account>;
    readonly isLoading: boolean;
  },
) =>
  h.table
    .class("table")
    .attr("aria-busy", `${options.isLoading}`)
    .children(
      h.thead(h.tr(HEADINGS.map((heading) => h.th(heading)))),
      h.tbody(
        options.accounts.map((account) => {
          const { clanName, id, updatedAt, username, wantedName } = account;
          return h.tr.key(id).children(
            h.td(
              PlayerName(h, {
                account,
                href: AppRoute.Activities.href({ params: { username } }),
              }),
              h.div.class("mono").children(
                `${id} `,
                CopyButton(h, {
                  key: `id-${id}`,
                  props: { label: "Copy the ID", value: id },
                }),
              ),
            ),
            h.td(
              clanName ?? h.span.class("hint").children("No clan"),
              h.div.class("hint").children(rankOf(account)),
            ),
            h.td.class("whitespace-nowrap").children(toMinute(updatedAt)),
            h.td(
              wantedName !== null && WantedNameCell(h, { account, wantedName }),
            ),
            h.td(AccountActions(h, { key: id, props: { account } })),
          );
        }),
      ),
    );
