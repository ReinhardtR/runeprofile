import type { HtmlLocator } from "effect/ui/html/testing";
import type { Locator } from "effect/ui/testing";

type Node = Locator.Node;
type Control = HtmlLocator.AccessibleElement<Node>;

const CONTROLS = new Set(
  (
    "button checkbox combobox link listbox menuitem menuitemcheckbox " +
    "menuitemradio option radio searchbox slider spinbutton switch tab textbox"
  ).split(" "),
);

/** Site code to fix. An entry goes out with its fix. */
const KNOWN = [
  // The results of a search have no name: search-dialog.ts and page-select.ts.
  'a listbox has no name. Give it text or an aria-label: <div class="max-h-[300px] overflow-y-auto overflow-x-hidden">',
  // An open filter: components/game-select.ts.
  'a listbox has no name. Give it text or an aria-label: <div class="">',
  // Which items a page still needs: progress/log-view.ts.
  'a button has no name. Give it text or an aria-label: <button class="text-left',
  // Leaderboards that couldn't be loaded: home/leaderboards.ts.
  'nothing is loading, but this says so: <div class="animate-pulse rounded-full bg-white/[0.07]',
  // Each list of icons and colors starts with one: customize/choices.ts.
  'a small screen shows more than one button "None"',
  'a large screen shows more than one button "None"',
  // Each player's day in the feed of a clan: clan/player-day.ts.
  'a small screen shows more than one button "Show 4 more"',
  'a large screen shows more than one button "Show 4 more"',
];

const describe = (node: Node) =>
  `<${node.tag} class="${classesOf(node).join(" ")}">`;

const classesOf = ({ attrs, props }: Node) => {
  const classes = attrs?.["class"] ?? props?.["className"];
  return typeof classes === "string" ? classes.split(" ") : [];
};

/** Tests know nothing of styles. These are the classes that hide something. */
const HIDDEN = {
  "a small screen": (classes: ReadonlyArray<string>) =>
    classes.some((name) => /^(max-\w+:)?hidden$/.test(name)),
  "a large screen": (classes: ReadonlyArray<string>) =>
    classes.some((name) => /^@?(sm|md|lg|xl|2xl):hidden$/.test(name)) ||
    (classes.includes("hidden") &&
      !classes.some((name) =>
        /^@?(sm|md|lg|xl|2xl):(flex|grid|block|inline)/.test(name),
      )),
};

const isLoading = (node: Node) =>
  node.attrs?.["aria-busy"] === "true" ||
  classesOf(node).some((name) => /^animate-(pulse|spin)$/.test(name));

const shownOn = (
  root: Node,
  isHidden: (classes: ReadonlyArray<string>) => boolean,
) => {
  const shown = new Set<Node>();
  const visit = (node: Node) => {
    if (isHidden(classesOf(node))) return;
    shown.add(node);
    node.children?.forEach(visit);
  };
  visit(root);
  return shown;
};

/**
 * Links may be there twice when they go to one place. A button that Tab skips
 * only explains something, such as a badge.
 */
const isSameControl = (one: Control, other: Control) =>
  one.role === other.role &&
  one.name === other.name &&
  (one.role !== "button" || one.node.attrs?.["tabindex"] !== "-1") &&
  (one.role !== "link" ||
    one.node.attrs?.["href"] !== other.node.attrs?.["href"]);

/** What is wrong with a view, whatever it is about. */
export const problemsIn = (
  root: Node,
  elements: ReadonlyArray<Control>,
  isSettled: boolean,
): ReadonlyArray<string> => {
  const controls = elements.filter(({ role }) => CONTROLS.has(role));
  const problems = controls
    .filter(({ name }) => name === "")
    .map(
      ({ node, role }) =>
        `a ${role} has no name. Give it text or an aria-label: ${describe(node)}`,
    );

  for (const [size, isHidden] of Object.entries(HIDDEN)) {
    const shown = shownOn(root, isHidden);
    const visible = controls.filter(
      ({ node, name }) => name !== "" && shown.has(node),
    );
    visible.forEach((control, index) => {
      if (
        visible.slice(0, index).some((other) => isSameControl(control, other))
      ) {
        problems.push(
          `${size} shows more than one ${control.role} "${control.name}". Say in the name what each is about.`,
        );
      }
    });
    const loading = isSettled && [...shown].find(isLoading);
    if (loading) {
      problems.push(
        `nothing is loading, but this says so: ${describe(loading)}. Did a query fail?`,
      );
    }
  }
  return [...new Set(problems)].filter(
    (problem) => !KNOWN.some((known) => problem.startsWith(known)),
  );
};
