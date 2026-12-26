import { Select as BaseSelect } from "@base-ui/react/select";

import { usePanelTheme } from "~/shared/components/osrs/panel-theme";
import { ScrollArea } from "~/shared/components/osrs/scroll-area";
import { cn } from "~/shared/utils";

type SelectProps<T extends string> = {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  className?: string;
  "aria-label"?: string;
};

export function Select<T extends string>({
  value,
  onValueChange,
  options,
  className,
  "aria-label": ariaLabel,
}: SelectProps<T>) {
  // The list opens outside the panel, so it has to bring the theme along.
  const theme = usePanelTheme();
  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      items={options}
    >
      <BaseSelect.Trigger
        aria-label={ariaLabel}
        className={cn(
          "flex h-[26px] w-full cursor-pointer items-stretch border border-osrs-border bg-black/20 font-runescape text-[17px] leading-6 text-osrs-orange outline-none [text-shadow:none] hover:brightness-125 focus-visible:brightness-125",
          className,
        )}
      >
        <BaseSelect.Value className="flex-1 truncate pl-2 text-center" />
        <BaseSelect.Icon className="osrs-scroll-down !h-full">
          {null}
        </BaseSelect.Icon>
      </BaseSelect.Trigger>

      <BaseSelect.Portal>
        <BaseSelect.Positioner
          alignItemWithTrigger={false}
          side="bottom"
          sideOffset={1}
          className="z-50"
          style={{ width: "var(--anchor-width)" }}
        >
          <BaseSelect.Popup
            data-panel-theme={theme}
            className="border border-osrs-border bg-[#1f1f1f] font-runescape text-[17px] leading-tight text-osrs-orange outline-none"
          >
            <ScrollArea className="max-h-[220px]">
              <BaseSelect.List>
                {options.map((option) => (
                  <BaseSelect.Item
                    key={option.value}
                    value={option.value}
                    className="cursor-pointer px-2 py-[3px] outline-none data-[highlighted]:bg-white/15 data-[selected]:text-osrs-white"
                  >
                    <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                  </BaseSelect.Item>
                ))}
              </BaseSelect.List>
            </ScrollArea>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
