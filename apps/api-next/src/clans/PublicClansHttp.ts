import { Effect, Record } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { namesOf } from "@runeprofile/domain/ActivityNames";
import { ClanMoment } from "@runeprofile/domain/Clan";
import { itemNameOf } from "@runeprofile/domain/ItemNames";

import { BadRequest, NotFound } from "../public/Errors.ts";
import { PublicApi } from "../public/PublicApi.ts";
import { ClanMoments } from "./ClanMoments.ts";
import { Clans, type FeedItem } from "./Clans.ts";
import type { ClanHighlight, MemberActivity } from "./PublicClansApi.ts";

const invalidCursor = () => new BadRequest({ error: "Invalid cursor" });

const collectionLogItem = (id: number) => ({
  id,
  name: itemNameOf(id) ?? null,
});

const toHighlight: (moment: ClanMoment) => ClanHighlight = ClanMoment.match({
  biggest_drop: ({ kind, member, value, itemId, itemName }) => ({
    kind,
    member,
    item: { id: itemId, name: itemName ?? null },
    value,
  }),
  rarest_drop: ({ kind, member, value, itemId }) => ({
    kind,
    member,
    item: collectionLogItem(itemId),
    oneIn: value,
  }),
  new_pet: ({ kind, member, itemId }) => ({
    kind,
    member,
    item: collectionLogItem(itemId),
  }),
  most_money: ({ kind, member, value, drops }) => ({
    kind,
    member,
    totalValue: value,
    drops: drops.map(({ itemId, itemName, value }) => ({
      id: itemId,
      name: itemName ?? null,
      value,
    })),
  }),
  most_log_slots: ({ kind, member, itemIds }) => ({
    kind,
    member,
    items: itemIds.map(collectionLogItem),
  }),
});

const toActivity = ({ activity, ...row }: FeedItem): MemberActivity => {
  const enriched = namesOf(activity);
  return {
    ...row,
    ...activity,
    ...(Record.isEmptyRecord(enriched) ? {} : { enriched }),
  };
};

export const PublicClansHttp = HttpApiBuilder.group(
  PublicApi,
  "clans",
  Effect.fnUntraced(function* (handlers) {
    const clans = yield* Clans;
    const clanMoments = yield* ClanMoments;

    /** Fails without members. That also keeps made-up names out of KV. */
    const countMembers = Effect.fnUntraced(function* (clan: string) {
      const total = yield* clans.countMembers(clan);
      if (total === 0) return yield* new NotFound({ error: "Clan not found" });
      return total;
    });

    return handlers.handleAll({
      get: Effect.fnUntraced(function* ({ params: { name }, query }) {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const { members, total, page } = yield* Effect.all(
          {
            members: Effect.mapError(clans.members(name, query), invalidCursor),
            total: countMembers(name),
            page: clans.page(name),
          },
          { concurrency: "unbounded" },
        );
        const { rows, ...cursors } = members;
        const imageUrl = (fileName: string | null) =>
          fileName &&
          new URL(`/clan-images/${fileName}`, request.originalUrl).href;
        return {
          name: rows[0]?.clan.name ?? name,
          total,
          page: page && {
            logoUrl: imageUrl(page.logo),
            bannerUrl: imageUrl(page.banner),
            links: page.links,
          },
          members: rows,
          ...cursors,
        };
      }),

      highlights: Effect.fnUntraced(function* ({ params: { name } }) {
        yield* countMembers(name);
        const moments = yield* clanMoments.get(name);
        return { data: moments.map(toHighlight) };
      }),

      activities: Effect.fnUntraced(function* ({ params: { name }, query }) {
        yield* countMembers(name);
        const { rows, ...cursors } = yield* clans
          .activities(name, query)
          .pipe(Effect.mapError(invalidCursor));
        return { activities: rows.map(toActivity), ...cursors };
      }),
    });
  }),
);
