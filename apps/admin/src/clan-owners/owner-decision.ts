import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import type { ClanOwnerCheck } from "@runeprofile/contract/admin-rpc";
import { ENOUGH_MEMBERS } from "@runeprofile/domain/clan-claims";
import { nameKey } from "@runeprofile/domain/clan-roster";
import { boxClass } from "@runeprofile/ui/box";
import { Note } from "@runeprofile/ui/note";
import { plural } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { knownAs } from "../accounts/known-as.ts";
import { ClanLink } from "../components/clan-link.ts";
import { CopyName } from "../components/copy-name.ts";
import { DECISIONS } from "../components/decisions.ts";
import { problemOf } from "../components/loaded.ts";
import { PlayerFace } from "../components/player-face.ts";
import { type AnyPlayer, PlayerLink } from "../components/player-link.ts";
import { DenyClaimButton, MakeOwnerButton } from "./actions.ts";
import { Candidate } from "./clan-owners-api.ts";
import { doubtsOf } from "./doubts.ts";
import { CheckClanOwner } from "./queries.ts";

interface Side {
  readonly label: string;
  readonly player: AnyPlayer & {
    readonly isGameOwner: boolean;
    readonly createdAt: string;
    readonly updatedAt: string;
  };
  readonly since: readonly [word: string, time: string] | null;
  /** Not the owner: with two claims on one page they are there twice. */
  readonly canCopy: boolean;
}

/** One of the two, with what makes the clan theirs. */
const SideView = <M, R>(
  h: Html.H<M>,
  { canCopy, label, player, since }: Side,
  members: View.Input<M, R>,
) =>
  h.section.class(boxClass, "flex min-w-0 flex-col gap-4").children(
    h.h3.class("text-muted-foreground").children(label),
    h.div
      .class("flex items-center gap-4")
      .children(
        PlayerFace(h, player, "large"),
        h.div
          .class("min-w-0")
          .children(
            h.div
              .class("flex items-center gap-1")
              .children(
                PlayerLink(h, player),
                canCopy && CopyName(h, { key: label, player }),
              ),
            since !== null &&
              h.p
                .class("text-muted-foreground")
                .children(`${since[0]} `, TimeAgo(h, since[1])),
          ),
      ),
    h.dl.class("flex flex-col gap-2 border-t border-line pt-4").children(
      (
        [
          ["Members who say so", members],
          [
            "Rank in the game",
            player.isGameOwner
              ? Tag(h, "Owner", "success")
              : Tag(h, "Not the owner", "warning"),
          ],
          ["Last synced", TimeAgo(h, player.updatedAt)],
          ["Profile made", TimeAgo(h, player.createdAt)],
        ] as const
      ).map(([name, value]) =>
        h.div
          .key(name)
          .class("flex items-center justify-between gap-4")
          .children(
            h.dt.class("text-muted-foreground").children(name),
            h.dd.class("text-right").children(value),
          ),
      ),
    ),
  );

const Nobody = <M>(h: Html.H<M>) =>
  h.section
    .class(boxClass, "flex flex-col gap-4")
    .children(
      h.h3.class("text-muted-foreground").children("Owner now"),
      h.p.class("text-title").children("Nobody"),
    );

/** How many members name this player, of those who disagree with a claim. */
const namedBy = (check: ClanOwnerCheck, username: string): number =>
  check.named.find(({ name }) => nameKey(name) === nameKey(username))
    ?.members ?? 0;

const Message = UiSchema.TaggedEnum({ TurnedDown: {} });

const Decision = Html.ref("Decision", "div");

/** Who has a clan and who claims it, side by side, and the choice. */
export const OwnerDecision = Html.component({
  name: "OwnerDecision",
  props: Candidate,
  model: Schema.Null,
  message: Message,
  queries: {
    check: {
      query: CheckClanOwner,
      args: ({ props: { accountId, clanName, isGameOwner } }) =>
        isGameOwner ? { payload: { accountId, clanName } } : undefined,
    },
  },
}).make({
  init: () => null,
  onPropsChange: (props, previous) =>
    props.claim?.status === "denied" && previous.claim?.status === "pending"
      ? Message.TurnedDown()
      : undefined,
  update: {
    // The button that did it is gone.
    TurnedDown: ($) =>
      $.run(HtmlCommand.Focus.make({ ref: Decision }).pipe(Command.asNoop)),
  },
  view: (h) => {
    const candidate = h.props;
    const { claim, clanName, isClanBlocked, isGameOwner, owner } = candidate;
    const { check } = h.queries;
    const problem = problemOf(check);
    const found =
      isGameOwner && AsyncResult.isSuccess(check) ? check.value : null;
    const canHaveIt =
      found !== null && (!isClanBlocked || found.renamedFrom !== null);
    const unknown = isGameOwner && problem === null ? "…" : "Unknown";
    const notes = doubtsOf(candidate, found);
    return h.div
      .ref(Decision)
      .attr("tabindex", "-1")
      .class("@container flex flex-col gap-4")
      .children(
        h.p
          .class("text-muted-foreground")
          .children(
            ClanLink(h, clanName).class("text-link"),
            ` has ${plural(candidate.memberCount, "member")} with a profile.`,
          ),
        h.div.class("grid grid-cols-1 gap-4 @lg:grid-cols-2").children(
          owner === null
            ? Nobody(h).key("nobody")
            : SideView(
                h,
                {
                  label: "Owner now",
                  player: owner,
                  since: owner.claimedAt && ["since", owner.claimedAt],
                  canCopy: false,
                },
                found === null
                  ? unknown
                  : h.b.children(`${namedBy(found, owner.username)}`),
              ).key("owner"),
          SideView(
            h,
            {
              label: claim === null ? "Has the rank too" : "Claims it",
              player: candidate,
              since: claim && ["asked", claim.createdAt],
              canCopy: true,
            },
            found === null
              ? unknown
              : h.span.children(
                  h.b.children(`${found.agree}`),
                  found.agree < ENOUGH_MEMBERS &&
                    h.span
                      .class("text-muted-foreground")
                      .children(` of ${ENOUGH_MEMBERS} needed`),
                ),
          )
            .class("border-mark")
            .key("claimant"),
        ),
        notes.length > 0 &&
          Note(h, {
            variant: found === null ? "info" : "warning",
            children: notes.map((note) => h.p.key(note).children(note)),
          }).key("notes"),
        problem !== null &&
          h.p
            .key("problem")
            .class("text-danger")
            .attr("role", "alert")
            .children(`Could not check who members name. ${problem}`),
        h.div
          .class("flex flex-wrap items-center gap-2")
          .attr(DECISIONS, "")
          .children(
            canHaveIt &&
              MakeOwnerButton(h, {
                key: "give",
                props: { candidate, evidence: found },
              }),
            claim?.status === "pending" &&
              DenyClaimButton(h, {
                key: "deny",
                props: { candidate, createdAt: claim.createdAt },
              }),
            claim?.status === "denied" &&
              Tag(h, `You turned ${knownAs(candidate)} down`, "plain").key(
                "denied",
              ),
          ),
      );
  },
});
