import { assert, it } from "@effect/vitest";
import { HttpApi } from "effect/http-api";

import { SiteApi } from "./site-client.ts";

/** From EasyPrivacy, which ad blockers use unless someone turns it off. */
const BLOCKED = [
  "/api/click/",
  "/api/collect",
  "/api/event/collect",
  "/api/events",
  "/api/log-visit",
  "/api/metrics/collect",
  "/api/metrics/event",
  "/api/pageactivity",
  "/api/pageview",
  "/api/pagevisits",
  "/api/stat?",
  "/api/statsd",
  "/api/track?",
];

it("an ad blocker stops nothing that the site asks for", () => {
  const paths: Array<string> = [];
  HttpApi.reflect(SiteApi, {
    onGroup: () => undefined,
    onEndpoint: ({ endpoint }) => void paths.push(`/api${endpoint.path}`),
  });
  assert.isNotEmpty(paths);
  assert.deepStrictEqual(
    paths.filter((path) => BLOCKED.some((rule) => path.includes(rule))),
    [],
  );
});
