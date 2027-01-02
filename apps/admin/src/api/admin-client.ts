import { Context, Layer } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import { Api } from "./api.ts";

export class AdminClient extends Context.Service<
  AdminClient,
  HttpApiClient.ForApi<typeof Api>
>()("runeprofile/admin/AdminClient") {
  static readonly layer = Layer.effect(
    AdminClient,
    HttpApiClient.make(Api, {
      transformClient: HttpClient.mapRequest(
        HttpClientRequest.setHeaders({
          // The server refuses anything but a read that isn't sent as JSON.
          "content-type": "application/json",
          // Or Cloudflare Access sends us to its login page once the login has
          // ended, and that looks like an answer that got lost.
          "x-requested-with": "XMLHttpRequest",
        }),
      ),
    }),
  );
}

export const target = { api: Api, client: AdminClient } as const;

/** For every query. Pages hold no data, so the server never asks for any. */
export const inBrowser = {
  ...target,
  staleTime: "10 seconds",
  server: false,
} as const;
