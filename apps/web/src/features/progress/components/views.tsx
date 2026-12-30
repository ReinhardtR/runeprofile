import {
  COLLECTION_LOG_ITEMS,
  LEVELS_XP,
  MAX_SKILL_LEVEL,
  SKILLS,
  getLevelFromXP,
} from "@runeprofile/runescape";

import { LogCalendar } from "~/features/progress/components/calendar";
import {
  EventPicture,
  Hint,
  SmallItem,
} from "~/features/progress/components/icons";
import {
  Empty,
  Line,
  LongList,
  Section,
  SeriesRow,
} from "~/features/progress/components/lists";
import {
  DayRange,
  formatAmount,
  formatDay,
  formatDuration,
  formatFullDay,
  formatNumber,
  plural,
} from "~/features/progress/format";
import {
  NewSlot,
  Progress,
  ProgressEvent,
  Series,
  findLateGain,
  getGain,
  getItemRarity,
  getLevels,
  getSummary,
  getTop,
  getTotalAt,
  isInSection,
  isKnown,
  isWithin,
} from "~/features/progress/progress";
import { cn } from "~/shared/utils";

export type ViewProps = {
  progress: Progress;
  /** The days picked in the graph, or else the whole period. */
  range: DayRange;
  /** The id of what is in the graph. */
  selected: string;
  onSelect: (id: string) => void;
};

const TWO_COLUMNS = "grid items-start gap-4 md:grid-cols-2";
/** Fills the first column before the second. */
const SPLIT = "md:columns-2 md:gap-x-5";
const MORE_IN_ROWS = "mx-3 mb-2 mt-1";
const MORE_IN_LINES = "mt-3";
const NOTHING_HERE = <Empty>Nothing in these days.</Empty>;

/* ---------- XP ---------- */

export function XpView({
  progress,
  range,
  latest,
  selected,
  onSelect,
}: ViewProps & {
  /** The period up to today, to see how fast they go now. */
  latest: DayRange;
}) {
  const top = getTop(progress.skills, range);
  const idle = SKILLS.length - top.length;
  return (
    <>
      <Section title="Skills" count="XP gained" isFlush>
        {top.length > 0 ? (
          <LongList
            items={top}
            limit={SKILLS.length}
            phoneLimit={10}
            className={SPLIT}
            buttonClassName={MORE_IN_ROWS}
            render={({ series, gain }, className) => (
              <SeriesRow
                key={series.id}
                series={series}
                detail={<Levels {...getLevels(series, range)} />}
                value={`+${formatAmount(gain)}`}
                share={gain / top[0]!.gain}
                isSelected={selected === series.id}
                onSelect={() => onSelect(series.id)}
                className={className}
              />
            )}
          />
        ) : (
          <EmptyRows series={progress.xp} range={range} what="XP" />
        )}
        {top.length > 0 && idle > 0 && (
          <p className="mx-3 mb-2 mt-1 text-xs text-muted-foreground">
            {plural(idle, "skill")} not trained
          </p>
        )}
      </Section>
      <div className={TWO_COLUMNS}>
        <Milestones events={progress.events} range={range} />
        <NextLevels progress={progress} latest={latest} />
      </div>
    </>
  );
}

export const Levels = ({ before, after }: { before: number; after: number }) =>
  before < after ? (
    <span className="text-secondary-foreground">
      {before} → {after}
    </span>
  ) : (
    after
  );

const EmptyRows = ({
  series,
  range,
  what,
}: {
  series: Series;
  range: DayRange;
  what: string;
}) => (
  <p className="px-3 pb-3 text-sm text-muted-foreground">
    {isKnown(series, range) ? `No ${what} in these days.` : "Not tracked yet."}
  </p>
);

function Milestones({
  events,
  range,
}: {
  events: ProgressEvent[];
  range: DayRange;
}) {
  const skills = new Set<string>();
  const milestones = events
    .filter((event) => event.group === "milestone" && isWithin(event, range))
    // Newest first, so the first level of a skill is its highest.
    .filter(({ about, isLevel }) => {
      if (!about || !isLevel) return true;
      return !skills.has(about.id) && skills.add(about.id);
    })
    .sort((a, b) => b.weight - a.weight || b.day - a.day);
  return (
    <Section title="Milestones" count={milestones.length}>
      {milestones.length > 0 ? (
        <LongList
          items={milestones}
          limit={6}
          className="grid gap-y-2"
          buttonClassName={MORE_IN_LINES}
          render={(event) => (
            <Line
              key={event.key}
              icon={<EventPicture icon={event.icon} />}
              detail={formatDay(event.day)}
            >
              {event.text}
            </Line>
          )}
        />
      ) : (
        NOTHING_HERE
      )}
    </Section>
  );
}

/** With fewer days than this, how fast someone goes says too little. */
const MIN_DAYS_FOR_PACE = 7;

/** The next level to look forward to: any up to 90, then only 99. */
export function getNextLevel(
  skill: Series,
  progress: Progress,
  latest: DayRange,
) {
  const level = getLevelFromXP(skill.total);
  if (level >= MAX_SKILL_LEVEL) return undefined;
  const next = level >= 90 ? MAX_SKILL_LEVEL : level + 1;
  const xpLeft = LEVELS_XP[next - 1]! - skill.total;
  const { days, perDay } = getSummary(skill, latest);
  const hasPace =
    days >= MIN_DAYS_FOR_PACE && perDay > 0 && !findLateGain(progress, latest);
  const daysLeft = hasPace ? xpLeft / perDay : Infinity;
  const duration = formatDuration(daysLeft);
  return {
    level: next,
    xpLeft,
    daysLeft,
    text: duration ? `in ${duration}` : `${formatAmount(xpLeft)} XP to go`,
  };
}

function NextLevels({
  progress,
  latest,
}: {
  progress: Progress;
  latest: DayRange;
}) {
  const next = progress.skills
    .flatMap((skill) => {
      const next = getNextLevel(skill, progress, latest);
      return next ? [{ skill, ...next }] : [];
    })
    .sort(
      (a, b) =>
        // Two infinities would give NaN.
        (a.daysLeft === b.daysLeft ? 0 : a.daysLeft - b.daysLeft) ||
        a.xpLeft - b.xpLeft,
    )
    .slice(0, 6);
  return (
    <Section title="Next levels">
      {next.length > 0 ? (
        <div className="grid gap-y-2">
          {next.map(({ skill, level, text }) => (
            <Line
              key={skill.id}
              icon={<EventPicture icon={{ type: "skill", name: skill.id }} />}
              detail={text}
            >
              Level {level} {skill.label}
            </Line>
          ))}
        </div>
      ) : (
        <Empty>Every skill is 99.</Empty>
      )}
    </Section>
  );
}

/* ---------- kills ---------- */

export function KillsView({ progress, range, selected, onSelect }: ViewProps) {
  const top = getTop(progress.bosses, range);
  const drops = progress.events
    .filter((event) => event.value !== undefined && isWithin(event, range))
    .sort((a, b) => b.value! - a.value!);
  const slots = progress.log.newSlots.filter(
    (slot) =>
      isWithin(slot, range) &&
      (isInSection(slot, "Bosses") || isInSection(slot, "Raids")),
  );
  return (
    <>
      <Section title="Bosses" count="kills" isFlush>
        {top.length > 0 ? (
          <LongList
            items={top}
            limit={24}
            phoneLimit={10}
            className={SPLIT}
            buttonClassName={MORE_IN_ROWS}
            render={({ series, gain }, className) => (
              <SeriesRow
                key={series.id}
                series={series}
                detail={`${formatNumber(getTotalAt(series, range.to))} in total`}
                value={`+${formatNumber(gain)}`}
                share={gain / top[0]!.gain}
                isSelected={selected === series.id}
                onSelect={() => onSelect(series.id)}
                className={className}
              />
            )}
          />
        ) : (
          <EmptyRows series={progress.kills} range={range} what="boss kills" />
        )}
      </Section>
      <div className={TWO_COLUMNS}>
        <Section title="Best drops" count={drops.length}>
          {drops.length > 0 ? (
            <LongList
              items={drops}
              limit={6}
              className="grid gap-y-2"
              buttonClassName={MORE_IN_LINES}
              render={(event) => (
                <Hint
                  key={event.key}
                  lines={[
                    event.text,
                    `${formatNumber(event.value!)} gp`,
                    formatFullDay(event.day),
                  ]}
                >
                  <Line
                    icon={<EventPicture icon={event.icon} />}
                    detail={formatAmount(event.value!)}
                    isHighlighted
                  >
                    {event.text}
                  </Line>
                </Hint>
              )}
            />
          ) : (
            NOTHING_HERE
          )}
        </Section>
        <Section title="New boss slots" count={slots.length}>
          {slots.length > 0 ? (
            <LongList
              items={slots}
              limit={6}
              className="grid gap-y-2"
              buttonClassName={MORE_IN_LINES}
              render={(slot) => (
                <SlotHint key={slot.itemId} slot={slot}>
                  <Line
                    icon={<SmallItem itemId={slot.itemId} />}
                    detail={formatDay(slot.day)}
                  >
                    {slot.name}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {slot.page}
                    </span>
                  </Line>
                </SlotHint>
              )}
            />
          ) : (
            NOTHING_HERE
          )}
        </Section>
      </div>
    </>
  );
}

const formatOdds = (oneIn: number | undefined) =>
  oneIn === undefined ? undefined : `1 in ${formatNumber(oneIn)}`;

const SlotHint = ({
  slot,
  children,
}: {
  slot: NewSlot;
  children: React.ReactElement;
}) => (
  <Hint
    lines={[
      slot.name,
      slot.page,
      formatOdds(slot.oneIn),
      formatFullDay(slot.day),
    ]}
  >
    {children}
  </Hint>
);

/* ---------- collection log ---------- */

const RARE = 1000;
/** More common than this, the odds say little. */
const WORTH_SHOWING = 100;

export function LogView({
  progress: { log, today },
  range,
  selection,
  selected,
  onSelect,
  onSelectDays,
}: ViewProps & {
  selection: DayRange | null;
  onSelectDays: (range: DayRange) => void;
}) {
  const inRange = log.newSlots.filter((slot) => isWithin(slot, range));
  return (
    <>
      <LogCalendar
        newSlots={log.newSlots.filter((slot) => isInSection(slot, selected))}
        today={today}
        firstDay={log.all.since ?? today}
        selection={selection}
        onSelect={onSelectDays}
      />
      <div className={TWO_COLUMNS}>
        <Section title="Sections" count="slots" isFlush>
          {log.sections.map((section) => {
            const total = getTotalAt(section, range.to);
            const gain = getGain(section, range);
            return (
              <SeriesRow
                key={section.id}
                series={section}
                detail={
                  gain > 0 && (
                    <span className="text-secondary-foreground">
                      +{formatNumber(gain)}
                    </span>
                  )
                }
                value={
                  <>
                    {total}
                    <span className="font-normal text-muted-foreground">
                      /{section.max}
                    </span>
                  </>
                }
                share={total / section.max!}
                isSelected={selected === section.id}
                onSelect={() => onSelect(section.id)}
              />
            );
          })}
        </Section>
        <AlmostFinished pages={log.pages} />
      </div>
      <NewSlots slots={inRange.filter((slot) => isInSection(slot, selected))} />
      <div className={TWO_COLUMNS}>
        <FinishedPages pages={log.pages} range={range} />
        <RarestSlots slots={inRange} />
      </div>
    </>
  );
}

const MAX_MISSING = 5;
const MAX_MISSING_ON_PHONE = 3;
const MAX_PAGES = 25;

function AlmostFinished({ pages }: { pages: Progress["log"]["pages"] }) {
  const almost = pages
    .filter(
      ({ missing, total }) => missing.length > 0 && missing.length < total,
    )
    .sort((a, b) => a.missing.length - b.missing.length || b.total - a.total)
    .slice(0, MAX_PAGES);
  return (
    <Section title="Almost finished" isFlush>
      {almost.length === 0 && (
        <p className="px-3 pb-3 text-sm text-muted-foreground">
          No pages started yet.
        </p>
      )}
      <LongList
        items={almost}
        limit={5}
        buttonClassName={MORE_IN_ROWS}
        render={({ name, total, missing }) => (
          <div
            key={name}
            className="flex min-h-9 items-center gap-x-3 px-3 py-1.5 text-sm"
          >
            <span className="flex min-w-0 flex-1 items-baseline gap-x-2">
              <span className="truncate">{name}</span>
              <span className="text-xs text-muted-foreground">
                {total - missing.length}/{total}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-x-1.5 text-xs text-muted-foreground">
              needs
              {missing.slice(0, MAX_MISSING).map((itemId, index) => (
                <MissingItem
                  key={itemId}
                  itemId={itemId}
                  className={cn(
                    index >= MAX_MISSING_ON_PHONE && "max-md:hidden",
                  )}
                />
              ))}
              <More
                count={missing.length - MAX_MISSING}
                className="max-md:hidden"
              />
              <More
                count={missing.length - MAX_MISSING_ON_PHONE}
                className="md:hidden"
              />
            </span>
          </div>
        )}
      />
    </Section>
  );
}

const More = ({ count, className }: { count: number; className: string }) =>
  count > 0 && <span className={className}>+{count}</span>;

const MissingItem = ({
  itemId,
  className,
}: {
  itemId: number;
  className?: string;
}) => (
  <Hint
    lines={[COLLECTION_LOG_ITEMS[itemId], formatOdds(getItemRarity(itemId))]}
  >
    <span className={className}>
      <SmallItem itemId={itemId} />
    </span>
  </Hint>
);

function NewSlots({ slots }: { slots: NewSlot[] }) {
  return (
    <Section title="New slots" count={slots.length}>
      {slots.length > 0 ? (
        <LongList
          items={slots}
          limit={12}
          phoneLimit={6}
          className="grid gap-x-7 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3"
          buttonClassName={MORE_IN_LINES}
          render={(slot, className) => (
            <SlotHint key={slot.itemId} slot={slot}>
              <div className={cn("flex items-center gap-x-2.5", className)}>
                <SmallItem itemId={slot.itemId} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{slot.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {slot.page}
                    {slot.oneIn && slot.oneIn >= WORTH_SHOWING && (
                      <>
                        {" · "}
                        <span
                          className={cn(
                            slot.oneIn >= RARE && "text-osrs-yellow",
                          )}
                        >
                          {formatOdds(slot.oneIn)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">
                  {formatDay(slot.day)}
                </span>
              </div>
            </SlotHint>
          )}
        />
      ) : (
        NOTHING_HERE
      )}
    </Section>
  );
}

function FinishedPages({
  pages,
  range,
}: {
  pages: Progress["log"]["pages"];
  range: DayRange;
}) {
  const finished = pages
    .flatMap(({ finished, ...page }) =>
      finished ? [{ ...page, ...finished }] : [],
    )
    .sort((a, b) => b.day - a.day);
  return (
    <Section
      title="Finished pages"
      count={`${finished.length} of ${pages.length}`}
    >
      {finished.length > 0 ? (
        <LongList
          items={finished}
          limit={6}
          className="grid gap-y-2"
          buttonClassName={MORE_IN_LINES}
          render={({ name, itemId, day, isOld }) => (
            <Line
              key={name}
              icon={<SmallItem itemId={itemId} />}
              detail={
                isOld ? (
                  "before we tracked"
                ) : (
                  <span
                    className={cn(
                      isWithin({ day }, range) && "text-secondary-foreground",
                    )}
                  >
                    {formatFullDay(day)}
                  </span>
                )
              }
            >
              {name}
            </Line>
          )}
        />
      ) : (
        <Empty>None yet.</Empty>
      )}
    </Section>
  );
}

function RarestSlots({ slots }: { slots: NewSlot[] }) {
  const rarest = slots
    .filter((slot) => slot.oneIn)
    .sort((a, b) => b.oneIn! - a.oneIn!)
    .slice(0, 6);
  return (
    <Section title="Rarest new slots">
      {rarest.length > 0 ? (
        <div className="grid gap-y-2">
          {rarest.map((slot) => (
            <SlotHint key={slot.itemId} slot={slot}>
              <Line
                icon={<SmallItem itemId={slot.itemId} />}
                detail={formatOdds(slot.oneIn)}
                isHighlighted
              >
                {slot.name}
              </Line>
            </SlotHint>
          ))}
        </div>
      ) : (
        NOTHING_HERE
      )}
    </Section>
  );
}
