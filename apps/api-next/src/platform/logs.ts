import { Context, Logger, References } from "effect";

import { hideAccountIds } from "./hide-account-ids.ts";

/** Cloudflare makes every field of a logged object searchable. */
const loggers = new Set([
  Logger.withLeveledConsole(
    Logger.map(Logger.formatStructured, hideAccountIds),
  ),
]);

const forRun = (annotations: { readonly [name: string]: unknown }) =>
  Context.make(Logger.CurrentLoggers, loggers).pipe(
    Context.add(References.CurrentLogAnnotations, annotations),
  );

/** For the context of a request. The ray leads to the line of that request. */
export const forRequest = ({ headers }: Pick<Request, "headers">) =>
  forRun({ ray: headers.get("cf-ray") });

export const forCron = (cron: string) => forRun({ cron });
