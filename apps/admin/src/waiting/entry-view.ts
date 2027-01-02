import type { Html } from "effect/ui/html";

import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { knownAs } from "../accounts/known-as.ts";
import { RefusedView } from "../bans/refused-view.ts";
import { OwnerDecision } from "../clan-owners/owner-decision.ts";
import { SentPageView } from "../clan-pages/sent-page-view.ts";
import { Person } from "../components/person.ts";
import { DiscrepancyDecision } from "../discrepancies/discrepancy-decision.ts";
import { DuplicatesPanel } from "../duplicates/duplicates-panel.ts";
import { NameDecision } from "../names/name-decision.ts";
import type { Entry } from "./entries.ts";
import { QUEUES } from "./queues.ts";

const questionOf = (entry: Entry): string => {
  switch (entry.queue) {
    case "names":
      return `Who is ${entry.of.wantedName.name}?`;
    case "clan-claims":
      return `Who owns ${entry.of.clanName}?`;
    case "clan-pages":
      return `Is this fine for ${entry.of.clanName}?`;
    case "refused":
      return `Does ${entry.of.username} play the real game?`;
    case "items":
      return `What does ${entry.of.username} have?`;
    case "activities":
      return `Which activities of ${knownAs(entry.of)} are double?`;
  }
};

const bodyOf = <M>(
  h: Html.H<M>,
  entry: Entry,
  onHandledItems: (event: { readonly key: string }) => M,
) => {
  switch (entry.queue) {
    case "names":
      return NameDecision(h, {
        key: "name",
        props: entry.of,
        onEmit: { Given: () => undefined },
      });
    case "clan-claims":
      return OwnerDecision(h, { key: "owner", props: entry.of });
    case "clan-pages":
      return SentPageView(h, entry.of);
    case "refused":
      return RefusedView(h, entry.of);
    case "items":
      return h.div.class("flex flex-col items-stretch gap-4").children(
        h.div.children(Person(h, entry.of)),
        DiscrepancyDecision(h, {
          key: entry.of.detectedAt,
          props: { accountId: entry.of.accountId },
          onEmit: { Handled: onHandledItems },
        }),
      );
    case "activities":
      return h.div.class("flex flex-col items-stretch gap-4").children(
        h.div.children(Person(h, entry.of)),
        DuplicatesPanel(h, {
          key: "double",
          props: {
            accountId: entry.of.accountId,
            extraIds: entry.of.extra.map(({ id }) => id),
          },
        }),
      );
  }
};

/** What is picked: the question, what one needs to know, and the answers. */
export const EntryView = <M>(
  h: Html.H<M>,
  options: {
    readonly entry: Entry;
    readonly onHandledItems: (event: { readonly key: string }) => M;
  },
) => {
  const { entry, onHandledItems } = options;
  return h.article
    .key(entry.id)
    .class("flex flex-col gap-4")
    .children(
      h.header
        .class("flex items-center gap-3")
        .children(
          h.h2.class("text-heading").children(questionOf(entry)),
          Tag(h, QUEUES[entry.queue].kind, "mark"),
          h.span
            .class("ml-auto text-xs text-faint-foreground")
            .children(TimeAgo(h, entry.time)),
        ),
      bodyOf(h, entry, onHandledItems),
    );
};
