import { Layer } from "effect";

import { Activities } from "./activities/activities.ts";
import { Bans } from "./bans/bans.ts";
import { FakeProfiles } from "./bans/fake-profiles.ts";
import { BossRecords } from "./boss-records/boss-records.ts";
import { ClanMoments } from "./clans/clan-moments.ts";
import { ClanReports } from "./clans/clan-reports.ts";
import { Clans } from "./clans/clans.ts";
import { Hiscores } from "./hiscores/hiscores.ts";
import { History } from "./history/history.ts";
import { ModelFiles } from "./models/model-files.ts";
import { ShareImages } from "./models/share-images.ts";
import { NameProof } from "./names/name-proof.ts";
import { Names } from "./names/names.ts";
import { OwnerNews } from "./owner-news/owner-news.ts";
import { OtherSites } from "./platform/other-sites.ts";
import { Players } from "./players/players.ts";
import { ApiKeys } from "./public/api-keys.ts";
import { Syncs } from "./syncs/syncs.ts";

/** Each line needs the ones below it. */
const Sync = Syncs.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(FakeProfiles.layer, BossRecords.layer)),
  Layer.provideMerge(
    Layer.mergeAll(Bans.layer, Activities.layer, ClanReports.layer),
  ),
  Layer.provideMerge(Names.layer),
  Layer.provideMerge(NameProof.layer),
  Layer.provideMerge(
    Layer.mergeAll(Players.layer, Hiscores.layer, History.layer),
  ),
  Layer.provideMerge(Layer.mergeAll(ModelFiles.layer, OtherSites.layer)),
);

/** Everything but what tests replace. */
export const Services = Layer.mergeAll(
  Clans.layer,
  ClanMoments.layer,
  ApiKeys.layer,
  Sync,
  ShareImages.layer,
).pipe(Layer.provideMerge(OwnerNews.layer));
