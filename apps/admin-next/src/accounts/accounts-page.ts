import { Schema } from "effect";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "../components/loaded.ts";
import { AppRoute } from "../routes.ts";
import { isPartOfId } from "./account.ts";
import { AccountsTable } from "./accounts-table.ts";
import { SearchAccounts } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  UpdatedSearch: { typed: Schema.String },
  ChangedAddress: { q: Schema.String },
});

/** An id stays out of the address. */
const inAddress = (typed: string) => (isPartOfId(typed.trim()) ? "" : typed);

export const AccountsPage = Html.component({
  name: "AccountsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Accounts"]) }),
  model: Schema.Struct({ typed: Schema.String }),
  message: Message,
  queries: {
    accounts: {
      query: SearchAccounts,
      debounce: "300 millis",
      args: ({ model }) => {
        const term = model.typed.trim();
        return term === "" ? undefined : { payload: { term } };
      },
    },
  },
}).make({
  init: ($) => ({ typed: $.props.route.search.q }),
  onPropsChange: ({ route }) => Message.ChangedAddress({ q: route.search.q }),
  update: {
    UpdatedSearch: ($, { typed }) =>
      $.set({ typed }).run(
        Router.patchSearch(AppRoute, $.props.route, {
          q: inAddress(typed),
        }).pipe(Command.asNoop),
      ),
    ChangedAddress: ($, { q }) =>
      q === inAddress($.model.typed) ? $.model : { typed: q },
  },
  head: () => [Head.title("Accounts")],
  view: (h, { typed }) =>
    h.section.class("stack").children(
      h.h1.class("title").children("Accounts"),
      h.input
        .class("input max-w-md")
        .attrs({
          type: "search",
          "aria-label": "Search accounts",
          placeholder: "Name or account ID",
        })
        .value(typed)
        .on("input", ({ value }) => Message.UpdatedSearch({ typed: value })),
      typed.trim() === ""
        ? h.p.class("hint").children("Type to search accounts.")
        : Loaded(h, h.queries.accounts, (accounts, isLoading) =>
            accounts.length === 0
              ? h.p.class("hint").children("No results.")
              : AccountsTable(h, { accounts, isLoading }),
          ),
    ),
});
