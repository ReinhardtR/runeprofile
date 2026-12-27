import type { Context } from "hono";

import { STATUS } from "~/lib/status";

const NOT_MODIFIED = 304;

/**
 * Answers with a stored model, or null when there is none. Passing the
 * request's validators to R2 answers an unchanged model without reading its
 * body.
 */
export async function serveModel<E extends { Bindings: Env }>(
  c: Context<E>,
  key: string,
  cacheControl: string,
): Promise<Response | null> {
  const object = await c.env.BUCKET.get(key, { onlyIf: c.req.raw.headers });
  if (!object) return null;

  const headers = {
    "Cache-Control": cacheControl,
    ETag: object.httpEtag,
    // Recorded at upload. Readers still sniff the leading bytes, because objects
    // stored before it was recorded have none.
    "Content-Type":
      object.httpMetadata?.contentType ?? "application/octet-stream",
  };

  // R2 returns metadata without a body when the validators matched.
  if (!("body" in object)) {
    return c.body(null, NOT_MODIFIED, headers);
  }

  return c.body(object.body, STATUS.OK, headers);
}
