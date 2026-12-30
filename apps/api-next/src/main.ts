import { env } from "cloudflare:workers";

import * as App from "./App.ts";

const app = App.make(env);

export default {
  fetch: (request, _env, work) => app.fetch(request, work),
} satisfies ExportedHandler<Env>;
