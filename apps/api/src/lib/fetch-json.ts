const REQUEST_TIMEOUT_MS = 4000;
// Shared between requests, so repeated lookups of one name cannot flood a site.
const RESPONSE_CACHE_SECONDS = 300;

// Wise Old Man asks for a way to contact us.
const USER_AGENT = "RuneProfile (https://runeprofile.com)";

/** The parsed body, null when there is none (404), or "unavailable". */
export async function fetchJson<T>(
  url: string,
): Promise<T | null | "unavailable"> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      cf: {
        cacheEverything: true,
        cacheTtlByStatus: { "200-299": RESPONSE_CACHE_SECONDS },
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    return response.ok ? ((await response.json()) as T) : "unavailable";
  } catch {
    return "unavailable";
  }
}
