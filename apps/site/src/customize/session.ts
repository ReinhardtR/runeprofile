import { Effect, Layer, Result, Schema, Stream } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, Router, Subscription, UiSchema } from "effect/ui";

import {
  type ConnectPatreonResult,
  Customization,
} from "@runeprofile/contract/site/customize";
import { Cosmetics } from "@runeprofile/domain/perks";

import { TabStore } from "../browser/storage.ts";
import { GetClan } from "../clan/queries.ts";
import { GetProfile } from "../profile/queries.ts";
import { CustomizeClient, GetClanCustomization, messageOf } from "./api.ts";
import {
  storeDraft,
  storeReturnPath,
  takeDraft,
  takeReturnPath,
} from "./tab-storage.ts";

const Session = Schema.Struct({
  /** Null while not logged in. */
  customization: Schema.NullOr(Customization),
  /** What went wrong on the way here. */
  problem: Schema.optional(Schema.String),
  /** The Patreon that was just approved is full, so one of these has to go. */
  replaceOneOf: Schema.optional(Schema.Array(Schema.String)),
});
type Session = typeof Session.Type;

/** Changes name the profile on screen, since every tab shares the login. */
export const Change = UiSchema.TaggedEnum({
  SaveLook: { username: Schema.String, look: Cosmetics },
  LogOut: {},
  Disconnect: { username: Schema.String },
  /** With the name of the profile that makes room. */
  Replace: { username: Schema.String, replace: Schema.String },
});
type Change = typeof Change.Type;

const ActionName = Schema.Literals([
  "SaveLook",
  "LogOut",
  "Disconnect",
  "Replace",
  "Connect",
  "SaveClan",
  "ClaimClan",
  "SetStaff",
  "DecideOnSync",
  "UndoSync",
]);

/** What was asked for last. */
const Action = UiSchema.TaggedEnum({
  Idle: {},
  Running: { name: ActionName },
  Failed: { name: ActionName, message: Schema.String },
});

export const SessionMessage = UiSchema.TaggedEnum({
  Opened: { session: Session },
  StartedAction: { name: ActionName },
  FailedAction: { name: ActionName, message: Schema.String },
  FinishedAction: {},
  AskedFor: { change: Change },
  /** With the look to come back to, if there is one. */
  ClickedConnect: {
    username: Schema.String,
    look: Schema.optional(Cosmetics),
  },
  KeptProfiles: {},
});

const sessionOf = ({
  customization,
  replaceOneOf,
}: ConnectPatreonResult): Session => ({
  customization,
  ...(replaceOneOf && { replaceOneOf }),
});

/** Logs in, or finishes connecting Patreon, with what the URL brought along. */
const openSession = Effect.gen(function* () {
  const { customize } = yield* CustomizeClient;
  const router = yield* Router.Router;
  const { pathname, search, hash } = window.location;
  // Both work only once and are private, so they don't stay in the address bar.
  yield* router.replace(router.location().route);

  // Whatever goes wrong, someone can still be logged in from before.
  let problem: string | undefined;
  const token = hash.slice(1);
  if (token) {
    const loggedIn = yield* customize
      .logIn({ payload: { token } })
      .pipe(HttpApiClientError.wrap, Effect.result);
    if (Result.isSuccess(loggedIn)) {
      return { customization: loggedIn.success } satisfies Session;
    }
    problem = messageOf(loggedIn.failure);
  }

  const params = new URLSearchParams(search);
  const [code, state] = [params.get("code"), params.get("state")];
  const startedOn = yield* takeReturnPath(yield* TabStore);
  if (state && startedOn && startedOn !== pathname) {
    window.location.replace(startedOn + search);
    // The page is on its way out, so it only has to keep saying "Loading".
    return yield* Effect.never;
  }

  if (params.has("error")) problem = "Your Patreon wasn't connected.";
  if (code && state) {
    const connected = yield* customize
      .finishPatreon({ payload: { code, state } })
      .pipe(HttpApiClientError.wrap, Effect.result);
    if (Result.isSuccess(connected)) return sessionOf(connected.success);
    problem = messageOf(connected.failure);
  }

  return yield* customize.get().pipe(
    HttpApiClientError.wrap,
    Effect.match({
      onSuccess: (customization): Session => ({ customization, problem }),
      // The looks can still be tried out, so this never blocks the page.
      onFailure: (error): Session => ({
        customization: null,
        problem: problem ?? messageOf(error),
      }),
    }),
  );
});

export class ActionFailed extends Schema.TaggedError<ActionFailed>()(
  "ActionFailed",
  {
    message: Schema.String,
  },
) {}

export const orActionFailed = Effect.mapError(
  (error: Parameters<typeof messageOf>[0]) =>
    new ActionFailed({ message: messageOf(error) }),
);

class ChangeSession extends Command.Service<ChangeSession>()("ChangeSession", {
  args: { change: Change },
  success: Session,
  error: ActionFailed,
  // Everything that shows who supports us.
  invalidates: () => [GetProfile, GetClan, GetClanCustomization],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { customize } = yield* CustomizeClient;
      const tabStore = yield* TabStore;
      const run = Change.match({
        SaveLook: ({ username, look }) =>
          customize.saveLook({ payload: { username, look } }).pipe(
            // Left behind when someone came back from Patreon with the back
            // button.
            Effect.tap(takeDraft(tabStore)),
            Effect.map((customization) => ({ customization })),
          ),
        LogOut: () =>
          customize.logOut().pipe(Effect.as({ customization: null })),
        Disconnect: ({ username }) =>
          customize
            .disconnectPatreon({ payload: { username } })
            .pipe(Effect.map((customization) => ({ customization }))),
        Replace: ({ username, replace }) =>
          customize
            .replacePatreon({ payload: { username, replace } })
            .pipe(Effect.map(sessionOf)),
      });
      return ({ change }: { readonly change: Change }) =>
        run(change).pipe(HttpApiClientError.wrap, orActionFailed);
    }),
  );
}

class GoToPatreon extends Command.Service<GoToPatreon>()("GoToPatreon", {
  args: { username: Schema.String, look: Schema.optional(Cosmetics) },
  success: Schema.Void,
  error: ActionFailed,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { customize } = yield* CustomizeClient;
      const tabStore = yield* TabStore;
      return Effect.fnUntraced(function* ({ username, look }) {
        const { url } = yield* customize
          .startPatreon({ payload: { username } })
          .pipe(HttpApiClientError.wrap, orActionFailed);
        if (look) yield* storeDraft(tabStore, look);
        yield* storeReturnPath(tabStore, window.location.pathname);
        window.location.assign(url);
      });
    }),
  );
}

export const sessionLayer = Layer.mergeAll(
  ChangeSession.layer,
  GoToPatreon.layer,
);

/** Who is logged in on the customize pages, and what changes that. */
export const CustomizeSession = Component.define({
  name: "CustomizeSession",
  model: Schema.Struct({
    /** Left out while it is loading. */
    session: Schema.optional(Session),
    action: Action,
  }),
  message: SessionMessage,
  shares: {
    value: ({ model }) => model,
    receives: [
      "StartedAction",
      "FailedAction",
      "FinishedAction",
      "AskedFor",
      "ClickedConnect",
      "KeptProfiles",
    ],
  },
  restore: false,
}).make({
  init: () => ({ action: Action.Idle() }),
  update: {
    Opened: (_, { session }) => ({ session, action: Action.Idle() }),
    StartedAction: ($, { name }) =>
      $.evolve({ action: Action.Running({ name }) }),
    FailedAction: ($, { name, message }) =>
      $.evolve({ action: Action.Failed({ name, message }) }),
    FinishedAction: ($) => $.evolve({ action: Action.Idle() }),
    AskedFor: ($, { change }) =>
      $.evolve({ action: Action.Running({ name: change._tag }) }).run(
        ChangeSession.make({ change }).pipe(
          Command.match({
            onSuccess: (session) => SessionMessage.Opened({ session }),
            onFailure: ({ message }) =>
              SessionMessage.FailedAction({ name: change._tag, message }),
          }),
        ),
      ),
    ClickedConnect: ($, { username, look }) =>
      $.evolve({ action: Action.Running({ name: "Connect" }) }).run(
        GoToPatreon.make({ username, look }).pipe(
          Command.match({
            onSuccess: () => SessionMessage.FinishedAction(),
            onFailure: ({ message }) =>
              SessionMessage.FailedAction({ name: "Connect", message }),
          }),
        ),
      ),
    KeptProfiles: ($) => {
      const { session } = $.model;
      return session
        ? $.evolve({ session: { ...session, replaceOneOf: undefined } })
        : $.model;
    },
  },
  subscriptions: () => [
    Subscription.make(
      "openSession",
      Stream.fromEventListener(window, "hashchange").pipe(
        // A login link in a tab that is already here changes only the hash.
        Stream.filter(() => window.location.hash.length > 1),
        Stream.merge(Stream.succeed(undefined)),
        Stream.mapEffect(() => openSession),
        Stream.map((session) => SessionMessage.Opened({ session })),
      ),
    ),
  ],
});

export type SharedSession = Component.SharedValues<{
  session: typeof CustomizeSession;
}>["session"];

/** The one thing it is doing, if anything. */
export const runningIn = ({ action }: SharedSession) =>
  action._tag === "Running" ? action.name : undefined;

/** What went wrong with the last thing it did, if it was one of these. */
export const failureOf = (
  { action }: SharedSession,
  ...names: ReadonlyArray<typeof ActionName.Type>
) =>
  action._tag === "Failed" && names.includes(action.name)
    ? action.message
    : undefined;
