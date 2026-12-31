import type { HttpServerRequest } from "effect/http";

const READS = ["GET", "HEAD"];

/** Someone can follow a link to here, but nothing can be loaded elsewhere. */
const isReadHere = (headers: Record<string, string | undefined>) =>
  headers["sec-fetch-mode"] === "navigate" ||
  [undefined, "none", "same-origin"].includes(headers["sec-fetch-site"]);

/**
 * The browser sends the login along with requests from other sites too. Those
 * can read nothing, and may not change anything.
 */
export const isFromThisSite = ({
  headers,
  method,
  originalUrl,
}: HttpServerRequest.HttpServerRequest): boolean =>
  READS.includes(method)
    ? isReadHere(headers)
    : headers["content-type"] === "application/json" &&
      headers["origin"] !== undefined &&
      headers["origin"] === URL.parse(originalUrl)?.origin;
