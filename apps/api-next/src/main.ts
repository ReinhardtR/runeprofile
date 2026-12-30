import { env } from "cloudflare:workers";

import * as App from "./app.ts";

const app = App.make(env);

export default {
  fetch: (request, _env, work) => app.fetch(request, work),
  scheduled: (event) => app.scheduled(event),
} satisfies ExportedHandler<Env>;
