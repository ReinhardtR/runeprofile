import { Effect } from "effect";

import { Supporters } from "../supporters/supporters.ts";
import { asRequest } from "./request.ts";
import { insertMember } from "./rows.ts";
import { TestLayer } from "./world.ts";

const NAMES = ["Alice", "Bob", "Carol", "Dan"] as const;
export type Name = (typeof NAMES)[number];

export const withPlayers = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.forEach(NAMES, (name) => insertMember(name)).pipe(
    Effect.andThen(test),
    Effect.provide(TestLayer),
  );

/** Does it like a request does, with the work after it. */
export const askSupporters = <A, E, R>(
  what: (supporters: Supporters["Service"]) => Effect.Effect<A, E, R>,
) =>
  Supporters.use((supporters) =>
    Effect.map(asRequest(what(supporters)), ({ answer }) => answer),
  );
