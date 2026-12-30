import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { readClientVariables } from "@runeprofile/runescape/client-variables";

import { Activities } from "../activities/activities.ts";
import { BossRecords } from "../boss-records/boss-records.ts";
import { RequestLog } from "../platform/request-log.ts";
import { Players } from "../players/players.ts";
import { Api } from "../site/api.ts";
import { reportOf } from "../syncs/report.ts";
import { Syncs } from "../syncs/syncs.ts";

export const PluginHttp = HttpApiBuilder.group(
  Api,
  "plugin",
  Effect.fnUntraced(function* (handlers) {
    const syncs = yield* Syncs;
    const players = yield* Players;
    const bossRecords = yield* BossRecords;
    const activities = yield* Activities;
    return handlers.handleAll({
      sync: Effect.fnUntraced(function* ({ payload }) {
        const log = yield* RequestLog;
        yield* log.add({
          username: payload.username,
          event_source: payload.eventSource ?? "unknown",
        });
        const synced = yield* syncs.sync(reportOf(payload));
        yield* log.add({
          profile_created: synced.created,
          activities_count: synced.activities,
        });
        return { message: "Profile updated", created: synced.created };
      }),

      bossRecords: Effect.fnUntraced(function* ({ payload }) {
        const { id, killCounts, personalBests, varps, varbits } = payload;
        const variables = readClientVariables({
          ...(varps && { varps }),
          ...(varbits && { varbits }),
        });
        yield* bossRecords.report(id, {
          killCounts: { ...killCounts, ...variables.killCounts },
          personalBests,
        });
        return { message: "Boss records updated" };
      }),

      setDefaultClogPage: Effect.fnUntraced(function* ({ payload }) {
        yield* players.setDefaultClogPage(payload.id, payload.page);
        return { message: "Default collection log page set successfully" };
      }),

      addActivities: Effect.fnUntraced(function* ({ payload }) {
        yield* activities.report(payload.id, payload.activities);
        return { message: "Activities added successfully" };
      }),

      deleteActivity: Effect.fnUntraced(function* ({ params }) {
        yield* activities.remove({
          id: params.activityId,
          accountId: params.id,
        });
        return { message: "Activity deleted successfully" };
      }),

      deleteProfile: Effect.fnUntraced(function* ({ params }) {
        yield* players.remove(params.id);
        return { message: "Profile deleted successfully" };
      }),
    });
  }),
);
