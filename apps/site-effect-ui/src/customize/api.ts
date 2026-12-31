import { Context, Effect, Layer, Schema } from "effect";
import { HttpClient } from "effect/http";
import {
  HttpApi,
  HttpApiClient,
  type HttpApiClientError,
} from "effect/http-api";
import { UiHttpApi } from "effect/ui";

import { CustomizeGroup } from "@runeprofile/contract/site/customize";

import { ApiUrl } from "../api/api-url.ts";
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
        transformClient: HttpClient.timeout("1 minute"),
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
