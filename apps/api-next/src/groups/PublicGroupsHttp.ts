import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";

import { Activities } from "../activities/Activities.ts";
import {
  orFeedFailure,
  toMemberActivities,
} from "../activities/PublicActivities.ts";
import { obtainedOf } from "../profiles/collectionLog.ts";
import { notFound } from "../public/Errors.ts";
import { PublicApi } from "../public/PublicApi.ts";
import { Groups } from "./Groups.ts";
import { groupLogOf } from "./groupLog.ts";

export const PublicGroupsHttp = HttpApiBuilder.group(
  PublicApi,
  "groups",
  Effect.fnUntraced(function* (handlers) {
    const groups = yield* Groups;
    const activities = yield* Activities;

    const membersOf = (group: string) =>
      Effect.mapError(groups.members(group), notFound("Group"));

    return handlers.handleAll({
      get: Effect.fnUntraced(function* ({ params: { name } }) {
        const members = yield* membersOf(name);
        return {
          name: members[0].groupName,
          members: members.map((member) => ({
            ...member,
            collectionLog: {
              obtained: obtainedOf(member.items),
              total: COLLECTION_LOG_ITEM_IDS.length,
            },
          })),
        };
      }),

      collectionLog: ({ params: { name } }) =>
        Effect.map(membersOf(name), groupLogOf),

      activities: ({ params: { name }, query }) =>
        activities
          .ofGroup(name, query)
          .pipe(orFeedFailure("Group"), Effect.map(toMemberActivities)),
    });
  }),
);
