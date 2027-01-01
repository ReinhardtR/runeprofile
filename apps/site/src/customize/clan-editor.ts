import { Schema, Struct } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ClanCustomization } from "@runeprofile/contract/site/customize";
import { CLAN_LINKS } from "@runeprofile/runescape/clan-page";
import { inputClass, labelClass } from "@runeprofile/ui/input";

import { brandingOf } from "../clan/branding.ts";
import { containerClass } from "../layout/container.ts";
import { AppRoute } from "../routes.ts";
import { AccountTitle, JoinLink, PageLink, PatreonAccount } from "./account.ts";
import { ClaimButton } from "./claim-button.ts";
import { readLinks } from "./clan-links.ts";
import { ClanLists } from "./clan-lists.ts";
import { ClanPreview } from "./clan-preview.ts";
import { ClanStaff } from "./clan-staff.ts";
import { canSave, explanationOf, saveLabelOf } from "./clan-status.ts";
import { CustomizeLayout } from "./customize-layout.ts";
import { PictureKind } from "./fit-picture.ts";
import { PictureField } from "./picture-field.ts";
import { SaveButton } from "./save-button.ts";
import { NewPicture, SaveClanPage } from "./save-clan-page.ts";
import {
  CustomizeSession,
  SessionMessage,
  type SharedSession,
  failureOf,
  runningIn,
} from "./session.ts";

const JOIN_LABEL = "Become a clan supporter";

const LinkKind = Schema.Literals(["discord", "website", "youtube", "twitch"]);

const Message = UiSchema.TaggedEnum({
  ChangedPicture: { kind: PictureKind, url: Schema.NullOr(Schema.String) },
  TypedLink: { kind: LinkKind, value: Schema.String },
  ClickedSave: {},
  Saved: { customization: ClanCustomization },
  FailedToSave: { message: Schema.String },
});
type H = Html.H<typeof Message.Type>;

const Model = Schema.Struct({
  logo: NewPicture,
  banner: NewPicture,
  /** As they were typed. */
  links: Schema.Record(LinkKind, Schema.optionalKey(Schema.String)),
});
type Model = typeof Model.Type;

const LoggedOut = (h: H) =>
  h.section
    .class("flex flex-col gap-y-3")
    .children(
      h.h1.class("text-heading").children("Customize your clan page"),
      h.p
        .class("text-muted-foreground")
        .children(
          "Clan supporters can add a logo, a banner and links to their clan's page. Try it out here. To put it on your clan's page, open this page with the Customize Clan button in the RuneProfile plugin, as the clan's owner or one of their staff.",
        ),
      JoinLink(h, JOIN_LABEL),
    );

const Account = (
  h: H,
  options: {
    readonly customization: ClanCustomization;
    readonly draft: Model;
    readonly session: SharedSession;
  },
) => {
  const { customization, draft, session } = options;
  const { username, clan, hasClanPerks, isCovered, patreon, status, page } =
    customization;
  const { management } = customization;
  const { links } = readLinks(draft.links);
  const running = runningIn(session);
  const isChanged =
    draft.logo !== undefined ||
    draft.banner !== undefined ||
    !links ||
    LinkKind.literals.some((kind) => links[kind] !== page.links[kind]);
  const isSaved = status !== null && isCovered && !isChanged;
  const explanation = explanationOf(customization);

  return h.section.class("flex flex-col gap-y-3").children(
    AccountTitle(h, [
      clan
        ? PageLink(h, {
            name: clan.name,
            href: AppRoute.Clan.href({ params: { name: clan.name } }),
          })
        : "your clan page",
    ]),
    explanation && h.p.class("text-muted-foreground").children(explanation),
    clan &&
      management &&
      ClaimButton(h, { props: { username, clanName: clan.name, management } }),
    canSave(customization) &&
      SaveButton(h, {
        label:
          running === "SaveClan"
            ? "Saving"
            : saveLabelOf(customization, isChanged),
        isDisabled: running !== undefined || !links || isSaved,
        isSaved,
        onSave: Message.ClickedSave(),
        problem: failureOf(session, "SaveClan"),
      }),
    PatreonAccount(h, {
      props: {
        username,
        patreon,
        isNeeded: !hasClanPerks,
        joinLabel: JOIN_LABEL,
        connectNote: hasClanPerks
          ? undefined
          : "Connect a Patreon with the Clan Supporter tier to save your clan's page.",
      },
    }),
  );
};

const LinkFields = (h: H, typed: Model["links"]) => {
  const { errorOf } = readLinks(typed);
  return h.section.class("flex flex-col gap-y-3").children(
    h.h2.class("text-title").children("Links"),
    Struct.keys(CLAN_LINKS).map((kind) => {
      const { label, example } = CLAN_LINKS[kind];
      const error = errorOf(kind);
      return h.label
        .key(kind)
        .class("flex flex-col gap-y-1.5")
        .children(
          h.span.class(labelClass).children(label),
          h.input
            .class(inputClass)
            .attrs({
              type: "text",
              placeholder: example,
              "aria-invalid": `${error !== undefined}`,
              "data-invalid": error === undefined ? undefined : "",
            })
            .value(typed[kind] ?? "")
            .on("input", ({ value }) => Message.TypedLink({ kind, value })),
          error && h.span.class("text-xs text-danger").children(error),
        );
    }),
  );
};

/** For the owner and their staff: who is in the clan, and who runs it. */
const ManageClan = (
  h: H,
  { username, clan, management }: ClanCustomization,
) => {
  if (!clan || !management?.role) return undefined;
  const { role, staff } = management;
  return h.div
    .class(
      containerClass,
      "grid items-start gap-6 pt-6 pb-10 max-lg:pb-24 xl:grid-cols-2 lg:pt-0",
    )
    .children(
      ClanLists(h, {
        key: "earlier",
        props: { username, clanName: clan.name, show: "earlier" },
      }),
      ClanStaff(h, { props: { username, clanName: clan.name, role, staff } }),
    );
};

/** The logo, banner and links of a clan, next to a page that has them on. */
export const ClanEditor = Html.component({
  name: "ClanEditor",
  props: Schema.Struct({
    /** Left out while not logged in. */
    customization: Schema.optional(ClanCustomization),
    problem: Schema.optional(Schema.String),
  }),
  model: Model,
  message: Message,
  reads: { session: CustomizeSession },
  restore: false,
}).make({
  init: ($) => ({ links: $.props.customization?.page.links ?? {} }),
  update: {
    ChangedPicture: ($, { kind, url }) => $.evolve({ [kind]: url }),
    TypedLink: ($, { kind, value }) =>
      $.evolve({ links: { ...$.model.links, [kind]: value } }),
    ClickedSave: ($) => {
      const { customization } = $.props;
      const { links } = readLinks($.model.links);
      if (!customization || !links) return $.model;
      const { username, elsewhere } = customization;
      const { logo, banner } = $.model;
      return $.send(
        CustomizeSession,
        SessionMessage.StartedAction({ name: "SaveClan" }),
      ).run(
        SaveClanPage.make({
          username,
          links,
          logo,
          banner,
          isMoving: elsewhere !== null,
        }).pipe(
          Command.match({
            onSuccess: (customization) => Message.Saved({ customization }),
            onFailure: ({ message }) => Message.FailedToSave({ message }),
          }),
        ),
      );
    },
    Saved: ($, { customization }) =>
      $.set({ links: customization.page.links }).send(
        CustomizeSession,
        SessionMessage.FinishedAction(),
      ),
    FailedToSave: ($, { message }) =>
      $.send(
        CustomizeSession,
        SessionMessage.FailedAction({ name: "SaveClan", message }),
      ),
  },
  view: (h, draft) => {
    const { customization, problem } = h.props;
    const clan = customization?.clan;
    const running = runningIn(h.reads.session);
    const saved = customization && brandingOf(customization.page);
    const logoUrl =
      draft.logo === undefined ? saved?.logoUrl : (draft.logo ?? undefined);
    const bannerUrl =
      draft.banner === undefined
        ? saved?.bannerUrl
        : (draft.banner ?? undefined);

    return CustomizeLayout(h, {
      problem,
      sidebar: [
        customization
          ? Account(h, { customization, draft, session: h.reads.session })
          : LoggedOut(h),
        customization?.status !== "blocked" &&
          h.fieldset
            // Saving replaces what is filled in with what was saved.
            .disabled(running !== undefined)
            .class("contents")
            .children(
              PictureField(h, {
                key: "logo",
                props: { kind: "logo", url: logoUrl },
                onEmit: ({ url }) =>
                  Message.ChangedPicture({ kind: "logo", url }),
              }),
              PictureField(h, {
                key: "banner",
                props: { kind: "banner", url: bannerUrl },
                onEmit: ({ url }) =>
                  Message.ChangedPicture({ kind: "banner", url }),
              }),
              LinkFields(h, draft.links),
            ),
      ],
      main: [
        clan &&
          customization.management?.role &&
          ClanLists(h, {
            key: "waiting",
            props: {
              username: customization.username,
              clanName: clan.name,
              show: "waiting",
            },
          }),
        ClanPreview(h, {
          key: "preview",
          props: {
            clanName: customization?.clan?.name,
            logoUrl,
            bannerUrl,
            links: readLinks(draft.links).links ?? {},
          },
        }),
      ],
      below: [customization && ManageClan(h, customization)],
    });
  },
});
