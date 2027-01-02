import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import type { NameCheck } from "@runeprofile/contract/admin-rpc";
import { boxClass } from "@runeprofile/ui/box";
import { Facts } from "@runeprofile/ui/facts";
import { withCommas } from "@runeprofile/ui/numbers";
import { Tag, type TagColor } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { CopyName } from "../components/copy-name.ts";
import { DECISIONS } from "../components/decisions.ts";
import { HiscoresLink } from "../components/hiscores-link.ts";
import { problemOf } from "../components/loaded.ts";
import { Person } from "../components/person.ts";
import { daysAgo } from "./days-ago.ts";
import { NameClaim } from "./names-api.ts";
import { CheckName } from "./queries.ts";
import { ClearNameButton, GiveNameButton } from "./wanted-name-actions.ts";

const Message = UiSchema.TaggedEnum({ Given: {} });

const Events = UiSchema.TaggedEnum({ Given: { username: Schema.String } });

const FITS: Record<
  NonNullable<NameCheck["claimant"]["fit"]>,
  readonly [text: string, color: TagColor]
> = {
  match: ["Match", "success"],
  close: ["Close, not the same", "warning"],
  mismatch: ["Don't match", "danger"],
};

const WITHOUT_FIT = {
  known: "No XP on them",
  unknown: "Not on them",
  unavailable: "Don't answer",
};

/** Whose XP is on the hiscores. Null when it can be either, or neither. */
const rightfulOf = ({
  claimant,
  holder,
}: NameCheck): "claimant" | "holder" | null => {
  const isClaimant = claimant.fit === "match";
  const isHolder = holder?.fit === "match";
  if (isClaimant === isHolder) return null;
  return isClaimant ? "claimant" : "holder";
};

/** Who has a name and who wants it, and the choice between them. */
export const NameDecision = Html.component({
  name: "NameDecision",
  props: NameClaim,
  model: Schema.Null,
  message: Message,
  events: Events,
  queries: {
    check: {
      query: CheckName,
      args: ({ props: { accountId } }) => ({ payload: { accountId } }),
    },
  },
}).make({
  init: () => null,
  update: {
    Given: ($) => $.emit(Events.Given({ username: $.props.wantedName.name })),
  },
  view: (h) => {
    const { accountId, updatedAt, username, wantedName } = h.props;
    const { holder, name } = wantedName;
    const { check } = h.queries;
    const found = AsyncResult.isSuccess(check) ? check.value : null;
    const rightful = found === null ? null : rightfulOf(found);
    const props = { accountId, username, wantedName, rightful };
    const problem = problemOf(check);

    const factsOf = (
      who: "claimant" | "holder",
      lastSync: View.Input<typeof Message.Type>,
    ) => {
      const owner = found?.[who] ?? null;
      const pending = problem === null ? "…" : "Unknown";
      return Facts(h, [
        [
          "Total level",
          owner === null ? pending : withCommas(owner.totalLevel),
        ],
        ["Last sync", lastSync],
        [
          "Hiscores",
          found === null || owner === null
            ? pending
            : owner.fit === null
              ? Tag(h, WITHOUT_FIT[found.hiscores])
              : Tag(h, ...FITS[owner.fit]),
        ],
      ]);
    };

    return h.div.class("flex flex-col gap-4").children(
      h.p
        .class("text-muted-foreground")
        .children(
          holder === null
            ? `${username} synced as ${name}. No other profile has that name, so it can go to them.`
            : `${username} synced as ${name}, but that name is of another profile. Whoever loses it gets a placeholder until they sync.`,
        ),
      problem !== null &&
        h.p
          .key("problem")
          .class("text-danger")
          .attr("role", "alert")
          .children(`Could not check the hiscores. ${problem}`),
      h.div.class("grid grid-cols-1 gap-4 md:grid-cols-2").children(
        h.section.class(boxClass, "flex flex-col items-start gap-3").children(
          h.h3.class("text-title").children("Has the name now"),
          holder === null
            ? h.p
                .key("nobody")
                .class("text-muted-foreground")
                .children("Nobody")
            : h.div
                .key("holder")
                .class("flex flex-col items-start gap-3")
                .children(
                  h.div
                    .class("flex items-center gap-1")
                    .children(
                      Person(h, holder),
                      CopyName(h, { key: "holder", player: holder }),
                    ),
                  factsOf(
                    "holder",
                    TimeAgo(
                      h,
                      holder.updatedAt,
                      holder.idleDays === 0
                        ? undefined
                        : daysAgo(holder.idleDays),
                    ),
                  ),
                ),
        ),
        h.section
          .class(boxClass, "flex flex-col items-start gap-3")
          .children(
            h.h3.class("text-title").children("Wants it"),
            h.div
              .class("flex items-center gap-1")
              .children(
                Person(h, h.props),
                CopyName(h, { key: "claimant", player: h.props }),
              ),
            factsOf("claimant", TimeAgo(h, updatedAt)),
          ),
      ),
      h.div
        .class("flex flex-wrap items-center gap-2")
        .attr(DECISIONS, "")
        .children(
          GiveNameButton(h, {
            key: "give",
            props: {
              ...props,
              isDoubtful:
                rightful === "holder" || found?.claimant.fit === "mismatch",
            },
            onEmit: { Done: () => Message.Given() },
          }),
          ClearNameButton(h, {
            key: "clear",
            props,
            onEmit: { Done: () => undefined },
          }),
          h.span.class("ml-auto").children(HiscoresLink(h, name)),
        ),
    );
  },
});
