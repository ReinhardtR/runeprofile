import { Heart } from "lucide-react";

import { PATREON_LINK } from "~/core/constants";
import { Button } from "~/shared/components/ui/button";

export function SupportButton() {
  return (
    <Button className="mt-4 w-52" size="lg" variant="secondary" asChild>
      <a
        href={PATREON_LINK}
        target="_blank"
        rel="noreferrer"
        className="no-underline"
      >
        <Heart className="mr-2 size-5" />
        Support on Patreon
      </a>
    </Button>
  );
}
