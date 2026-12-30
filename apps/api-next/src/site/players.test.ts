import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { createHash } from "node:crypto";

import { AccountIdParam, Username } from "@runeprofile/contract/site/players";

/** Like the plugin makes the id of an account. */
const idOf = (account: string) =>
  createHash("sha1").update(account).digest("base64");

describe("the id of an account", () => {
  const decode = Schema.decodeUnknownOption(AccountIdParam);

  it("isn't of account 0, which private servers give every player", () => {
    assert.isTrue(Option.isNone(decode(idOf("0"))));
    assert.isTrue(Option.isNone(decode(` ${idOf("0")} `)));
  });

  it.each(["1", "-2", "8123456789012345678"])("can be of %s", (account) => {
    assert.deepStrictEqual(
      Option.map(decode(idOf(account)), String),
      Option.some(idOf(account)),
    );
  });
});

describe("a name", () => {
  const decode = (name: string) =>
    Option.getOrNull(Schema.decodeOption(Username)(name));

  it.each([
    ["<img=22>Example", "Example"],
    ["<col=ff0000>Example</col>", "Example"],
    ["  Example  ", "Example"],
    ["<img=2>twelve chars", "twelve chars"],
    ["<img=2>thirteenchars", null],
    ["<img=2>", null],
    ["", null],
  ])("sent as %j is %j", (sent, name) => {
    assert.strictEqual(decode(sent), name);
  });
});
