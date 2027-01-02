import type { Html } from "effect/ui/html";

import { Note } from "@runeprofile/ui/note";

/** For as long as we can't ask the hiscores. */
export const PausedNote = <M>(h: Html.H<M>) =>
  Note(h, {
    variant: "warning",
    title: "No new competitions right now",
    children:
      "We check everyone with the hiscores, and those checks are off at the moment. Until they are back you can't make a competition. One that is planned starts later, and one that is running goes on.",
  });
