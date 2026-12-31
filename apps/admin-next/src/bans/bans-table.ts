import type { Html } from "effect/ui/html";

import { BAN_REASONS } from "@runeprofile/runescape";

import { toMinute } from "../api/timestamp.ts";
import { CopyButton } from "../components/copy-button.ts";
import { UnbanButton } from "./actions.ts";
import type { Ban } from "./bans-api.ts";

const HEADINGS = ["Player", "Reason", "Profile", "Banned (UTC)", ""];

export const matches = (ban: Ban, search: string): boolean =>
  [ban.username, BAN_REASONS[ban.reason], ban.note ?? ""].some((text) =>
    text.toLowerCase().includes(search.trim().toLowerCase()),
  );

export const BansTable = <M>(h: Html.H<M>, bans: ReadonlyArray<Ban>) =>
  h.table.class("table").children(
    h.thead(h.tr(HEADINGS.map((heading) => h.th(heading)))),
    h.tbody(
      bans.map((ban) => {
        const { accountId, username } = ban;
        return h.tr.key(accountId).children(
          h.td(
            username,
            " ",
            CopyButton(h, {
              key: `ban-${accountId}`,
              props: { label: "Copy the ID", value: accountId },
            }),
          ),
          h.td(BAN_REASONS[ban.reason], h.div.class("hint").children(ban.note)),
          h.td(ban.hasProfile ? "Hidden" : "None"),
          h.td(
            toMinute(ban.createdAt),
            h.div
              .class("hint")
              .children(ban.isAutomatic ? "Automatically" : "By you"),
          ),
          h.td(
            UnbanButton(h, {
              key: accountId,
              props: { accountId, username, hasProfile: ban.hasProfile },
            }),
          ),
        );
      }),
    ),
  );
