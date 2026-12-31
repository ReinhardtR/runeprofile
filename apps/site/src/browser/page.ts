import { Cause, Effect } from "effect";
import { AsyncResult } from "effect/reactivity";
import { type Component, Mount, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { ErrorPage, NoConnection, PartFrame } from "../layout/error-page.ts";
import { lazyPart } from "./lazy-part.ts";
import { CodeMissing } from "./load-code.ts";
import { pageInUse } from "./page-in-use.ts";

/**
 * Heard by the script in `index.html`, which reloads at most once a minute. Not
 * while offline: the browser would have nothing to show.
 */
const reloadForCode = Effect.andThen(
  pageInUse,
  Effect.sync(() => window.dispatchEvent(new Event("code-missing"))),
);

export const ReloadForCode = Mount.make("ReloadForCode", {}, () =>
  Effect.andThen(reloadForCode, Effect.never),
);

/** Whether it is in the page that the server sent. */
const isFromServer = (name: string) =>
  document.getElementById("state")?.textContent.includes(`/${name}[`);

/**
 * A page, or a part of one, whose code is loaded when someone goes there. Give
 * it `brokenPage` or `brokenPart` as its fallback.
 *
 * When the code can't be loaded, nothing happens until it is needed: what the
 * server sent can still be read, and what was only loaded early gets another
 * try.
 */
export const page = <const C extends Component.Mountable.Any>(
  name: string,
  load: () => Promise<C>,
) => {
  const needed = Promise.withResolvers<void>();
  const part = lazyPart(name, () =>
    load()
      .catch((cause: unknown) => {
        if (!globalThis.document) throw cause;
        if (isFromServer(name)) Effect.runFork(reloadForCode);
        return needed.promise.then(load);
      })
      .catch((cause: unknown) => {
        throw new CodeMissing({ cause });
      }),
  );
  const NeedCode = Mount.make(`Need${name}`, {}, () =>
    Effect.andThen(Effect.sync(needed.resolve), Effect.never),
  );
  return Object.assign(part, { NeedCode });
};

/**
 * A tab that was open during a deploy asks for code that is gone, and gets the
 * new code by reloading.
 */
const MissingPage = <M>(h: Html.H<M>) =>
  h.div.class("h-full").onMount(ReloadForCode()).children(NoConnection(h));

export const MissingPart = <M>(h: Html.H<M>) =>
  PartFrame(h).children(MissingPage(h));

/** What stands in for a page that can't be shown. */
export const brokenPage =
  <M>(
    h: Html.H<M>,
    { NeedCode }: Pick<ReturnType<typeof page>, "NeedCode">,
    /** For as long as the code is on its way. */
    waiting?: View.Content<M>,
  ) =>
  (result: Component.Lazy.Result) => {
    if (!AsyncResult.isFailure(result)) {
      return h.div.onMount(NeedCode()).children(waiting);
    }
    return Cause.squash(result.cause) instanceof CodeMissing
      ? MissingPage(h)
      : ErrorPage(h);
  };

/** The same for a part of a page. */
export const brokenPart =
  <M>(h: Html.H<M>, part: Parameters<typeof brokenPage>[1]) =>
  (result: Component.Lazy.Result) =>
    PartFrame(h).children(brokenPage(h, part)(result));

/** Gets the code of what someone may open next, once nothing else has to run. */
export const preloading = (
  name: string,
  { preload }: { readonly preload: () => Promise<void> },
) =>
  Mount.make(name, {}, () =>
    Effect.yieldNowWith(1).pipe(
      Effect.andThen(Effect.tryPromise(preload)),
      Effect.ignore(),
      Effect.andThen(Effect.never),
    ),
  );
