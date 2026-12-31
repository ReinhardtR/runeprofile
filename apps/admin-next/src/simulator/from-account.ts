import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Activity } from "@runeprofile/domain/activity";

import { Account } from "../accounts/account.ts";
import { SearchAccounts } from "../accounts/queries.ts";
import type { SavedActivity } from "../activities/activities-api.ts";
import { ActivitiesTable } from "../activities/activities-table.ts";
import { describeActivity } from "../activities/describe-activity.ts";
import { ListActivities } from "../activities/queries.ts";
import { Loaded } from "../components/loaded.ts";
import { select, selectAll } from "../components/selection.ts";
import { MAX_SIMULATED, SimulatedPlayer } from "./simulator-api.ts";

const Message = UiSchema.TaggedEnum({
  UpdatedTerm: { term: Schema.String },
  PickedAccount: { account: Account },
  Toggled: { id: Schema.String, withShift: Schema.Boolean },
  ToggledAll: {},
  ClickedSend: {},
  ClickedPreview: {},
});

const Events = UiSchema.TaggedEnum({
  Sent: {
    player: SimulatedPlayer,
    activities: Schema.NonEmptyArray(Activity),
  },
  Previewed: {
    player: SimulatedPlayer,
    activity: Activity,
    label: Schema.String,
  },
});

const nothing = { selected: [], last: null };

const isPlayer = Schema.is(SimulatedPlayer);
const readActivity = Schema.decodeUnknownOption(Activity);

const playerOf = ({ accountType, username }: Account) => ({
  rsn: username,
  accountType,
});

const activityOf = ({ data, type }: SavedActivity) =>
  readActivity({ type, data });

/** What someone really did, up to the 50 newest. */
export const FromAccount = Html.component({
  name: "FromAccount",
  props: Schema.Struct({ canSend: Schema.Boolean }),
  model: Schema.Struct({
    term: Schema.String,
    account: Schema.NullOr(Account),
    selected: Schema.Array(Schema.String),
    last: Schema.NullOr(Schema.String),
  }),
  message: Message,
  events: Events,
  queries: {
    accounts: {
      query: SearchAccounts,
      debounce: "300 millis",
      args: ({ model }) => {
        const term = model.term.trim();
        return term === "" ? undefined : { payload: { term } };
      },
    },
    page: {
      query: ListActivities,
      dropPrevious: true,
      args: ({ model: { account } }) =>
        account === null
          ? undefined
          : { payload: { accountId: account.id, page: 1 } },
    },
  },
}).make({
  init: () => ({ ...nothing, term: "", account: null }),
  update: ($, message) => {
    const { account, selected } = $.model;
    const { page } = $.queries;
    const saved = AsyncResult.isSuccess(page) ? page.value.activities : [];
    const readable = saved.filter((one) => Option.isSome(activityOf(one)));
    const ids = readable.map(({ id }) => id);
    const chosen = readable.filter(({ id }) => selected.includes(id));
    switch (message._tag) {
      case "UpdatedTerm":
        return $.evolve({ term: message.term });
      case "PickedAccount":
        return $.evolve({ ...nothing, account: message.account });
      case "Toggled":
        return $.evolve(select(ids, $.model, message.id, message.withShift));
      case "ToggledAll":
        return $.evolve(selectAll(ids, $.model));
      case "ClickedSend": {
        const activities = Array.getSomes(chosen.map(activityOf));
        return account !== null && Array.isArrayNonEmpty(activities)
          ? $.emit(Events.Sent({ player: playerOf(account), activities }))
          : $.model;
      }
      case "ClickedPreview": {
        const [first] = chosen;
        const activity =
          first === undefined ? Option.none() : activityOf(first);
        return account === null ||
          first === undefined ||
          Option.isNone(activity)
          ? $.model
          : $.emit(
              Events.Previewed({
                player: playerOf(account),
                activity: activity.value,
                label: describeActivity(first).title,
              }),
            );
      }
    }
  },
  view: (h, { account, selected, term }) =>
    h.div.class("stack").children(
      h.input
        .class("input max-w-md")
        .attrs({
          type: "search",
          "aria-label": "Search accounts",
          placeholder: "Name or account ID",
        })
        .value(term)
        .on("input", ({ value }) => Message.UpdatedTerm({ term: value })),
      term.trim() !== "" &&
        Loaded(h, h.queries.accounts, (accounts) =>
          accounts.length === 0
            ? h.p.class("hint").children("No results.")
            : h.div.class("row").children(
                accounts.map((other) =>
                  h.button
                    .key(other.id)
                    .class("button")
                    .attr(
                      "aria-pressed",
                      other.id === account?.id ? "true" : "false",
                    )
                    .disabled(!isPlayer(playerOf(other)))
                    .on("click", Message.PickedAccount({ account: other }))
                    .children(
                      other.username,
                      h.span
                        .class("hint")
                        .children(
                          ` ${other.accountType.name}${other.clanName === null ? "" : `, ${other.clanName}`}`,
                        ),
                    ),
                ),
              ),
        ),
      account !== null &&
        Loaded(h, h.queries.page, ({ activities }) => {
          const readable = activities.filter((one) =>
            Option.isSome(activityOf(one)),
          );
          return h.div.class("stack").children(
            h.div.class("row").children(
              h.strong(`Activities of ${account.username}`),
              h.button
                .class("button")
                .disabled(selected.length === 0)
                .on("click", Message.ClickedPreview())
                .children("Preview the first"),
              h.button
                .class("button button-main")
                .disabled(
                  !h.props.canSend ||
                    selected.length === 0 ||
                    selected.length > MAX_SIMULATED,
                )
                .on("click", Message.ClickedSend())
                .children(`Send ${selected.length}`),
              selected.length > MAX_SIMULATED &&
                h.span
                  .class("error")
                  .children(`At most ${MAX_SIMULATED} at a time.`),
            ),
            readable.length === 0
              ? h.p.class("hint").children("No activities.")
              : ActivitiesTable(h, {
                  activities: readable,
                  selected,
                  onSelect: (id, withShift) =>
                    Message.Toggled({ id, withShift }),
                  onSelectAll: () => Message.ToggledAll(),
                }),
          );
        }),
    ),
});
