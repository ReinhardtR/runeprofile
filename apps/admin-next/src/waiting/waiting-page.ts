import { DateTime, Effect, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";
import { CheckIcon } from "@runeprofile/ui/icons";
import { Loading, Nothing } from "@runeprofile/ui/nothing";
import { plural } from "@runeprofile/ui/numbers";
import { TabLinks } from "@runeprofile/ui/tabs";

import type { Failure } from "../api/api-error.ts";
import type { Ban } from "../bans/bans-api.ts";
import { ListBans } from "../bans/queries.ts";
import { problemOf } from "../components/loaded.ts";
import { TryAgain } from "../components/try-again.ts";
import { AppRoute, Queue } from "../routes.ts";
import { BulkActions } from "./bulk-actions.ts";
import {
  DoubleQuery,
  type Entry,
  type Found,
  doubleSince,
  entriesOf,
  waitingQueries,
} from "./entries.ts";
import { EntryList } from "./entry-list.ts";
import { EntryView } from "./entry-view.ts";
import { QUEUES } from "./queues.ts";

const Message = UiSchema.TaggedEnum({
  ChangedList: {},
  ChangedEntries: {},
  Opened: { id: Schema.String, place: Schema.Int },
  EnteredOpen: {},
  LeftOpen: {},
  HandledItems: { key: Schema.String },
});

const Events = UiSchema.TaggedEnum({ HandledItems: { key: Schema.String } });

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
  `${plural(count, "player was", "players were")} banned automatically in the last 7 days.`;

const Props = Schema.Struct({
  route: AppRoute.subset(["Waiting"]),
  handledItems: Schema.Array(Schema.String),
});

const Model = Schema.Struct({
  /** What is open, also when the address doesn't say so. */
  openId: Schema.NullOr(Schema.String),
  /** Where in the list that is. */
  place: Schema.Int,
});

const listOf = (
  { handledItems, route }: typeof Props.Type,
  { activities, items, names, pages, refused }: Found,
) => {
  const { show } = route.search;
  const results: Record<Queue, AsyncResult.AsyncResult<unknown, Failure>> = {
    names,
    "clan-pages": pages,
    refused,
    items,
    activities,
  };
  const all = entriesOf(
    { activities, items, names, pages, refused },
    handledItems,
  );
  const queues = show === undefined ? Queue.literals : [show];
  return {
    all,
    results,
    queues,
    entries:
      show === undefined ? all : all.filter(({ queue }) => queue === show),
    isLoading: queues.some((queue) => AsyncResult.isInitial(results[queue])),
  };
};

/**
 * The one in the address, the last one that was open, or what took its place.
 * Only when every list is there, or a later one would put another player
 * under the mouse.
 */
const openOf = (
  { entries, isLoading }: ReturnType<typeof listOf>,
  { route }: typeof Props.Type,
  { openId, place }: typeof Model.Type,
): Entry | undefined => {
  const find = (id: string | null | undefined) =>
    entries.find((entry) => entry.id === id);
  return (
    find(route.search.open) ??
    find(openId) ??
    (isLoading ? undefined : entries[Math.min(place, entries.length - 1)])
  );
};

/** So that it stays open when something newer comes in. */
const keepOpen = (
  $: { readonly props: typeof Props.Type; readonly queries: Found },
  model: typeof Model.Type,
): typeof Model.Type => {
  const list = listOf($.props, $.queries);
  const open = openOf(list, $.props, model);
  return open === undefined
    ? model
    : { openId: open.id, place: list.entries.indexOf(open) };
};

const onChange = () => Message.ChangedEntries();

/** The front page: what waits for you, and all you need to decide it. */
export const WaitingPage = Html.component({
  name: "WaitingPage",
  props: Props,
  model: Model,
  message: Message,
  events: Events,
  queries: {
    names: { ...waitingQueries.names, onChange },
    pages: { ...waitingQueries.pages, onChange },
    refused: { ...waitingQueries.refused, onChange },
    items: { ...waitingQueries.items, onChange },
    activities: {
      query: DoubleQuery,
      args: ({ props }) => doubleSince(props.route.search.since),
      onChange,
    },
    bans: { query: ListBans, args: () => ({}) },
  },
}).make({
  init: () => ({ openId: null, place: 0 }),
  onPropsChange: (props, previous) =>
    props.route.search.show === previous.route.search.show
      ? Message.ChangedEntries()
      : Message.ChangedList(),
  update: {
    ChangedList: ($) => $.set(keepOpen($, { ...$.model, place: 0 })),
    ChangedEntries: ($) => $.set(keepOpen($, $.model)),
    Opened: ($, { id, place }) => {
      const { route } = $.props;
      const opened = $.set({ openId: id, place });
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
  view: (h, model) => {
    const { show, since } = h.props.route.search;
    const { bans } = h.queries;
    const list = listOf(h.props, h.queries);
    const { all, entries, isLoading, queues, results } = list;
    const open = openOf(list, h.props, model);
    const problems = queues.flatMap((queue) => {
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
        "grid grid-cols-1 lg:min-h-[calc(100dvh-3.25rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]",
      )
      .children(
        h.section.class("min-w-0 border-b lg:border-r lg:border-b-0").children(
          h.h1.class("sr-only").children("What waits for you"),
          h.div.class("px-6 pt-6").children(
            TabLinks(h, {
              label: "What waits",
              tabs: [
                {
                  label: "All",
                  count: Object.values(results).every(AsyncResult.isSuccess)
                    ? `${all.length}`
                    : undefined,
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
              .class("flex flex-col gap-3 border-b border-line px-6 py-3")
              .children(
                h.p.class("text-muted-foreground").children(QUEUES[show].hint),
                BulkActions(h, {
                  show,
                  since,
                  entries,
                  onHandledItems,
                }),
              ),
          problems.length > 0 &&
            h.div
              .key("failed")
              .class(
                "flex items-center justify-between gap-3 border-b border-line px-6 py-3",
              )
              .children(
                h.div
                  .class("text-danger")
                  .attr("role", "alert")
                  .children(
                    problems.map(({ problem, queue }) =>
                      h.p
                        .key(queue)
                        .children(
                          `${QUEUES[queue].title} didn't load. ${problem}`,
                        ),
                    ),
                  ),
                TryAgain(h, {
                  key: "again",
                  props: {
                    isAsking: problems.some(
                      ({ queue }) => results[queue].waiting,
                    ),
                  },
                }),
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
              .class("px-6 py-3 text-muted-foreground")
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
            "min-w-0 p-6 lg:sticky lg:top-13 lg:max-h-[calc(100dvh-3.25rem)] lg:self-start lg:overflow-y-auto",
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
