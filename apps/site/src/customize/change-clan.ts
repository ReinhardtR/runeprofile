import { Effect, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import {
  ClanCustomization,
  ClanSyncs,
} from "@runeprofile/contract/site/customize";

import {
  GetClan,
  GetClanMembers,
  GetClanMoments,
  GetMembersWithoutProfile,
} from "../clan/queries.ts";
import { GetOwnMembers } from "../competition/manage-api.ts";
import { CustomizeClient, GetClanCustomization, GetClanSyncs } from "./api.ts";
import { ActionFailed, orActionFailed } from "./session.ts";

export class ClaimClan extends Command.Service<ClaimClan>()("ClaimClan", {
  args: { username: Schema.String },
  success: ClanCustomization,
  error: ActionFailed,
  invalidates: ({ username }) => [
    GetClan,
    GetClanCustomization.entry({ username }),
  ],
  writes: (claimed, { username }) => [
    GetClanCustomization.set({ username }, claimed),
  ],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { customize } = yield* CustomizeClient;
      return ({ username }) =>
        customize
          .claimClan({ payload: { username } })
          .pipe(HttpApiClientError.wrap, orActionFailed);
    }),
  );
}

export class SetClanStaff extends Command.Service<SetClanStaff>()(
  "SetClanStaff",
  {
    args: {
      username: Schema.String,
      member: Schema.String,
      isStaff: Schema.Boolean,
    },
    success: ClanCustomization,
    error: ActionFailed,
    invalidates: ({ username }) => [GetClanCustomization.entry({ username })],
    writes: (changed, { username }) => [
      GetClanCustomization.set({ username }, changed),
    ],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { customize } = yield* CustomizeClient;
      return (payload) =>
        customize
          .setClanStaff({ payload })
          .pipe(HttpApiClientError.wrap, orActionFailed);
    }),
  );
}

export const Decision = Schema.Literals(["confirm", "dismiss", "undo"]);
export type Decision = typeof Decision.Type;

export class DecideOnSync extends Command.Service<DecideOnSync>()(
  "DecideOnSync",
  {
    args: {
      username: Schema.String,
      /** The list that was on the screen. */
      id: Schema.Int,
      decision: Decision,
    },
    success: ClanSyncs,
    error: ActionFailed,
    invalidates: ({ username }) => [
      GetClan,
      GetClanMembers,
      GetClanMoments,
      GetMembersWithoutProfile,
      GetOwnMembers,
      GetClanSyncs.entry({ username }),
      // Who leaves the clan isn't staff anymore, and that can be you.
      GetClanCustomization.entry({ username }),
    ],
    writes: (syncs, { username }) => [GetClanSyncs.set({ username }, syncs)],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { customize } = yield* CustomizeClient;
      const decide = {
        confirm: customize.confirmClanSync,
        dismiss: customize.dismissClanSync,
        undo: customize.undoClanSync,
      };
      return ({ decision, username, id }) =>
        decide[decision]({ payload: { username, id } }).pipe(
          HttpApiClientError.wrap,
          orActionFailed,
        );
    }),
  );
}
