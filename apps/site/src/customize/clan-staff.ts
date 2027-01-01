import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ClanStaffMember } from "@runeprofile/contract/site/customize";
import { ClanRole, MAX_CLAN_STAFF } from "@runeprofile/domain/clan";
import { boxClass, listClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { CloseIcon, PlusIcon, SearchIcon } from "@runeprofile/ui/icons";
import { Modal } from "@runeprofile/ui/modal";
import { Loading, NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { SearchField } from "@runeprofile/ui/search-field";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { GetClanMembers } from "../clan/queries.ts";
import { SetClanStaff } from "./change-clan.ts";
import { MemberName, type MembersByName, byName } from "./member-name.ts";
import {
  CustomizeSession,
  SessionMessage,
  failureOf,
  runningIn,
} from "./session.ts";

const Message = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Typed: { search: Schema.String },
  Changed: { member: Schema.String, isStaff: Schema.Boolean },
  Saved: {},
  Failed: { message: Schema.String },
});
type H = Html.H<typeof Message.Type>;

const TryAgain = tryAgainFor(GetClanMembers);

const Staff = (
  h: H,
  options: {
    readonly member: typeof ClanStaffMember.Type;
    readonly isYou: boolean;
    readonly members: MembersByName;
    /** Left out for who can't. */
    readonly onRemove: typeof Message.Type | undefined;
    readonly isBusy: boolean;
  },
) => {
  const { member, members, isYou, onRemove, isBusy } = options;
  const { username, isInClan } = member;
  const notes = [isYou && "you", !isInClan && "left the clan"].filter(
    (note) => note !== false,
  );
  return h.li
    .class("flex min-h-row items-center justify-between gap-2 py-1.5 pr-2 pl-4")
    .children(
      h.div
        .class("flex min-w-0 flex-wrap items-center gap-x-2")
        .children(
          MemberName(h, { username, members, in: "staff" }),
          notes.length > 0 &&
            h.span
              .class("text-muted-foreground")
              .children(`(${notes.join(", ")})`),
        ),
      onRemove &&
        h.button
          .attrs({
            type: "button",
            "aria-label": `Remove ${username} from staff`,
          })
          .disabled(isBusy)
          .on("click", onRemove)
          .class(buttonClass({ variant: "ghost", size: "smallIcon" }))
          .children(CloseIcon(h).class("size-4")),
    );
};

/** Who helps the owner to run the clan, and a way to pick someone. */
export const ClanStaff = Html.component({
  name: "ClanStaff",
  props: Schema.Struct({
    username: Schema.String,
    clanName: Schema.String,
    role: ClanRole,
    staff: Schema.Array(ClanStaffMember),
    /** It stays when it isn't, or it wouldn't hear that it went well. */
    isOpen: Schema.Boolean,
  }),
  model: Schema.Struct({ isPicking: Schema.Boolean, search: Schema.String }),
  message: Message,
  reads: { session: CustomizeSession },
  queries: {
    members: {
      query: GetClanMembers,
      args: ({ props }) =>
        props.isOpen ? { params: { name: props.clanName } } : undefined,
    },
  },
  restore: false,
}).make({
  init: () => ({ isPicking: false, search: "" }),
  update: {
    Opened: () => ({ isPicking: true, search: "" }),
    Closed: () => ({ isPicking: false, search: "" }),
    Typed: ($, { search }) => $.evolve({ search }),
    Changed: ($, { member, isStaff }) =>
      $.evolve({ isPicking: false })
        .send(
          CustomizeSession,
          SessionMessage.StartedAction({ name: "SetStaff" }),
        )
        .run(
          SetClanStaff.make({
            username: $.props.username,
            member,
            isStaff,
          }).pipe(
            Command.match({
              onSuccess: () => Message.Saved(),
              onFailure: ({ message }) => Message.Failed({ message }),
            }),
          ),
        ),
    Saved: ($) => $.send(CustomizeSession, SessionMessage.FinishedAction()),
    Failed: ($, { message }) =>
      $.send(
        CustomizeSession,
        SessionMessage.FailedAction({ name: "SetStaff", message }),
      ),
  },
  view: (h, { isPicking, search }) => {
    const { username, clanName, role, staff, isOpen } = h.props;
    if (!isOpen) return h.div;
    const isOwner = role === "owner";
    const known = Option.getOrUndefined(AsyncResult.value(h.queries.members));
    const members = byName(known?.members);
    const isBusy = runningIn(h.reads.session) !== undefined;
    const failure = failureOf(h.reads.session, "SetStaff");

    const Picker = () => {
      const taken = new Set([username, ...staff.map((one) => one.username)]);
      const term = search.trim().toLowerCase();
      return AsyncResult.builder(h.queries.members)
        .onSuccess(({ members }) => {
          const found = members.filter(
            (member) =>
              !taken.has(member.username) &&
              member.username.toLowerCase().includes(term),
          );
          return h.div.class("flex flex-col gap-3").children(
            SearchField(h, {
              label: "Find a member",
              value: search,
              onType: (value) => Message.Typed({ search: value }),
            }),
            found.length === 0
              ? Nothing(h, "No member by that name", { icon: SearchIcon })
              : h.ul.class(listClass, "max-h-80 overflow-y-auto").children(
                  found.map((member) =>
                    h.li.key(member.username).children(
                      h.button
                        .attr("type", "button")
                        .on(
                          "click",
                          Message.Changed({
                            member: member.username,
                            isStaff: true,
                          }),
                        )
                        .class(
                          "flex h-row w-full items-center justify-between gap-3 px-4 text-left -outline-offset-2 hover:bg-muted",
                        )
                        .children(
                          h.span.class("truncate").children(member.username),
                          " ",
                          h.span
                            .class("shrink-0 text-xs text-muted-foreground")
                            .children(member.clan.title),
                        ),
                    ),
                  ),
                ),
          );
        })
        .onFailure((_, { waiting }) =>
          NotLoaded(
            h,
            "Couldn't load the members",
            TryAgain(h, { props: { isAsking: waiting } }),
          ),
        )
        .orElse(() => Loading(h));
    };

    return h.section.class(boxClass, "flex flex-col gap-4").children(
      h.div
        .class("flex items-baseline justify-between gap-4")
        .children(
          h.h2.class("text-title").children("Staff"),
          isOwner &&
            h.span
              .class("text-xs text-muted-foreground tabular-nums")
              .children(`${staff.length} of ${MAX_CLAN_STAFF}`),
        ),
      h.p
        .class("text-muted-foreground")
        .children(
          isOwner
            ? "They can do everything that you can do here, but not pick staff. They open this page with the button in the RuneProfile plugin."
            : `You are staff of ${clanName}. Only the owner can change who is.`,
        ),
      staff.length > 0 &&
        h.ul.class(listClass).children(
          staff.map((member) =>
            Staff(h, {
              member,
              members,
              isYou: member.username === username,
              onRemove: isOwner
                ? Message.Changed({ member: member.username, isStaff: false })
                : undefined,
              isBusy,
            }).key(member.username),
          ),
        ),
      failure &&
        h.p.attr("role", "alert").class("text-danger").children(failure),
      isOwner &&
        staff.length < MAX_CLAN_STAFF &&
        h.button
          .attr("type", "button")
          .disabled(isBusy)
          .on("click", Message.Opened())
          .class(buttonClass(), "self-start")
          .children(PlusIcon(h).class("size-4"), "Add staff"),
      isPicking &&
        Modal(h, {
          title: "Add staff",
          description: `Pick a member of ${clanName} who has a RuneProfile.`,
          onClose: () => Message.Closed(),
          children: [Picker()],
        }),
    );
  },
});
