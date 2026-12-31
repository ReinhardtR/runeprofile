import { HtmlHead } from "effect/ui/html";

import { SITE_URL, sharedHead } from "../layout/head.ts";

export const profileHead = (username: string) => {
  const path = encodeURIComponent(username);
  const image = `${SITE_URL}/og/${path}.png`;
  return [
    ...sharedHead({
      title: `${username} | RuneProfile`,
      description: `View ${username}'s Old School RuneScape progress and achievements on RuneProfile.`,
      path: `/${path}`,
    }),
    HtmlHead.meta({ property: "og:url", content: `${SITE_URL}/${path}` }),
    HtmlHead.meta({ property: "og:image", content: image }),
    HtmlHead.meta({ property: "og:image:width", content: "1200" }),
    HtmlHead.meta({ property: "og:image:height", content: "630" }),
    HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
    HtmlHead.meta({ name: "twitter:image", content: image }),
  ];
};
