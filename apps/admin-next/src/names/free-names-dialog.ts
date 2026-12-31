import { Array, Effect, Record, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { NameCheck } from "@runeprofile/contract/admin-rpc";
import { STALE_HOLDER_DAYS } from "@runeprofile/runescape/usernames";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { plural } from "@runeprofile/ui/numbers";
import { PlayerName } from "@runeprofile/ui/player-name";
import { Checkbox } from "@runeprofile/ui/table";
import { Tag } from "@runeprofile/ui/tag";

import { AdminClient } from "../api/admin-client.ts";
import { PlayerFace } from "../components/player-face.ts";
import { NameClaim } from "./names-api.ts";
import { verdictOf } from "./verdict.ts";

/** Each is a question to the hiscores, and those aren't ours. */
const MOST = 25;
const AT_ONCE = 3;
const FAILURES_TO_STOP = 3;

/** Null when it couldn't be checked. */
export class CheckFreeName extends Command.Service<CheckFreeName>()(
  "names/CheckFreeName",
  {
    args: { accountId: NameClaim.fields.accountId },
    success: Schema.NullOr(NameCheck),
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { names } = yield* AdminClient;
      return ({ accountId }) =>
        names
          .check({ payload: { accountId } })
          .pipe(Effect.orElseSucceed(() => null));
    }),
  );
}

const Message = UiSchema.TaggedEnum({
  Checked: { accountId: Schema.String, check: Schema.NullOr(NameCheck) },
  Toggled: { accountId: Schema.String, isTicked: Schema.Boolean },
  Confirmed: {},
  Cancelled: {},
});

const Events = UiSchema.TaggedEnum({
  Confirmed: { keys: Schema.Array(Schema.String) },
  Cancelled: {},
});

const send = ({ accountId }: NameClaim) =>
  CheckFreeName.make({ accountId }).pipe(
    Command.map((check) => Message.Checked({ accountId, check })),
  );

const Model = Schema.Struct({
  /** By account, like the others. */
  checks: Schema.Record(Schema.String, Schema.NullOr(NameCheck)),
  /** How many of them were asked for, from the first. */
  asked: Schema.Int,
  /** In a row. */
  failures: Schema.Int,
  /** By hand. */
  ticks: Schema.Record(Schema.String, Schema.Boolean),
});

const rowsOf = (
  claims: ReadonlyArray<NameClaim>,
  { checks, ticks }: typeof Model.Type,
) =>
  Array.map(Array.take(claims, MOST), (claim) => {
    const { accountId } = claim;
    const check = checks[accountId];
    const verdict = check === undefined ? null : verdictOf(claim, check);
    return {
      claim,
      verdict,
      isTicked: ticks[accountId] ?? verdict?.isFree ?? false,
    };
  });

/** Which of the free names to give. What is doubtful isn't ticked. */
export const FreeNamesDialog = Html.component({
  name: "FreeNamesDialog",
  props: Schema.Struct({ claims: Schema.Array(NameClaim) }),
  model: Model,
  message: Message,
  events: Events,
}).make({
  init: ($) =>
    $.set({ checks: {}, asked: AT_ONCE, failures: 0, ticks: {} }).run(
      ...Array.map(Array.take($.props.claims, AT_ONCE), send),
    ),
  update: {
    Checked: ($, { accountId, check }) => {
      const { asked } = $.model;
      const claims = Array.take($.props.claims, MOST);
      const failures =
        check === null || check.hiscores === "unavailable"
          ? $.model.failures + 1
          : 0;
      const checked = $.evolve({
        checks: Record.set(accountId, check),
        failures,
      });
      const waiting = claims.slice(asked);
      const [next] = waiting;
      if (next === undefined) return checked;
      if (failures < FAILURES_TO_STOP) {
        return checked.evolve({ asked: asked + 1 }).run(send(next));
      }
      const unchecked = Record.fromIterableWith(waiting, ({ accountId }) => [
        accountId,
        null,
      ]);
      return checked.evolve({
        asked: claims.length,
        checks: (checks) => ({ ...checks, ...unchecked }),
      });
    },
    Toggled: ($, { accountId, isTicked }) =>
      $.evolve({ ticks: Record.set(accountId, isTicked) }),
    Confirmed: ($) =>
      $.emit(
        Events.Confirmed({
          keys: rowsOf($.props.claims, $.model)
            .filter(({ isTicked }) => isTicked)
            .map(({ claim }) => claim.accountId),
        }),
      ),
    Cancelled: ($) => $.emit(Events.Cancelled()),
  },
  view: (h, model) => {
    const { claims } = h.props;
    const rows = rowsOf(claims, model);
    const checked = rows.filter(({ verdict }) => verdict !== null).length;
    const ticked = rows.filter(({ isTicked }) => isTicked).length;
    const isChecking = checked < rows.length;
    const names = plural(ticked, "name");
    return ModalForm(h, {
      title: ticked === 0 ? "Give free names?" : `Give ${names}?`,
      description: `Nobody has these names, or only someone who hasn't synced for ${STALE_HOLDER_DAYS} days. Whoever loses one gets a placeholder.`,
      submit: ticked === 0 ? "Give names" : `Give ${names}`,
      isBusy: false,
      isDisabled: isChecking || ticked === 0,
      onSubmit: () => Message.Confirmed(),
      onClose: () => Message.Cancelled(),
      children: [
        h.ul.class("-mx-1 max-h-[50vh] overflow-y-auto px-1").children(
          rows.map(({ claim, isTicked, verdict }) => {
            const { accountId, username, wantedName } = claim;
            return h.li
              .key(accountId)
              .class(
                "flex items-center gap-3 border-t border-line py-3 last:border-b",
              )
              .children(
                h.span
                  .class("relative -mx-3 w-10 shrink-0 self-stretch")
                  .children(
                    verdict !== null &&
                      Checkbox(h, {
                        label: `Give ${wantedName.name} to ${username}`,
                        isChecked: isTicked,
                        onClick: () =>
                          Message.Toggled({ accountId, isTicked: !isTicked }),
                      }),
                  ),
                h.div
                  .class("flex min-w-0 grow flex-col gap-1")
                  .children(
                    h.p
                      .class("flex flex-wrap items-center gap-x-2")
                      .children(
                        h.strong
                          .class("font-semibold")
                          .children(wantedName.name),
                        h.span.class("text-muted-foreground").children("to"),
                        h.span
                          .class("inline-flex min-w-0 items-center gap-2")
                          .children(
                            PlayerFace(h, claim, "small"),
                            PlayerName(h, claim),
                          ),
                      ),
                    h.p
                      .class("text-sm text-muted-foreground")
                      .children(verdict?.facts ?? "Asking the hiscores…"),
                  ),
                verdict !== null && Tag(h, ...verdict.tag),
              );
          }),
        ),
        h.p
          .attr("role", "status")
          .class("text-muted-foreground empty:hidden")
          .children(
            isChecking
              ? `Checking the hiscores, ${checked} of ${rows.length}`
              : claims.length > rows.length &&
                  `These are the first ${rows.length} of ${claims.length}. Open this again for the rest.`,
          ),
      ],
    });
  },
});
