import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noHardcodedRoute } from "./no-hardcoded-route.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const route = { messageId: "route" };

new RuleTester().run("no-hardcoded-route", noHardcodedRoute, {
  valid: [
    {
      name: "a printed path",
      code: `h.a.attr("href", AppRoute.Clan.href({ params: { name } }));`,
    },
    {
      name: "a file, the API, another site and a place on the page",
      code: `
        h.a.attr("href", "/api/export");
        h.link.attrs({ href: "/favicon.ico" });
        h.a.attr("href", "https://example.com/clan");
        h.a.attr("href", "#updating");
      `,
    },
  ],
  invalid: [
    {
      name: "a link",
      code: `
        h.a.attr("href", \`/clan/\${name}\`);
        h.a.attrs({ href: "/info/guide", rel: "next" });
        TextLink(h, "/info/guide#updating").children("guide");
      `,
      errors: [route, route, route],
    },
  ],
});
