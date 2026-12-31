/**
 * Ids for the activities of a request that may arrive more than once: the same
 * every time, so a repeat finds them there already. Hashed with the account, so
 * nobody can take the ids of someone else's request.
 */
export async function requestActivityIds(
  accountId: string,
  requestId: string,
  count: number,
): Promise<string[]> {
  return Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`${accountId}:${requestId}:${i}`),
      );
      const hex = Array.from(new Uint8Array(hash, 0, 16), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      // A valid UUID says it is a custom one with an 8 and a variant of 8-b
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
    }),
  );
}
