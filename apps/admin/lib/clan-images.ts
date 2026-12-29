import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Same key scheme as the API (apps/api/src/lib/clan/clan-images.ts). */
const createClanImageKey = (fileName: string) => `clan-images/${fileName}`;

/** Never throws: the rows that pointed to the files are already gone. */
export async function deleteClanImages(fileNames: (string | null)[]) {
  const keys = fileNames.flatMap((name) =>
    name ? [createClanImageKey(name)] : [],
  );
  if (keys.length === 0) return;
  try {
    await getCloudflareContext().env.BUCKET.delete(keys);
  } catch (error) {
    console.error("Failed to delete clan images:", error);
  }
}
