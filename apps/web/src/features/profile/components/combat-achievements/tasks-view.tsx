import { useVirtualizer } from "@tanstack/react-virtual";
import { FilterIcon } from "lucide-react";
import React from "react";

import {
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_TASK_TYPES,
  COMBAT_ACHIEVEMENT_TIERS,
  CombatAchievementTask,
  getCombatAchievementTaskPoints,
} from "@runeprofile/runescape";

import CombatAchievementTierIcons from "~/core/assets/combat-achievement-tier-icons.json";
import CollapseIcon from "~/core/assets/misc/ca-collapse.png";
import ExpandIcon from "~/core/assets/misc/ca-expand.png";
import { CaFilters } from "~/features/profile/search";
import { CombatAchievementProgress } from "~/features/profile/utils/combat-achievements";
import { GameIcon } from "~/shared/components/icons";
import { ScrollArea, Select } from "~/shared/components/osrs";
import { cn } from "~/shared/utils";

const ALL_OPTION = { value: "all", label: "All" };

const TIER_OPTIONS = [
  ALL_OPTION,
  ...COMBAT_ACHIEVEMENT_TIERS.map((tier) => ({
    value: String(tier.id),
    label: tier.name,
  })),
];

const TYPE_OPTIONS = [
  ALL_OPTION,
  ...COMBAT_ACHIEVEMENT_TASK_TYPES.map((type) => ({
    value: type,
    label: type,
  })),
] as { value: CaFilters["type"]; label: string }[];

const MONSTER_OPTIONS = [
  ALL_OPTION,
  ...[...new Set(COMBAT_ACHIEVEMENT_TASKS.map((task) => task.monster))]
    .sort()
    .map((monster) => ({ value: monster, label: monster })),
];

const COMPLETION_OPTIONS: { value: CaFilters["completion"]; label: string }[] =
  [
    { value: "all", label: "All" },
    { value: "completed", label: "Complete" },
    { value: "incomplete", label: "Incomplete" },
  ];

export function TasksView({
  progress,
  filters,
  onFiltersChange,
}: {
  progress: CombatAchievementProgress;
  filters: CaFilters;
  onFiltersChange: (filters: Partial<CaFilters>) => void;
}) {
  const [areFiltersOpen, setAreFiltersOpen] = React.useState(false);
  const { tierId, type, monster, completion } = filters;
  const activeFilterCount = [
    tierId !== 0,
    type !== "all",
    monster !== "all",
    completion !== "all",
  ].filter(Boolean).length;

  const tasks = React.useMemo(
    () =>
      progress.tasks
        .filter(
          (task) =>
            (tierId === 0 || task.tierId === tierId) &&
            (type === "all" || task.type === type) &&
            (monster === "all" || task.monster === monster) &&
            (completion === "all" ||
              progress.completed.has(task.index) ===
                (completion === "completed")),
        )
        .sort(
          (a, b) => a.tierId - b.tierId || a.monster.localeCompare(b.monster),
        ),
    [progress, tierId, type, monster, completion],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-osrs-border @xl:flex-row">
      <button
        type="button"
        aria-expanded={areFiltersOpen}
        onClick={() => setAreFiltersOpen((isOpen) => !isOpen)}
        className="mx-1.5 my-1 flex h-7 shrink-0 cursor-pointer items-center justify-center gap-x-1.5 rounded-sm border-2 border-black bg-black/60 text-[17px] leading-none hover:text-osrs-white @xl:hidden"
      >
        <FilterIcon className="size-3.5" />
        Filters{activeFilterCount > 0 && ` (${activeFilterCount})`}
      </button>

      <div
        className={cn(
          "shrink-0 grid-cols-2 content-start gap-x-2 gap-y-2 p-1.5 pl-2 @xl:grid @xl:w-[140px] @xl:grid-cols-1 @xl:gap-y-4 @xl:border-r @xl:border-osrs-border",
          areFiltersOpen ? "grid" : "hidden",
        )}
      >
        <h3 className="hidden pt-1 text-center font-bold leading-none @xl:block">
          Filters
        </h3>
        <FilterField label="Tier">
          <Select
            aria-label="Tier"
            value={tierId === 0 ? "all" : String(tierId)}
            onValueChange={(value) =>
              onFiltersChange({ tierId: value === "all" ? 0 : Number(value) })
            }
            options={TIER_OPTIONS}
          />
        </FilterField>
        <FilterField label="Type">
          <Select
            aria-label="Type"
            value={type}
            onValueChange={(value) => onFiltersChange({ type: value })}
            options={TYPE_OPTIONS}
          />
        </FilterField>
        <FilterField label="Monster">
          <Select
            aria-label="Monster"
            value={monster}
            onValueChange={(value) => onFiltersChange({ monster: value })}
            options={MONSTER_OPTIONS}
          />
        </FilterField>
        <FilterField label="Completed">
          <Select
            aria-label="Completed"
            value={completion}
            onValueChange={(value) => onFiltersChange({ completion: value })}
            options={COMPLETION_OPTIONS}
          />
        </FilterField>
        {activeFilterCount > 0 && (
          <button
            type="button"
            className="col-span-full h-7 cursor-pointer rounded-sm border-2 border-black bg-black/60 text-[17px] leading-none hover:text-osrs-white"
            onClick={() =>
              onFiltersChange({
                tierId: 0,
                type: "all",
                monster: "all",
                completion: "all",
              })
            }
          >
            Clear filters
          </button>
        )}
      </div>

      <TaskList
        // Remounted per filter, so results start at the first one.
        key={[tierId, type, monster, completion].join()}
        tasks={tasks}
        completed={progress.completed}
      />
    </div>
  );
}

function FilterField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-y-0.5">
      <span className="text-[15px] leading-none">{label}:</span>
      {children}
    </div>
  );
}

function TaskList({
  tasks,
  completed,
}: {
  tasks: CombatAchievementTask[];
  completed: Set<number>;
}) {
  const [expandedIndex, setExpandedIndex] = React.useState<number | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  // Rows report their own height through measureElement, both when they expand
  // and when a narrower panel wraps their text. Never call measure() for that:
  // it throws every height away, and rows that didn't change size don't report
  // again, which left them overlapping.
  const virtualizer = useVirtualizer({
    count: tasks.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (i) => tasks[i].index,
    estimateSize: () => 52,
    overscan: 12,
  });

  return (
    <ScrollArea className="min-h-0" scrollRef={scrollRef}>
      {tasks.length === 0 ? (
        <p className="py-8 text-center text-lg text-osrs-gray">
          No tasks found
        </p>
      ) : (
        <div
          className="relative w-full"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map(({ index, key, start }) => {
            const task = tasks[index];
            const isExpanded = expandedIndex === task.index;
            return (
              <div
                key={key}
                ref={virtualizer.measureElement}
                data-index={index}
                className="absolute inset-x-0 top-0"
                style={{ transform: `translateY(${start}px)` }}
              >
                <TaskRow
                  task={task}
                  isStriped={index % 2 === 0}
                  isCompleted={completed.has(task.index)}
                  isExpanded={isExpanded}
                  onToggle={() =>
                    setExpandedIndex(isExpanded ? null : task.index)
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </ScrollArea>
  );
}

function TaskRow({
  task,
  isStriped,
  isCompleted,
  isExpanded,
  onToggle,
}: {
  task: CombatAchievementTask;
  isStriped: boolean;
  isCompleted: boolean;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const points = getCombatAchievementTaskPoints(task);

  return (
    <button
      type="button"
      aria-expanded={isExpanded}
      onClick={onToggle}
      className={cn(
        "group flex w-full cursor-pointer gap-x-2 border-b border-osrs-border/30 px-2 py-1 text-left outline-none hover:bg-white/10 focus-visible:bg-white/10",
        isExpanded ? "bg-white/[0.08]" : isStriped && "bg-white/[0.03]",
      )}
    >
      <span className="flex h-[42px] shrink-0 items-center gap-x-2">
        <img
          src={isExpanded ? CollapseIcon : ExpandIcon}
          alt=""
          className="size-[18px] object-contain [image-rendering:pixelated] group-hover:brightness-125"
        />
        <GameIcon
          src={
            CombatAchievementTierIcons[
              String(task.tierId) as keyof typeof CombatAchievementTierIcons
            ]
          }
          alt=""
          size={32}
        />
      </span>
      <span className="flex min-w-0 flex-col justify-center">
        <span
          className={cn(
            "text-[19px] leading-tight",
            isCompleted ? "text-osrs-green" : "text-osrs-light-gray",
          )}
        >
          {task.name}
        </span>
        <TaskDetail label="Monster" value={task.monster} />
        {isExpanded && (
          <span className="mt-1 flex flex-col gap-y-1">
            <TaskDetail
              label="Type"
              value={`${task.type} (+${points} ${points === 1 ? "point" : "points"})`}
            />
            <TaskDetail label="Description" value={task.description} />
          </span>
        )}
      </span>
    </button>
  );
}

function TaskDetail({ label, value }: { label: string; value: string }) {
  return (
    <span className="text-[16px] leading-tight">
      {label}: <span className="text-osrs-white">{value}</span>
    </span>
  );
}
