import { tryAgainFor } from "@runeprofile/ui/try-again";

import { AccountsTag } from "../accounts/account.ts";
import { ActivitiesTag } from "../activities/activities-api.ts";
import { ListResendChannels } from "../activities/queries.ts";
import { ApiKeysTag } from "../api-keys/api-keys-api.ts";
import { BansTag } from "../bans/bans-api.ts";
import { ClanOwnersTag } from "../clan-owners/clan-owners-api.ts";
import { ClanPagesTag } from "../clan-pages/clan-pages-api.ts";
import { CompetitionsTag } from "../competitions/competitions-api.ts";
import { DiscrepanciesTag } from "../discrepancies/discrepancies-api.ts";
import { ItemsTag } from "../items/items-api.ts";
import { FindModel } from "../models/queries.ts";
import { NamesTag } from "../names/names-api.ts";
import { PreviewCard } from "../simulator/queries.ts";

/** For all that is on the page, as what broke one of them broke more. */
export const TryAgain = tryAgainFor(
  AccountsTag,
  ActivitiesTag,
  ApiKeysTag,
  BansTag,
  ClanOwnersTag,
  ClanPagesTag,
  CompetitionsTag,
  DiscrepanciesTag,
  FindModel,
  ItemsTag,
  ListResendChannels,
  NamesTag,
  PreviewCard,
);
