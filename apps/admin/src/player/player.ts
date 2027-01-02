import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GameIcon } from "@runeprofile/ui/game-icon";
import { withCommas } from "@runeprofile/ui/numbers";
import { accountTypeIcon } from "@runeprofile/ui/sprites";
import { TabLinks } from "@runeprofile/ui/tabs";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { AccountActions } from "../accounts/account-actions.ts";
import { Account } from "../accounts/account.ts";
import { BanOrDelete } from "../accounts/ban-or-delete.ts";
import { knownAs } from "../accounts/known-as.ts";
import { ActivitiesList } from "../activities/activities-list.ts";
import { ListActivities } from "../activities/queries.ts";
import { ListBans } from "../bans/queries.ts";
import { ListClanPages } from "../clan-pages/queries.ts";
import { CopyName } from "../components/copy-name.ts";
import { problemOf } from "../components/loaded.ts";
import { PlayerFace } from "../components/player-face.ts";
import { DiscrepancyDecision } from "../discrepancies/discrepancy-decision.ts";
import { keyOf } from "../discrepancies/handle-many.ts";
import { FindDiscrepancy } from "../discrepancies/queries.ts";
import { DuplicatesPanel } from "../duplicates/duplicates-panel.ts";
import { markDuplicates } from "../duplicates/mark-duplicates.ts";
import { ListPossibleDuplicates } from "../duplicates/queries.ts";
import { ItemsList } from "../items/items-list.ts";
import { NewestItems } from "../items/newest-items.ts";
import { ListItems } from "../items/queries.ts";
import { ModelOfPlayer } from "../models/model-of-player.ts";
import { NameDecision } from "../names/name-decision.ts";
import { AppRoute, PlayerRoute } from "../routes.ts";
import { isPageWaiting } from "../waiting/is-waiting.ts";
import { PlayerBan } from "./player-ban.ts";
import { PlayerClan } from "./player-clan.ts";
import { PlayerHistory } from "./player-history.ts";
import { PlayerLook } from "./player-look.ts";

const Message = UiSchema.TaggedEnum({
  Renamed: { username: Schema.String },
  HandledItems: { key: Schema.String },
});

const Events = UiSchema.TaggedEnum({
  Renamed: { username: Schema.String },
  HandledItems: { key: Schema.String },
});

const forAccount = ({
  props,
}: {
  readonly props: { readonly account: Account };
}) => ({ payload: { accountId: props.account.id } });

const NeedsAWord = <M>(h: Html.H<M>, texts: ReadonlyArray<string>) =>
  texts.map((text) =>
    h.p.key(text).class("text-danger").attr("role", "alert").children(text),
  );

/** Someone with a profile: who they are at the left, what they have next to it. */
export const Player = Html.component({
  name: "Player",
  props: Schema.Struct({
    account: Account,
    route: PlayerRoute,
    handledItems: Schema.Array(Schema.String),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  queries: {
    activities: {
      query: ListActivities,
      args: ({ props: { account } }) => ({
        payload: { accountId: account.id, page: 1, type: null },
      }),
    },
    items: { query: ListItems, args: forAccount },
    double: { query: ListPossibleDuplicates, args: forAccount },
    discrepancy: { query: FindDiscrepancy, args: forAccount },
    pages: { query: ListClanPages, args: () => ({}) },
    bans: {
      query: ListBans,
      args: ({ props }) => (props.account.bannedName === null ? undefined : {}),
    },
  },
}).make({
  init: () => null,
  update: {
    Renamed: ($, message) => $.emit(Events.Renamed(message)),
    HandledItems: ($, message) => $.emit(Events.HandledItems(message)),
  },
  view: (h) => {
    const { account, handledItems, route } = h.props;
    const { params, search } = route;
    const { accountType, clanName, clanTitle, id, username, wantedName } =
      account;
    const { activities, bans, discrepancy, double, items, pages } = h.queries;

    const isTheirs = (one: { readonly accountId: string }) =>
      one.accountId === id;
    const ban = AsyncResult.isSuccess(bans)
      ? bans.value.find(isTheirs)
      : undefined;
    const clanPages = AsyncResult.isSuccess(pages)
      ? pages.value.filter(
          (page) => page.clanName.toLowerCase() === clanName?.toLowerCase(),
        )
      : [];
    const extra = AsyncResult.isSuccess(double)
      ? markDuplicates(double.value).length
      : 0;
    const wrong =
      AsyncResult.isSuccess(discrepancy) &&
      discrepancy.value !== null &&
      !handledItems.includes(keyOf(discrepancy.value))
        ? discrepancy.value
        : null;
    const problems = [
      ["the ban", problemOf(bans)],
      ["the clan page", problemOf(pages)],
      ["wrong items", problemOf(discrepancy)],
      ["double activities", problemOf(double)],
    ].flatMap(([what, problem]) =>
      problem === null ? [] : [`Could not check ${what}. ${problem}`],
    );

    const tabs = [
      {
        tab: undefined,
        label: "Activities",
        count: AsyncResult.isSuccess(activities)
          ? withCommas(
              Array.reduce(
                activities.value.counts,
                0,
                (sum, { count }) => sum + count,
              ),
            )
          : undefined,
      },
      {
        tab: "items",
        label: "Items",
        count: AsyncResult.isSuccess(items)
          ? withCommas(items.value.length)
          : undefined,
        todo: wrong === null ? undefined : `${wrong.items.length} wrong`,
      },
      {
        tab: "double",
        label: "Double",
        todo: extra === 0 ? undefined : `${extra}`,
      },
      {
        tab: "clan",
        label: "Clan",
        todo: clanPages.some(isPageWaiting) ? "1" : undefined,
      },
      { tab: "model", label: "Model" },
    ] as const;

    return h.div
      .class(
        "grid grid-cols-1 lg:min-h-[calc(100dvh-3.25rem)] lg:grid-cols-[19.4rem_minmax(0,1fr)]",
      )
      .children(
        h.aside
          .class("flex flex-col gap-4 border-b p-6 lg:border-r lg:border-b-0")
          .attr("aria-label", "Who they are")
          .children(
            h.header.class("flex flex-col items-start gap-1").children(
              PlayerFace(h, account, "large"),
              h.div.class("mt-3 flex items-center gap-1").children(
                h.h1.class("flex items-center gap-2 text-heading").children(
                  GameIcon(h, {
                    src: accountTypeIcon(accountType.key),
                    alt: accountType.name,
                    size: 18,
                  }),
                  knownAs(account),
                ),
                CopyName(h, { key: id, player: account }),
              ),
              h.p
                .class("text-muted-foreground")
                .children(
                  clanName === null
                    ? "Not in a clan, synced "
                    : `${clanTitle ?? "Member"} of ${clanName}, synced `,
                  TimeAgo(h, account.updatedAt),
                ),
              account.isResyncQueued &&
                Tag(h, "Next sync is a full one", "warning").key("resync"),
              !account.isResyncQueued &&
                account.isLogQuiet &&
                Tag(h, "Next full log isn't posted", "warning").key("log"),
            ),
            account.bannedName !== null &&
              PlayerBan(h, { account, ban }).key("ban"),
            // The API refuses their syncs, and nobody finds their profile.
            account.bannedName === null &&
              AccountActions(h, {
                key: "actions",
                props: { account },
                onEmit: {
                  Renamed: ({ username }) => Message.Renamed({ username }),
                },
              }),
            PlayerHistory(h, account),
            PlayerLook(h, account),
            BanOrDelete(h, { key: "ban-or-delete", props: { account } }),
          ),
        h.div.class("flex min-w-0 flex-col gap-4 p-6").children(
          TabLinks(h, {
            label: "What they have",
            tabs: tabs.map(({ tab, ...rest }) => ({
              ...rest,
              href: AppRoute.Player.href({ params, search: { tab } }),
              isOpen: search.tab === tab,
            })),
          }),
          NeedsAWord(h, problems),
          wantedName !== null &&
            search.tab === undefined &&
            h.section
              .key("name")
              .class("flex flex-col gap-3 border-b pb-4")
              .children(
                h.h2.class("text-title").children(`Who is ${wantedName.name}?`),
                NameDecision(h, {
                  key: "name",
                  props: {
                    accountId: id,
                    username,
                    accountType,
                    updatedAt: account.updatedAt,
                    wantedName,
                  },
                  onEmit: { Given: (event) => Message.Renamed(event) },
                }),
              ),
          search.tab === undefined &&
            ActivitiesList(h, {
              key: "activities",
              props: { accountId: id, route },
            }),
          search.tab === undefined &&
            AsyncResult.isSuccess(items) &&
            items.value.length > 0 &&
            NewestItems(h, {
              items: items.value,
              href: AppRoute.Player.href({ params, search: { tab: "items" } }),
            }),
          search.tab === "items" &&
            wrong !== null &&
            h.section
              .key("wrong")
              .class("flex flex-col gap-3 border-b pb-4")
              .children(
                h.h2
                  .class("text-title")
                  .children("Not the same as in the game"),
                DiscrepancyDecision(h, {
                  key: wrong.detectedAt,
                  props: { accountId: id },
                  onEmit: {
                    Handled: ({ key }) => Message.HandledItems({ key }),
                  },
                }),
              ),
          search.tab === "items" &&
            ItemsList(h, { key: "items", props: { accountId: id, route } }),
          search.tab === "double" &&
            DuplicatesPanel(h, { key: "double", props: { accountId: id } }),
          search.tab === "clan" &&
            PlayerClan(h, { account, pages: clanPages }).key("clan"),
          search.tab === "model" && ModelOfPlayer(h, username),
        ),
      );
  },
});
