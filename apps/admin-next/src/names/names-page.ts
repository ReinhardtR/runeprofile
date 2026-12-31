import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { messageOf } from "../api/api-error.ts";
import { Loaded } from "../components/loaded.ts";
import { ModalForm } from "../components/modal-form.ts";
import { ProfileLink } from "../components/profile-link.ts";
import { failed, succeeded } from "../components/toasts.ts";
import { AppRoute } from "../routes.ts";
import { holderText } from "./holder-text.ts";
import { GivenNames, NAMES_PER_BATCH } from "./names-api.ts";
import { GiveStaleNames, ListNameClaims } from "./queries.ts";
import { ClearNameButton, GiveNameButton } from "./wanted-name-actions.ts";

const HEADINGS = ["Player", "Wants", "Who has it", ""];

const Message = UiSchema.TaggedEnum({
  ClickedStale: {},
  Cancelled: {},
  Confirmed: {},
  Succeeded: { names: GivenNames },
  Failed: { reason: Schema.String },
});

export const NamesPage = Html.component({
  name: "NamesPage",
  model: Schema.Struct({
    isAsking: Schema.Boolean,
    isBusy: Schema.Boolean,
    failures: GivenNames.fields.failed,
  }),
  message: Message,
  queries: { claims: { query: ListNameClaims, args: () => ({}) } },
}).make({
  init: () => ({ isAsking: false, isBusy: false, failures: [] }),
  update: {
    ClickedStale: ($) => $.evolve({ isAsking: true }),
    Cancelled: ($) => $.evolve({ isAsking: false }),
    Confirmed: ($) =>
      $.model.isBusy
        ? $.model
        : $.evolve({ isBusy: true }).run(
            GiveStaleNames.make({}).pipe(
              Command.match({
                onSuccess: (names) => Message.Succeeded({ names }),
                onFailure: (failure) =>
                  Message.Failed({ reason: messageOf(failure) }),
              }),
            ),
          ),
    Succeeded: ($, { names }) =>
      $.set({ isAsking: false, isBusy: false, failures: names.failed }).send(
        ToastProvider,
        succeeded(
          `${names.given.length} names given, ${names.failed.length} not`,
        ),
      ),
    Failed: ($, { reason }) =>
      $.evolve({ isAsking: false, isBusy: false }).send(
        ToastProvider,
        failed("Could not give the names", reason),
      ),
  },
  head: () => [Head.title("Pending names")],
  view: (h, { failures, isAsking, isBusy }) => {
    const { claims } = h.queries;
    const stale = AsyncResult.isSuccess(claims)
      ? claims.value.filter(
          ({ wantedName: { holder } }) => holder === null || holder.isStale,
        ).length
      : 0;
    return h.section.class("stack").children(
      h.h1.class("title").children("Pending names"),
      h.p
        .class("hint")
        .children(
          "Players who changed their name to one that another account has here. The name goes to them by itself once that account hasn't synced for 30 days and they sync again.",
        ),
      h.div(
        h.button
          .class("button")
          .disabled(stale === 0)
          .on("click", Message.ClickedStale())
          .children(`Resolve stale (${Math.min(stale, NAMES_PER_BATCH)})`),
        stale > NAMES_PER_BATCH &&
          h.span
            .class("hint")
            .children(` ${NAMES_PER_BATCH} at a time, of ${stale}`),
      ),
      failures.length > 0 &&
        h.ul
          .key("failures")
          .class("note")
          .children(
            failures.map(({ name, reason, username }) =>
              h.li
                .key(username)
                .children(`${username} didn't get ${name}: ${reason}`),
            ),
          ),
      Loaded(h, claims, (claims) =>
        claims.length === 0
          ? h.p.class("hint").children("Nobody waits for a name.")
          : h.table.class("table").children(
              h.thead(h.tr(HEADINGS.map((heading) => h.th(heading)))),
              h.tbody(
                claims.map((claim) => {
                  const { accountId, username, wantedName } = claim;
                  return h.tr.key(accountId).children(
                    h.td(
                      h.div.class("row").children(
                        h.a
                          .class("link")
                          .attr(
                            "href",
                            AppRoute.Activities.href({ params: { username } }),
                          )
                          .children(username),
                        ProfileLink(h, username),
                      ),
                    ),
                    h.td(h.strong(wantedName.name)),
                    h.td(holderText(wantedName.holder)),
                    h.td(
                      h.div
                        .class("row justify-end")
                        .children(
                          GiveNameButton(h, { key: "give", props: claim }),
                          ClearNameButton(h, { key: "clear", props: claim }),
                        ),
                    ),
                  );
                }),
              ),
            ),
      ),
      isAsking &&
        ModalForm(h, {
          title: `Give ${Math.min(stale, NAMES_PER_BATCH)} names?`,
          description:
            "The accounts that have them haven't synced for 30 days or more, and get a placeholder name.",
          submit: "Give them",
          isBusy,
          onSubmit: () => Message.Confirmed(),
          onClose: () => Message.Cancelled(),
        }),
    );
  },
});
