import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Activity } from "@runeprofile/domain/activity";
import { perksOf } from "@runeprofile/domain/perks";
import { buttonClass } from "@runeprofile/ui/button";
import { SearchIcon } from "@runeprofile/ui/icons";
import { Loading, Nothing } from "@runeprofile/ui/nothing";
import { PlayerName } from "@runeprofile/ui/player-name";

import { Account, isFoundBy } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import { SearchAccounts } from "../accounts/queries.ts";
import type { SavedActivity } from "../activities/activities-api.ts";
import { ActivitiesTable } from "../activities/activities-table.ts";
import { describeActivity } from "../activities/describe-activity.ts";
import { ListActivities } from "../activities/queries.ts";
import { Loaded } from "../components/loaded.ts";
import { SearchField } from "../components/search-field.ts";
import { select, selectAll, shownOf } from "../components/selection.ts";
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
    activities: Schema.NonEmptyArray(Activity),
    label: Schema.String,
  },
});

const nothing = { selected: [], last: null };

const MOST = 25;

const isPlayer = Schema.is(SimulatedPlayer);
const readActivity = Schema.decodeUnknownOption(Activity);

const playerOf = (account: Account) => ({
  rsn: knownAs(account),
  accountType: account.accountType,
});

const activityOf = ({ data, type }: SavedActivity) =>
  readActivity({ type, data });

/** What someone really did, newest first. */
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
        return term === "" ? undefined : { payload: { term, limit: MOST + 1 } };
      },
    },
    page: {
      query: ListActivities,
      dropPrevious: true,
      args: ({ model: { account } }) =>
        account === null
          ? undefined
          : { payload: { accountId: account.id, page: 1, type: null } },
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
        // Or someone else's activities stay below the names that fit now.
        return $.set({ ...nothing, term: message.term, account: null });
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
        const activities = Array.getSomes(chosen.map(activityOf));
        const [first] = chosen;
        return account === null ||
          first === undefined ||
          !Array.isArrayNonEmpty(activities)
          ? $.model
          : $.emit(
              Events.Previewed({
                player: playerOf(account),
                activities,
                label:
                  chosen.length === 1
                    ? describeActivity(first).title
                    : `First card of ${chosen.length} activities`,
              }),
            );
      }
    }
  },
  view: (h, { account, term, ...model }) =>
    h.div.class("flex flex-col gap-4").children(
      SearchField(h, {
        label: "Find a player",
        value: term,
        onUpdate: (term) => Message.UpdatedTerm({ term }),
      }),
      term.trim() !== "" &&
        Loaded(
          h,
          h.queries.accounts,
          (found, isLoading) => {
            const accounts = found.filter((one) => isFoundBy(term, one));
            if (accounts.length === 0) {
              return isLoading
                ? Loading(h, "Searching…").key("searching")
                : Nothing(h, "Nobody has that name", { icon: SearchIcon }).key(
                    "nobody",
                  );
            }
            return h.div
              .key("accounts")
              .class("flex flex-wrap items-center gap-2")
              .children(
                accounts.slice(0, MOST).map((other) =>
                  h.button
                    .key(other.id)
                    .class(buttonClass(), "aria-pressed:bg-picked")
                    .attrs({
                      type: "button",
                      "aria-pressed": `${other.id === account?.id}`,
                    })
                    .disabled(!isPlayer(playerOf(other)))
                    .on("click", Message.PickedAccount({ account: other }))
                    .children(
                      PlayerName(h, {
                        ...other,
                        username: knownAs(other),
                        perks: perksOf(other.support),
                      }),
                    ),
                ),
                accounts.length > MOST &&
                  h.p
                    .key("more")
                    .class("w-full text-muted-foreground")
                    .children("There are more. Type more of the name."),
              );
          },
          "accounts",
        ),
      account !== null &&
        Loaded(
          h,
          h.queries.page,
          ({ activities }) => {
            const readable = activities.filter((one) =>
              Option.isSome(activityOf(one)),
            );
            const selected = shownOf(
              model.selected,
              readable.map(({ id }) => id),
            );
            return h.div
              .key("activities")
              .class("flex flex-col gap-4")
              .children(
                h.div.class("flex items-center gap-2").children(
                  h.button
                    .class(buttonClass({ variant: "primary" }))
                    .attr("type", "button")
                    .disabled(
                      selected.length === 0 || selected.length > MAX_SIMULATED,
                    )
                    .on("click", Message.ClickedPreview())
                    .children("Preview the first card"),
                  h.button
                    .class(buttonClass())
                    .attr("type", "button")
                    .disabled(
                      !h.props.canSend ||
                        selected.length === 0 ||
                        selected.length > MAX_SIMULATED,
                    )
                    .on("click", Message.ClickedSend())
                    .children(
                      selected.length === 0
                        ? "Send"
                        : `Send ${selected.length}`,
                    ),
                  selected.length > MAX_SIMULATED &&
                    h.span
                      .class("text-danger")
                      .children(`At most ${MAX_SIMULATED} at a time.`),
                ),
                readable.length === 0
                  ? Nothing(h, "No activities").key("none")
                  : ActivitiesTable(h, {
                      activities: readable,
                      selected,
                      onSelect: (id, withShift) =>
                        Message.Toggled({ id, withShift }),
                      onSelectAll: () => Message.ToggledAll(),
                    }).key("table"),
              );
          },
          "activities",
        ),
    ),
});
