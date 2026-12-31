import { Schema } from "effect";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ActivitiesList } from "../activities/activities-list.ts";
import { CopyButton } from "../components/copy-button.ts";
import { Loaded } from "../components/loaded.ts";
import { ItemsList } from "../items/items-list.ts";
import { AppRoute } from "../routes.ts";
import { AccountActions } from "./account-actions.ts";
import { PlayerName } from "./player-name.ts";
import { FindAccount } from "./queries.ts";
import { WantedNameCell } from "./wanted-name-cell.ts";

const TABS = ["Activities", "Items"] as const;

const Message = UiSchema.TaggedEnum({ Renamed: { username: Schema.String } });

/** The activities or the items of someone. */
export const AccountPage = Html.component({
  name: "AccountPage",
  props: Schema.Struct({ route: AppRoute.subset(["Activities", "Items"]) }),
  model: Schema.Null,
  message: Message,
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
          AppRoute[$.props.route._tag]({ params: { username } }),
        ).pipe(Command.asNoop),
      ),
  },
  head: ({ props }) => [
    Head.title(`${props.route._tag} of ${props.route.params.username}`),
  ],
  view: (h) => {
    const { route } = h.props;
    const { params } = route;
    return h.section.class("stack").children(
      Loaded(h, h.queries.account, (account) =>
        h.div.class("stack").children(
          h.header.class("row items-start justify-between").children(
            h.div(
              h.h1.class("title").children(PlayerName(h, { account })),
              h.div.class("mono").children(
                `${account.id} `,
                CopyButton(h, {
                  props: { label: "Copy the ID", value: account.id },
                }),
              ),
            ),
            account.wantedName !== null &&
              WantedNameCell(h, {
                account,
                wantedName: account.wantedName,
                onGiven: (username) => Message.Renamed({ username }),
              }),
            AccountActions(h, {
              key: "actions",
              props: { account },
              onEmit: {
                Renamed: ({ username }) => Message.Renamed({ username }),
              },
            }),
          ),
          h.nav.class("tabs").children(
            TABS.map((tab) =>
              h.a
                .key(tab)
                .class("tab")
                .attrs({
                  href: AppRoute[tab].href({ params }),
                  "aria-current": tab === route._tag ? "page" : undefined,
                })
                .children(tab),
            ),
          ),
          route._tag === "Activities"
            ? ActivitiesList(h, {
                key: `activities-${account.id}`,
                props: { accountId: account.id, route },
              })
            : ItemsList(h, {
                key: `items-${account.id}`,
                props: { accountId: account.id, route },
              }),
        ),
      ),
      h.a
        .class("link")
        .attr(
          "href",
          AppRoute.Accounts.href({ search: { q: params.username } }),
        )
        .children(`Search for ${params.username}`),
    );
  },
});
