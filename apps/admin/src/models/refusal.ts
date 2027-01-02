const startsWith = (bytes: Uint8Array, text: string) =>
  new TextDecoder().decode(bytes.subarray(0, text.length)) === text;

/** What is wrong with a model that couldn't be loaded, in words. */
export const refusalOf = (bytes: Uint8Array, error: unknown): string => {
  if (bytes.length === 0) return "The file is empty.";
  if (!startsWith(bytes, "glTF") && !startsWith(bytes, "ply")) {
    return "This is neither a GLB nor a PLY file.";
  }
  if (error instanceof RangeError) {
    return "The file is cut off, or says that it is bigger than it is.";
  }
  if (error instanceof SyntaxError) {
    return "The file is damaged: its description can't be read.";
  }
  const reason = error instanceof Error ? error.message : String(error);
  return reason.includes("another address")
    ? "It asks for something at another address. That would tell the player who looks at it, so we never load it."
    : `The file is damaged: ${reason}.`;
};
