---
name: effect-ui
description: |
  How we build, test and look at the website (apps/site) in Effect UI. Use when changing, reviewing or debugging anything there: a page, a component, a query, a form, a dialog, a test.
---

# Effect UI in apps/site

Effect UI is newer than what you remember, and it isn't React: look an API up, don't guess it. The
`effect` skill is for everything that isn't about the page. What types, lint and tests already check
isn't in here: their messages say what to do.

## Look it up

The guides are in `node_modules/effect/ai-docs/src/90_ui`. Read `01_basics/LLMS.md` once, then the
one for your task, and open the example it points at.

| You are about to                                      | Read                                         |
| ----------------------------------------------------- | -------------------------------------------- |
| load, page through or change data                     | `04_data`                                    |
| decide who keeps a value: props, Model, shared or URL | `05_state`                                   |
| open a dialog, menu, select or tooltip                | `11_kit`, `05_state/30_popups-and-modals.ts` |
| build a form, choose or download a file               | `06_forms`                                   |
| touch the DOM, a canvas or a library that needs one   | `07_browser`                                 |
| add a page, a link or something in the URL            | `08_routing`                                 |
| change what the server sends                          | `09_server`                                  |
| write a test                                          | `10_testing`                                 |

What a function does is in its JSDoc: `grep -rn "dropPrevious" node_modules/effect/src/ui`. What the
parts of a dialog or select take is at the top of its file in `src/ui/kit`. Whole apps by Effect's own team: `cd "$(.claude/skills/effect-ui/examples.sh)"`. `domains` is closest
to ours (server, API, dialogs), `routing` has pages, `auth` signing in. Their file names differ.

## Where files go

- One folder per subject (`clan`, `progress`), with its `queries.ts`, and in `search.ts` what it keeps in
  the URL. `components` is for what several subjects use, `browser` wraps browser APIs, `server` never
  reaches the browser. Beside a component: `x.test.ts`, `x.cases.ts`.
- A page is `*-page.ts`: the build looks for that ending to load it early. A new one also goes in
  `routes.ts`, and in `app.ts` as a lazy page, in `prefetch` and in `view`. Its own queries go in
  `pageQueries` there, or `client.ts` and `main.ts` fail with an error that names neither.
- What every page imports, every visitor downloads. `routes.ts` and each `search.ts` are such files:
  write six words out rather than import the table they come from.
- What isn't on the screen at first can come later: `page`, `brokenPage`, `brokenPart` and `preloading` in
  `browser/page.ts`, see `CombatAchievements` in `profile/main-panel.ts`. What nobody misses when it can't
  be loaded is a `lazyPart`, see `DropRates` in `collection-log/item-grid.ts`, and code for a drawing goes
  through `loadCode`. Effect drops a click on a part whose code isn't there yet. `PressAgain` does it again
  once it is.
- A page that waits for its answers shows its own shape: `LoadingPage` in `layout`, also when the server
  gives up on them.
- On Cloudflare a request can't wait for what another one started. So nothing on the server outlives a
  request: no promise, cache or layer that several share.

## How it looks

- Colors, corners, shadows and text sizes are the names in `packages/ui/src/theme.css`. Tailwind draws
  nothing for any other name. Only the game's panels on profiles have a look of their own.
- Look in `packages/ui/src` before you make a part: buttons, fields, tabs, tooltips, notes, tables, pages,
  and `Loading`, `Nothing` and `NotLoaded` for what isn't there. All of them together: `testing/gallery.ts`.
- What only the site needs stays in `apps/site/src/components`. What the admin needs too moves over.
- A page is `containerClass` wide, its name is `text-page text-mark`, a list is one box with lines
  (`listClass`). A page that can't be shown is a `MessagePage`.
- A field has 16 px text on a phone, or an iPhone zooms in on it: `text-base md:text-sm`.

## Start the site and look at it

`pnpm dev` starts the site with a local API, a new Postgres and made-up players who have played for
weeks, and prints their addresses. `/api/local/login` logs in as "Example". Nothing leaves your
computer. `pnpm --filter @runeprofile/site dev:live` is the site on the **live API**: only to look.

- One component: its case at `/__workbench/<Component>/<case>`, with made-up answers.
- `pnpm look /Example "click:button=Raids"` takes a picture at 390 and at 1440 wide, and prints what the
  browser complained about. `FULL=1` for the whole page. The steps are at the top of
  `apps/site/scripts/steps.ts`.
- A finger can't hover: `tap:` instead of `click:` shows what it gets.
- `slow:/activities=3000` and `fail:/activities=500` are steps too: that API call is slow or broken from
  there on. Put `reload` after it to see it on a first visit.
- A second one next to it: give all three commands the same `PORT` and `DEVTOOLS_PORT`.
- The players are in `apps/api-next/src/testing/local/players.ts`. Something to show that nobody has? Add
  it there.

Look at a picture of what you changed. Tests missed a profile 150 px too tall, and names in black on black.

## Which test

| To know                                         | Write                                               | Example in `apps/site/src`    |
| ----------------------------------------------- | --------------------------------------------------- | ----------------------------- |
| what a rule gives                               | a test of the function                              | `clan/day-entries.test.ts`    |
| what messages do to the state                   | `Story`, and `Story.explore` when the order matters | `progress/orders.test.ts`     |
| what is shown for these props                   | `HtmlScene`                                         | `clan/spotlight.test.ts`      |
| what clicks, keys and answers of the API do     | `HtmlPlay`                                          | `search/search-page.test.ts`  |
| that it goes well in an odd state               | a case, nothing more                                | `clan/feed.cases.ts`          |
| that a page works with and without the server   | an entry in `PAGES`, types ask for it               | `testing/every-route.test.ts` |
| real focus, or taking over what the server sent | `HtmlPlay` with `// @vitest-environment happy-dom`  | `browser/early-press.test.ts` |
| something about the build, or requests at once  | a test of the built worker, with `freshSite`        | `../built/together.test.ts`   |
| sizes, scrolling, 3D, animations, CSS           | nothing here can: `pnpm look`                       |                               |

- Every Play and Scene checks the view after each step, and every case is mounted by a test. So give a
  component that shows a list or an answer cases for: many and repeated items, none, and `BROKEN`.
- `Story.explore` only sees the Model. What is in the URL or comes from a query stays as it was.
- Answers: `fakeApi` in `testing/fake-api.ts`, for whole pages with `exampleSite`. Names are "Example"
  and "The Pax", never real ones.
- Put the bug back once to see your test fail. A bug that stays for now is `it.effect.fails`.
- `play.fire` doesn't find who hears `pointerleave`: `leaving(element)` from `testing/leaving.ts` does.
- After changes to subscriptions, mounts or shared state: `pnpm --filter @runeprofile/site test:timings`.
  To what is loaded when, or to `main.ts`: `test:built`, which builds first.

## Read a timeline

A Play that fails prints what happened:

```text
#8 /ActivityFeed QueryChanged activities: Success
#11 /ActivityFeed Update RequestedMore (dom click)
    #12 FetchStarted ListActivities {"username":"Example"} (loadMore, /ActivityFeed)
```

That is: number, where (`…/Tips[cells]` is `Tips` with the key `cells`), what, and between brackets who
caused it. What is further in was caused by the line above it. Read it from below:

- Your click isn't there: nothing listened, or the handler returned `undefined`.
- `FetchStarted` without `QueryChanged`: the answer never came. `Failure`: broken, or a fake without it.
- All of it, renders too: `TestHost.formatTimeline(play.root.log())`.

## Ask the running page

`pnpm trace /Example click:tab=Quests` prints the messages of a click, while `pnpm dev` runs. It takes the
steps of `look`, and helps with:

- What did my click cause? `< #12` is the line it came from. One you didn't ask for stands out.
- What was made anew? `Unmounted` and `Mounted` after the click: look for a key, or `lazy` in a view.
- What came late? Two clicks in one trace, with `slow:` before the first and `slow:…=0` before the second.

It doesn't help when the page or the code already shows it, and what is never asked leaves no line.

## Mistakes we made

New props don't start a child again. It keeps its Model until its key changes:

```ts
TaskList(h, { props: { filters } }); // still scrolled down
TaskList(h, { key: Object.values(filters).join(), props: { filters } }); // from the top
```

Other args keep showing the last answer, right for a next page and wrong for another list:

```ts
activities: { query: ListActivities, args }                       // drops under "Pets"
activities: { query: ListActivities, args, dropPrevious: true }   // loading, then pets
```

Not there yet, none and broken are three things to show. `getOrElse(() => [])` makes them one:

```ts
!moments?.length && Spinner(h)                                // forever, in a quiet week
AsyncResult.isFailure(result) ? Sorry(h) : !moments ? Spinner(h) : moments.length === 0 ? None(h) : …
```

Siblings without a key are matched by place, so one that appears takes its neighbour's element:

```ts
h.div.children(story && Story(h, story), Title(h)); // the page jumps
h.div.children(story && Story(h, story).key("story"), Title(h).key("title"));
```

- `waiting` is only about asking again. A next page has its own state, `loaded.more._tag`, and can be `Failed`.
- Another period also needs `stepsBack: 0`: what belongs together is set together, with `$.set`.
- `Router.patchSearch` replaces the address. Back should undo a picked tab: `{ history: "push" }`.
- Back brings a Model as it was, but not the answer that it waited for, so `isBusy` stays true. A button or
  a dialog takes `restore: false`, a page `restore: (model) => ({ ...model, isBusy: false })`.
- A shortcut is silent while someone types or a dialog is open: `whileTyping`, `whileModal`.
- An event stops at the innermost element that handles it, and parts of the kit handle keys. So Escape
  for a whole part is a shortcut in `subscriptions`, as in `collection-log/log-view.ts`.
- A helper that takes children is `<R = never>(…)`. With only `<R>` the error shows up in `client.ts`.

## Bugs of Effect UI we work around, until an update fixes them

- 12478: `modal: true` on a dialog hangs the page under a password manager. Ours are `modal: "trap-focus"`
  with the class `holds-page`.
- 12454: "Try again" does nothing when the whole app failed, so `layout/error-page.ts` has plain links.
- `Autocomplete` says nothing when what was picked is already typed: end the labels of its items with `\n`.
- `server: false` works on an API query, but has no type: spread `inBrowser` from `api/site-client.ts`.
