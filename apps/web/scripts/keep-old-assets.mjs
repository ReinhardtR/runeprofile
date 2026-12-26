// Each deploy replaces every static file, so a page opened before the deploy
// asks for CSS and JS that no longer exists. This copies the files of recent
// deploys from the live site into the new build. It never fails the build.
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ORIGIN = process.env.OLD_ASSETS_ORIGIN ?? "https://www.runeprofile.com";
const MANIFEST = "asset-history.json";
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
// Workers allows 20,000 files per version on the free plan.
const MAX_OLD_FILES = 2000;
const CONCURRENCY = 20;
const TIMEOUT_MS = 15_000;
const ATTEMPTS = 3;
// A struggling site must not hold up the deploy that fixes it.
const DEADLINE = AbortSignal.timeout(90_000);

const clientDir = fileURLToPath(new URL("../dist/client/", import.meta.url));
const assetsDir = path.join(clientDir, "assets");

// Reads the whole body, so a connection lost halfway is retried too.
async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([DEADLINE, AbortSignal.timeout(TIMEOUT_MS)]),
      });
      if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
      const body = Buffer.from(await response.arrayBuffer());
      return { response, body };
    } catch (error) {
      if (attempt >= ATTEMPTS || DEADLINE.aborted) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

/** @returns {Promise<{ current: string[], old: Record<string, number> }>} */
async function readLiveManifest() {
  const empty = { current: [], old: {} };
  try {
    const { response, body } = await get(`${ORIGIN}/${MANIFEST}`);
    if (!response.ok) {
      console.warn(`[old-assets] no live manifest (${response.status})`);
      return empty;
    }
    return { ...empty, ...JSON.parse(body.toString()) };
  } catch (error) {
    console.warn("[old-assets] could not read the live manifest:", error);
    return empty;
  }
}

async function download(name) {
  try {
    const { response, body } = await get(`${ORIGIN}/assets/${name}`);
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || type.includes("text/html")) return false;
    await writeFile(path.join(assetsDir, name), body);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const now = Date.now();
  const current = await readdir(assetsDir);
  const old = {};

  // Local builds don't need them.
  if (process.env.WORKERS_CI || process.env.OLD_ASSETS_ORIGIN) {
    const live = await readLiveManifest();
    const inBuild = new Set(current);
    // Files count from when they were replaced, not from when they were built.
    const replaced = live.current.map((name) => [name, now]);
    const wanted = [...replaced, ...Object.entries(live.old)]
      .filter(
        ([name, replacedAt]) =>
          /^[\w-][\w.-]*$/.test(name) &&
          !inBuild.has(name) &&
          now - replacedAt < KEEP_MS,
      )
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_OLD_FILES);

    const queue = [...wanted];
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [name, replacedAt] = next;
        if (await download(name)) old[name] = replacedAt;
        else console.warn(`[old-assets] could not keep ${name}`);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    console.log(
      `[old-assets] kept ${Object.keys(old).length} of ${wanted.length} old files`,
    );
  }

  await writeFile(
    path.join(clientDir, MANIFEST),
    JSON.stringify({ current, old }),
  );
}

await main().catch((error) => console.warn("[old-assets] skipped:", error));
