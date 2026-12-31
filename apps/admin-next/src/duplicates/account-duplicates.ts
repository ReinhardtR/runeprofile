import { Array, Effect, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ActivityType } from "@runeprofile/domain/activity";

import { ActivitiesTable } from "../activities/activities-table.ts";
import { RemoveActivities } from "../activities/queries.ts";
import { RemoveActivitiesButton } from "../activities/remove-button.ts";
import { messageOf } from "../api/api-error.ts";
import { CopyButton } from "../components/copy-button.ts";
import { Loaded } from "../components/loaded.ts";
import { ProfileLink } from "../components/profile-link.ts";
import { select, selectAll } from "../components/selection.ts";
import { DuplicatesAccount } from "./duplicates-api.ts";
import { markDuplicates } from "./mark-duplicates.ts";
import { ListPossibleDuplicates } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  Toggled: { id: Schema.String, withShift: Schema.Boolean },
  ToggledAll: {},
  Deleted: {},
  Waited: {},
  SucceededAuto: {},
  FailedAuto: { reason: Schema.String },
});

const Events = UiSchema.TaggedEnum({
  /** Of the auto mode. */
  Finished: {},
  Stopped: { reason: Schema.String },
});

const Selected = Schema.Struct({
  selected: Schema.Array(Schema.String),
  last: Schema.NullOr(Schema.String),
});

const wait = Stream.fromEffect(
  Effect.as(Effect.sleep("1 second"), Message.Waited()),
);

const activitiesOf = <A, E>(
  result: AsyncResult.AsyncResult<ReadonlyArray<A>, E>,
) => (AsyncResult.isSuccess(result) ? result.value : []);

export const AccountDuplicates = Html.component({
  name: "AccountDuplicates",
  props: Schema.Struct({
    account: DuplicatesAccount,
    types: Schema.NonEmptyArray(ActivityType),
    isAuto: Schema.Boolean,
  }),
  model: Schema.Struct({
    /** Null for the ones that are marked. */
    selection: Schema.NullOr(Selected),
    isBusy: Schema.Boolean,
  }),
  message: Message,
  events: Events,
  queries: {
    activities: {
      query: ListPossibleDuplicates,
      args: ({ props: { account, types } }) => ({
        payload: { accountId: account.id, types },
      }),
    },
  },
}).make({
  init: () => ({ selection: null, isBusy: false }),
  subscriptions: ({ model, props, queries }) => [
    props.isAuto &&
      !model.isBusy &&
      !AsyncResult.isInitial(queries.activities) &&
      Subscription.make("wait", wait),
  ],
  update: ($, message) => {
    const activities = activitiesOf($.queries.activities);
    const marked = markDuplicates(activities);
    const ids = activities.map(({ id }) => id);
    const selection = $.model.selection ?? { selected: marked, last: null };
    switch (message._tag) {
      case "Toggled":
        return $.evolve({
          selection: select(ids, selection, message.id, message.withShift),
        });
      case "ToggledAll":
        return $.evolve({ selection: selectAll(ids, selection) });
      case "Deleted":
        return $.evolve({ selection: null });
      case "Waited": {
        const { username, id: accountId } = $.props.account;
        if (!AsyncResult.isSuccess($.queries.activities)) {
          return $.emit(
            Events.Stopped({
              reason: `The activities of ${username} didn't load`,
            }),
          );
        }
        if (activities.some(({ type }) => type === "maxed")) {
          return $.emit(
            Events.Stopped({
              reason: `${username} was maxed, so look at this one yourself`,
            }),
          );
        }
        return Array.isReadonlyArrayNonEmpty(marked)
          ? $.evolve({ isBusy: true }).run(
              RemoveActivities.make({
                payload: { accountId, activityIds: marked },
              }).pipe(
                Command.match({
                  onSuccess: () => Message.SucceededAuto(),
                  onFailure: (failure) =>
                    Message.FailedAuto({ reason: messageOf(failure) }),
                }),
              ),
            )
          : $.emit(Events.Finished());
      }
      case "SucceededAuto":
        return $.set({ selection: null, isBusy: false }).emit(
          Events.Finished(),
        );
      case "FailedAuto":
        return $.evolve({ isBusy: false }).emit(
          Events.Stopped({
            reason: `${$.props.account.username}: ${message.reason}`,
          }),
        );
    }
  },
  view: (h, { selection }) => {
    const { id: accountId, username } = h.props.account;
    return h.div.class("stack").children(
      h.div.class("row").children(
        h.strong(username),
        CopyButton(h, {
          key: "name",
          props: { label: "Copy the name", value: username },
        }),
        h.span.class("mono").children(accountId),
        CopyButton(h, {
          key: "id",
          props: { label: "Copy the ID", value: accountId },
        }),
        ProfileLink(h, username),
      ),
      Loaded(h, h.queries.activities, (activities) => {
        const marked = markDuplicates(activities);
        const selected = selection?.selected ?? marked;
        return h.div.class("stack").children(
          h.div.class("row").children(
            h.span
              .class("hint")
              .children(
                `${activities.length} activities, ${marked.length} marked, ${selected.length} selected`,
              ),
            Array.isReadonlyArrayNonEmpty(selected) &&
              RemoveActivitiesButton(h, {
                key: "delete",
                props: { accountId, activityIds: selected },
                onEmit: { Done: () => Message.Deleted() },
              }),
          ),
          ActivitiesTable(h, {
            activities,
            marked,
            selected,
            onSelect: (id, withShift) => Message.Toggled({ id, withShift }),
            onSelectAll: () => Message.ToggledAll(),
          }),
        );
      }),
    );
  },
});
