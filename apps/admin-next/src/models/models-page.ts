import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Mount, Router, UiSchema } from "effect/ui";
import { Html, HtmlFiles } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { SearchAccounts } from "../accounts/queries.ts";
import { messageOf } from "../api/api-error.ts";
import { toMinute } from "../api/timestamp.ts";
import { Loaded } from "../components/loaded.ts";
import { failed } from "../components/toasts.ts";
import { ToggleField } from "../components/toggle-field.ts";
import { AppRoute } from "../routes.ts";
import { ModelFactsList } from "./model-facts-list.ts";
import { FindModel } from "./queries.ts";
import { ShowModel, Shown } from "./show-model.ts";

const Chosen = Schema.instanceOf(File);

const Message = UiSchema.TaggedEnum({
  UpdatedTerm: { term: Schema.String },
  ChangedPlayer: {},
  ChoseFile: { file: Chosen },
  ReadFile: { name: Schema.String, bytes: Schema.Uint8Array },
  FailedRead: { name: Schema.String },
  ToggledPet: { showsPet: Schema.Boolean },
  ToggledSpin: { spins: Schema.Boolean },
  Showed: { shown: Shown },
  ClickedDownload: {},
});

const ReadModel = Command.make(
  "ReadModel",
  { args: { file: Chosen }, mode: "switch" },
  ({ file }) =>
    HtmlFiles.readAsBytes(file).pipe(
      Effect.match({
        onSuccess: (bytes) => Message.ReadFile({ name: file.name, bytes }),
        onFailure: () => Message.FailedRead({ name: file.name }),
      }),
    ),
);

const DownloadModel = Command.make(
  "DownloadModel",
  { args: { name: Schema.String, bytes: Schema.Uint8Array } },
  ({ bytes, name }) =>
    HtmlFiles.download(new File([new Uint8Array(bytes)], name)).pipe(
      Effect.as(Component.noop),
    ),
);

const nothing = { local: null, shown: null };

const bytesOf = <E>(result: AsyncResult.AsyncResult<Uint8Array, E>) =>
  AsyncResult.isSuccess(result) ? result.value : null;

const find = (username: string, kind: "pet" | "player") =>
  username === "" ? undefined : { payload: { username, kind } };

export const ModelsPage = Html.component({
  name: "ModelsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Models"]) }),
  model: Schema.Struct({
    term: Schema.String,
    /** From this computer. It is shown instead of the player's. */
    local: Schema.NullOr(
      Schema.Struct({ name: Schema.String, bytes: Schema.Uint8Array }),
    ),
    opened: Schema.Int,
    showsPet: Schema.Boolean,
    spins: Schema.Boolean,
    shown: Schema.NullOr(Shown),
  }),
  message: Message,
  queries: {
    accounts: {
      query: SearchAccounts,
      debounce: "300 millis",
      args: ({ model }) => {
        const term = model.term.trim();
        return term === "" ? undefined : { payload: { term } };
      },
    },
    player: {
      query: FindModel,
      dropPrevious: true,
      args: ({ props }) => find(props.route.search.username, "player"),
    },
    pet: {
      query: FindModel,
      dropPrevious: true,
      args: ({ props }) => find(props.route.search.username, "pet"),
    },
  },
}).make({
  init: () => ({
    ...nothing,
    term: "",
    opened: 0,
    showsPet: true,
    spins: false,
  }),
  onPropsChange: ({ route }, previous) =>
    route.search.username === "" ||
    route.search.username === previous.route.search.username
      ? undefined
      : Message.ChangedPlayer(),
  update: {
    UpdatedTerm: ($, { term }) => $.evolve({ term }),
    ChangedPlayer: ($) => $.evolve(nothing),
    ChoseFile: ($, { file }) => $.run(ReadModel.make({ file })),
    ReadFile: ($, local) =>
      $.evolve({
        local: { name: local.name, bytes: local.bytes },
        opened: (opened) => opened + 1,
        shown: null,
      }).run(
        Router.patchSearch(AppRoute, $.props.route, { username: "" }).pipe(
          Command.asNoop,
        ),
      ),
    FailedRead: ($, { name }) =>
      $.send(ToastProvider, failed(`Could not read ${name}`)),
    ToggledPet: ($, { showsPet }) => $.evolve({ showsPet }),
    ToggledSpin: ($, { spins }) => $.evolve({ spins }),
    Showed: ($, { shown }) => $.evolve({ shown }),
    ClickedDownload: ($) => {
      const bytes = bytesOf($.queries.player);
      const { username } = $.props.route.search;
      const format = $.model.shown?.player?.format ?? "model";
      return bytes === null
        ? $.model
        : $.run(DownloadModel.make({ bytes, name: `${username}.${format}` }));
    },
  },
  head: () => [Head.title("Models")],
  view: (h, { local, opened, shown, showsPet, spins, term }) => {
    const { username } = h.props.route.search;
    const { player, pet } = h.queries;
    const petBytes = bytesOf(pet);
    const isWaiting =
      local === null &&
      username !== "" &&
      (AsyncResult.isInitial(player) || AsyncResult.isInitial(pet));
    const bytes = local === null ? bytesOf(player) : local.bytes;
    return h.section.class("stack").children(
      h.h1.class("title").children("Models"),
      h.div.class("grid grid-cols-[20rem_1fr] items-start gap-6").children(
        h.div.class("stack").children(
          h.input
            .class("input")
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
                : h.ul.class("max-h-96 overflow-y-auto").children(
                    accounts.map((account) =>
                      h.li.key(account.id).children(
                        h.a
                          .class("sidebar-link block")
                          .attrs({
                            href: AppRoute.Models.href({
                              search: { username: account.username },
                            }),
                            "aria-current":
                              account.username === username
                                ? "true"
                                : undefined,
                          })
                          .children(
                            account.username,
                            h.span
                              .class("hint block text-xs")
                              .children(
                                `Synced ${toMinute(account.updatedAt)}`,
                              ),
                          ),
                      ),
                    ),
                  ),
            ),
          h.label.class("button text-center").children(
            "Open a file",
            h.input
              .class("sr-only")
              .attrs({ type: "file", accept: ".glb,.ply" })
              .value("")
              .on("change", ({ files: [file] }) =>
                file === undefined ? undefined : Message.ChoseFile({ file }),
              ),
          ),
          h.p
            .class("hint")
            .children(
              "A ::rpmodel dump or any other .glb or .ply. Dropping it on the right works too. It stays on this computer.",
            ),
          shown?.player &&
            ModelFactsList(h, "Model", shown.player).key("player-facts"),
          shown?.pet && ModelFactsList(h, "Pet", shown.pet).key("pet-facts"),
        ),
        h.div
          .class("card stack min-h-160")
          .dropTarget({ accepts: ["Files"] })
          .on("drop", ({ files: [file] }) =>
            file === undefined ? undefined : Message.ChoseFile({ file }),
          )
          .children(
            h.div.class("row").children(
              h.strong(local?.name ?? username),
              ToggleField(h, {
                label: "Spin",
                isOn: spins,
                onToggle: (isOn) => Message.ToggledSpin({ spins: isOn }),
              }),
              local === null &&
                petBytes !== null &&
                ToggleField(h, {
                  label: "Pet",
                  isOn: showsPet,
                  onToggle: (isOn) => Message.ToggledPet({ showsPet: isOn }),
                }),
              local === null &&
                bytes !== null &&
                h.button
                  .key("download")
                  .class("button")
                  .on("click", Message.ClickedDownload())
                  .children("Download"),
            ),
            local === null &&
              username === "" &&
              h.p
                .key("none")
                .class("hint")
                .children("Search for an account, or drop a file here."),
            isWaiting &&
              h.p.key("loading").class("hint").children("Loading the model…"),
            local === null &&
              AsyncResult.isFailure(player) &&
              h.div.key("missing").children(
                AsyncResult.matchWithError(player, {
                  onInitial: () => null,
                  onSuccess: () => null,
                  onDefect: () => "Something went wrong.",
                  onError: messageOf,
                }),
              ),
            shown?.refusals.map((refusal) =>
              h.p
                .key(refusal)
                .class("error")
                .attr("role", "alert")
                .children(refusal),
            ),
            bytes !== null &&
              !isWaiting &&
              h.canvas
                .key(`${username}-${opened}-${showsPet}`)
                .class("h-140 w-full touch-none")
                .attr("aria-label", "The model")
                .onMount(
                  ShowModel({
                    player: bytes,
                    pet: local === null && showsPet ? petBytes : null,
                    spins,
                  }).pipe(Mount.map((shown) => Message.Showed({ shown }))),
                ),
          ),
      ),
    );
  },
});
