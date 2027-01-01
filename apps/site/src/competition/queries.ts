import { Option, Schema } from "effect";
import { UiHttpApi } from "effect/ui";

import { fromSite, inBrowser } from "../api/site-client.ts";

const pageQuery = (limit: number) => (cursor: Option.Option<string>) => ({
  limit,
  direction: "next" as const,
  ...(Option.isSome(cursor) && { cursor: cursor.value }),
});
export const listQuery = pageQuery(10);
export const rankingQuery = pageQuery(50);

/** The competition in an address, if there could be one. */
export const competitionIn = ({ id }: { readonly id: string }) =>
  /^[1-9]\d{0,8}$/.test(id) ? Option.some(Number(id)) : Option.none();

export class ListCompetitions extends UiHttpApi.InfiniteService<ListCompetitions>()(
  "ListCompetitions",
  {
    ...fromSite,
    ...inBrowser,
    group: "competitions",
    endpoint: "list",
    args: { name: Schema.String },
    items: (page) => page.competitions,
    key: ({ id }) => `${id}`,
    cursor: Schema.String,
    next: (lastPage) => Option.fromNullOr(lastPage.nextCursor),
    request: ({ name }, cursor) => ({
      params: { name },
      query: listQuery(cursor),
    }),
  },
) {}

export class GetCompetition extends UiHttpApi.InfiniteService<GetCompetition>()(
  "GetCompetition",
  {
    ...fromSite,
    group: "competitions",
    endpoint: "get",
    args: { id: Schema.Finite },
    items: (page) => page.players,
    key: ({ username }) => username,
    cursor: Schema.String,
    next: (lastPage) => Option.fromNullOr(lastPage.nextCursor),
    request: ({ id }, cursor) => ({
      params: { id },
      query: rankingQuery(cursor),
    }),
  },
) {}
