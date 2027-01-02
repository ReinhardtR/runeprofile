import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser, target } from "../api/admin-client.ts";
import { BansTag } from "../bans/bans-api.ts";
import { NamesTag } from "../names/names-api.ts";
import { AccountsTag } from "./account.ts";

export class SearchAccounts extends UiHttpApi.QueryService<SearchAccounts>()(
  "accounts/SearchAccounts",
  {
    ...inBrowser,
    group: "accounts",
    endpoint: "search",
    tags: [AccountsTag],
  },
) {}

export class FindAccount extends UiHttpApi.QueryService<FindAccount>()(
  "accounts/FindAccount",
  { ...inBrowser, group: "accounts", endpoint: "find", tags: [AccountsTag] },
) {}

export class UpdateAccount extends UiHttpApi.CommandService<UpdateAccount>()(
  "accounts/UpdateAccount",
  {
    ...target,
    group: "accounts",
    endpoint: "update",
    invalidates: () => [AccountsTag, NamesTag],
  },
) {}

export class RemoveAccount extends UiHttpApi.CommandService<RemoveAccount>()(
  "accounts/RemoveAccount",
  {
    ...target,
    group: "accounts",
    endpoint: "remove",
    invalidates: () => [AccountsTag, NamesTag, BansTag],
  },
) {}

export class SetResync extends UiHttpApi.CommandService<SetResync>()(
  "accounts/SetResync",
  {
    ...target,
    group: "accounts",
    endpoint: "setResync",
    invalidates: () => [AccountsTag],
  },
) {}

export class SetPerk extends UiHttpApi.CommandService<SetPerk>()(
  "accounts/SetPerk",
  {
    ...target,
    group: "accounts",
    endpoint: "setPerk",
    invalidates: () => [AccountsTag],
  },
) {}

export class GiveName extends UiHttpApi.CommandService<GiveName>()(
  "accounts/GiveName",
  {
    ...target,
    group: "accounts",
    endpoint: "giveName",
    invalidates: () => [AccountsTag, NamesTag],
  },
) {}

export class ClearName extends UiHttpApi.CommandService<ClearName>()(
  "accounts/ClearName",
  {
    ...target,
    group: "accounts",
    endpoint: "clearName",
    invalidates: () => [AccountsTag, NamesTag],
  },
) {}

export const layer = Layer.mergeAll(
  SearchAccounts.layer,
  FindAccount.layer,
  UpdateAccount.layer,
  RemoveAccount.layer,
  SetResync.layer,
  SetPerk.layer,
  GiveName.layer,
  ClearName.layer,
);
