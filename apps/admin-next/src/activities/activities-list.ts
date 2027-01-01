import { Array, DateTime, Effect, Equal, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { AsyncResult } from "effect/reactivity";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";
import { buttonClass } from "@runeprofile/ui/button";
import { CodeIcon, PencilIcon, PlusIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";
import { Pages } from "@runeprofile/ui/pages";
import { SelectField } from "@runeprofile/ui/select-field";

import { IconButton } from "../components/icon-button.ts";
import { Loaded } from "../components/loaded.ts";
import { select, selectAll, shownOf } from "../components/selection.ts";
import { AppRoute, PlayerRoute } from "../routes.ts";
import { ACTIVITIES_PER_PAGE, SavedActivity } from "./activities-api.ts";
import { ActivitiesTable, nameOf } from "./activities-table.ts";
import { ActivityDialog } from "./activity-dialog.ts";
import { ActivityForm, formOf, newActivityForm } from "./activity-form.ts";
import { typeLabel } from "./describe-activity.ts";
import { ListActivities } from "./queries.ts";
import { RawActivityDialog } from "./raw-activity-dialog.ts";
import {
  RemoveActivitiesButton,
  RemoveActivityButton,
} from "./remove-button.ts";
import { ResendDialog } from "./resend-dialog.ts";

const ALL = "all";

const Dialog = UiSchema.TaggedEnum({
  Edit: { id: Schema.String, isNew: Schema.Boolean, form: ActivityForm },
  Resend: { activityIds: Schema.Array(Schema.String) },
  Raw: { activity: SavedActivity },
});

const Message = UiSchema.TaggedEnum({
  ChangedList: {},
  PickedType: { type: Schema.String },
  ToggledActivity: { id: Schema.String, withShift: Schema.Boolean },
  ToggledAll: {},
  ClickedAdd: {},
  OpenedDialog: { dialog: Dialog },
  Deleted: {},
  ClosedDialog: {},
});

const StartAdding = Command.make("StartAdding", {}, () =>
  Effect.map(DateTime.now, (now) =>
    Message.OpenedDialog({
      dialog: Dialog.Edit({
        id: SecureRandom.uuidV4Unsafe(),
        isNew: true,
        form: newActivityForm(DateTime.formatIso(now).slice(0, 19)),
      }),
    }),
  ),
);

const nothing = { selected: [], last: null };

export const ActivitiesList = Html.component({
  name: "ActivitiesList",
  props: Schema.Struct({ accountId: AccountId, route: PlayerRoute }),
  model: Schema.Struct({
    selected: Schema.Array(Schema.String),
    last: Schema.NullOr(Schema.String),
    dialog: Schema.NullOr(Dialog),
  }),
  message: Message,
  queries: {
    page: {
      query: ListActivities,
      args: ({ props: { accountId, route } }) => {
        const { page = 1, type = null } = route.search;
        return { payload: { accountId, page, type } };
      },
    },
  },
}).make({
  init: () => ({ ...nothing, dialog: null }),
  onPropsChange: (props, previous) =>
    Equal.equals(props.route.search, previous.route.search)
      ? undefined
      : Message.ChangedList(),
  update: ($, message) => {
    const { page } = $.queries;
    const ids = AsyncResult.isSuccess(page)
      ? page.value.activities.map(({ id }) => id)
      : [];
    switch (message._tag) {
      case "ChangedList":
      case "Deleted":
        return $.evolve(nothing);
      case "PickedType":
        return $.run(
          Router.patchSearch(
            AppRoute,
            $.props.route,
            {
              type: message.type === ALL ? undefined : message.type,
              page: undefined,
            },
            { history: "push" },
          ).pipe(Command.asNoop),
        );
      case "ToggledActivity":
        return $.evolve(select(ids, $.model, message.id, message.withShift));
      case "ToggledAll":
        return $.evolve(selectAll(ids, $.model));
      case "ClickedAdd":
        return $.run(StartAdding.make());
      case "OpenedDialog":
        return $.evolve({ dialog: message.dialog });
      case "ClosedDialog":
        return $.evolve({ dialog: null });
    }
  },
  view: (h, { dialog, ...model }) => {
    const { accountId, route } = h.props;
    const { params, search } = route;
    const close = { Closed: () => Message.ClosedDialog() };

    const actionsFor = (activity: SavedActivity) => {
      const form = formOf(activity);
      const about = nameOf(activity);
      return h.div.class("flex justify-end gap-1").children(
        form !== null &&
          IconButton(h, {
            label: `Edit ${about}`,
            icon: PencilIcon,
            variant: "row",
            onClick: () =>
              Message.OpenedDialog({
                dialog: Dialog.Edit({ id: activity.id, isNew: false, form }),
              }),
          }),
        IconButton(h, {
          label: `Raw data of ${about}`,
          icon: CodeIcon,
          variant: "row",
          onClick: () =>
            Message.OpenedDialog({ dialog: Dialog.Raw({ activity }) }),
        }),
        RemoveActivityButton(h, {
          key: `remove ${activity.id}`,
          props: { accountId, activityId: activity.id, about },
          onEmit: { Done: () => Message.Deleted() },
        }),
      );
    };

    return h.div.class("flex flex-col gap-4").children(
      Loaded(h, h.queries.page, ({ activities, counts }, isLoading) => {
        const total = Array.reduce(counts, 0, (sum, { count }) => sum + count);
        const { page = 1, type } = search;
        const selected = shownOf(
          model.selected,
          activities.map(({ id }) => id),
        );
        const matching =
          type === undefined
            ? total
            : (counts.find((one) => one.type === type)?.count ?? 0);
        return h.div
          .key("list")
          .class("flex flex-col gap-4")
          .children(
            h.div.class("flex flex-wrap items-center gap-2").children(
              h.div.class("w-60").children(
                SelectField(h, {
                  key: "type",
                  props: {
                    label: "Show",
                    isLabelHidden: true,
                    value: type ?? ALL,
                    items: [
                      { value: ALL, label: `All ${total} activities` },
                      ...counts.map(({ count, type }) => ({
                        value: type,
                        label: `${typeLabel(type)} (${count})`,
                      })),
                    ],
                  },
                  onEmit: {
                    Picked: ({ value }) => Message.PickedType({ type: value }),
                  },
                }),
              ),
              Array.isReadonlyArrayNonEmpty(selected) &&
                h.div
                  .key("selected")
                  .class("flex items-center gap-2")
                  .children(
                    h.button
                      .class(buttonClass())
                      .attr("type", "button")
                      .on(
                        "click",
                        Message.OpenedDialog({
                          dialog: Dialog.Resend({ activityIds: selected }),
                        }),
                      )
                      .children(`Resend ${selected.length} to Discord`),
                    RemoveActivitiesButton(h, {
                      key: "delete",
                      props: { accountId, activityIds: selected },
                      onEmit: { Done: () => Message.Deleted() },
                    }),
                  ),
              h.button
                .key("add")
                .class(buttonClass(), "ml-auto")
                .attr("type", "button")
                .on("click", Message.ClickedAdd())
                .children(PlusIcon(h).class("size-4"), "Add one"),
            ),
            activities.length === 0
              ? Nothing(h, "No activities").key("nothing")
              : ActivitiesTable(h, {
                  activities,
                  selected,
                  isLoading,
                  onSelect: (id, withShift) =>
                    Message.ToggledActivity({ id, withShift }),
                  onSelectAll: () => Message.ToggledAll(),
                  actions: actionsFor,
                }).key("table"),
            Pages(h, {
              page,
              perPage: ACTIVITIES_PER_PAGE,
              total: matching,
              hrefOf: (page) =>
                AppRoute.Player.href({ params, search: { ...search, page } }),
            }),
          );
      }),
      dialog?._tag === "Edit" &&
        ActivityDialog(h, {
          key: dialog.id,
          props: {
            accountId,
            id: dialog.id,
            isNew: dialog.isNew,
            form: dialog.form,
          },
          onEmit: close,
        }),
      dialog?._tag === "Resend" &&
        ResendDialog(h, {
          key: "resend",
          props: { accountId, activityIds: dialog.activityIds },
          onEmit: close,
        }),
      dialog?._tag === "Raw" &&
        RawActivityDialog(h, {
          activity: dialog.activity,
          onClose: () => Message.ClosedDialog(),
        }),
    );
  },
});
