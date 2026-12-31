import { Array, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";

import { AccountId } from "@runeprofile/domain/account";

import { messageOf } from "../api/api-error.ts";
import { DuplicatesAccount, SearchStep } from "./duplicates-api.ts";
import { SearchNext } from "./queries.ts";

export const DoubleSearchMessage = UiSchema.TaggedEnum({
  Started: {},
  Stopped: {},
  Found: { step: SearchStep },
  Failed: { reason: Schema.String },
  /** What someone has more than once now. */
  SawRepeated: { accountId: AccountId, repeated: Schema.Array(Schema.String) },
});

const Model = Schema.Struct({
  status: Schema.Literals(["idle", "searching", "stopping"]),
  /** Where it goes on. Null for the beginning. */
  after: Schema.NullOr(AccountId),
  looked: Schema.Finite,
  total: Schema.Finite,
  /** In the order that they were found, so that nothing moves meanwhile. */
  found: Schema.Array(DuplicatesAccount),
  problem: Schema.NullOr(Schema.String),
});

export type DoubleSearchState = typeof Model.Type;

const nothing: DoubleSearchState = {
  status: "idle",
  after: null,
  looked: 0,
  total: 0,
  found: [],
  problem: null,
};

const searchAfter = (after: AccountId | null) =>
  SearchNext.make({ payload: { after } }).pipe(
    Command.match({
      onSuccess: (step) => DoubleSearchMessage.Found({ step }),
      onFailure: (failure) =>
        DoubleSearchMessage.Failed({ reason: messageOf(failure) }),
    }),
  );

/**
 * Goes past all players in small steps, one after the other, and only after a
 * click: the database is busy with it for minutes. It goes on while you look
 * at another page.
 */
export const DoubleSearch = Component.define({
  name: "DoubleSearch",
  model: Model,
  message: DoubleSearchMessage,
  shares: {
    value: ({ model }) => model,
    receives: ["Started", "Stopped", "SawRepeated"],
  },
  restore: false,
}).make({
  init: () => nothing,
  update: {
    Started: ($) => {
      const { after, status } = $.model;
      if (status !== "idle") return $.model;
      const from = after === null ? nothing : $.model;
      return $.set({ ...from, status: "searching", problem: null }).run(
        searchAfter(after),
      );
    },
    Stopped: ($) =>
      $.model.status === "searching"
        ? $.evolve({ status: "stopping" })
        : $.model,
    Found: ($, { step }) => {
      const { found, looked, status, total } = $.model;
      const isGoingOn = status === "searching" && step.next !== null;
      const next = $.evolve({
        status: isGoingOn ? "searching" : "idle",
        after: step.next,
        looked: looked + step.looked,
        total: step.total ?? total,
        found: Array.appendAll(found, step.found),
      });
      return isGoingOn ? next.run(searchAfter(step.next)) : next;
    },
    Failed: ($, { reason }) => $.evolve({ status: "idle", problem: reason }),
    SawRepeated: ($, { accountId, repeated }) =>
      $.evolve({
        found: $.model.found.flatMap((one) => {
          if (one.accountId !== accountId) return [one];
          const extraIds = Array.intersection(one.extraIds, repeated);
          return extraIds.length === 0 ? [] : [{ ...one, extraIds }];
        }),
      }),
  },
});
