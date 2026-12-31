import { Result, Schema, SchemaIssue } from "effect";

import { type ClanLinks, TypedClanLinks } from "@runeprofile/domain/clan";
import type { ClanLinkKind } from "@runeprofile/runescape/clan-page";

const decode = Schema.decodeUnknownResult(TypedClanLinks, { errors: "all" });
const format = SchemaIssue.makeFormatterStandardSchemaV1();

interface ReadLinks {
  /** As full addresses. Left out while one of them isn't right. */
  readonly links?: ClanLinks;
  readonly errorOf: (kind: ClanLinkKind) => string | undefined;
}

/** Makes sense of the links someone typed. */
export const readLinks = (typed: {
  readonly [Kind in ClanLinkKind]?: string;
}): ReadLinks =>
  Result.match(decode(typed), {
    onSuccess: (links): ReadLinks => ({ links, errorOf: () => undefined }),
    onFailure: ({ issue }): ReadLinks => {
      const { issues } = format(issue);
      return {
        errorOf: (kind) =>
          issues.find(({ path }) => path?.[0] === kind)?.message,
      };
    },
  });
