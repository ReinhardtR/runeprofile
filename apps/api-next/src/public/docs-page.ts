import { HttpRouter, HttpServerResponse } from "effect/http";

const configuration = {
  url: "/v1/openapi.json",
  servers: [
    { url: "https://api.runeprofile.com", description: "Production" },
    { url: "http://localhost:8787", description: "Local development" },
  ],
  authentication: { preferredSecurityScheme: "apiKey" },
  forceDarkModeState: "dark",
  hideClientButton: true,
  agent: { disabled: true },
  mcp: { disabled: true },
};

/**
 * Not Effect's own page for this: that puts all of Scalar in our bundle, even
 * for the version that loads it from elsewhere.
 */
export const DocsPage = HttpRouter.add(
  "GET",
  "/v1/docs",
  HttpServerResponse.html(`<!doctype html>
<html>
  <head>
    <title>RuneProfile API</title>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" href="https://runeprofile.com/favicon.ico" />
  </head>
  <body>
    <div id="docs"></div>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
    <script>
      Scalar.createApiReference("#docs", ${JSON.stringify(configuration)});
    </script>
  </body>
</html>`),
);
