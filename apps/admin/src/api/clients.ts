import { Layer } from "effect";

import * as Accounts from "../accounts/queries.ts";
import * as Activities from "../activities/queries.ts";
import * as ApiKeys from "../api-keys/queries.ts";
import * as Bans from "../bans/queries.ts";
import * as ClanOwners from "../clan-owners/queries.ts";
import * as ClanPages from "../clan-pages/queries.ts";
import * as Clans from "../clans/queries.ts";
import * as Competitions from "../competitions/queries.ts";
import * as Discrepancies from "../discrepancies/queries.ts";
import * as Duplicates from "../duplicates/queries.ts";
import { GetIcons } from "../icons/icons.ts";
import * as Items from "../items/queries.ts";
import { FindModel } from "../models/queries.ts";
import * as Names from "../names/queries.ts";
import * as Simulator from "../simulator/queries.ts";
import { AdminClient } from "./admin-client.ts";

export const clients = Layer.mergeAll(
  Accounts.layer,
  Activities.layer,
  ApiKeys.layer,
  Bans.layer,
  ClanOwners.layer,
  ClanPages.layer,
  Clans.layer,
  Competitions.layer,
  Discrepancies.layer,
  Duplicates.layer,
  GetIcons.layer,
  Items.layer,
  FindModel.layer,
  Names.layer,
  Simulator.layer,
).pipe(Layer.provide(AdminClient.layer));
