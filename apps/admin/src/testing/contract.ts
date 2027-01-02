import { Struct } from "effect";
import { HttpApi } from "effect/http-api";

import { Api } from "../api/api.ts";
import { AppRoute } from "../routes.ts";

interface Endpoint {
  readonly name: string;
  readonly method: string;
  readonly path: string;
}

/** Every endpoint there is, so a new one is tested without anyone asking. */
export const endpoints: ReadonlyArray<Endpoint> = (() => {
  const found = new Array<Endpoint>();
  HttpApi.reflect(Api, {
    onGroup: () => {},
    onEndpoint: ({ endpoint, group }) => {
      found.push({
        name: `${group.identifier}.${endpoint.identifier}`,
        method: endpoint.method,
        path: endpoint.path,
      });
    },
  });
  return found;
})();

/** Every page there is. */
export const pages = Struct.keys(AppRoute.routes).map((tag) =>
  AppRoute.routes[tag].path
    .replace(/:\w+/g, "Example")
    .replace("*", "nothing-here"),
);

export const otherPaths = [
  "/",
  "/accounts?q=a",
  "/api",
  "/api/nothing-here",
  "/assets/index.js",
  "/assets/../api/bans",
  "/index.html",
  "/favicon.ico",
  "/robots.txt",
  "/src/main.ts",
  "/.dev.vars",
  "/%2e%2e/api/bans",
  "//api/bans",
  "/API/BANS",
];
