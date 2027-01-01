import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";
import { Nothing } from "@runeprofile/ui/nothing";

import { ActivitiesTable } from "../activities/activities-table.ts";
import { RemoveActivitiesButton } from "../activities/remove-button.ts";
import { DECISIONS } from "../components/decisions.ts";
import { Loaded } from "../components/loaded.ts";
import { select, selectAll, shownOf } from "../components/selection.ts";
import { DoubleSearch, DoubleSearchMessage } from "./double-search.ts";
import {
  markDuplicates,
  repeatedIn,
  signsOfPrivateServer,
} from "./mark-duplicates.ts";
import { ListPossibleDuplicates } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  Toggled: { id: Schema.String, withShift: Schema.Boolean },
  ToggledAll: {},
  Deleted: {},
  Loaded: {},
});

const Selected = Schema.Struct({
  selected: Schema.Array(Schema.String),
  last: Schema.NullOr(Schema.String),
});

/** What someone did more than once, ever, with the double ones selected. */
export const DuplicatesPanel = Html.component({
  name: "DuplicatesPanel",
  props: Schema.Struct({
    accountId: AccountId,
    /** What the search counted, to select only those. */
    extraIds: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
  model: Schema.Struct({
    /** Null until something is clicked. */
    selection: Schema.NullOr(Selected),
  }),
  message: Message,
  queries: {
    activities: {
      query: ListPossibleDuplicates,
      args: ({ props: { accountId } }) => ({ payload: { accountId } }),
      onChange: () => Message.Loaded(),
    },
  },
}).make({
  init: () => ({ selection: null }),
  update: ($, message) => {
    const { activities: result } = $.queries;
    const activities = AsyncResult.isSuccess(result) ? result.value : [];
    const ids = activities.map(({ id }) => id);
    const selection = $.model.selection ?? {
      selected: $.props.extraIds ?? markDuplicates(activities),
      last: null,
    };
    switch (message._tag) {
      case "Toggled":
        return {
          selection: select(ids, selection, message.id, message.withShift),
        };
      case "ToggledAll":
        return { selection: selectAll(ids, selection) };
      case "Deleted":
        return { selection: null };
      case "Loaded":
        return AsyncResult.isSuccess(result)
          ? $.send(
              DoubleSearch,
              DoubleSearchMessage.SawRepeated({
                accountId: $.props.accountId,
                repeated: repeatedIn(activities),
              }),
            )
          : $.model;
    }
  },
  view: (h, { selection }) => {
    const { accountId, extraIds } = h.props;
    return h.div.children(
      Loaded(h, h.queries.activities, (activities) => {
        const marked = markDuplicates(activities);
        const sign = signsOfPrivateServer(activities);
        const selected = shownOf(
          selection?.selected ?? extraIds ?? marked,
          activities.map(({ id }) => id),
        );
        if (activities.length === 0) {
          return Nothing(h, "Nothing is double").key("nothing");
        }
        return h.div
          .key("activities")
          .class("flex flex-col gap-4")
          .children(
            sign !== null &&
              h.p
                .key("sign")
                .class("text-warning")
                .children(
                  `This player ${sign}. A private server gives that at once, so check the levels of 99 before you delete anything.`,
                ),
            h.div
              .class("flex items-center gap-2")
              .attr(DECISIONS, "")
              .children(
                Array.isReadonlyArrayNonEmpty(selected)
                  ? RemoveActivitiesButton(h, {
                      key: "delete",
                      props: { accountId, activityIds: selected },
                      onEmit: { Done: () => Message.Deleted() },
                    })
                  : h.span
                      .key("none")
                      .class("text-muted-foreground")
                      .children("Select what to delete."),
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
