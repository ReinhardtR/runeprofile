import { Effect, Option, Schema, Stream, Struct } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Customization } from "@runeprofile/contract/site/customize";
import { Cosmetics } from "@runeprofile/domain/perks";
import {
  BACKDROPS,
  NAME_EFFECTS,
  PANEL_THEMES,
} from "@runeprofile/runescape/cosmetics";
import { StyledName } from "@runeprofile/ui/styled-name";

import { TabStore } from "../browser/storage.ts";
import { Panel } from "../components/panel.ts";
import { AppRoute } from "../routes.ts";
import { BACKDROP_SCENES } from "../scene/backdrops.ts";
import { AccountTitle, JoinLink, PageLink, PatreonAccount } from "./account.ts";
import { Choices } from "./choices.ts";
import { CustomizeLayout } from "./customize-layout.ts";
import { LookPreview } from "./look-preview.ts";
import { SaveButton } from "./save-button.ts";
import {
  Change,
  CustomizeSession,
  SessionMessage,
  type SharedSession,
  failureOf,
  runningIn,
} from "./session.ts";
import { takeDraft } from "./tab-storage.ts";

const EXAMPLE_PLAYER = "pgn";

const Message = UiSchema.TaggedEnum({
  FoundDraft: { look: Cosmetics },
  Picked: { look: Cosmetics },
  ClickedSave: {},
});
type H = Html.H<typeof Message.Type>;

const isSameLook = (a: Cosmetics, b: Cosmetics) =>
  a.backdrop === b.backdrop &&
  a.nameEffect === b.nameEffect &&
  a.panelTheme === b.panelTheme;

const LoggedOut = (h: H) =>
  h.section
    .class("flex flex-col gap-y-3")
    .children(
      h.h1.class("text-heading").children("Customize your profile"),
      h.p
        .class("text-muted-foreground")
        .children(
          "Try the looks supporters can put on their profile. To use one on yours, open this page from the RuneProfile plugin. That way we know the account is yours.",
        ),
      JoinLink(h, "Become a supporter"),
    );

const Account = (
  h: H,
  options: {
    readonly customization: Customization;
    readonly look: Cosmetics;
    readonly session: SharedSession;
  },
) => {
  const { customization, look, session } = options;
  const { username, badge, patreon, cosmetics } = customization;
  const isSaved = isSameLook(look, cosmetics);
  const running = runningIn(session);
  return h.section.class("flex flex-col gap-y-3").children(
    AccountTitle(h, [
      PageLink(h, {
        name: username,
        href: AppRoute.Profile.href({ params: { username } }),
      }),
    ]),
    badge &&
      SaveButton(h, {
        label:
          running === "SaveLook" ? "Saving" : isSaved ? "Saved" : "Save look",
        isDisabled: running !== undefined || isSaved,
        onSave: Message.ClickedSave(),
        problem: failureOf(session, "SaveLook"),
      }),
    !badge &&
      patreon &&
      h.p
        .class("text-muted-foreground")
        .children(
          "Your Patreon is connected, but it has no active membership. Once it does, you can save a look here.",
        ),
    PatreonAccount(h, {
      props: {
        username,
        patreon,
        isNeeded: !badge,
        joinLabel: "Become a supporter",
        connectNote: badge
          ? "You already have it on this account, so you can save looks without connecting."
          : "Connect your Patreon to save a look. It covers two RuneScape accounts, and you can switch them later.",
        look,
      },
    }),
  );
};

/** What the options look like, and the one that is picked. */
const LookChoices = (h: H, look: Cosmetics) => [
  Choices(h, {
    title: "Backdrop",
    labels: BACKDROPS,
    picked: look.backdrop,
    onPick: (backdrop) =>
      Message.Picked({
        look: {
          ...Struct.omit(look, ["backdrop"]),
          ...(backdrop && { backdrop }),
        },
      }),
    render: (backdrop, label) => [
      h.span.class("flex items-center gap-x-2").children(
        h.span.class("size-3 shrink-0 rounded-full").style({
          background: BACKDROP_SCENES[backdrop].colors[1],
        }),
        label,
      ),
    ],
  }),
  Choices(h, {
    title: "Name effect",
    labels: NAME_EFFECTS,
    picked: look.nameEffect,
    onPick: (nameEffect) =>
      Message.Picked({
        look: {
          ...Struct.omit(look, ["nameEffect"]),
          ...(nameEffect && { nameEffect }),
        },
      }),
    render: (effect, label) => [
      h.span
        .class(
          "font-runescape text-game font-bold leading-none solid-text-shadow",
        )
        .children(StyledName(h, { username: label, effect })),
    ],
  }),
  Choices(h, {
    title: "Panel theme",
    labels: PANEL_THEMES,
    picked: look.panelTheme,
    onPick: (panelTheme) =>
      Message.Picked({
        look: {
          ...Struct.omit(look, ["panelTheme"]),
          ...(panelTheme && { panelTheme }),
        },
      }),
    render: (theme, label) => [
      h.span
        .attr("aria-hidden", "true")
        .class("pointer-events-none relative mb-1 block h-12 overflow-hidden")
        .children(
          Panel(h, { name: theme, theme }).class(
            "absolute! left-2 top-2 h-32! w-60!",
          ),
        ),
      label,
    ],
  }),
];

/** The choices of a look, next to a profile that has them on. */
export const LookEditor = Html.component({
  name: "LookEditor",
  props: Schema.Struct({
    customization: Schema.NullOr(Customization),
    problem: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    /** Left out while nothing was picked. */
    look: Schema.optional(Cosmetics),
  }),
  message: Message,
  reads: { session: CustomizeSession },
  restore: false,
}).make({
  init: () => ({}),
  update: {
    FoundDraft: (_, { look }) => ({ look }),
    Picked: (_, { look }) => ({ look }),
    ClickedSave: ($) => {
      const { customization } = $.props;
      const { look } = $.model;
      return customization && look
        ? $.send(
            CustomizeSession,
            SessionMessage.AskedFor({
              change: Change.SaveLook({
                username: customization.username,
                look,
              }),
            }),
          )
        : $.model;
    },
  },
  subscriptions: () => [
    Subscription.make(
      "draft",
      Stream.fromEffect(Effect.flatMap(TabStore, takeDraft)).pipe(
        Stream.flatMap((draft) =>
          Option.isSome(draft)
            ? Stream.succeed(Message.FoundDraft({ look: draft.value }))
            : Stream.empty,
        ),
      ),
    ),
  ],
  view: (h, model) => {
    const { customization, problem } = h.props;
    const look = model.look ?? customization?.cosmetics ?? {};
    return CustomizeLayout(h, {
      problem,
      sidebar: [
        customization
          ? Account(h, {
              customization,
              look,
              session: h.reads.session,
            })
          : LoggedOut(h),
        ...LookChoices(h, look),
      ],
      main: [
        LookPreview(h, {
          props: {
            username: customization?.username ?? EXAMPLE_PLAYER,
            badge: customization?.badge ?? "supporter",
            look,
          },
        }),
      ],
    });
  },
});
