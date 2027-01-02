import { Effect, Schema } from "effect";
import { HttpClient } from "effect/http";
import { HttpApiClientError } from "effect/http-api";
import { Command } from "effect/ui";

import { ClanCustomization } from "@runeprofile/contract/site/customize";
import { ClanLinks } from "@runeprofile/domain/clan";
import { CLAN_IMAGES } from "@runeprofile/runescape/clan-page";

import { GetClan } from "../clan/queries.ts";
import { CustomizeClient, GetClanCustomization } from "./api.ts";
import type { PictureKind } from "./fit-picture.ts";
import { ActionFailed, orActionFailed } from "./session.ts";

/** The URL of a new one, or null to take it off. Left out it stays as it is. */
export const NewPicture = Schema.optional(Schema.NullOr(Schema.String));

export class SaveClanPage extends Command.Service<SaveClanPage>()(
  "SaveClanPage",
  {
    args: {
      username: Schema.String,
      links: ClanLinks,
      logo: NewPicture,
      banner: NewPicture,
      /** Stops the clan page of the other profile on the same Patreon. */
      isMoving: Schema.Boolean,
    },
    success: ClanCustomization,
    error: ActionFailed,
    invalidates: ({ username }) => [
      GetClan,
      GetClanCustomization.entry({ username }),
    ],
    writes: (saved, { username }) => [
      GetClanCustomization.set({ username }, saved),
    ],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { customize } = yield* CustomizeClient;
      const http = yield* HttpClient.HttpClient;

      const attach = Effect.fnUntraced(function* (
        form: FormData,
        kind: PictureKind,
        url: typeof NewPicture.Type,
      ) {
        if (url === undefined) return;
        if (url === null) return form.set(kind, "");
        const response = yield* http.get(url);
        const { type } = CLAN_IMAGES[kind];
        form.set(kind, new File([yield* response.arrayBuffer], kind, { type }));
      });

      return Effect.fnUntraced(
        function* ({ username, links, logo, banner, isMoving }) {
          const form = new FormData();
          form.set("username", username);
          form.set("links", JSON.stringify(links));
          yield* attach(form, "logo", logo);
          yield* attach(form, "banner", banner);
          if (isMoving) form.set("move", "true");
          return yield* customize.saveClan({ payload: form });
        },
        HttpApiClientError.wrap,
        orActionFailed,
      );
    }),
  );
}
