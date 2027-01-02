import { Context, Effect, Layer, Option, Schema, flow } from "effect";
import { HttpClient } from "effect/http";
import {
  HttpApi,
  HttpApiClient,
  type HttpApiClientError,
} from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";

import { CustomizeGroup } from "@runeprofile/contract/site/customize";
import { UPLOAD_TIME_LIMIT } from "@runeprofile/contract/time-limit";

import { ApiUrl } from "../api/api-url.ts";
import { Retries, retryReads } from "../api/retry-reads.ts";
import { fromSite, inBrowser } from "../api/site-client.ts";

/** Apart from the rest of the API, so only these pages download it. */
class CustomizeApi extends HttpApi.make("customize").add(CustomizeGroup) {}

export class CustomizeClient extends Context.Service<
  CustomizeClient,
  HttpApiClient.ForApi<typeof CustomizeApi>
>()("runeprofile/site/CustomizeClient") {
  static readonly layer = Layer.effect(
    CustomizeClient,
    Effect.gen(function* () {
      return yield* HttpApiClient.make(CustomizeApi, {
        baseUrl: yield* ApiUrl,
        // Patreon can be slow, and so can sending two pictures from a phone.
        transformClient: flow(
          HttpClient.timeout(UPLOAD_TIME_LIMIT),
          retryReads(yield* Retries),
        ),
      });
    }),
  );
}

export class GetClanCustomization extends UiHttpApi.QueryService<GetClanCustomization>()(
  "GetClanCustomization",
  {
    ...fromSite,
    ...inBrowser,
    api: CustomizeApi,
    client: CustomizeClient,
    group: "customize",
    endpoint: "getClan",
    /** Who is logged in. The API knows that from their cookie. */
    args: { username: Schema.String },
    request: () => ({}),
  },
) {}

export class GetClanSyncs extends UiHttpApi.QueryService<GetClanSyncs>()(
  "GetClanSyncs",
  {
    ...fromSite,
    ...inBrowser,
    api: CustomizeApi,
    client: CustomizeClient,
    group: "customize",
    endpoint: "getClanSyncs",
    /** Who is logged in. */
    args: { username: Schema.String },
    request: () => ({}),
    /** Until we know who has another name. */
    refetchInterval: (result) =>
      Option.getOrNull(AsyncResult.value(result))?.checking
        ? "20 seconds"
        : undefined,
  },
) {}

/** What to tell someone about a call that failed. */
export const messageOf = (
  error:
    | HttpApiClientError.HttpApiClientError
    | { readonly _tag: string; readonly message: string },
) => {
  if (!("kind" in error)) return error.message;
  return error.kind === "TransportError"
    ? "Something went wrong. Please try again."
    : "Something unexpected went wrong";
};
