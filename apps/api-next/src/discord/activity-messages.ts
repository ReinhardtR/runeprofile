import { Context, Effect, Layer } from "effect";

import type { AccountId, AccountType } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";

export interface PlayerNews {
  readonly accountId: AccountId;
  readonly username: string;
  readonly accountType: AccountType;
  readonly clanName: string | null;
  readonly activities: ReadonlyArray<Activity>;
}

/** Tells Discord channels what a player they watch did. */
export class ActivityMessages extends Context.Service<
  ActivityMessages,
  {
    /** Takes seconds when it draws cards, so not before the answer is sent. */
    readonly post: (news: PlayerNews) => Effect.Effect<void>;
  }
>()("runeprofile/ActivityMessages") {
  static readonly layer = Layer.succeed(ActivityMessages, {
    post: () => Effect.die("Not moved yet"),
  });
}
