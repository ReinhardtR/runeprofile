import { PATREON_LINK } from "~/core/constants";
import { PatreonIcon } from "~/shared/components/icons";
import { Button } from "~/shared/components/ui/button";

export function SupportButton() {
  return (
    <Button className="mt-4 w-52 px-4" size="lg" variant="outline" asChild>
      <a
        href={PATREON_LINK}
        target="_blank"
        rel="noreferrer"
        className="no-underline"
      >
        <PatreonIcon className="mr-2 size-5 shrink-0" />
        Support on Patreon
      </a>
    </Button>
  );
}
