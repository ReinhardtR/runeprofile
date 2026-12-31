import { Head } from "effect/ui";
import { HtmlHead } from "effect/ui/html";

const TITLE = "RuneProfile";
const DESCRIPTION =
  "RuneProfile is a website and RuneLite plugin that allows you to track and share your Old School RuneScape progress and achievements.";

/** What a page has in its head unless it says something else. */
export const siteHead = [
  Head.title(TITLE),
  HtmlHead.lang("en"),
  HtmlHead.meta({ name: "description", content: DESCRIPTION }),
  HtmlHead.meta({ property: "og:site_name", content: TITLE }),
  HtmlHead.meta({ property: "og:type", content: "website" }),
  HtmlHead.meta({ property: "og:title", content: TITLE }),
  HtmlHead.meta({ property: "og:description", content: DESCRIPTION }),
  HtmlHead.meta({
    property: "og:image",
    content: "https://runeprofile.com/logo-512x512.png",
  }),
  HtmlHead.meta({ name: "twitter:card", content: "summary" }),
  HtmlHead.meta({ name: "twitter:title", content: TITLE }),
  HtmlHead.meta({ name: "twitter:description", content: DESCRIPTION }),
];

export const SITE_URL = "https://runeprofile.com";

/** Which of the addresses of a page is the one to list. */
export const canonical = (path: string) =>
  HtmlHead.link({ rel: "canonical", href: SITE_URL + path, key: "canonical" });

/** The picture of a player that shows up with a link to their page. */
export const shareImage = (username: string) => {
  const image = `${SITE_URL}/og/${encodeURIComponent(username)}.png`;
  return [
    HtmlHead.meta({ property: "og:image", content: image }),
    HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
    HtmlHead.meta({ name: "twitter:image", content: image }),
  ];
};

/** For a page about someone, that is shared with its own title. */
export const sharedHead = (page: {
  readonly title: string;
  readonly description: string;
  readonly path: string;
}) => {
  const { title, description, path } = page;
  return [
    Head.title(title),
    canonical(path),
    HtmlHead.meta({ name: "description", content: description }),
    HtmlHead.meta({ property: "og:title", content: title }),
    HtmlHead.meta({ property: "og:description", content: description }),
    HtmlHead.meta({ name: "twitter:title", content: title }),
    HtmlHead.meta({ name: "twitter:description", content: description }),
  ];
};
