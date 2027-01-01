import { Array, Equal, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";
import { Nothing } from "@runeprofile/ui/nothing";
import { withCommas } from "@runeprofile/ui/numbers";
import { Pages } from "@runeprofile/ui/pages";
import { SelectField } from "@runeprofile/ui/select-field";

import { Loaded } from "../components/loaded.ts";
import { SearchField } from "../components/search-field.ts";
import { select, selectAll, shownOf } from "../components/selection.ts";
import { AppRoute, ItemOrder, PlayerRoute } from "../routes.ts";
import { ItemId } from "./items-api.ts";
import { ItemsTable } from "./items-table.ts";
import { ListItems } from "./queries.ts";
import { ClearItemsButton, RemoveItemsButton } from "./remove-buttons.ts";
import { ITEMS_PER_PAGE, shownItems } from "./shown-items.ts";

const Message = UiSchema.TaggedEnum({
  ChangedList: {},
  UpdatedFilter: { item: Schema.String },
  PickedOrder: { sort: Schema.UndefinedOr(ItemOrder) },
  ToggledItem: { id: ItemId, withShift: Schema.Boolean },
  ToggledAll: {},
  Deleted: {},
});

const ORDERS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name", label: "By name" },
  { value: "id", label: "By ID" },
  { value: "quantity", label: "Most first" },
];

const isOrder = Schema.is(ItemOrder);
const nothing = { selected: [], last: null };

export const ItemsList = Html.component({
  name: "ItemsList",
  props: Schema.Struct({ accountId: AccountId, route: PlayerRoute }),
  model: Schema.Struct({
    selected: Schema.Array(ItemId),
    last: Schema.NullOr(ItemId),
  }),
  message: Message,
  queries: {
    items: {
      query: ListItems,
      args: ({ props: { accountId } }) => ({ payload: { accountId } }),
    },
  },
}).make({
  init: () => nothing,
  onPropsChange: (props, previous) =>
    Equal.equals(props.route.search, previous.route.search)
      ? undefined
      : Message.ChangedList(),
  update: ($, message) => {
    const { items } = $.queries;
    const { route } = $.props;
    const ids = AsyncResult.isSuccess(items)
      ? shownItems(items.value, route.search).items.map(({ id }) => id)
      : [];
    switch (message._tag) {
      case "ChangedList":
      case "Deleted":
        return nothing;
      case "UpdatedFilter":
        return $.run(
          Router.patchSearch(AppRoute, route, {
            item: message.item === "" ? undefined : message.item,
            page: undefined,
          }).pipe(Command.asNoop),
        );
      case "PickedOrder":
        return $.run(
          Router.patchSearch(AppRoute, route, {
            sort: message.sort,
            page: undefined,
          }).pipe(Command.asNoop),
        );
      case "ToggledItem":
        return select(ids, $.model, message.id, message.withShift);
      case "ToggledAll":
        return selectAll(ids, $.model);
    }
  },
  view: (h, model) => {
    const { accountId, route } = h.props;
    const { params, search } = route;
    return Loaded(h, h.queries.items, (all, isLoading) => {
      const { items, total } = shownItems(all, search);
      const selected = shownOf(
        model.selected,
        items.map(({ id }) => id),
      );
      const quantity = Array.reduce(all, 0, (sum, one) => sum + one.quantity);
      return h.div
        .key("list")
        .class("flex flex-col gap-4")
        .children(
          h.div.class("flex flex-wrap items-center gap-2").children(
            SearchField(h, {
              label: "Find an item by name or ID",
              value: search.item ?? "",
              onUpdate: (item) => Message.UpdatedFilter({ item }),
            }),
            h.div.class("w-44").children(
              SelectField(h, {
                key: "sort",
                props: {
                  label: "Order",
                  isLabelHidden: true,
                  value: search.sort ?? "newest",
                  items: ORDERS,
                },
                onEmit: {
                  Picked: ({ value }) =>
                    Message.PickedOrder({
                      sort: isOrder(value) ? value : undefined,
                    }),
                },
              }),
            ),
            h.span
              .class("text-muted-foreground")
              .children(
                `${withCommas(all.length)} different items, ${withCommas(quantity)} in total`,
              ),
            h.div.class("-mr-4 ml-auto flex items-center gap-2").children(
              Array.isReadonlyArrayNonEmpty(selected) &&
                RemoveItemsButton(h, {
                  key: "delete",
                  props: { accountId, itemIds: selected },
                  onEmit: { Done: () => Message.Deleted() },
                }),
              all.length > 0 &&
                ClearItemsButton(h, {
                  key: "clear",
                  props: { accountId, count: all.length },
                  onEmit: { Done: () => Message.Deleted() },
                }),
            ),
          ),
          items.length === 0
            ? Nothing(
                h,
                all.length === 0 ? "No items" : "No item matches that",
              ).key("nothing")
            : ItemsTable(h, {
                accountId,
                items,
                selected,
                isLoading,
                onSelect: (id, withShift) =>
                  Message.ToggledItem({ id, withShift }),
                onSelectAll: () => Message.ToggledAll(),
              }).key("table"),
          Pages(h, {
            page: search.page ?? 1,
            perPage: ITEMS_PER_PAGE,
            total,
            hrefOf: (page) =>
              AppRoute.Player.href({ params, search: { ...search, page } }),
          }),
        );
    });
  },
});
