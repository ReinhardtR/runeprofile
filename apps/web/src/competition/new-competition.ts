import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { MAX_OPEN } from "@runeprofile/domain/competitions";
import { Note } from "@runeprofile/ui/note";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { LoadingPage } from "../layout/loading-page.ts";
import { AppRoute } from "../routes.ts";
import { CompetitionForm } from "./competition-form.ts";
import { CompetitionLayout } from "./competition-layout.ts";
import { ListOwnCompetitions } from "./manage-api.ts";
import { ManageLayout } from "./manage-layout.ts";
import { FailedToLoad, NotStaff } from "./not-staff.ts";
import { PausedNote } from "./paused-note.ts";

const Message = UiSchema.TaggedEnum({
  Created: { id: Schema.Finite },
  AskedAgain: {},
});

const TITLE = "New competition";

/** Where the owner of a clan and their staff fill in a new one. */
export const NewCompetition = Html.component({
  name: "NewCompetition",
  model: Schema.Null,
  message: Message,
  queries: {
    competitions: { query: ListOwnCompetitions, args: () => ({}) },
  },
  restore: false,
}).make({
  init: () => null,
  update: {
    // So that Back doesn't lead to a form for the same one.
    Created: ($, { id }) =>
      $.run(
        Router.replace(
          AppRoute,
          AppRoute.ManageCompetition({ params: { id: `${id}` } }),
        ).pipe(Command.asNoop),
      ),
    AskedAgain: ($) => $.reset("competitions"),
  },
  view: (h) =>
    AsyncResult.builder(h.queries.competitions)
      .onSuccess(({ pages }) => {
        const own = pages[0];
        if (!own) return CompetitionLayout(h, [NotStaff(h, TITLE)]);
        const { username, clanName, isPaused, open } = own;
        const isFull = open.length >= MAX_OPEN;
        return ManageLayout(h, {
          clanName,
          title: TITLE,
          children: [
            isPaused
              ? h.div.key("note").children(PausedNote(h))
              : isFull &&
                h.div.key("note").children(
                  Note(h, {
                    variant: "warning",
                    children: `A clan can have ${MAX_OPEN} planned or running at once. You can make a new one when one of these is over.`,
                  }),
                ),
            CompetitionForm(h, {
              key: "form",
              props: { username, clanName, isDisabled: isPaused || isFull },
              onEmit: ({ id }) => Message.Created({ id }),
            }),
          ],
        });
      })
      .onFailure((_, failure) =>
        CompetitionLayout(h, [
          FailedToLoad(
            h,
            failure,
            TryAgainButton(h, { isAsking: failure.waiting }).on(
              "click",
              Message.AskedAgain(),
            ),
          ),
        ]),
      )
      .orElse(() => LoadingPage(h)),
});
