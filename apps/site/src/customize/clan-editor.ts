import { Schema, Struct } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ClanCustomization } from "@runeprofile/contract/site/customize";
import { CLAN_LINKS } from "@runeprofile/runescape/clan-page";
import { boxClass } from "@runeprofile/ui/box";
import { ChoiceRow } from "@runeprofile/ui/choice-row";
import { inputClass, labelClass } from "@runeprofile/ui/input";
import { Note } from "@runeprofile/ui/note";

import { brandingOf } from "../clan/branding.ts";
import { containerClass } from "../layout/container.ts";
import { AppRoute } from "../routes.ts";
import { AccountTitle, JoinLink, PageLink, PatreonAccount } from "./account.ts";
import { ClaimButton } from "./claim-button.ts";
import { readLinks } from "./clan-links.ts";
import { ClanPreview } from "./clan-preview.ts";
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
  PickedPreview: { isCurrent: Schema.Boolean },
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
  /** What shows now, while a change to it waits. */
  isCurrent: Schema.Boolean,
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

/** What was saved last, also when it doesn't show yet. */
const savedPage = ({ page, waiting }: ClanCustomization) => waiting ?? page;

/** What there is to do with it: save, and have someone who pays for it. */
const Saving = (
  h: H,
  options: {
    readonly customization: ClanCustomization;
    readonly draft: Model;
    readonly session: SharedSession;
  },
) => {
  const { customization, draft, session } = options;
  const { username, hasClanPerks, isCovered, patreon, status } = customization;
  const { links } = readLinks(draft.links);
  const saved = savedPage(customization).links;
  const running = runningIn(session);
  const isChanged =
    draft.logo !== undefined ||
    draft.banner !== undefined ||
    !links ||
    LinkKind.literals.some((kind) => links[kind] !== saved[kind]);
  const isSaved = status !== null && isCovered && !isChanged;
  return [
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
  ];
};

const Explanation = (h: H, customization: ClanCustomization) => {
  const explanation = explanationOf(customization);
  return (
    explanation &&
    h.p.key("explanation").class("text-muted-foreground").children(explanation)
  );
};

const Account = (h: H, options: Parameters<typeof Saving>[1]) => {
  const { username, clan, management } = options.customization;
  return h.section.class("flex flex-col gap-y-3").children(
    AccountTitle(h, [
      clan
        ? PageLink(h, {
            name: clan.name,
            href: AppRoute.Clan.href({ params: { name: clan.name } }),
          })
        : "your clan page",
    ]),
    Explanation(h, options.customization),
    clan &&
      management &&
      ClaimButton(h, { props: { username, clanName: clan.name, management } }),
    Saving(h, options),
  );
};

const LinkFields = (h: H, typed: Model["links"], isWide: boolean) => {
  const { errorOf } = readLinks(typed);
  return h.section
    .class("flex flex-col gap-y-3", isWide && "sm:col-span-2")
    .children(
      h.h2.class("text-title").children("Links"),
      h.div
        .class("grid items-start gap-x-6 gap-y-3", isWide && "sm:grid-cols-2")
        .children(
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
                  .on("input", ({ value }) =>
                    Message.TypedLink({ kind, value }),
                  ),
                error && h.span.class("text-xs text-danger").children(error),
              );
          }),
        ),
    );
};

/** The logo, banner and links of a clan, next to a page that has them on. */
export const ClanEditor = Html.component({
  name: "ClanEditor",
  props: Schema.Struct({
    /** Left out while not logged in. */
    customization: Schema.optional(ClanCustomization),
    problem: Schema.optional(Schema.String),
    /**
     * As one of the tabs, instead of a page of its own. It stays when that
     * isn't open, with what is filled in.
     */
    tab: Schema.optional(Schema.Struct({ isOpen: Schema.Boolean })),
  }),
  model: Model,
  message: Message,
  reads: { session: CustomizeSession },
  restore: false,
}).make({
  init: ({ props: { customization } }) => ({
    links: customization ? savedPage(customization).links : {},
    isCurrent: false,
  }),
  update: {
    ChangedPicture: ($, { kind, url }) =>
      $.evolve({ [kind]: url, isCurrent: false }),
    TypedLink: ($, { kind, value }) =>
      $.evolve({
        links: { ...$.model.links, [kind]: value },
        isCurrent: false,
      }),
    PickedPreview: ($, { isCurrent }) => $.evolve({ isCurrent }),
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
      $.set({ links: savedPage(customization).links, isCurrent: false }).send(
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
    const { customization, problem, tab } = h.props;
    if (tab?.isOpen === false) return h.div;
    const { session } = h.reads;
    const running = runningIn(session);
    const waiting = customization?.waiting;
    const saved = customization && brandingOf(savedPage(customization));
    const filledIn = {
      logoUrl:
        draft.logo === undefined ? saved?.logoUrl : (draft.logo ?? undefined),
      bannerUrl:
        draft.banner === undefined
          ? saved?.bannerUrl
          : (draft.banner ?? undefined),
      links: readLinks(draft.links).links ?? {},
    };
    const isCurrent = waiting && draft.isCurrent;
    const preview = ClanPreview(h, {
      key: "preview",
      props: {
        clanName: customization?.clan?.name,
        ...(isCurrent ? brandingOf(customization.page) : filledIn),
      },
    });
    const isBlocked = customization?.status === "blocked";
    const fields = (className: string) =>
      h.fieldset
        .key("fields")
        // Saving replaces what is filled in with what was saved.
        .disabled(running !== undefined)
        .class(className)
        .children(
          PictureField(h, {
            key: "logo",
            props: { kind: "logo", url: filledIn.logoUrl },
            onEmit: ({ url }) => Message.ChangedPicture({ kind: "logo", url }),
          }),
          PictureField(h, {
            key: "banner",
            props: { kind: "banner", url: filledIn.bannerUrl },
            onEmit: ({ url }) =>
              Message.ChangedPicture({ kind: "banner", url }),
          }),
          LinkFields(h, draft.links, tab !== undefined),
        );

    if (tab && customization) {
      return h.div.class("flex flex-col gap-6").children(
        waiting &&
          h.div
            .key("waiting")
            .class("flex flex-col gap-3")
            .children(
              Note(h, {
                variant: "warning",
                title: "Your change waits for our approval",
                children:
                  "The clan has another owner since we approved its page, so we look at your first change. Until then the page shows as it was. After that, changes show right away.",
              }),
              ChoiceRow(h, {
                label: "What to look at",
                choices: [
                  {
                    label: "Your change",
                    isPicked: !isCurrent,
                    onPick: Message.PickedPreview({ isCurrent: false }),
                  },
                  {
                    label: "What shows now",
                    isPicked: isCurrent === true,
                    onPick: Message.PickedPreview({ isCurrent: true }),
                  },
                ],
              }),
            ),
        preview,
        h.section
          .key("change")
          .attr("aria-label", "Change the page")
          .class(
            "grid items-start gap-6",
            !isBlocked && "lg:grid-cols-[minmax(0,1fr)_17rem]",
          )
          .children(
            !isBlocked &&
              fields(`${boxClass} grid min-w-0 gap-6 sm:grid-cols-2`),
            h.div
              .key("saving")
              .class("flex flex-col gap-y-3")
              .children(
                Explanation(h, customization),
                Saving(h, { customization, draft, session }),
              ),
          ),
      );
    }
    return CustomizeLayout(h, {
      problem,
      sidebar: [
        customization
          ? Account(h, { customization, draft, session })
          : LoggedOut(h),
        !isBlocked && fields("contents"),
      ],
      main: [h.div.class(containerClass, "py-6").children(preview)],
    });
  },
});
