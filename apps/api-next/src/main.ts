import { env } from "cloudflare:workers";

import * as App from "./App.ts";

let app: ReturnType<typeof App.make> | undefined;

export default {
  fetch: (request, _env, work) => {
    // Workers don't let us start anything before the first request.
    app ??= App.make(env);
    return app.fetch(request, work);
  },
} satisfies ExportedHandler<Env>;
