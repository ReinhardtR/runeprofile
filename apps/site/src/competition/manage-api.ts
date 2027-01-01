import { Context, Effect, Layer, Option, Schema, flow } from "effect";
import { HttpClient } from "effect/http";
import { HttpApi, HttpApiClient } from "effect/http-api";
import { UiHttpApi } from "effect/ui";

import { ManageCompetitionsGroup } from "@runeprofile/contract/site/competitions";

import { ApiUrl } from "../api/api-url.ts";
import { Retries, retryReads } from "../api/retry-reads.ts";
import { fromSite, inBrowser } from "../api/site-client.ts";
import {
  GetCompetition,
  ListCompetitions,
  listQuery,
  rankingQuery,
} from "./queries.ts";

/** Apart from the rest of the API, so only staff download it. */
class ManageApi extends HttpApi.make("manage").add(ManageCompetitionsGroup) {}

export class ManageClient extends Context.Service<
  ManageClient,
  HttpApiClient.ForApi<typeof ManageApi>
>()("runeprofile/site/ManageClient") {
  static readonly layer = Layer.effect(
    ManageClient,
    Effect.gen(function* () {
      return yield* HttpApiClient.make(ManageApi, {
        baseUrl: yield* ApiUrl,
        transformClient: flow(
          HttpClient.timeout("10 seconds"),
          retryReads(yield* Retries),
        ),
      });
    }),
  );
}

const ofStaff = {
  api: ManageApi,
  client: ManageClient,
  group: "manageCompetitions",
} as const;

/** Someone can log in as another player in between. */
const fresh = { ...fromSite, ...inBrowser, ...ofStaff, staleTime: 0 } as const;

export class GetOwnMembers extends UiHttpApi.QueryService<GetOwnMembers>()(
  "GetOwnMembers",
  {
    ...fresh,
    endpoint: "members",
    args: { clanName: Schema.String },
    request: () => ({}),
  },
) {}

export class ListOwnCompetitions extends UiHttpApi.InfiniteService<ListOwnCompetitions>()(
  "ListOwnCompetitions",
  {
    ...fresh,
    endpoint: "list",
    args: {},
    items: (page) => page?.ended ?? [],
    key: ({ id }) => `${id}`,
    cursor: Schema.String,
    next: (lastPage) => Option.fromNullishOr(lastPage?.nextCursor),
    request: (_, cursor) => ({ query: listQuery(cursor) }),
  },
) {}

export class GetOwnCompetition extends UiHttpApi.InfiniteService<GetOwnCompetition>()(
  "GetOwnCompetition",
  {
    ...fresh,
    endpoint: "get",
    args: { id: Schema.Finite },
    items: (page) => page?.competition.players ?? [],
    key: ({ username }) => username,
    cursor: Schema.String,
    next: (lastPage) => Option.fromNullishOr(lastPage?.competition.nextCursor),
    request: ({ id }, cursor) => ({
      params: { id },
      query: rankingQuery(cursor),
    }),
  },
) {}

const invalidates = () => [
  ListOwnCompetitions,
  GetOwnCompetition,
  ListCompetitions,
  GetCompetition,
];

export class CreateCompetition extends UiHttpApi.CommandService<CreateCompetition>()(
  "CreateCompetition",
  { ...ofStaff, endpoint: "create", invalidates },
) {}

export class ChangeCompetition extends UiHttpApi.CommandService<ChangeCompetition>()(
  "ChangeCompetition",
  { ...ofStaff, endpoint: "change", invalidates },
) {}

export class DeleteCompetition extends UiHttpApi.CommandService<DeleteCompetition>()(
  "DeleteCompetition",
  { ...ofStaff, endpoint: "delete", invalidates },
) {}

/** Takes someone out of a competition, or puts them back. */
export class SetPlayer extends UiHttpApi.CommandService<SetPlayer>()(
  "SetPlayer",
  { ...ofStaff, endpoint: "setPlayer", invalidates },
) {}

export const manageLayer = Layer.mergeAll(
  GetOwnMembers.layer,
  ListOwnCompetitions.layer,
  GetOwnCompetition.layer,
  CreateCompetition.layer,
  ChangeCompetition.layer,
  DeleteCompetition.layer,
  SetPlayer.layer,
).pipe(Layer.provide(ManageClient.layer));
