/** Random numbers that come out the same for the same seed. */
export class Dice {
  private state: number;

  constructor(seed: number) {
    this.state = seed;
  }
  next() {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
  between(min: number, max: number) {
    return min + this.next() * (max - min);
  }
  chance(odds: number) {
    return this.next() < odds;
  }
  pick<T>(options: readonly [T, ...T[]]) {
    return options[Math.floor(this.next() * options.length)] ?? options[0];
  }
  /** A smooth random line, from 0 to 1, with a bump every `size` pixels. */
  drift(length: number, size: number) {
    const points = Array.from({ length: Math.ceil(length / size) + 2 }, () =>
      this.next(),
    );
    return (t: number) => {
      const at = Math.max(0, Math.min(points.length - 2, t / size));
      const i = Math.floor(at);
      const f = at - i;
      const [a, b] = [points[i] ?? 0, points[i + 1] ?? 0];
      return a + (b - a) * f * f * (3 - 2 * f);
    };
  }
}
