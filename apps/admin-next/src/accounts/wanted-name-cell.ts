import type { Html } from "effect/ui/html";

import { holderText } from "../names/holder-text.ts";
import {
  ClearNameButton,
  GiveNameButton,
} from "../names/wanted-name-actions.ts";
import type { Account, WantedName } from "./account.ts";

/** Someone who plays with a name that another account has here. */
export const WantedNameCell = <M>(
  h: Html.H<M>,
  options: {
    readonly account: Account;
    readonly wantedName: WantedName;
    readonly onGiven?: (name: string) => M | undefined;
  },
) => {
  const { account, onGiven, wantedName } = options;
  const props = {
    accountId: account.id,
    username: account.username,
    wantedName,
  };
  return h.div.class("flex flex-col gap-1").children(
    h.div("Wants ", h.strong(wantedName.name)),
    h.div.class("hint").children(holderText(wantedName.holder)),
    h.div.class("row").children(
      GiveNameButton(h, {
        key: `give-${account.id}`,
        props,
        onEmit: { Done: () => onGiven?.(wantedName.name) },
      }),
      ClearNameButton(h, {
        key: `clear-${account.id}`,
        props,
        onEmit: { Done: () => undefined },
      }),
    ),
  );
};
