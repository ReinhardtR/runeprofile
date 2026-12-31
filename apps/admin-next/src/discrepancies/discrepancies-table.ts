import type { Html } from "effect/ui/html";

import type { AccountId } from "@runeprofile/domain/account";

import { toMinute } from "../api/timestamp.ts";
import { ProfileLink } from "../components/profile-link.ts";

export interface Listed {
  readonly accountId: AccountId;
  readonly username: string;
  readonly detectedAt: string;
  readonly toRemove: number;
  readonly toChange: number;
}

const HEADINGS = [
  "Player",
  "Items",
  "To delete",
  "To change",
  "Seen (UTC)",
  "",
];

export const DiscrepanciesTable = <M>(
  h: Html.H<M>,
  options: {
    readonly discrepancies: ReadonlyArray<Listed>;
    readonly onOpen: (accountId: AccountId) => M;
  },
) =>
  h.table.class("table").children(
    h.thead(h.tr(HEADINGS.map((heading) => h.th(heading)))),
    h.tbody(
      options.discrepancies.map(
        ({ accountId, detectedAt, toChange, toRemove, username }) =>
          h.tr.key(accountId).children(
            h.td(username),
            h.td(`${toRemove + toChange}`),
            h.td(`${toRemove}`),
            h.td(`${toChange}`),
            h.td(toMinute(detectedAt)),
            h.td(
              h.div.class("row justify-end").children(
                h.button
                  .class("button")
                  .on("click", () => options.onOpen(accountId))
                  .children("Look"),
                ProfileLink(h, username),
              ),
            ),
          ),
      ),
    ),
  );
