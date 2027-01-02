import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { AccountUpdate } from "@runeprofile/contract/admin-rpc";
import { AccountNotFound } from "@runeprofile/contract/site/errors";
import { AccountId } from "@runeprofile/domain/account";

import { MaybeDone } from "../api/maybe-done.ts";
import { NotDone } from "../api/not-done.ts";
import { SearchFor } from "../api/search-for.ts";
import { Account, Holder, Perk, WantedName } from "./account.ts";

const success = HttpApiSchema.NoContent;

/** Ids are in the body, because an address ends up in logs. */
export class AccountsApi extends HttpApiGroup.make("accounts")
  .add(
    HttpApiEndpoint.post("search", "/search", {
      payload: SearchFor,
      success: Schema.Array(Account),
    }),
    HttpApiEndpoint.post("find", "/find", {
      payload: Schema.Struct({ username: Schema.String }),
      success: Account,
      error: AccountNotFound,
    }),
    HttpApiEndpoint.post("update", "/update", {
      payload: AccountUpdate,
      success,
      error: [NotDone, MaybeDone],
    }),
    HttpApiEndpoint.post("remove", "/remove", {
      payload: Schema.Struct({ accountId: AccountId }),
      success,
      error: [NotDone, MaybeDone],
    }),
    HttpApiEndpoint.post("setResync", "/set-resync", {
      payload: Schema.Struct({
        accountId: AccountId,
        isQueued: Schema.Boolean,
      }),
      success,
      error: AccountNotFound,
    }),
    HttpApiEndpoint.post("setPerk", "/set-perk", {
      payload: Schema.Struct({
        accountId: AccountId,
        perk: Perk,
        isGranted: Schema.Boolean,
      }),
      success,
      error: AccountNotFound,
    }),
    /** With what the admin saw. When that changed, nothing happens. */
    HttpApiEndpoint.post("giveName", "/give-name", {
      payload: Schema.Struct({
        accountId: AccountId,
        username: Schema.String,
        wantedName: WantedName.mapFields((fields) => ({
          ...fields,
          holder: Schema.NullOr(
            Schema.Struct({
              username: Holder.fields.username,
              updatedAt: Holder.fields.updatedAt,
            }),
          ),
        })),
        /** One of many: not when its holder still plays with it. */
        onlyIfFree: Schema.Boolean,
      }),
      success,
      error: [NotDone, MaybeDone],
    }),
    HttpApiEndpoint.post("clearName", "/clear-name", {
      payload: Schema.Struct({ accountId: AccountId, name: Schema.String }),
      success,
      error: NotDone,
    }),
  )
  .prefix("/accounts") {}
