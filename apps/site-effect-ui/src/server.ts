import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";

import { App } from "./app.ts";
import { completeDocument } from "./layout/document.ts";
import { statusOf } from "./layout/page-status.ts";
import { AppRoute } from "./routes.ts";

export default layerHttp(App, {
  routes: AppRoute,
  budget: "10 seconds",
  document: (page) => completeDocument(document(page), page.model?.route),
  status: (_, page) => statusOf(page.html),
});
