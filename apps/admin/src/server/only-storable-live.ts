import { Effect, Layer } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { OnlyStorable } from "../api/only-storable.ts";

/** The only way that JSON can write one, when that isn't a text itself. */
const ZERO_BYTE = /(?<!\\)(\\\\)*\\u0000/;

/** Postgres can't have a zero byte in a text, and only fails once it's asked. */
export const OnlyStorableLive = Layer.succeed(
  OnlyStorable,
  OnlyStorable.of((httpEffect) =>
    HttpServerRequest.HttpServerRequest.pipe(
      Effect.flatMap(({ text }) => text),
      Effect.orElseSucceed(() => ""),
      Effect.flatMap((json) =>
        ZERO_BYTE.test(json)
          ? Effect.succeed(HttpServerResponse.empty({ status: 400 }))
          : httpEffect,
      ),
    ),
  ),
);
