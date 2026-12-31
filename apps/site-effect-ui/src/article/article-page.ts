import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema, type View } from "effect/ui";
import { Html, type HtmlHead } from "effect/ui/html";

import { Footer } from "../layout/footer.ts";
import { Header } from "../layout/header.ts";

const Message = UiSchema.TaggedEnum({
  ScrolledTo: { sectionId: Schema.String },
});
type Message = typeof Message.Type;

export interface ArticleSection {
  readonly id: string;
  readonly title: string;
  readonly content: (h: Html.H<Message>) => View.Input<Message>;
}

// Between the sticky header and a third of the way down.
const READING_AREA = "-96px 0px -66% 0px";

/** The topmost heading of those that just came into the reading area. */
const readHeadings = (headings: Iterable<Element>) =>
  Stream.callback<string>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new IntersectionObserver(
          (entries) => {
            const [topmost] = entries
              .filter(({ isIntersecting }) => isIntersecting)
              .sort(
                (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
              );
            if (topmost) Queue.offerUnsafe(queue, topmost.target.id);
          },
          { rootMargin: READING_AREA },
        );
        for (const heading of headings) observer.observe(heading);
        return observer;
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    ),
  );

const WatchHeadings = Mount.makeStream(
  "WatchHeadings",
  {},
  (article: Element) => readHeadings(article.querySelectorAll("h2[id]")),
);

const Contents = (
  h: Html.H<Message>,
  sections: ReadonlyArray<ArticleSection>,
) =>
  h.details
    .class("mb-10 rounded-lg border border-border bg-card px-4 lg:hidden")
    .children(
      h.summary
        .class(
          "cursor-pointer list-none py-3 font-semibold text-secondary-foreground [&::-webkit-details-marker]:hidden",
        )
        .children("Table of Contents"),
      h.ul
        .class("mb-3 space-y-2")
        .children(
          sections.map(({ id, title }) =>
            h.li
              .key(id)
              .children(
                h.a
                  .attr("href", `#${id}`)
                  .class(
                    "text-muted-foreground transition-colors hover:text-secondary-foreground",
                  )
                  .children(title),
              ),
          ),
        ),
    );

const OnThisPage = (
  h: Html.H<Message>,
  options: {
    readonly sections: ReadonlyArray<ArticleSection>;
    readonly activeId: string;
  },
) =>
  h.nav.class("sticky top-24").children(
    h.p
      .class(
        "mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground",
      )
      .children("On this page"),
    h.ul.class("border-l border-border").children(
      options.sections.map(({ id, title }) =>
        h.li.key(id).children(
          h.a
            .attr("href", `#${id}`)
            .class(
              "-ml-px block border-l py-1.5 pl-4 text-sm transition-colors",
              id === options.activeId
                ? "border-primary font-medium text-secondary-foreground"
                : "border-transparent text-muted-foreground hover:border-border hover:text-secondary-foreground",
            )
            .children(title),
        ),
      ),
    ),
  );

/** A page that is one long text, with links to its parts on the side. */
export const articlePage = (options: {
  readonly name: string;
  readonly title: string;
  readonly intro: string;
  readonly lastUpdated?: string;
  readonly head: ReadonlyArray<HtmlHead.Entry>;
  readonly sections: ReadonlyArray<ArticleSection>;
}) => {
  const { sections } = options;
  return Html.component({
    name: options.name,
    model: Schema.Struct({ activeId: Schema.String }),
    message: Message,
    restore: false,
  }).make({
    init: () => ({ activeId: sections[0]?.id ?? "" }),
    update: { ScrolledTo: (_, { sectionId }) => ({ activeId: sectionId }) },
    head: () => options.head,
    view: (h, { activeId }) =>
      h.div.children(
        Header(h, {}),
        h.main
          .class("container mx-auto max-w-6xl px-4 py-10 lg:py-14")
          .children(
            h.header
              .class("mb-10")
              .children(
                h.h1
                  .class(
                    "text-4xl font-extrabold tracking-tight text-secondary-foreground",
                  )
                  .children(options.title),
                h.p
                  .class("mt-3 max-w-2xl text-lg text-muted-foreground")
                  .children(options.intro),
                options.lastUpdated &&
                  h.p
                    .class("mt-3 text-sm text-muted-foreground")
                    .children(`Last updated: ${options.lastUpdated}`),
              ),
            Contents(h, sections),
            h.div
              .class("lg:grid lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-12")
              .children(
                h.article
                  .class("min-w-0 max-w-3xl")
                  .onMount(
                    Mount.map(WatchHeadings(), (sectionId) =>
                      Message.ScrolledTo({ sectionId }),
                    ),
                  )
                  .children(
                    sections.map(({ id, title, content }) =>
                      h.section
                        .key(id)
                        .class("mb-14 scroll-mt-24")
                        .children(
                          h.h2
                            .id(id)
                            .class(
                              "mb-4 mt-8 scroll-mt-24 border-b border-border pb-2 text-2xl font-bold tracking-tight text-primary first:mt-0",
                            )
                            .children(title),
                          content(h),
                        ),
                    ),
                  ),
                h.aside
                  .class("hidden lg:block")
                  .children(OnThisPage(h, { sections, activeId })),
              ),
          ),
        Footer(h),
      ),
  });
};
