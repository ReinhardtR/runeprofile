import { Array, DateTime, Effect, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";

import { Loaded } from "../components/loaded.ts";
import { Pages } from "../components/pages.ts";
import { select, selectAll } from "../components/selection.ts";
import { AppRoute } from "../routes.ts";
import { ACTIVITIES_PER_PAGE } from "./activities-api.ts";
import { ActivitiesTable } from "./activities-table.ts";
import { ActivityDialog } from "./activity-dialog.ts";
import { ActivityForm, formOf, newActivityForm } from "./activity-form.ts";
import { typeLabel } from "./describe-activity.ts";
import { ListActivities } from "./queries.ts";
import { RemoveActivitiesButton } from "./remove-button.ts";
import { ResendDialog } from "./resend-dialog.ts";

const Editing = Schema.Struct({
  id: Schema.String,
  isNew: Schema.Boolean,
  form: ActivityForm,
});

const Message = UiSchema.TaggedEnum({
  ChangedPage: {},
  ToggledActivity: { id: Schema.String, withShift: Schema.Boolean },
  ToggledAll: {},
  ClickedAdd: {},
  OpenedForm: { editing: Editing },
  ClickedResend: {},
  Deleted: {},
  ClosedDialog: {},
});

const StartAdding = Command.make("StartAdding", {}, () =>
  Effect.map(DateTime.now, (now) =>
    Message.OpenedForm({
      editing: {
        id: SecureRandom.uuidV4Unsafe(),
        isNew: true,
        form: newActivityForm(DateTime.formatIso(now).slice(0, 19)),
      },
    }),
  ),
);

const nothing = { selected: [], last: null };

export const ActivitiesList = Html.component({
  name: "ActivitiesList",
  props: Schema.Struct({
    accountId: AccountId,
    route: AppRoute.subset(["Activities"]),
  }),
  model: Schema.Struct({
    selected: Schema.Array(Schema.String),
    last: Schema.NullOr(Schema.String),
    editing: Schema.NullOr(Editing),
    isResending: Schema.Boolean,
  }),
  message: Message,
  queries: {
    page: {
      query: ListActivities,
      args: ({ props: { accountId, route } }) => ({
        payload: { accountId, page: route.search.page },
      }),
    },
  },
}).make({
  init: () => ({ ...nothing, editing: null, isResending: false }),
  onPropsChange: (props, previous) =>
    props.route.search.page === previous.route.search.page
      ? undefined
      : Message.ChangedPage(),
  update: ($, message) => {
    const { page } = $.queries;
    const ids = AsyncResult.isSuccess(page)
      ? page.value.activities.map(({ id }) => id)
      : [];
    switch (message._tag) {
      case "ChangedPage":
      case "Deleted":
        return $.evolve(nothing);
      case "ToggledActivity":
        return $.evolve(select(ids, $.model, message.id, message.withShift));
      case "ToggledAll":
        return $.evolve(selectAll(ids, $.model));
      case "ClickedAdd":
        return $.run(StartAdding.make({}));
      case "OpenedForm":
        return $.evolve({ editing: message.editing });
      case "ClickedResend":
        return $.evolve({ isResending: true });
      case "ClosedDialog":
        return $.evolve({ editing: null, isResending: false });
    }
  },
  view: (h, { editing, isResending, selected }) => {
    const { accountId, route } = h.props;
    const close = { Closed: () => Message.ClosedDialog() };
    return h.div.class("stack").children(
      Loaded(h, h.queries.page, ({ activities, counts }, isLoading) => {
        const total = Array.reduce(counts, 0, (sum, { count }) => sum + count);
        return h.div.class("stack").children(
          h.div.class("row").children(
            h.strong(`${total} activities`),
            counts.map(({ count, type }) =>
              h.span
                .key(type)
                .class("badge")
                .children(`${typeLabel(type)} ${count}`),
            ),
          ),
          h.div.class("row").children(
            h.button
              .class("button")
              .on("click", Message.ClickedAdd())
              .children("Add activity"),
            h.button
              .class("button")
              .disabled(selected.length === 0)
              .on("click", Message.ClickedResend())
              .children("Resend to Discord"),
            Array.isReadonlyArrayNonEmpty(selected) &&
              RemoveActivitiesButton(h, {
                key: "delete",
                props: { accountId, activityIds: selected },
                onEmit: { Done: () => Message.Deleted() },
              }),
            h.span
              .key("selected")
              .class("hint")
              .children(selected.length > 0 && `${selected.length} selected`),
          ),
          activities.length === 0
            ? h.p.class("hint").children("No activities here.")
            : ActivitiesTable(h, {
                activities,
                selected,
                isLoading,
                onSelect: (id, withShift) =>
                  Message.ToggledActivity({ id, withShift }),
                onSelectAll: () => Message.ToggledAll(),
                onEdit: (activity) => {
                  const form = formOf(activity);
                  return form === null
                    ? undefined
                    : Message.OpenedForm({
                        editing: { id: activity.id, isNew: false, form },
                      });
                },
              }),
          Pages(h, {
            page: route.search.page,
            perPage: ACTIVITIES_PER_PAGE,
            total,
            hrefOf: (page) =>
              AppRoute.Activities.href({
                params: route.params,
                search: { page },
              }),
          }),
        );
      }),
      editing !== null &&
        ActivityDialog(h, {
          key: editing.id,
          props: { accountId, ...editing },
          onEmit: close,
        }),
      isResending &&
        ResendDialog(h, {
          key: "resend",
          props: { accountId, activityIds: selected },
          onEmit: close,
        }),
    );
  },
});
