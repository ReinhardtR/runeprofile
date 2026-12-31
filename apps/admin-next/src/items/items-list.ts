import { Array, Equal, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";

import { Loaded } from "../components/loaded.ts";
import { Pages } from "../components/pages.ts";
import { select, selectAll } from "../components/selection.ts";
import { DiscrepancyNote } from "../discrepancies/discrepancy-note.ts";
import { AppRoute } from "../routes.ts";
import { ITEMS_PER_PAGE, ItemId } from "./items-api.ts";
import { ItemsTable } from "./items-table.ts";
import { ListItems } from "./queries.ts";
import { ClearItemsButton, RemoveItemsButton } from "./remove-buttons.ts";

const Message = UiSchema.TaggedEnum({
  ChangedList: {},
  UpdatedFilter: { item: Schema.String },
  ToggledItem: { id: ItemId, withShift: Schema.Boolean },
  ToggledAll: {},
  Deleted: {},
});

const readItemId = (typed: string) =>
  typed.trim() === ""
    ? null
    : Option.getOrNull(Schema.decodeOption(ItemId)(Number(typed)));

const nothing = { selected: [], last: null };

export const ItemsList = Html.component({
  name: "ItemsList",
  props: Schema.Struct({
    accountId: AccountId,
    route: AppRoute.subset(["Items"]),
  }),
  model: Schema.Struct({
    selected: Schema.Array(ItemId),
    last: Schema.NullOr(ItemId),
  }),
  message: Message,
  queries: {
    page: {
      query: ListItems,
      debounce: "300 millis",
      args: ({ props: { accountId, route } }) => {
        const { item, page, sort } = route.search;
        return {
          payload: { accountId, page, sort, itemId: readItemId(item) },
        };
      },
    },
  },
}).make({
  init: () => nothing,
  onPropsChange: (props, previous) =>
    Equal.equals(props.route.search, previous.route.search)
      ? undefined
      : Message.ChangedList(),
  update: ($, message) => {
    const { page } = $.queries;
    const ids = AsyncResult.isSuccess(page)
      ? page.value.items.map(({ id }) => id)
      : [];
    switch (message._tag) {
      case "ChangedList":
      case "Deleted":
        return nothing;
      case "UpdatedFilter":
        return $.run(
          Router.patchSearch(AppRoute, $.props.route, {
            item: message.item,
            page: 1,
          }).pipe(Command.asNoop),
        );
      case "ToggledItem":
        return select(ids, $.model, message.id, message.withShift);
      case "ToggledAll":
        return selectAll(ids, $.model);
    }
  },
  view: (h, { selected }) => {
    const { accountId, route } = h.props;
    const { params, search } = route;
    const hrefOf = (changes: Partial<typeof search>) =>
      AppRoute.Items.href({ params, search: { ...search, ...changes } });
    return h.div.class("stack").children(
      DiscrepancyNote(h, { props: { accountId } }),
      Loaded(h, h.queries.page, (list, isLoading) =>
        h.div.class("stack").children(
          h.div
            .class("row")
            .children(
              h.strong(`${list.unique} different items`),
              h.span.class("hint").children(`${list.quantity} in total`),
            ),
          h.div.class("row").children(
            h.input
              .class("input max-w-40")
              .attrs({
                type: "search",
                "aria-label": "Only this item ID",
                placeholder: "Item ID",
              })
              .value(search.item)
              .on("input", ({ value }) =>
                Message.UpdatedFilter({ item: value }),
              ),
            h.a
              .class("link")
              .attr(
                "href",
                hrefOf({
                  page: 1,
                  sort: search.sort === "id" ? "loggedAt" : "id",
                }),
              )
              .children(
                search.sort === "id" ? "Show newest first" : "Order by item ID",
              ),
            ClearItemsButton(h, {
              key: "clear",
              props: { accountId, count: list.unique },
              onEmit: { Done: () => Message.Deleted() },
            }),
            Array.isReadonlyArrayNonEmpty(selected) &&
              RemoveItemsButton(h, {
                key: "delete",
                props: { accountId, itemIds: selected },
                onEmit: { Done: () => Message.Deleted() },
              }),
          ),
          list.items.length === 0
            ? h.p.class("hint").children("No items here.")
            : ItemsTable(h, {
                accountId,
                items: list.items,
                selected,
                isLoading,
                onSelect: (id, withShift) =>
                  Message.ToggledItem({ id, withShift }),
                onSelectAll: () => Message.ToggledAll(),
              }),
          Pages(h, {
            page: search.page,
            perPage: ITEMS_PER_PAGE,
            total: list.matching,
            hrefOf: (page) => hrefOf({ page }),
          }),
        ),
      ),
    );
  },
});
