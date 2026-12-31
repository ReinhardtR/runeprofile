import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";
import { Nothing } from "@runeprofile/ui/nothing";

import { ActivitiesTable } from "../activities/activities-table.ts";
import { RemoveActivitiesButton } from "../activities/remove-button.ts";
import { Loaded } from "../components/loaded.ts";
import { select, selectAll } from "../components/selection.ts";
import { markDuplicates } from "./mark-duplicates.ts";
import { ListPossibleDuplicates } from "./queries.ts";
import { hasMaxed } from "./remove-extra.ts";

const Message = UiSchema.TaggedEnum({
  Toggled: { id: Schema.String, withShift: Schema.Boolean },
  ToggledAll: {},
  Deleted: {},
});

const Selected = Schema.Struct({
  selected: Schema.Array(Schema.String),
  last: Schema.NullOr(Schema.String),
});

/** What someone did more than once, with the ones that are too many selected. */
export const DuplicatesPanel = Html.component({
  name: "DuplicatesPanel",
  props: Schema.Struct({ accountId: AccountId }),
  model: Schema.Struct({
    /** Null for the ones that are marked. */
    selection: Schema.NullOr(Selected),
  }),
  message: Message,
  queries: {
    activities: {
      query: ListPossibleDuplicates,
      args: ({ props }) => ({ payload: props }),
    },
  },
}).make({
  init: () => ({ selection: null }),
  update: ($, message) => {
    const { activities: result } = $.queries;
    const activities = AsyncResult.isSuccess(result) ? result.value : [];
    const ids = activities.map(({ id }) => id);
    const selection = $.model.selection ?? {
      selected: markDuplicates(activities),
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
    }
  },
  view: (h, { selection }) => {
    const { accountId } = h.props;
    return h.div.children(
      Loaded(h, h.queries.activities, (activities) => {
        const marked = markDuplicates(activities);
        const selected = selection?.selected ?? marked;
        if (activities.length === 0) {
          return Nothing(h, "Nothing is there twice").key("nothing");
        }
        return h.div
          .key("activities")
          .class("flex flex-col gap-4.5")
          .children(
            hasMaxed(activities) &&
              h.p
                .key("maxed")
                .class("text-warning")
                .children(
                  "Was maxed. On a private server that takes a day, so check the levels of 99 before you delete anything.",
                ),
            h.div.class("flex items-center gap-2").children(
              Array.isReadonlyArrayNonEmpty(selected)
                ? RemoveActivitiesButton(h, {
                    key: "delete",
                    props: { accountId, activityIds: selected },
                    onEmit: { Done: () => Message.Deleted() },
                  })
                : h.span
                    .key("none")
                    .class("text-muted-foreground")
                    .children("Select what is too many."),
            ),
            ActivitiesTable(h, {
              activities,
              marked,
              isExact: true,
              selected,
              onSelect: (id, withShift) => Message.Toggled({ id, withShift }),
              onSelectAll: () => Message.ToggledAll(),
            }),
          );
      }),
    );
  },
});
