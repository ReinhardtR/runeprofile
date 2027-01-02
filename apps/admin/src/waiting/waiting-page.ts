import { DateTime, Effect, Predicate, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";
import { CheckIcon, SearchIcon } from "@runeprofile/ui/icons";
import { Loading, Nothing } from "@runeprofile/ui/nothing";
import { plural } from "@runeprofile/ui/numbers";
import { TabLinks } from "@runeprofile/ui/tabs";

import type { Failure } from "../api/api-error.ts";
import type { Ban } from "../bans/bans-api.ts";
import { ListBans } from "../bans/queries.ts";
import { DECISIONS } from "../components/decisions.ts";
import { problemOf } from "../components/loaded.ts";
import { TryAgain } from "../components/try-again.ts";
import {
  DoubleSearch,
  type DoubleSearchState,
} from "../duplicates/double-search.ts";
import { AppRoute, Queue } from "../routes.ts";
import { BulkActions } from "./bulk-actions.ts";
import {
  type Entry,
  type Found,
  doubleEntriesOf,
  entriesOf,
  waitingQueries,
} from "./entries.ts";
import { EntryList } from "./entry-list.ts";
import { EntryView } from "./entry-view.ts";
import { GoOnInList, OPEN_ROW } from "./go-on-in-list.ts";
import { QUEUES } from "./queues.ts";

const Message = UiSchema.TaggedEnum({
  ChangedList: {},
  ChangedEntries: {},
  Opened: { id: Schema.String, place: Schema.Int, isClick: Schema.Boolean },
  EnteredOpen: {},
  LeftOpen: {},
  HandledItems: { key: Schema.String },
});

const Events = UiSchema.TaggedEnum({ HandledItems: { key: Schema.String } });

const OPEN = "open-entry";
const OpenEntry = Html.ref("OpenEntry", "section");

/** On a narrow screen it is below the whole list. On others it never moves. */
const showOpen = HtmlCommand.ScrollIntoView.make({ ref: OpenEntry }).pipe(
  Command.asNoop,
);

/** Between the list and what can be done, without the mouse. */
const FocusOn = Command.make(
  "FocusOn",
  {
    args: {
      /** The first one that is there. */
      selectors: Schema.Array(Schema.String),
    },
  },
  ({ selectors }) =>
    Effect.sync(() => {
      selectors
        .map((selector) => document.querySelector<HTMLElement>(selector))
        .find(Predicate.isNotNull)
        ?.focus();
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

interface Lists {
  readonly props: typeof Props.Type;
  readonly queries: Found;
  readonly reads: { readonly search: DoubleSearchState };
}

const listOf = ({ props, queries, reads: { search } }: Lists) => {
  const { show } = props.route.search;
  const { claims, items, names, pages, refused } = queries;
  const results: ReadonlyArray<{
    readonly queue: Queue;
    readonly result: AsyncResult.AsyncResult<unknown, Failure>;
  }> = [
    { queue: "names", result: names },
    { queue: "clan-claims", result: claims },
    { queue: "clan-pages", result: pages },
    { queue: "refused", result: refused },
    { queue: "items", result: items },
  ];
  const all = entriesOf(queries, props.handledItems);
  const double = doubleEntriesOf(search.found);
  const isOf = ({ queue }: { readonly queue: Queue }) =>
    show === undefined || queue === show;
  const shown = results.filter(isOf);
  const countOf = (queue: Queue) => {
    if (queue === "activities") {
      return search.looked === 0 ? undefined : `${double.length}`;
    }
    const isLoaded = results.some(
      (one) => one.queue === queue && AsyncResult.isSuccess(one.result),
    );
    return isLoaded
      ? `${all.filter((entry) => entry.queue === queue).length}`
      : undefined;
  };
  return {
    shown,
    countOf,
    countOfAll: results.every(({ result }) => AsyncResult.isSuccess(result))
      ? `${all.length}`
      : undefined,
    entries: show === "activities" ? double : all.filter(isOf),
    isLoading: shown.some(({ result }) => AsyncResult.isInitial(result)),
  };
};

const NothingWaits = <M>(
  h: Html.H<M>,
  show: Queue | undefined,
  search: DoubleSearchState,
) => {
  if (show === undefined) {
    return Nothing(h, "Nothing waits for you", { icon: CheckIcon });
  }
  if (show !== "activities") {
    return Nothing(h, "Nothing of this kind waits for you", {
      icon: CheckIcon,
    });
  }
  if (search.status !== "idle") return Loading(h, "Searching…");
  if (search.after !== null) return Nothing(h, "Nothing double so far");
  return search.looked === 0
    ? Nothing(h, "Press Search to look for what is double", {
        icon: SearchIcon,
      })
    : Nothing(h, "Nothing is double", { icon: CheckIcon });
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
const keepOpen = ($: Lists, model: typeof Model.Type): typeof Model.Type => {
  const list = listOf($);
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
    claims: { ...waitingQueries.claims, onChange },
    pages: { ...waitingQueries.pages, onChange },
    refused: { ...waitingQueries.refused, onChange },
    items: { ...waitingQueries.items, onChange },
    bans: { query: ListBans, args: () => ({}) },
  },
  reads: { search: DoubleSearch },
}).make({
  init: () => ({ openId: null, place: 0 }),
  onPropsChange: (props, previous) =>
    props.route.search.show === previous.route.search.show
      ? Message.ChangedEntries()
      : Message.ChangedList(),
  update: {
    ChangedList: ($) => $.set(keepOpen($, { ...$.model, place: 0 })),
    ChangedEntries: ($) => $.set(keepOpen($, $.model)),
    Opened: ($, { id, isClick, place }) => {
      const { route } = $.props;
      const set = $.set({ openId: id, place });
      const opened = isClick ? set.run(showOpen) : set;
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
          selectors: [`[${DECISIONS}] button`, ":is(button, input)"].map(
            (control) => `#${OPEN} ${control}:not(:disabled)`,
          ),
        }),
      ),
    LeftOpen: ($) => $.run(FocusOn.make({ selectors: [OPEN_ROW] })),
    HandledItems: ($, message) => $.emit(Events.HandledItems(message)),
  },
  head: () => [Head.title("Waiting")],
  view: (h, model) => {
    const { show } = h.props.route.search;
    const { bans } = h.queries;
    const { search } = h.reads;
    const list = listOf(h);
    const { countOf, countOfAll, entries, isLoading, shown } = list;
    const open = openOf(list, h.props, model);
    const problems = shown.flatMap(({ queue, result }) => {
      const problem = problemOf(result);
      return problem === null
        ? []
        : [{ queue, problem, isAsking: result.waiting }];
    });
    const banned = AsyncResult.isSuccess(bans)
      ? bans.value.filter(isNewAndAutomatic).length
      : 0;
    const onHandledItems = ({ key }: { readonly key: string }) =>
      Message.HandledItems({ key });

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
                  count: countOfAll,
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
                    isAsking: problems.some(({ isAsking }) => isAsking),
                  },
                }),
              ),
          EntryList(h, {
            entries,
            open,
            onOpen: (id, place, isClick) =>
              Message.Opened({ id, place, isClick }),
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
          .ref(OpenEntry)
          .onMount(GoOnInList())
          .attrs({ id: OPEN, "aria-label": "What is open" })
          .class(
            "min-w-0 scroll-mt-13 p-6 max-lg:min-h-[calc(100dvh-3.25rem)] lg:sticky lg:top-13 lg:max-h-[calc(100dvh-3.25rem)] lg:self-start lg:overflow-y-auto",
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
                  NothingWaits(h, show, search).key("nothing"),
          ),
      );
  },
});
