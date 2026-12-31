import { DateTime, Effect, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";
import { CheckIcon } from "@runeprofile/ui/icons";
import { Loading, Nothing } from "@runeprofile/ui/nothing";
import { TabLinks } from "@runeprofile/ui/tabs";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import type { Failure } from "../api/api-error.ts";
import type { Ban } from "../bans/bans-api.ts";
import { ListBans, ListRefusedProfiles } from "../bans/queries.ts";
import { ListClanPages } from "../clan-pages/queries.ts";
import { problemOf } from "../components/loaded.ts";
import { ListDiscrepancies } from "../discrepancies/queries.ts";
import { FindDuplicateAccounts } from "../duplicates/queries.ts";
import { ListNameClaims } from "../names/queries.ts";
import { AppRoute, Queue } from "../routes.ts";
import { BulkActions } from "./bulk-actions.ts";
import {
  DoubleQuery,
  type Entry,
  doubleSince,
  entriesOf,
  waitingQueries,
} from "./entries.ts";
import { EntryList } from "./entry-list.ts";
import { EntryView } from "./entry-view.ts";
import { QUEUES } from "./queues.ts";

const Message = UiSchema.TaggedEnum({
  Opened: { id: Schema.String, place: Schema.Int },
  EnteredOpen: {},
  LeftOpen: {},
  HandledItems: { key: Schema.String },
});

const Events = UiSchema.TaggedEnum({ HandledItems: { key: Schema.String } });

const TRY_AGAIN = {
  names: tryAgainFor(ListNameClaims),
  "clan-pages": tryAgainFor(ListClanPages),
  refused: tryAgainFor(ListRefusedProfiles),
  items: tryAgainFor(ListDiscrepancies),
  activities: tryAgainFor(FindDuplicateAccounts),
};

const OPEN = "open-entry";

/** Between the list and what can be done, without the mouse. */
const FocusOn = Command.make(
  "FocusOn",
  { args: { selector: Schema.String } },
  ({ selector }) =>
    Effect.sync(() => {
      document.querySelector<HTMLElement>(selector)?.focus();
      return Component.noop;
    }),
);

const isNewAndAutomatic = (ban: Ban) =>
  ban.isAutomatic &&
  ban.createdAt.slice(0, 10) >=
    DateTime.formatIsoDate(
      DateTime.subtract(DateTime.nowUnsafe(), { days: 7 }),
    );

const bannedText = (count: number) =>
  `${count} ${count === 1 ? "player was" : "players were"} banned automatically in the last 7 days.`;

/** The one in the address, or what took the place of the last one. */
const openOf = (
  entries: ReadonlyArray<Entry>,
  id: string | undefined,
  place: number,
): Entry | undefined =>
  entries.find((entry) => entry.id === id) ??
  entries[Math.min(place, entries.length - 1)];

/** The front page: what waits for you, and all you need to decide it. */
export const WaitingPage = Html.component({
  name: "WaitingPage",
  props: Schema.Struct({
    route: AppRoute.subset(["Waiting"]),
    handledItems: Schema.Array(Schema.String),
  }),
  model: Schema.Struct({
    /** Where in the list the last one was that you opened. */
    place: Schema.Int,
  }),
  message: Message,
  events: Events,
  queries: {
    ...waitingQueries,
    activities: {
      query: DoubleQuery,
      args: ({ props }) => doubleSince(props.route.search.since),
    },
    bans: { query: ListBans, args: () => ({}) },
  },
}).make({
  init: () => ({ place: 0 }),
  update: {
    Opened: ($, { id, place }) => {
      const { route } = $.props;
      const opened = $.evolve({ place });
      return route.search.open === id
        ? opened
        : opened.run(
            Router.patchSearch(AppRoute, route, { open: id }).pipe(
              Command.asNoop,
            ),
          );
    },
    EnteredOpen: ($) =>
      $.run(
        FocusOn.make({
          selector: `#${OPEN} :is(button, input):not(:disabled)`,
        }),
      ),
    LeftOpen: ($) =>
      $.run(FocusOn.make({ selector: "[data-row] [aria-current=true]" })),
    HandledItems: ($, message) => $.emit(Events.HandledItems(message)),
  },
  head: () => [Head.title("Waiting")],
  view: (h, { place }) => {
    const { handledItems, route } = h.props;
    const { open: openId, show, since } = route.search;
    const { activities, bans, items, names, pages, refused } = h.queries;
    const all = entriesOf(h.queries, handledItems);
    const entries =
      show === undefined ? all : all.filter(({ queue }) => queue === show);
    const open = openOf(entries, openId, place);
    const results: Record<Queue, AsyncResult.AsyncResult<unknown, Failure>> = {
      names,
      "clan-pages": pages,
      refused,
      items,
      activities,
    };
    const shown = show === undefined ? Queue.literals : [show];
    const isLoading = shown.some((queue) =>
      AsyncResult.isInitial(results[queue]),
    );
    const problems = shown.flatMap((queue) => {
      const problem = problemOf(results[queue]);
      return problem === null ? [] : [{ queue, problem }];
    });
    const banned = AsyncResult.isSuccess(bans)
      ? bans.value.filter(isNewAndAutomatic).length
      : 0;
    const onHandledItems = ({ key }: { readonly key: string }) =>
      Message.HandledItems({ key });
    const countOf = (queue: Queue) =>
      AsyncResult.isSuccess(results[queue])
        ? `${all.filter((entry) => entry.queue === queue).length}`
        : undefined;

    return h.div
      .class(
        "grid min-h-[calc(100dvh-3.25rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]",
      )
      .children(
        h.section.class("min-w-0 border-r").children(
          h.h1.class("sr-only").children("What waits for you"),
          h.div.class("px-5 pt-2").children(
            TabLinks(h, {
              label: "What waits",
              tabs: [
                {
                  label: "All",
                  count: isLoading ? undefined : `${all.length}`,
                  href: AppRoute.Waiting.href(),
                  isOpen: show === undefined,
                },
                ...Struct.keys(QUEUES).map((queue) => ({
                  label: QUEUES[queue].title,
                  count: countOf(queue),
                  href: AppRoute.Waiting.href({ search: { show: queue } }),
                  isOpen: show === queue,
                })),
              ],
            }),
          ),
          show !== undefined &&
            h.div
              .key(show)
              .class("flex flex-col gap-3 border-b border-line px-5 py-3.5")
              .children(
                h.p.class("text-muted-foreground").children(QUEUES[show].hint),
                BulkActions(h, {
                  show,
                  since,
                  entries,
                  onHandledItems,
                }),
              ),
          problems.map(({ problem, queue }) =>
            h.div
              .key(`failed ${queue}`)
              .class(
                "flex items-center justify-between gap-3 border-b border-line px-5 py-2.5",
              )
              .children(
                h.p
                  .class("text-danger")
                  .attr("role", "alert")
                  .children(`${QUEUES[queue].title} didn't load. ${problem}`),
                TRY_AGAIN[queue](h, {
                  props: { isAsking: results[queue].waiting },
                }),
              ),
          ),
          EntryList(h, {
            entries,
            open,
            onOpen: (id, place) => Message.Opened({ id, place }),
            onEnter: () => Message.EnteredOpen(),
          }),
          banned > 0 &&
            h.p
              .key("banned")
              .class("px-5 py-3.5 text-muted-foreground")
              .children(
                `${bannedText(banned)} `,
                h.a
                  .class(linkClass)
                  .attr("href", AppRoute.Players.href())
                  .children("See the bans"),
              ),
        ),
        h.section
          .attrs({ id: OPEN, "aria-label": "What is open" })
          .class(
            "min-w-0 px-6 py-5.5 lg:sticky lg:top-13 lg:max-h-[calc(100dvh-3.25rem)] lg:self-start lg:overflow-y-auto",
          )
          .on("keydown", ({ key }) =>
            key === "Escape" ? Message.LeftOpen() : undefined,
          )
          .children(
            open !== undefined
              ? EntryView(h, { entry: open, onHandledItems })
              : isLoading
                ? Loading(h).key("loading")
                : problems.length === 0 &&
                  Nothing(
                    h,
                    show === undefined
                      ? "Nothing waits for you"
                      : "Nothing of this kind waits for you",
                    { icon: CheckIcon },
                  ).key("nothing"),
          ),
      );
  },
});
