/**
 * Helper functions for managing player model files in R2 storage
 */
import { createPetModelKey, createPlayerModelKey } from "~/lib/models/keys";

/** A model to store, with the content type to record alongside it. */
export type ModelUpload = {
  body: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob;
  contentType: string;
};

export async function uploadPlayerModels(
  bucket: R2Bucket,
  username: string,
  playerModel: ModelUpload,
  petModel?: ModelUpload | null,
): Promise<void> {
  try {
    await bucket.put(createPlayerModelKey(username), playerModel.body, {
      httpMetadata: { contentType: playerModel.contentType },
    });
  } catch (error) {
    console.error("Failed to upload player model:", error);
    throw error;
  }

  if (petModel) {
    try {
      await bucket.put(createPetModelKey(username), petModel.body, {
        httpMetadata: { contentType: petModel.contentType },
      });
    } catch (error) {
      console.error("Failed to upload pet model:", error);
      throw error;
    }
  } else {
    // If no pet model provided, delete any existing pet model
    try {
      await bucket.delete(createPetModelKey(username));
    } catch (error) {
      console.error("Failed to delete pet model:", error);
      throw error;
    }
  }
}

export async function deletePlayerModels(
  bucket: R2Bucket,
  username: string,
): Promise<void> {
  try {
    await Promise.all([
      bucket.delete(createPlayerModelKey(username)),
      bucket.delete(createPetModelKey(username)),
    ]);
  } catch (error) {
    console.error("Failed to delete player models:", error);
    throw error;
  }
}

export async function renamePlayerModels(
  bucket: R2Bucket,
  oldUsername: string,
  newUsername: string,
): Promise<void> {
  const oldPlayerKey = createPlayerModelKey(oldUsername);
  const newPlayerKey = createPlayerModelKey(newUsername);

  // If usernames are the same (case-insensitive), no need to rename
  if (oldPlayerKey === newPlayerKey) {
    return;
  }

  try {
    // Both are done when this throws, so a caller can move them back.
    const results = await Promise.allSettled([
      renameFile(bucket, oldPlayerKey, newPlayerKey),
      renameFile(
        bucket,
        createPetModelKey(oldUsername),
        createPetModelKey(newUsername),
      ),
    ]);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  } catch (error) {
    console.error("Failed to rename player models:", error);
    throw error;
  }
}

async function renameFile(bucket: R2Bucket, oldKey: string, newKey: string) {
  const file = await bucket.get(oldKey);
  if (!file) return;
  const data = await file.arrayBuffer();
  await bucket.put(newKey, data, { httpMetadata: file.httpMetadata });
  await bucket.delete(oldKey);
}
