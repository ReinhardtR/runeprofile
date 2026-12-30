import { Context, Logger, References } from "effect";

/** Cloudflare makes every field of a logged object searchable. */
const loggers = new Set([Logger.withLeveledConsole(Logger.formatStructured)]);

/** For the context of a request. The ray leads to the line of that request. */
export const forRequest = ({ headers }: Pick<Request, "headers">) =>
  Context.make(Logger.CurrentLoggers, loggers).pipe(
    Context.add(References.CurrentLogAnnotations, {
      ray: headers.get("cf-ray"),
    }),
  );
