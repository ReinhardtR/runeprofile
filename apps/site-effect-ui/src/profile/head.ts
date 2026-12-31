import { HtmlHead } from "effect/ui/html";

import { SITE_URL, shareImage, sharedHead } from "../layout/head.ts";

export const profileHead = (username: string) => {
  const path = encodeURIComponent(username);
  return [
    ...sharedHead({
      title: `${username} | RuneProfile`,
      description: `View ${username}'s Old School RuneScape progress and achievements on RuneProfile.`,
      path: `/${path}`,
    }),
    HtmlHead.meta({ property: "og:url", content: `${SITE_URL}/${path}` }),
    ...shareImage(username),
    HtmlHead.meta({ property: "og:image:width", content: "1200" }),
    HtmlHead.meta({ property: "og:image:height", content: "630" }),
  ];
};
