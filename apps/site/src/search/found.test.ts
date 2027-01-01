import { assert, describe, it } from "@effect/vitest";
import { Array, Cause, Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import { countOf, foundIn } from "./found.ts";

const clan = (name: string, isSupporter = false) => ({ name, isSupporter });
const pax = clan("The Pax");
const paxTwo = clan("The Pax Two");
const paxHeart = clan("The Paxton", true);

const search = (
  result: AsyncResult.AsyncResult<ReadonlyArray<typeof pax>>,
  typed: string,
) => foundIn(result, typed, (clan) => clan);

const answer = (...found: ReadonlyArray<typeof pax>) =>
  AsyncResult.success(found);

describe("what a search found", () => {
  it("starts with the exact name, and then who supports us", () => {
    const found = answer(paxTwo, pax, paxHeart);
    assert.deepStrictEqual(search(found, "the pax"), [pax, paxHeart, paxTwo]);
    assert.deepStrictEqual(search(found, "the pa"), [paxHeart, paxTwo, pax]);
  });

  it("stays until the next answer, as far as it still fits", () => {
    const before = AsyncResult.waiting(answer(pax, paxTwo));
    assert.deepStrictEqual(search(before, "the pax t"), [paxTwo]);
  });

  it("isn't nothing before there is an answer", () => {
    const before = AsyncResult.waiting(answer(pax));
    assert.strictEqual(search(before, "zz"), "searching");
    assert.strictEqual(search(AsyncResult.initial(), "zz"), "searching");
    assert.deepStrictEqual(search(answer(), "zz"), []);
  });

  it("isn't what an older search had, when the last one broke", () => {
    const broken = AsyncResult.failure(Cause.die("broken"), {
      previousSuccess: Option.some(answer(pax)),
    });
    assert.strictEqual(search(broken, "the pax"), "failed");
  });

  it("is counted, up to where the API stops", () => {
    assert.strictEqual(countOf([]), "0");
    assert.strictEqual(countOf(Array.makeBy(19, () => pax)), "19");
    assert.strictEqual(countOf(Array.makeBy(20, () => pax)), "20+");
  });
});
