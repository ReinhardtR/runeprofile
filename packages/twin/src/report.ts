import { Array, Console, Effect, Order, Result } from "effect";

import { reasonFor } from "./accepted.ts";
import { IGNORED_COLUMNS, IGNORED_TABLES } from "./differences.ts";
import type { Visit } from "./twin.ts";

export interface Played {
  readonly scenario: string;
  readonly visits: ReadonlyArray<Visit>;
  /** Why it couldn't go on. */
  readonly failure: string | null;
}

const EXAMPLES = 3;
/** Times of a few requests say nothing. */
const ENOUGH = 20;

const percentile = (times: ReadonlyArray<number>, part: number) =>
  Math.round(
    Array.sort(times, Order.Number)[Math.floor(times.length * part)] ?? 0,
  );

const sum = (visits: ReadonlyArray<Visit>, of: (visit: Visit) => number) =>
  visits.reduce((total, visit) => total + of(visit), 0);

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** Answers how much is different. */
export const report = Effect.fnUntraced(function* (
  played: ReadonlyArray<Played>,
  options: {
    readonly hide: (text: string) => string;
    readonly showsSteps: boolean;
  },
) {
  const { hide, showsSteps } = options;
  let unexplained = 0;
  const reasons = new Map<string, number>();
  for (const { scenario, visits, failure } of played) {
    const did = [
      count(visits.length, "step"),
      count(
        sum(visits, ({ did }) => did.rows),
        "row change",
      ),
      `${sum(visits, ({ did }) => did.storage)} stored`,
      count(
        sum(visits, ({ did }) => did.calls),
        "call",
      ),
    ];
    const different = visits.flatMap((visit) => {
      const [accepted, left] = Array.partition(visit.different, (what) => {
        const reason = reasonFor({ ...visit, scenario }, what);
        return reason === undefined
          ? Result.fail(what)
          : Result.succeed(reason);
      });
      for (const reason of new Set(accepted)) {
        reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      }
      return left.length > 0 ? [{ ...visit, different: left }] : [];
    });
    unexplained += different.length;
    const verdict =
      failure !== null
        ? "STOPPED"
        : visits.length === 0
          ? "NOTHING HAPPENED"
          : different.length === 0
            ? "same"
            : `${different.length} DIFFERENT`;
    yield* Console.log(`${verdict}  ${scenario} (${did.join(", ")})`);
    if (failure !== null) yield* Console.log(hide(`    ${failure}`));

    if (showsSteps) {
      for (const { kind, did } of visits) {
        yield* Console.log(
          `    ${kind}: ${did.statuses.join(" ")}, rows ${did.rows}, stored ${did.storage}, calls ${did.calls}, errors ${did.errors.length}`,
        );
      }
    }
    const wheres = Array.groupBy(
      different.flatMap(({ kind, path, different }) =>
        different.map((what) => ({
          path,
          what,
          where: `${kind}: ${what.split(/: | \(/)[0]}`,
        })),
      ),
      ({ where }) => where,
    );
    for (const [where, all] of Object.entries(wheres)) {
      yield* Console.log(`    ${where} (${count(all.length, "time")})`);
      for (const { path, what } of all.slice(0, EXAMPLES)) {
        yield* Console.log(hide(`      ${path}\n        ${what}`));
      }
    }
    const errors = visits.flatMap(({ did }) => did.errors);
    if (errors.length > 0) {
      yield* Console.log(
        `    the old side logged ${count(errors.length, "error")}`,
      );
      const texts = Array.dedupe(
        errors.map((text) => text.split("\n", 1).join().slice(0, 160)),
      );
      for (const text of texts.slice(0, EXAMPLES)) {
        yield* Console.log(hide(`      ${text}`));
      }
    }
  }

  const visits = played.flatMap(({ visits }) => visits);
  const columns = Object.entries(IGNORED_COLUMNS).flatMap(([table, names]) =>
    names.map((name) => `${table}.${name}`),
  );
  yield* Console.log(
    `\nNot compared, as only one side has them: ${[...IGNORED_TABLES, ...columns].join(", ")}`,
  );

  yield* Console.log("\nMilliseconds until the answer, before -> after");
  for (const [kind, all] of Object.entries(
    Array.groupBy(visits, ({ kind }) => {
      const same = visits.filter((visit) => visit.kind === kind);
      return same.length < ENOUGH ? "everything else" : kind;
    }),
  )) {
    const times = [0.5, 0.95].map((part) => {
      const [before, after] = [
        all.map((visit) => visit.before),
        all.map((visit) => visit.after),
      ].map((times) => percentile(times, part));
      return `p${part * 100} ${before} -> ${after}`;
    });
    yield* Console.log(`  ${kind}: ${times.join(", ")}`);
  }

  if (reasons.size > 0) yield* Console.log("\nDifferent, as we want it");
  for (const [reason, times] of reasons) {
    yield* Console.log(`  ${reason} (${count(times, "step")})`);
  }

  yield* Console.log(
    `\n${count(visits.length, "step")}, ${unexplained} different`,
  );
  return (
    unexplained === 0 &&
    played.every(({ visits, failure }) => failure === null && visits.length > 0)
  );
});
