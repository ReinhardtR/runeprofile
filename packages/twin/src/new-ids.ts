/** What the worker and the database make instead of random ids. */
const NEW_ID = /7e57[0-9a-f]{4}/g;

export const idsIn = (text: string): ReadonlyArray<string> =>
  text.match(NEW_ID) ?? [];

export const withoutIds = (text: string) => text.replaceAll(NEW_ID, "<new>");

/** Which new id of one side is which of the other. Each belongs to one. */
export class NewIds {
  readonly #after = new Map<string, string>();
  readonly #before = new Map<string, string>();

  #canBe(before: string, after: string) {
    return (
      (this.#after.get(before) ?? after) === after &&
      (this.#before.get(after) ?? before) === before
    );
  }

  fits(before: string, after: string) {
    const theirs = idsIn(after);
    return idsIn(before).every((id, i) => this.#canBe(id, theirs[i] ?? ""));
  }

  /** Whether the texts say the same. Remembers which ids go together. */
  areSame(before: string, after: string) {
    if (withoutIds(before) !== withoutIds(after)) return false;
    const theirs = idsIn(after);
    return idsIn(before).every((id, i) => {
      const other = theirs[i] ?? "";
      if (!this.#canBe(id, other)) return false;
      this.#after.set(id, other);
      this.#before.set(other, id);
      return true;
    });
  }
}
