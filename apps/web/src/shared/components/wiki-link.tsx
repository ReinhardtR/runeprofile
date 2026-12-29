import { wikiUrl } from "~/shared/utils";

/** The name of something in the game, linked to its wiki page. */
export function WikiLink({ name }: { name: string }) {
  return (
    <a
      href={wikiUrl(name)}
      target="_blank"
      rel="noreferrer"
      className="text-secondary-foreground hover:underline"
    >
      {name}
    </a>
  );
}
