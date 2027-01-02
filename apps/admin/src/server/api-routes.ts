import { Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { AdminOnlyLive } from "../access/admin-only-live.ts";
import { AccountsHttp } from "../accounts/accounts-http.ts";
import { ActivitiesHttp } from "../activities/activities-http.ts";
import { ApiKeysHttp } from "../api-keys/api-keys-http.ts";
import { Api } from "../api/api.ts";
import { BansHttp } from "../bans/bans-http.ts";
import { ClanOwnersHttp } from "../clan-owners/clan-owners-http.ts";
import { ClanPagesHttp } from "../clan-pages/clan-pages-http.ts";
import { ClansHttp } from "../clans/clans-http.ts";
import { CompetitionsHttp } from "../competitions/competitions-http.ts";
import { DiscrepanciesHttp } from "../discrepancies/discrepancies-http.ts";
import { DuplicatesHttp } from "../duplicates/duplicates-http.ts";
import { ItemsHttp } from "../items/items-http.ts";
import { ModelsHttp } from "../models/models-http.ts";
import { NamesHttp } from "../names/names-http.ts";
import { ApiRpc } from "../platform/api-rpc.ts";
import { SimulatorHttp } from "../simulator/simulator-http.ts";
import { OnlyStorableLive } from "./only-storable-live.ts";

export const ApiRoutes = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([
    AccountsHttp,
    ActivitiesHttp,
    ApiKeysHttp,
    BansHttp,
    ClanOwnersHttp,
    ClanPagesHttp,
    ClansHttp,
    CompetitionsHttp,
    DiscrepanciesHttp,
    DuplicatesHttp,
    ItemsHttp,
    ModelsHttp,
    NamesHttp,
    SimulatorHttp,
  ]),
  Layer.provide([AdminOnlyLive, OnlyStorableLive, ApiRpc.layer]),
);
