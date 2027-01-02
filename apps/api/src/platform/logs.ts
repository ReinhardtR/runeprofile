import { Context, Logger, References } from "effect";

import * as LogLine from "./log-line.ts";

/** What we log ends up here. The settings have the secrets that never may. */
export const make = (settings: object) => {
  const toSafeLine = LogLine.make(settings);
  /** Cloudflare makes every field of a logged object searchable. */
  const loggers = new Set([
    Logger.withLeveledConsole(Logger.map(Logger.formatStructured, toSafeLine)),
  ]);

  const forRun = (annotations: { readonly [name: string]: unknown }) =>
    Context.make(Logger.CurrentLoggers, loggers).pipe(
      Context.add(References.CurrentLogAnnotations, annotations),
    );

  return {
    toSafeLine,
    /** For the context of a request. The ray leads to the line of that request. */
    forRequest: ({ headers }: Pick<Request, "headers">) =>
      forRun({ ray: headers.get("cf-ray") }),
    forCron: (cron: string) => forRun({ cron }),
    forAdmin: forRun({ caller: "admin" }),
  };
};
