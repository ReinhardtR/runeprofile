import { Select as BaseSelect } from "@base-ui/react/select";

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
          "osrs-text osrs-well flex h-5 w-full cursor-pointer items-center text-osrs-orange outline-none hover:text-osrs-white focus-visible:text-osrs-white",
          className,
        )}
      >
        <BaseSelect.Value className="flex-1 truncate px-1 text-center" />
        <BaseSelect.Icon className="osrs-scroll-down">{null}</BaseSelect.Icon>
      </BaseSelect.Trigger>

      <BaseSelect.Portal>
        <BaseSelect.Positioner
          alignItemWithTrigger={false}
          side="bottom"
          sideOffset={1}
          className="z-50"
          style={{ width: "var(--anchor-width)" }}
        >
          <BaseSelect.Popup className="osrs-text osrs-well !bg-[#1c1c1b] text-osrs-orange outline-none">
            <ScrollArea className="max-h-[220px]">
              <BaseSelect.List>
                {options.map((option) => (
                  <BaseSelect.Item
                    key={option.value}
                    value={option.value}
                    className="cursor-pointer px-1.5 py-[3px] outline-none data-[highlighted]:bg-white/10 data-[selected]:text-osrs-white"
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
