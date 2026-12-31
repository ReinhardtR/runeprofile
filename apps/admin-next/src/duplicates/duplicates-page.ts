import { Array, Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";
import { ActivityType } from "@runeprofile/domain/activity";

import { typeLabel } from "../activities/describe-activity.ts";
import { Loaded } from "../components/loaded.ts";
import { ToggleField } from "../components/toggle-field.ts";
import { AccountDuplicates } from "./account-duplicates.ts";
import { FindDuplicateAccounts } from "./queries.ts";

const SKILL_TYPES = ["level_up", "xp_milestone"] as const;

const Message = UiSchema.TaggedEnum({
  ToggledType: { type: ActivityType },
  Started: { types: Schema.NonEmptyArray(ActivityType) },
  ClickedChange: {},
  Opened: { index: Schema.Int },
  ToggledAuto: { isAuto: Schema.Boolean },
  Finished: { accountId: AccountId },
  Stopped: { reason: Schema.String },
  AskedForMore: {},
  GotAccounts: {},
});

const AskForMore = Command.make("AskForMore", {}, () =>
  Effect.as(FindDuplicateAccounts.invalidate(), Message.AskedForMore()),
);

export const DuplicatesPage = Html.component({
  name: "DuplicatesPage",
  model: Schema.Struct({
    chosen: Schema.Array(ActivityType),
    /** What is looked for. Null while someone chooses. */
    types: Schema.NullOr(Schema.NonEmptyArray(ActivityType)),
    index: Schema.Int,
    isAuto: Schema.Boolean,
    isAskingForMore: Schema.Boolean,
    status: Schema.String,
    /** By the auto mode. */
    finished: Schema.Array(AccountId),
  }),
  message: Message,
  queries: {
    accounts: {
      query: FindDuplicateAccounts,
      dropPrevious: true,
      args: ({ model: { types } }) =>
        types === null ? undefined : { payload: { types } },
      onChange: (result) =>
        result.waiting ? undefined : Message.GotAccounts(),
    },
  },
}).make({
  init: () => ({
    chosen: [],
    types: null,
    index: 0,
    isAuto: false,
    isAskingForMore: false,
    status: "",
    finished: [],
  }),
  update: ($, message) => {
    const { accounts } = $.queries;
    const found = AsyncResult.isSuccess(accounts) ? accounts.value : [];
    switch (message._tag) {
      case "ToggledType": {
        const { type } = message;
        return $.evolve({
          chosen: (chosen) =>
            chosen.includes(type)
              ? chosen.filter((other) => other !== type)
              : [...chosen, type],
        });
      }
      case "Started":
        return $.evolve({ types: message.types, index: 0, status: "" });
      case "ClickedChange":
        return $.evolve({ types: null, isAuto: false, finished: [] });
      case "Opened":
        return $.evolve({ index: message.index });
      case "ToggledAuto":
        return $.evolve({ isAuto: message.isAuto, status: "" });
      case "Stopped":
        return $.evolve({ isAuto: false, status: message.reason });
      case "Finished": {
        const isLast = $.model.index >= found.length - 1;
        const next = $.evolve({
          finished: Array.append(message.accountId),
          index: (index) => (isLast ? index : index + 1),
          isAskingForMore: isLast,
        });
        return isLast ? next.run(AskForMore.make({})) : next;
      }
      case "AskedForMore":
        return $.model;
      case "GotAccounts": {
        if (!$.model.isAskingForMore) return $.model;
        const isNew = found.some(({ id }) => !$.model.finished.includes(id));
        return $.evolve({
          isAskingForMore: false,
          index: 0,
          isAuto: (isAuto) => isAuto && isNew,
          status: isNew ? "" : "The auto mode is done",
        });
      }
    }
  },
  head: () => [Head.title("Duplicate activities")],
  view: (h, { chosen, index, isAskingForMore, isAuto, status, types }) =>
    h.section.class("stack").children(
      h.h1.class("title").children("Duplicate activities"),
      types === null
        ? h.div
            .key("choose")
            .class("stack")
            .children(
              h.p
                .class("hint")
                .children(
                  "Finds players who have the same activity more than once. Of which types?",
                ),
              h.div.class("grid grid-cols-3 gap-2").children(
                ActivityType.literals.map((type) =>
                  h.label
                    .key(type)
                    .class("row")
                    .children(
                      h.input
                        .attr("type", "checkbox")
                        .checked(chosen.includes(type))
                        .on("change", Message.ToggledType({ type })),
                      typeLabel(type),
                    ),
                ),
              ),
              h.div.class("row").children(
                h.button
                  .class("button button-main")
                  .disabled(chosen.length === 0)
                  .on("click", () =>
                    Array.isReadonlyArrayNonEmpty(chosen)
                      ? Message.Started({ types: chosen })
                      : undefined,
                  )
                  .children("Start"),
                h.button
                  .class("button")
                  .on("click", Message.Started({ types: SKILL_TYPES }))
                  .children("Start with levels and XP"),
              ),
            )
        : h.div
            .key("found")
            .class("stack")
            .children(
              h.div.class("row").children(
                types.map((type) =>
                  h.span.key(type).class("badge").children(typeLabel(type)),
                ),
                h.button
                  .key("change")
                  .class("button")
                  .on("click", Message.ClickedChange())
                  .children("Change"),
              ),
              h.div.class("note stack").children(
                ToggleField(h, {
                  label: "Auto mode",
                  hint: "Deletes what is marked, player by player. It stops at anyone who was maxed.",
                  isOn: isAuto,
                  onToggle: (isOn) => Message.ToggledAuto({ isAuto: isOn }),
                }),
                h.p.attr("role", "status").children(status),
              ),
              Loaded(h, h.queries.accounts, (accounts) => {
                const account = accounts[index];
                if (account === undefined || isAskingForMore) {
                  return h.p
                    .class("hint")
                    .children(
                      isAskingForMore ? "Looking for more…" : "Nobody has any.",
                    );
                }
                return h.div.class("stack").children(
                  h.nav.class("row").children(
                    accounts.map(({ id, username }, place) =>
                      h.button
                        .key(id)
                        .class("button", place === index && "button-main")
                        .attr("title", username)
                        .on("click", Message.Opened({ index: place }))
                        .children(`${place + 1}`),
                    ),
                  ),
                  AccountDuplicates(h, {
                    key: account.id,
                    props: { account, types, isAuto },
                    onEmit: {
                      Finished: () =>
                        Message.Finished({ accountId: account.id }),
                      Stopped: ({ reason }) => Message.Stopped({ reason }),
                    },
                  }),
                );
              }),
            ),
    ),
});
