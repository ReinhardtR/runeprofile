/** Drawn by the API, from the model they sent. There may be none. */
export const pictureOf = (username: string, kind: "face" | "portrait") =>
  `/api/profiles/models/${encodeURIComponent(username)}/${kind}`;
