import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Account } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import { FindAccount } from "../accounts/queries.ts";
import type { Failure } from "../api/api-error.ts";
import { Loaded } from "../components/loaded.ts";
import { AppRoute, PlayerRoute } from "../routes.ts";
import { Player } from "./player.ts";
import { WithoutProfile } from "./without-profile.ts";

const Message = UiSchema.TaggedEnum({
  Renamed: { username: Schema.String },
  HandledItems: { key: Schema.String },
});

const Events = UiSchema.TaggedEnum({ HandledItems: { key: Schema.String } });

const isUnknown = (result: AsyncResult.AsyncResult<Account, Failure>) =>
  Option.exists(
    AsyncResult.error(result),
    ({ _tag }) => _tag === "AccountNotFound",
  );

/** Everything about one player. */
export const PlayerPage = Html.component({
  name: "PlayerPage",
  props: Schema.Struct({
    route: PlayerRoute,
    handledItems: Schema.Array(Schema.String),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  queries: {
    account: {
      query: FindAccount,
      args: ({ props }) => ({ payload: props.route.params }),
    },
  },
}).make({
  init: () => null,
  update: {
    Renamed: ($, { username }) =>
      $.run(
        Router.replace(
          AppRoute,
          AppRoute.Player({
            params: { username },
            search: $.props.route.search,
          }),
        ).pipe(Command.asNoop),
      ),
    HandledItems: ($, message) => $.emit(Events.HandledItems(message)),
  },
  head: ({ props, queries: { account } }) => [
    Head.title(
      AsyncResult.isSuccess(account)
        ? knownAs(account.value)
        : props.route.params.username,
    ),
  ],
  view: (h) => {
    const { handledItems, route } = h.props;
    const { account: result } = h.queries;
    return isUnknown(result)
      ? WithoutProfile(h, { key: "unknown", props: route.params })
      : Loaded(h, result, (account) =>
          Player(h, {
            key: account.id,
            props: { account, handledItems, route },
            onEmit: {
              Renamed: ({ username }) => Message.Renamed({ username }),
              HandledItems: ({ key }) => Message.HandledItems({ key }),
            },
          }),
        );
  },
});
