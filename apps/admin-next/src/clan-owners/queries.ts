import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { AccountsTag } from "../accounts/account.ts";
import { inBrowser, target } from "../api/admin-client.ts";
import { ClanPagesTag } from "../clan-pages/clan-pages-api.ts";
import { ClanOwnersTag } from "./clan-owners-api.ts";

const group = "clanOwners";
const tags = [ClanOwnersTag, AccountsTag] as const;
const invalidates = () => [ClanOwnersTag, ClanPagesTag] as const;

export class ListClanClaims extends UiHttpApi.QueryService<ListClanClaims>()(
  "clan-owners/ListClanClaims",
  { ...inBrowser, group, endpoint: "listClaims", tags },
) {}

export class ListBlockedClans extends UiHttpApi.QueryService<ListBlockedClans>()(
  "clan-owners/ListBlockedClans",
  { ...inBrowser, group, endpoint: "listBlocked", tags },
) {}

export class ListGivenClans extends UiHttpApi.QueryService<ListGivenClans>()(
  "clan-owners/ListGivenClans",
  { ...inBrowser, group, endpoint: "listGiven", tags },
) {}

export class ListNamelessClans extends UiHttpApi.QueryService<ListNamelessClans>()(
  "clan-owners/ListNamelessClans",
  { ...inBrowser, group, endpoint: "listNameless", tags },
) {}

export class FindClanRun extends UiHttpApi.QueryService<FindClanRun>()(
  "clan-owners/FindClanRun",
  { ...inBrowser, group, endpoint: "find", tags },
) {}

export class CheckClanOwner extends UiHttpApi.QueryService<CheckClanOwner>()(
  "clan-owners/CheckClanOwner",
  { ...inBrowser, group, endpoint: "check", tags },
) {}

export class GiveClan extends UiHttpApi.CommandService<GiveClan>()(
  "clan-owners/GiveClan",
  { ...target, group, endpoint: "give", invalidates },
) {}

export class DenyClanClaim extends UiHttpApi.CommandService<DenyClanClaim>()(
  "clan-owners/DenyClanClaim",
  { ...target, group, endpoint: "deny", invalidates },
) {}

export class TakeClanBack extends UiHttpApi.CommandService<TakeClanBack>()(
  "clan-owners/TakeClanBack",
  { ...target, group, endpoint: "takeBack", invalidates },
) {}

export class GiveClanNameBack extends UiHttpApi.CommandService<GiveClanNameBack>()(
  "clan-owners/GiveClanNameBack",
  { ...target, group, endpoint: "giveNameBack", invalidates },
) {}

export class SetClanBlocked extends UiHttpApi.CommandService<SetClanBlocked>()(
  "clan-owners/SetClanBlocked",
  { ...target, group, endpoint: "setBlocked", invalidates },
) {}

export const layer = Layer.mergeAll(
  ListClanClaims.layer,
  ListBlockedClans.layer,
  ListGivenClans.layer,
  ListNamelessClans.layer,
  FindClanRun.layer,
  CheckClanOwner.layer,
  GiveClan.layer,
  DenyClanClaim.layer,
  TakeClanBack.layer,
  GiveClanNameBack.layer,
  SetClanBlocked.layer,
);
