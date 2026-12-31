// The steps that `trace` and `look` do on a page of `pnpm dev`:
//
//   click:, tap: or hover:<role>=<name>      type:<role>=<name>=<text>
//   press:<key>   back   reload   wait:<milliseconds>
//   slow:<part of a path>=<milliseconds>   fail:<part of a path>=<status>
//
// The last two are about the answers of the local API, until the end.
import { type Cause, Console, Effect } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  type HttpClientError,
  HttpClientRequest,
} from "effect/http";
import { type Page, chromium } from "playwright-core";

export const SITE = `http://localhost:${process.env["PORT"] ?? 3002}`;

export const short = (value: unknown, max = 160) => {
  const text = JSON.stringify(value) ?? "nothing";
  return text.length > max ? `${text.slice(0, max)}...` : text;
};

export const browser = Effect.acquireRelease(
  Effect.tryPromise(() => chromium.launch({ channel: "chrome" })),
  (browser) => Effect.promise(() => browser.close()),
);

type Action = Effect.Effect<
  unknown,
  Cause.UnknownError | HttpClientError.HttpClientError
>;

const putAnswers = (rules: ReadonlyArray<object>) =>
  HttpClientRequest.put(`${SITE}/api/local/answers`).pipe(
    HttpClientRequest.bodyJsonUnsafe(rules),
    HttpClient.execute,
    Effect.provide(FetchHttpClient.layer),
  );

/** Stops at a step that takes five seconds, and says what there is instead. */
export const doSteps = Effect.fnUntraced(function* (
  page: Page,
  steps: ReadonlyArray<string>,
) {
  page.setDefaultTimeout(5000);
  const rules: Array<object> = [];
  yield* Effect.addFinalizer(() =>
    rules.length > 0 ? Effect.ignore(putAnswers([])) : Effect.void,
  );
  const answer = (rule: object) =>
    Effect.suspend(() => {
      rules.unshift(rule);
      return putAnswers(rules);
    });

  for (const step of steps) {
    const [, name = "", value = ""] = /^(\w+):?(.*)$/s.exec(step) ?? [];
    const [role = "", label = "", text = ""] = value.split("=");
    const selector = `role=${role}[name*=${short(label)}i]`;
    const element = page.locator(selector).first();
    const actions: Partial<Record<string, Action>> = {
      click: Effect.tryPromise(() => element.click()),
      tap: Effect.tryPromise(() => element.tap()),
      hover: Effect.tryPromise(() => element.hover()),
      type: Effect.tryPromise(() => element.pressSequentially(text)),
      press: Effect.tryPromise(() => page.keyboard.press(value)),
      back: Effect.tryPromise(() => page.goBack()),
      reload: Effect.tryPromise(() => page.reload()),
      wait: Effect.tryPromise(() => page.waitForTimeout(Number(value))),
      slow: answer({ path: role, wait: Number(label) }),
      fail: answer({ path: role, status: Number(label) }),
    };
    const isDone = yield* Effect.isSuccess(
      actions[name] ?? Effect.tryPromise(() => Promise.reject()),
    );
    if (isDone) continue;

    const tree = yield* Effect.tryPromise(() => page.ariaSnapshot());
    const lines = tree.split("\n").map((line) => line.trim());
    const same = lines.filter((line) => line.startsWith(`- ${role} `));
    return yield* Console.log(
      [`Can't ${step}. There is:`, ...(same.length ? same : lines)].join("\n"),
    );
  }
});
