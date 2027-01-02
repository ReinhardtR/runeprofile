import { assert, describe, it } from "@effect/vitest";
import { HttpServerRequest } from "effect/http";

import { addressOf } from "./rate-limiters.ts";

const visitorAt = (address: string) =>
  addressOf(
    HttpServerRequest.fromWeb(
      new Request("https://test", {
        headers: { "cf-connecting-ip": address },
      }),
    ),
  );

describe("who a visitor is", () => {
  it.each([
    ["2001:db8:1:2::1", "2001:db8:1:2::/64"],
    ["2001:0DB8:0001:0002:ffff:0:0:2", "2001:db8:1:2::/64"],
    ["2001:db8:1:3::1", "2001:db8:1:3::/64"],
    ["2001:db8::1:2:3:4:5", "2001:db8:0:1::/64"],
    ["2001:db8::", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["192.0.2.1", "192.0.2.1"],
  ])("with %s is %s", (address, home) => {
    assert.strictEqual(visitorAt(address), home);
  });
});
