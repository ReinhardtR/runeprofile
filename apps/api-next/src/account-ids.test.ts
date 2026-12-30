import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { HttpApi, type HttpApiGroup } from "effect/http-api";

import { AccountId } from "@runeprofile/domain/account";

import { PublicApi } from "./public/public-api.ts";
import { Api as SiteApi } from "./site/api.ts";

const holdsAccountId = (schema: Schema.Top) =>
  "AccountId" in Schema.toJsonSchemaDocument(schema).definitions;

const answersOf = <Id extends string, Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<Id, Groups>,
) => {
  const answers: Array<{ endpoint: string; schema: Schema.Top }> = [];
  HttpApi.reflect(api, {
    onGroup: () => {},
    onEndpoint: ({ endpoint, successes, errors }) => {
      for (const schema of [...successes.values(), ...errors.values()].flat()) {
        answers.push({
          endpoint: `${endpoint.method} ${endpoint.path}`,
          schema,
        });
      }
    },
  });
  return answers;
};

describe("account ids", () => {
  it("would be found", () => {
    assert.isTrue(
      holdsAccountId(Schema.Array(Schema.Struct({ id: AccountId }))),
    );
  });

  it("are in no answer", () => {
    const answers = [...answersOf(SiteApi), ...answersOf(PublicApi)];
    assert.isNotEmpty(answers);
    assert.deepStrictEqual(
      answers.filter(({ schema }) => holdsAccountId(schema)),
      [],
    );
  });
});
