import { DateTime, Option, Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import {
  Resend,
  ResendChannel,
  ResendResult,
} from "@runeprofile/contract/admin-rpc";
import { AccountNotFound } from "@runeprofile/contract/site/errors";
import { AccountId } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";

import { MaybeDone } from "../api/maybe-done.ts";
import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const ActivitiesTag = Query.Tag("activities");

export const ACTIVITIES_PER_PAGE = 20;

/** As saved, also when it isn't something we know. */
export const SavedActivity = Schema.Struct({
  id: Schema.String,
  type: Schema.String,
  data: Schema.Json,
  createdAt: Timestamp,
});
export interface SavedActivity extends Schema.Schema.Type<
  typeof SavedActivity
> {}

/** To the second, and a day that exists. */
const isMoment = Schema.makeFilter<string>((value) =>
  Option.exists(
    DateTime.make(`${value.replace(" ", "T")}Z`),
    (time) => DateTime.formatIso(time).slice(0, 19).replace("T", " ") === value,
  ),
);

export const NewActivity = Schema.Struct({
  accountId: AccountId,
  /** Made up by the browser, so that sending it twice adds it once. */
  id: Schema.String.check(Schema.isUUID()),
  activity: Activity,
  createdAt: Schema.String.check(isMoment),
});
export interface NewActivity extends Schema.Schema.Type<typeof NewActivity> {}

export const ActivityUpdate = Schema.Struct({
  ...NewActivity.fields,
  id: Schema.String,
});
export interface ActivityUpdate extends Schema.Schema.Type<
  typeof ActivityUpdate
> {}

const success = HttpApiSchema.NoContent;

export class ActivitiesApi extends HttpApiGroup.make("activities")
  .add(
    HttpApiEndpoint.post("list", "/list", {
      payload: Schema.Struct({
        accountId: AccountId,
        page: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
        /** Null for all of them. */
        type: Schema.NullOr(Schema.String),
      }),
      success: Schema.Struct({
        activities: Schema.Array(SavedActivity),
        /** Of every type, most first. */
        counts: Schema.Array(
          Schema.Struct({ type: Schema.String, count: Schema.Finite }),
        ),
      }),
    }),
    HttpApiEndpoint.post("create", "/create", {
      payload: NewActivity,
      success,
      error: [AccountNotFound, NotDone],
    }),
    HttpApiEndpoint.post("update", "/update", {
      payload: ActivityUpdate,
      success,
      error: NotDone,
    }),
    HttpApiEndpoint.post("remove", "/remove", {
      payload: Schema.Struct({
        accountId: AccountId,
        activityIds: Schema.NonEmptyArray(Schema.String),
      }),
      success,
      error: NotDone,
    }),
    HttpApiEndpoint.post("listChannels", "/list-channels", {
      payload: Schema.Struct({ accountId: AccountId }),
      success: Schema.Array(ResendChannel),
      error: NotDone,
    }),
    HttpApiEndpoint.post("resend", "/resend", {
      payload: Resend,
      success: ResendResult,
      error: [NotDone, MaybeDone],
    }),
  )
  .prefix("/activities") {}
