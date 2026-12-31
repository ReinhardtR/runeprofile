import { Array, Effect, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, Query, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";

import { Loaded } from "../components/loaded.ts";
import { Modal } from "../components/modal.ts";
import { ToggleField } from "../components/toggle-field.ts";
import { HandleNext, Handling, Outcome } from "./auto-reconcile.ts";
import { DiscrepanciesTag } from "./discrepancies-api.ts";
import { DiscrepanciesTable, type Listed } from "./discrepancies-table.ts";
import { DiscrepancyPanel } from "./discrepancy-panel.ts";
import { FindDiscrepancy, ListDiscrepancies } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  ClickedAuto: {},
  ToggledDismissing: { dismissesOthers: Schema.Boolean },
  Waited: {},
  Answered: { key: Schema.String, accountId: AccountId, outcome: Outcome },
  AskedForMore: {},
  Opened: { accountId: AccountId },
  Closed: {},
  /** By whoever looks at the one that is open. */
  Decided: { handling: Handling },
});

const Model = Schema.Struct({
  /** Interrupted by one that needs a look, and on again once that is handled. */
  auto: Schema.Literals(["off", "on", "interrupted"]),
  dismissesOthers: Schema.Boolean,
  isBusy: Schema.Boolean,
  hasAskedForMore: Schema.Boolean,
  status: Schema.String,
  /** The list can still have them for a minute. */
  handled: Schema.Array(Schema.String),
  counts: Schema.Record(Handling, Schema.Finite),
  opened: Schema.NullOr(AccountId),
});

const keyOf = ({ accountId, detectedAt }: Listed) =>
  `${accountId} ${detectedAt}`;

const notHandled = (
  listed: ReadonlyArray<Listed>,
  { handled }: typeof Model.Type,
) => listed.filter((one) => !handled.includes(keyOf(one)));

const AskForMore = Command.make("AskForMore", {}, () =>
  Effect.as(Query.invalidate(DiscrepanciesTag), Message.AskedForMore()),
);

const add = (counts: typeof Model.Type.counts, handling: Handling) => ({
  ...counts,
  [handling]: counts[handling] + 1,
});

/** Between two of them, so there is time to stop. */
const wait = Stream.fromEffect(
  Effect.as(Effect.sleep("1500 millis"), Message.Waited()),
);

export const DiscrepanciesPage = Html.component({
  name: "DiscrepanciesPage",
  model: Model,
  message: Message,
  queries: {
    list: { query: ListDiscrepancies, args: () => ({}) },
    opened: {
      query: FindDiscrepancy,
      dropPrevious: true,
      args: ({ model }) =>
        model.opened === null
          ? undefined
          : { payload: { accountId: model.opened } },
    },
  },
}).make({
  init: () => ({
    auto: "off",
    dismissesOthers: false,
    isBusy: false,
    hasAskedForMore: false,
    status: "",
    handled: [],
    counts: { reconciled: 0, dismissed: 0, gone: 0 },
    opened: null,
  }),
  subscriptions: ({ model }) => [
    model.auto === "on" &&
      !model.isBusy &&
      Subscription.make(`wait-${model.handled.length}`, wait),
  ],
  update: {
    ClickedAuto: ($) =>
      $.model.auto === "on"
        ? $.evolve({ auto: "off", status: "Stopped" })
        : $.evolve({ auto: "on", status: "Starting…", opened: null }),
    ToggledDismissing: ($, { dismissesOthers }) =>
      $.evolve({ dismissesOthers }),
    Waited: ($) => {
      const { list } = $.queries;
      if (!AsyncResult.isSuccess(list)) {
        return $.evolve({ auto: "off", status: "There is no list to work on" });
      }
      const next = notHandled(list.value, $.model)[0];
      if (next !== undefined) {
        const { accountId, username } = next;
        const { dismissesOthers } = $.model;
        return $.evolve({
          isBusy: true,
          hasAskedForMore: false,
          status: `Looking at ${username}…`,
        }).run(
          HandleNext.make({ accountId, username, dismissesOthers }).pipe(
            Command.map((outcome) =>
              Message.Answered({ key: keyOf(next), accountId, outcome }),
            ),
          ),
        );
      }
      return $.model.hasAskedForMore
        ? $.evolve({ auto: "off", status: "All of them are handled" })
        : $.evolve({
            isBusy: true,
            hasAskedForMore: true,
            status: "Asking for more…",
          }).run(AskForMore.make({}));
    },
    AskedForMore: ($) => $.evolve({ isBusy: false }),
    Answered: ($, { accountId, key, outcome }) => {
      const { text } = outcome;
      switch (outcome._tag) {
        case "Handled":
          return $.evolve({
            isBusy: false,
            status: text,
            handled: Array.append(key),
            counts: (counts) => add(counts, outcome.handling),
          });
        case "NeedsALook":
          return $.evolve({
            isBusy: false,
            status: `Stopped at ${text}`,
            auto: (auto) => (auto === "on" ? "interrupted" : auto),
            opened: accountId,
          });
        case "Failed":
          return $.evolve({
            isBusy: false,
            status: `Stopped at ${text}`,
            auto: "off",
          });
      }
    },
    Opened: ($, { accountId }) => $.evolve({ opened: accountId }),
    Closed: ($) => $.evolve({ opened: null }),
    Decided: ($, { handling }) => {
      const { list } = $.queries;
      const keys = AsyncResult.isSuccess(list)
        ? list.value
            .filter(({ accountId }) => accountId === $.model.opened)
            .map(keyOf)
        : [];
      return $.evolve({
        auto: (auto) => (auto === "interrupted" ? "on" : auto),
        handled: Array.appendAll(keys),
        counts: (counts) => add(counts, handling),
        opened: null,
      });
    },
  },
  head: () => [Head.title("Item discrepancies")],
  view: (h, model) => {
    const { auto, counts, dismissesOthers, opened, status } = model;
    return h.section.class("stack").children(
      h.h1.class("title").children("Item discrepancies"),
      h.p
        .class("hint")
        .children(
          "Players whose collection log in the game has other items than here. The first hundred.",
        ),
      h.div.class("note stack").children(
        h.p(
          "The auto mode reconciles a player when all of their items come from an old bug of ours: Graceful, Decorative and such, or announced between 14 October and 13 November 2025. It stops at anyone else.",
        ),
        h.div.class("row").children(
          h.button
            .class("button")
            .on("click", Message.ClickedAuto())
            .children(auto === "on" ? "Stop" : "Start the auto mode"),
          ToggleField(h, {
            label: "Dismiss everyone else instead of stopping",
            isOn: dismissesOthers,
            isDisabled: auto === "on",
            onToggle: (isOn) =>
              Message.ToggledDismissing({ dismissesOthers: isOn }),
          }),
        ),
        h.p.attr("role", "status").children(status),
        h.p
          .class("hint")
          .children(
            `${counts.reconciled} reconciled, ${counts.dismissed} dismissed, ${counts.gone} already handled`,
          ),
      ),
      Loaded(h, h.queries.list, (listed) => {
        const left = notHandled(listed, model);
        return left.length === 0
          ? h.p.class("hint").children("None right now.")
          : DiscrepanciesTable(h, {
              discrepancies: left,
              onOpen: (accountId) => Message.Opened({ accountId }),
            });
      }),
      opened !== null &&
        Modal(h, {
          title: "Items that differ from the game",
          isWide: true,
          onClose: () => Message.Closed(),
          children: [
            Loaded(h, h.queries.opened, (discrepancy) =>
              discrepancy === null
                ? h.p
                    .class("hint")
                    .children("There is nothing left. It was handled already.")
                : h.div.class("stack").children(
                    h.strong(discrepancy.username),
                    DiscrepancyPanel(h, {
                      key: discrepancy.accountId,
                      props: { discrepancy },
                      onEmit: {
                        Reconciled: () =>
                          Message.Decided({ handling: "reconciled" }),
                        Dismissed: () =>
                          Message.Decided({ handling: "dismissed" }),
                      },
                    }),
                  ),
            ),
          ],
        }),
    );
  },
});
