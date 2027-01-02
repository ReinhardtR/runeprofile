// Every deploy replaces all files, so a page opened before it asks for code and
// pictures that are gone. This copies those of the last 14 days from the live
// site into the build. It never fails the build.
//
//   OLD_ASSETS_ORIGIN=http://localhost:3000 node scripts/keep-old-files.ts
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { fileURLToPath } from "node:url";

import { keepOldFiles } from "./old-files.ts";

const { OLD_ASSETS_ORIGIN, WORKERS_CI } = process.env;

keepOldFiles({
  client: fileURLToPath(new URL("../dist/client", import.meta.url)),
  liveSite:
    OLD_ASSETS_ORIGIN ??
    (WORKERS_CI ? "https://www.runeprofile.com" : undefined),
}).pipe(
  Effect.catchCause((cause) => Effect.logWarning("No old files", cause)),
  Effect.provide(Layer.merge(FetchHttpClient.layer, NodeServices.layer)),
  NodeRuntime.runMain,
);
