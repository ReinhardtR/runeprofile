import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import { StoredAccountType } from "@runeprofile/domain/account";

import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const CompetitionsTag = Query.Tag("competitions");

export const ListedCompetition = Schema.Struct({
  id: Schema.Int,
  title: Schema.String,
  status: Schema.Literals(["planned", "running", "ended"]),
  startsAt: Timestamp,
  endsAt: Timestamp,
  playerCount: Schema.Finite,
  /** Null when that profile isn't there anymore. */
  maker: Schema.NullOr(
    Schema.Struct({
      username: Schema.String,
      bannedName: Schema.NullOr(Schema.String),
      accountType: StoredAccountType,
    }),
  ),
});
export interface ListedCompetition extends Schema.Schema.Type<
  typeof ListedCompetition
> {}

/** As the admin saw it. */
export const SeenCompetition = Schema.Struct({
  id: Schema.Int,
  clanName: Schema.String,
  title: Schema.String,
  startsAt: Timestamp,
  endsAt: Timestamp,
});
export interface SeenCompetition extends Schema.Schema.Type<
  typeof SeenCompetition
> {}

export class CompetitionsApi extends HttpApiGroup.make("competitions")
  .add(
    /** Of the clan with this name, the last one first. */
    HttpApiEndpoint.post("list", "/list", {
      payload: Schema.Struct({ name: Schema.String }),
      success: Schema.Array(ListedCompetition),
    }),
    /** With its players and its results, whether it is over or not. */
    HttpApiEndpoint.post("delete", "/delete", {
      payload: SeenCompetition,
      success: HttpApiSchema.NoContent,
      error: NotDone,
    }),
  )
  .prefix("/competitions") {}
