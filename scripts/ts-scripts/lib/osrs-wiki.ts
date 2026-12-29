// Drop rates from the OSRS Wiki's Bucket API, the structured data behind its
// drop tables: https://oldschool.runescape.wiki/w/Help:Bucket

const API_URL = "https://oldschool.runescape.wiki/api.php";
const USER_AGENT = "RuneProfile (https://runeprofile.com)";

// The wiki is volunteer-run: one request at a time with a pause in between, and
// many items per request.
const REQUEST_INTERVAL_MS = 1000;
const ITEMS_PER_REQUEST = 80;
const MAX_ATTEMPTS = 4;
/** The most rows the API returns at once. */
const ROW_LIMIT = 5000;

export type WikiDrop = {
  item: string;
  /** What drops it, without the variant: "Vardorvis". */
  source: string;
  /** Which version of the source, e.g. "Awakened" or "Wave 12". */
  variant?: string;
  rarity: string;
  /** A second rate that applies in some situation, e.g. on a slayer task. */
  altRarity?: string;
  rolls: number;
  quantity: string;
};

export async function fetchWikiDrops(items: string[]): Promise<WikiDrop[]> {
  const drops: WikiDrop[] = [];
  for (let i = 0; i < items.length; i += ITEMS_PER_REQUEST) {
    drops.push(...(await fetchBatch(items.slice(i, i + ITEMS_PER_REQUEST))));
  }
  return drops;
}

async function fetchBatch(items: string[]): Promise<WikiDrop[]> {
  const conditions = items.map(
    (item) => `{'item_name',${JSON.stringify(item)}}`,
  );
  const rows = await runQuery(
    `bucket('dropsline').select('item_name','drop_json').where(bucket.Or(${conditions.join(",")})).limit(${ROW_LIMIT}).run()`,
  );
  if (rows.length >= ROW_LIMIT) {
    if (items.length === 1) {
      throw new Error(`Too many drop rows for ${items[0]}`);
    }
    const middle = Math.ceil(items.length / 2);
    return [
      ...(await fetchBatch(items.slice(0, middle))),
      ...(await fetchBatch(items.slice(middle))),
    ];
  }
  return rows.map(parseRow);
}

function parseRow(row: { item_name: string; drop_json: string }): WikiDrop {
  const drop = JSON.parse(row.drop_json) as Record<string, unknown>;
  const [source, variant] = String(drop["Dropped from"]).split("#");
  return {
    item: row.item_name,
    source,
    variant,
    rarity: String(drop["Rarity"] ?? ""),
    altRarity: drop["Alt Rarity"] ? String(drop["Alt Rarity"]) : undefined,
    rolls: Number(drop["Rolls"]) || 1,
    quantity: String(drop["Drop Quantity"] ?? ""),
  };
}

let lastRequestAt = 0;

async function runQuery(
  query: string,
): Promise<{ item_name: string; drop_json: string }[]> {
  const url = `${API_URL}?${new URLSearchParams({ action: "bucket", format: "json", query })}`;

  for (let attempt = 1; ; attempt++) {
    await sleep(lastRequestAt + REQUEST_INTERVAL_MS - Date.now());
    let retryAfterMs = 10_000 * attempt;
    let problem: string;
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) {
        const body = (await response.json()) as {
          bucket?: { item_name: string; drop_json: string }[];
          error?: unknown;
        };
        if (body.bucket) return body.bucket;
        problem = JSON.stringify(body.error);
      } else {
        problem = `HTTP ${response.status}`;
        retryAfterMs = Math.max(
          retryAfterMs,
          Number(response.headers.get("retry-after") ?? 0) * 1000 || 0,
        );
      }
    } catch (error) {
      problem = String(error);
    } finally {
      lastRequestAt = Date.now();
    }

    if (attempt === MAX_ATTEMPTS) {
      throw new Error(`OSRS Wiki query failed: ${problem}`);
    }
    console.warn(`OSRS Wiki: ${problem}, retrying in ${retryAfterMs} ms`);
    await sleep(retryAfterMs);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}
