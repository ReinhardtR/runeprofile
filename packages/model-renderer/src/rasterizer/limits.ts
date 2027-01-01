/**
 * Players upload their own models, and a small file can ask for a lot of work:
 * parts that repeat each other, or a header that lies. A server that draws them
 * has to notice. Everything real stays far below these.
 */
export class Budget {
  private left: number;
  private readonly what: string;

  constructor(what: string, limit: number) {
    this.what = what;
    this.left = limit;
  }

  spend(amount: number): void {
    // Written like this, NaN is too much as well.
    if (!(amount >= 0 && amount <= this.left)) {
      throw new Error(`Invalid model: too many ${this.what}`);
    }
    this.left -= amount;
  }
}

/** Counting each one that a file repeats. A file of 512 KB has fewer. */
export const MAX_NUMBERS = 1_000_000;
export const MAX_PARTS = 10_000;

/** How often every pixel of the image can be looked at, on average. */
export const MAX_OVERDRAW = 80;

/** Of the silhouette, where a player of 200 units high takes 2,500 cells. */
export const MAX_CELLS = 1_000_000;

/** The game's are 128 by 128, and a player with a lot of them has 15. */
export const MAX_TEXTURES = 32;
export const MAX_TEXTURE_PIXELS = 256 * 256;
/** Of all of them together, compressed. Images can share their bytes. */
export const MAX_TEXTURE_BYTES = 512 * 1024;
