import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { dropNameOf } from "@runeprofile/domain/activity-names";
import { itemNameOf } from "@runeprofile/domain/item-names";
import { itemsOf } from "@runeprofile/domain/player-state";

import { Activities } from "../activities/activities.ts";
import { RequestLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { Groups } from "./groups.ts";

const logGroup = (group: string) =>
  Effect.flatMap(RequestLog, (log) => log.add({ group_name: group }));

export const GroupsHttp = HttpApiBuilder.group(
  Api,
  "groups",
  Effect.fnUntraced(function* (handlers) {
    const groups = yield* Groups;
    const activities = yield* Activities;
    return handlers.handleAll({
      get: Effect.fnUntraced(function* ({ params: { name } }) {
        yield* logGroup(name);
        const members = yield* groups.members(name);
        return {
          groupName: members[0].groupName,
          members: members.map((member) => ({
            ...member,
            items: itemsOf(member.items).map(({ id, quantity }) => ({
              id,
              name: itemNameOf(id) ?? "Unknown",
              quantity,
            })),
          })),
        };
      }),

      activities: Effect.fnUntraced(function* ({
        params: { name },
        query: { page },
      }) {
        yield* logGroup(name);
        const { rows, ...counts } = yield* activities.pageOfGroup(name, page);
        return {
          page,
          ...counts,
          activities: rows.map(({ activity, ...row }) => ({
            ...row,
            ...activity,
            ...dropNameOf(activity),
          })),
        };
      }),
    });
  }),
);
