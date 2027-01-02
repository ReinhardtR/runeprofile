import { Layer } from "effect";

import { FRONTPAGE_EVENT } from "@runeprofile/runescape/frontpage-event";

import { Activities } from "./activities/activities.ts";
import { Bans } from "./bans/bans.ts";
import { FakeProfiles } from "./bans/fake-profiles.ts";
import { BossRecords } from "./boss-records/boss-records.ts";
import { ClanAccess } from "./clans/clan-access.ts";
import { ClanClaims } from "./clans/clan-claims.ts";
import { ClanList } from "./clans/clan-list.ts";
import { ClanMemberChecks } from "./clans/clan-member-checks.ts";
import { ClanMoments } from "./clans/clan-moments.ts";
import { ClanPages } from "./clans/clan-pages.ts";
import { ClanReports } from "./clans/clan-reports.ts";
import { ClanRosters } from "./clans/clan-rosters.ts";
import { ClanStaff } from "./clans/clan-staff.ts";
import { ClanSyncs } from "./clans/clan-syncs.ts";
import { Clans } from "./clans/clans.ts";
import { RenamedMembers } from "./clans/renamed-members.ts";
import { CompetitionClock } from "./competitions/competition-clock.ts";
import { CompetitionEditor } from "./competitions/competition-editor.ts";
import { Competitions } from "./competitions/competitions.ts";
import { Standings } from "./competitions/standings.ts";
import { Groups } from "./groups/groups.ts";
import { HiscoreChecks } from "./hiscores/hiscore-checks.ts";
import { HiscoreGains } from "./hiscores/hiscore-gains.ts";
import { Hiscores } from "./hiscores/hiscores.ts";
import { History } from "./history/history.ts";
import { EventLeaderboards } from "./metrics/event-leaderboards.ts";
import { Models } from "./models/models.ts";
import { PlayerPictures } from "./models/player-pictures.ts";
import { ShareImages } from "./models/share-images.ts";
import { NameProof } from "./names/name-proof.ts";
import { Names } from "./names/names.ts";
import { OwnerNews } from "./owner-news/owner-news.ts";
import { OtherSites } from "./platform/other-sites.ts";
import { Players } from "./players/players.ts";
import { Profiles } from "./profiles/profiles.ts";
import { ApiKeys } from "./public/api-keys.ts";
import { Sessions } from "./sessions/sessions.ts";
import { Patreon } from "./supporters/patreon.ts";
import { ReplaceTokens } from "./supporters/replace-tokens.ts";
import { Supporters } from "./supporters/supporters.ts";
import { Syncs } from "./syncs/syncs.ts";

/** Each line needs the ones below it. */
const Sync = Layer.mergeAll(Syncs.layer, HiscoreChecks.layer).pipe(
  Layer.provideMerge(Layer.mergeAll(FakeProfiles.layer, BossRecords.layer)),
  Layer.provideMerge(Layer.mergeAll(Bans.layer, ClanReports.layer)),
  Layer.provideMerge(ClanClaims.layer),
  Layer.provideMerge(Names.layer),
  Layer.provideMerge(NameProof.layer),
  Layer.provideMerge(HiscoreGains.layer),
  Layer.provideMerge(Layer.mergeAll(Activities.layer, Standings.layer)),
  Layer.provideMerge(
    Layer.mergeAll(Players.layer, Hiscores.layer, History.layer),
  ),
  Layer.provideMerge(
    Layer.mergeAll(
      Models.layer,
      PlayerPictures.layer,
      ShareImages.layer,
      OtherSites.layer,
    ),
  ),
);

/** Everything but what tests replace. */
export const Services = Layer.mergeAll(
  Profiles.layer,
  Groups.layer,
  Clans.layer,
  ClanMoments.layer,
  ClanList.layer,
  Competitions.layer,
  ApiKeys.layer,
  ReplaceTokens.layer,
  RenamedMembers.layer.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Sessions.layer,
        ClanStaff.layer,
        ClanPages.layer,
        ClanSyncs.layer,
        ClanMemberChecks.layer,
        CompetitionEditor.layer,
      ),
    ),
    Layer.provideMerge(
      Layer.mergeAll(
        ClanAccess.layer,
        ClanRosters.layer,
        CompetitionClock.layer,
      ),
    ),
    Layer.provideMerge(Sync),
  ),
  Supporters.layer.pipe(
    Layer.provideMerge(Layer.mergeAll(Patreon.layer, ShareImages.layer)),
  ),
  EventLeaderboards.layer(FRONTPAGE_EVENT),
).pipe(Layer.provideMerge(OwnerNews.layer));
