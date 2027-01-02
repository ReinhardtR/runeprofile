import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser, target } from "../api/admin-client.ts";
import { ClanPagesTag } from "./clan-pages-api.ts";

export class ListClanPages extends UiHttpApi.QueryService<ListClanPages>()(
  "clan-pages/ListClanPages",
  { ...inBrowser, group: "clanPages", endpoint: "list", tags: [ClanPagesTag] },
) {}

export class ApproveClanPage extends UiHttpApi.CommandService<ApproveClanPage>()(
  "clan-pages/ApproveClanPage",
  {
    ...target,
    group: "clanPages",
    endpoint: "approve",
    invalidates: () => [ClanPagesTag],
  },
) {}

export class BlockClanPage extends UiHttpApi.CommandService<BlockClanPage>()(
  "clan-pages/BlockClanPage",
  {
    ...target,
    group: "clanPages",
    endpoint: "block",
    invalidates: () => [ClanPagesTag],
  },
) {}

export class UnblockClanPage extends UiHttpApi.CommandService<UnblockClanPage>()(
  "clan-pages/UnblockClanPage",
  {
    ...target,
    group: "clanPages",
    endpoint: "unblock",
    invalidates: () => [ClanPagesTag],
  },
) {}

export const layer = Layer.mergeAll(
  ListClanPages.layer,
  ApproveClanPage.layer,
  BlockClanPage.layer,
  UnblockClanPage.layer,
);
