import { Layer } from "effect";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";

import { App } from "../app.ts";
import { statusOf } from "../layout/page-status.ts";
import { AppRoute } from "../routes.ts";
import { completeDocument } from "./document.ts";
import { shareImageRoute } from "./share-image-route.ts";

const pages = layerHttp(App, {
  routes: AppRoute,
  budget: "10 seconds",
  document: (page) => completeDocument(document(page), page.model?.route),
  status: (_, page) => statusOf(page.html),
});

export default Layer.mergeAll(pages, shareImageRoute);
