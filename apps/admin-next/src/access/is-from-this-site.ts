import type { HttpServerRequest } from "effect/http";

const READS = ["GET", "HEAD"];

/**
 * The browser sends the login along with requests from other sites too. Those
 * can read nothing, and may not change anything.
 */
export const isFromThisSite = ({
  headers,
  method,
  originalUrl,
}: HttpServerRequest.HttpServerRequest): boolean =>
  READS.includes(method) ||
  (headers["content-type"] === "application/json" &&
    headers["origin"] !== undefined &&
    headers["origin"] === URL.parse(originalUrl)?.origin);
