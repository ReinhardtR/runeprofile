import { Head } from "effect/ui";
import { HtmlHead } from "effect/ui/html";

import { SITE_URL, canonical } from "../layout/head.ts";

export const profileHead = (username: string) => {
  const path = encodeURIComponent(username);
  const title = `${username} | RuneProfile`;
  const description = `View ${username}'s Old School RuneScape progress and achievements on RuneProfile.`;
  const image = `${SITE_URL}/og/${path}.png`;
  return [
    Head.title(title),
    canonical(`/${path}`),
    HtmlHead.meta({ name: "description", content: description }),
    HtmlHead.meta({ property: "og:title", content: title }),
    HtmlHead.meta({ property: "og:description", content: description }),
    HtmlHead.meta({ property: "og:url", content: `${SITE_URL}/${path}` }),
    HtmlHead.meta({ property: "og:image", content: image }),
    HtmlHead.meta({ property: "og:image:width", content: "1200" }),
    HtmlHead.meta({ property: "og:image:height", content: "630" }),
    HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
    HtmlHead.meta({ name: "twitter:title", content: title }),
    HtmlHead.meta({ name: "twitter:description", content: description }),
    HtmlHead.meta({ name: "twitter:image", content: image }),
  ];
};
