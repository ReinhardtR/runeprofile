import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { AccountsTag } from "../accounts/account.ts";
import { inBrowser, target } from "../api/admin-client.ts";
import { BansTag } from "./bans-api.ts";

export class ListBans extends UiHttpApi.QueryService<ListBans>()(
  "bans/ListBans",
  { ...inBrowser, group: "bans", endpoint: "list", tags: [BansTag] },
) {}

export class ListRefusedProfiles extends UiHttpApi.QueryService<ListRefusedProfiles>()(
  "bans/ListRefusedProfiles",
  { ...inBrowser, group: "bans", endpoint: "listRefused", tags: [BansTag] },
) {}

export class BanAccount extends UiHttpApi.CommandService<BanAccount>()(
  "bans/BanAccount",
  {
    ...target,
    group: "bans",
    endpoint: "ban",
    invalidates: () => [AccountsTag, BansTag],
  },
) {}

export class UnbanAccount extends UiHttpApi.CommandService<UnbanAccount>()(
  "bans/UnbanAccount",
  {
    ...target,
    group: "bans",
    endpoint: "unban",
    invalidates: () => [AccountsTag, BansTag],
  },
) {}

export class SetAllowed extends UiHttpApi.CommandService<SetAllowed>()(
  "bans/SetAllowed",
  {
    ...target,
    group: "bans",
    endpoint: "setAllowed",
    invalidates: () => [BansTag],
  },
) {}

export const layer = Layer.mergeAll(
  ListBans.layer,
  ListRefusedProfiles.layer,
  BanAccount.layer,
  UnbanAccount.layer,
  SetAllowed.layer,
);
