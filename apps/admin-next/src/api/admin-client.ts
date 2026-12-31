import { Context, Layer } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import { Api } from "./api.ts";

export class AdminClient extends Context.Service<
  AdminClient,
  HttpApiClient.ForApi<typeof Api>
>()("runeprofile/admin/AdminClient") {
  /** The server refuses anything but a read that isn't sent as JSON. */
  static readonly layer = Layer.effect(
    AdminClient,
    HttpApiClient.make(Api, {
      transformClient: HttpClient.mapRequest(
        HttpClientRequest.setHeader("content-type", "application/json"),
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
