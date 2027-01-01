import { HttpApi } from "effect/http-api";

import { AdminOnly } from "../access/admin-only.ts";
import { AccountsApi } from "../accounts/accounts-api.ts";
import { ActivitiesApi } from "../activities/activities-api.ts";
import { ApiKeysApi } from "../api-keys/api-keys-api.ts";
import { BansApi } from "../bans/bans-api.ts";
import { ClanOwnersApi } from "../clan-owners/clan-owners-api.ts";
import { ClanPagesApi } from "../clan-pages/clan-pages-api.ts";
import { ClansApi } from "../clans/clans-api.ts";
import { CompetitionsApi } from "../competitions/competitions-api.ts";
import { DiscrepanciesApi } from "../discrepancies/discrepancies-api.ts";
import { DuplicatesApi } from "../duplicates/duplicates-api.ts";
import { ItemsApi } from "../items/items-api.ts";
import { ModelsApi } from "../models/models-api.ts";
import { NamesApi } from "../names/names-api.ts";
import { SimulatorApi } from "../simulator/simulator-api.ts";
import { OnlyStorable } from "./only-storable.ts";

/** Every endpoint checks the login itself, whatever is in front of it. */
export class Api extends HttpApi.make("admin")
  .add(
    AccountsApi,
    ActivitiesApi,
    ApiKeysApi,
    BansApi,
    ClanOwnersApi,
    ClanPagesApi,
    ClansApi,
    CompetitionsApi,
    DiscrepanciesApi,
    DuplicatesApi,
    ItemsApi,
    ModelsApi,
    NamesApi,
    SimulatorApi,
  )
  .prefix("/api")
  .middleware(OnlyStorable)
  .middleware(AdminOnly) {}
