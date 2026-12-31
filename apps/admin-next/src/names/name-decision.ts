import type { Html } from "effect/ui/html";

import { boxClass } from "@runeprofile/ui/box";
import { Facts } from "@runeprofile/ui/facts";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import type { Holder } from "../accounts/account.ts";
import { HiscoresLink } from "../components/hiscores-link.ts";
import { Person } from "../components/person.ts";
import type { NameClaim } from "./names-api.ts";
import { ClearNameButton, GiveNameButton } from "./wanted-name-actions.ts";

const daysText = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

const HolderBox = <M>(h: Html.H<M>, holder: Holder | null) =>
  h.section.class(boxClass, "flex flex-col items-start gap-3").children(
    h.h3.class("text-title").children("Has the name now"),
    holder === null
      ? h.p.key("nobody").class("text-muted-foreground").children("Nobody.")
      : h.div
          .key("holder")
          .class("flex flex-col items-start gap-3")
          .children(
            Person(h, holder),
            Facts(h, [
              ["Last sync", TimeAgo(h, holder.updatedAt)],
              [
                "Plays",
                holder.isStale
                  ? Tag(h, `Not for ${daysText(holder.idleDays)}`, "success")
                  : Tag(h, "Maybe still", "warning"),
              ],
            ]),
          ),
  );

/** Who has a name and who wants it, and the choice between them. */
export const NameClaimView = <M>(
  h: Html.H<M>,
  options: {
    readonly claim: NameClaim;
    readonly onGiven?: () => M | undefined;
  },
) => {
  const { accountId, accountType, updatedAt, username, wantedName } =
    options.claim;
  const { holder, name } = wantedName;
  const props = { accountId, username, wantedName };
  return h.div.class("flex flex-col gap-4.5").children(
    h.p
      .class("text-muted-foreground")
      .children(
        holder === null
          ? `${username} synced as ${name}. No other profile has that name, so it can go to them.`
          : `${username} synced as ${name}, but that name is of another profile. Whoever loses it gets a placeholder until they sync.`,
      ),
    h.div.class("grid gap-4.5 md:grid-cols-2").children(
      HolderBox(h, holder),
      h.section.class(boxClass, "flex flex-col items-start gap-3").children(
        h.h3.class("text-title").children("Wants it"),
        Person(h, options.claim),
        Facts(h, [
          ["Last sync", TimeAgo(h, updatedAt)],
          ["Type", accountType.name],
        ]),
      ),
    ),
    h.div.class("flex flex-wrap items-center gap-2").children(
      GiveNameButton(h, {
        key: "give",
        props,
        onEmit: { Done: () => options.onGiven?.() },
      }),
      ClearNameButton(h, {
        key: "clear",
        props,
        onEmit: { Done: () => undefined },
      }),
      h.span.class("ml-auto").children(HiscoresLink(h, name)),
    ),
  );
};
