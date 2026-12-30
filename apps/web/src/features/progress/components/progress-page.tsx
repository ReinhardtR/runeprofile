import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import React from "react";

import { MAX_SKILL_LEVEL } from "@runeprofile/runescape";

import type { ProfileProgress } from "~/core/api";
import {
  ChartDot,
  ChartIcon,
  ProgressChart,
} from "~/features/progress/components/chart";
import {
  EventPicture,
  KILLS_ICON,
  Picture,
  SeriesIcon,
  SmallItem,
  XP_ICON,
  getAccountTypeIcon,
} from "~/features/progress/components/icons";
import {
  KillsView,
  Levels,
  LogView,
  XpView,
  getNextLevel,
} from "~/features/progress/components/views";
import {
  DayRange,
  formatAmount,
  formatAverage,
  formatDay,
  formatFullDay,
  formatLongDay,
  formatMonth,
  formatNumber,
  formatRange,
  plural,
} from "~/features/progress/format";
import {
  ALL,
  PERIODS,
  PeriodKind,
  Progress,
  Series,
  findLateGain,
  getBacklog,
  getGain,
  getLevels,
  getPeriod,
  getStepsBack,
  getSummary,
  getTop,
  getTotalAt,
  isInSection,
  isKnown,
  isWithin,
  toProgress,
} from "~/features/progress/progress";
import { ProgressSearch, ProgressView } from "~/features/progress/search";
import { SupporterName } from "~/features/supporter";
import { PlayerPortrait } from "~/shared/model/player-portrait";
import {
  COLLECTION_LOG_RANKS,
  cn,
  formatRelativeTime,
  getCollectionLogRankIcon,
} from "~/shared/utils";

/** What a player gained over time, and when. */
export function ProgressPage({
  data,
  search,
  updateSearch,
}: {
  data: ProfileProgress;
  search: ProgressSearch;
  updateSearch: (updates: ProgressSearch) => void;
}) {
  const progress = React.useMemo(() => toProgress(data), [data]);
  const view = search.view ?? "xp";
  const kind = search.period ?? "month";

  const [stepsBack, setStepsBack] = React.useState(0);
  // Days picked in the graph or the calendar. Everything below is then only
  // about those.
  const [selection, setSelection] = React.useState<DayRange | null>(null);
  const period = getPeriod(progress, kind, stepsBack);
  const range = selection ?? period;

  const { all, parts } = getSeries(progress, view);
  const series = parts.find(({ id }) => id === search.show) ?? all;

  const chartRef = React.useRef<HTMLElement>(null);
  const show = (id: string) => {
    updateSearch({ show: id === series.id || id === ALL ? undefined : id });
    const chart = chartRef.current;
    if (chart && chart.getBoundingClientRect().top < 0) {
      chart.scrollIntoView({ block: "start" });
    }
  };
  const toggleDays = (days: DayRange) =>
    setSelection((current) =>
      current?.from === days.from && current.to === days.to ? null : days,
    );

  const viewProps = {
    progress,
    range,
    selected: series.id,
    onSelect: show,
  };

  return (
    <main className="mx-auto min-h-screen w-full max-w-[1140px] px-4 pb-16 pt-4 tabular-nums">
      <PlayerHeader data={data} progress={progress} />
      <Toolbar
        username={data.username}
        progress={progress}
        kind={kind}
        stepsBack={stepsBack}
        selection={selection}
        onKindChange={(kind) => {
          setStepsBack(0);
          setSelection(null);
          updateSearch({ period: kind === "month" ? undefined : kind });
        }}
        onStep={(steps) => {
          setStepsBack(stepsBack + steps);
          setSelection(null);
        }}
        onClearSelection={() => setSelection(null)}
      />
      <TrackingNote progress={progress} period={period} />

      <section
        ref={chartRef}
        className="scroll-mt-20 overflow-hidden rounded-lg border bg-card"
      >
        <Switch
          progress={progress}
          range={range}
          previous={
            selection || kind === "all"
              ? null
              : getPeriod(progress, kind, stepsBack + 1)
          }
          view={view}
          onChange={(view) =>
            updateSearch({
              view: view === "xp" ? undefined : view,
              show: undefined,
            })
          }
        />
        <div className="p-4 sm:p-5">
          <Graph
            progress={progress}
            series={series}
            period={period}
            range={range}
            latest={getPeriod(progress, kind, 0)}
            selection={selection}
            onSelectDays={toggleDays}
            onShowAll={() => show(ALL)}
          />
        </div>
      </section>

      <div className="mt-4 grid gap-4">
        {view === "xp" ? (
          <XpView {...viewProps} latest={getPeriod(progress, kind, 0)} />
        ) : view === "kills" ? (
          <KillsView {...viewProps} />
        ) : (
          <LogView
            {...viewProps}
            selection={selection}
            // The calendar goes further back than the graph, which follows.
            onSelectDays={(days) => {
              setStepsBack(getStepsBack(progress, kind, days.to));
              toggleDays(days);
            }}
          />
        )}
      </div>
    </main>
  );
}

const getSeries = (progress: Progress, view: ProgressView) =>
  ({
    xp: { all: progress.xp, parts: progress.skills },
    kills: { all: progress.kills, parts: progress.bosses },
    log: { all: progress.log.all, parts: progress.log.sections },
  })[view];

/* ---------- top of the page ---------- */

function PlayerHeader({
  data: { username, accountType, perks, updatedAt },
  progress,
}: {
  data: ProfileProgress;
  progress: Progress;
}) {
  const accountTypeIcon = getAccountTypeIcon(accountType.key);
  return (
    <div className="mb-5 flex items-center gap-x-3.5">
      <PlayerPortrait
        username={username}
        cropTop={0.34}
        className="size-[60px] shrink-0 overflow-hidden rounded-lg border bg-card bg-[radial-gradient(circle_at_50%_40%,rgb(255_255_255/0.12),transparent_75%)]"
      />
      <div className="min-w-0">
        <h1 className="flex min-w-0 items-center gap-x-1.5 font-runescape text-3xl font-bold leading-none text-osrs-white solid-text-shadow">
          {accountTypeIcon && <Picture src={accountTypeIcon} size={18} />}
          <SupporterName
            username={username}
            perks={perks}
            badgeSize={18}
            className="truncate"
          />
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Total level {formatNumber(progress.totalLevel)} ·{" "}
          {formatAmount(progress.xp.total)} XP ·{" "}
          {/* Counted from now, which is later in the browser. */}
          <span suppressHydrationWarning className="whitespace-nowrap">
            Updated {formatRelativeTime(updatedAt)}
          </span>
        </p>
      </div>
    </div>
  );
}

const TAB_CLASS =
  "-mb-px border-b-2 border-transparent pb-3 font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground";

function Toolbar({
  username,
  progress,
  kind,
  stepsBack,
  selection,
  onKindChange,
  onStep,
  onClearSelection,
}: {
  username: string;
  progress: Progress;
  kind: PeriodKind;
  stepsBack: number;
  selection: DayRange | null;
  onKindChange: (kind: PeriodKind) => void;
  onStep: (steps: number) => void;
  onClearSelection: () => void;
}) {
  const hasEarlier =
    getPeriod(progress, kind, stepsBack + 1).to >= progress.firstDay;
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b">
      <nav className="flex gap-x-6">
        <Link
          to="/$username"
          params={{ username }}
          // Or it counts as the current page too, for being the start of it.
          activeOptions={{ exact: true }}
          className={TAB_CLASS}
        >
          Profile
        </Link>
        <span aria-current="page" className={TAB_CLASS}>
          Progress
        </span>
      </nav>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 pb-2">
        {selection && (
          <button
            type="button"
            aria-label="Show the whole period again"
            onClick={onClearSelection}
            className="flex cursor-pointer items-center gap-x-1.5 rounded-md bg-secondary-foreground px-2.5 py-1.5 text-xs font-semibold text-background"
          >
            {formatRange(selection)}
            <X className="size-3.5" />
          </button>
        )}
        <div className="flex">
          {(Object.keys(PERIODS) as PeriodKind[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === kind}
              onClick={() => onKindChange(key)}
              className="cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-secondary-foreground"
            >
              {PERIODS[key].label}
            </button>
          ))}
        </div>
        <div className="flex items-center text-[13px] font-medium">
          {kind !== "all" && (
            <StepButton
              label="Earlier"
              disabled={!hasEarlier}
              onClick={() => onStep(1)}
            >
              <ChevronLeft className="size-4" />
            </StepButton>
          )}
          <span className="min-w-32 text-center">
            {getPeriodName(progress, kind, stepsBack)}
          </span>
          {kind !== "all" && (
            <StepButton
              label="Later"
              disabled={stepsBack === 0}
              onClick={() => onStep(-1)}
            >
              <ChevronRight className="size-4" />
            </StepButton>
          )}
        </div>
      </div>
    </div>
  );
}

const StepButton = ({
  label,
  ...props
}: React.ComponentProps<"button"> & { label: string }) => (
  <button
    type="button"
    aria-label={label}
    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.07] hover:text-foreground disabled:cursor-default disabled:bg-transparent disabled:opacity-25"
    {...props}
  />
);

function getPeriodName(
  progress: Progress,
  kind: PeriodKind,
  stepsBack: number,
) {
  const { from, to } = getPeriod(progress, kind, stepsBack);
  if (kind === "all") return `Since ${formatMonth(from)}`;
  if (kind === "year") {
    return stepsBack === 0
      ? "Last 12 months"
      : `${formatFullDay(from)} – ${formatFullDay(to)}`;
  }
  return stepsBack === 0
    ? `Last ${PERIODS[kind].days} days`
    : formatRange({ from, to });
}

/** Says when the numbers of a period can't be taken as they are. */
function TrackingNote({
  progress,
  period,
}: {
  progress: Progress;
  period: DayRange;
}) {
  const { trackedSince, firstDay } = progress;
  const late = findLateGain(progress, period);
  const notes: string[] = [];
  if (trackedSince !== null && trackedSince > period.from) {
    notes.push(
      `XP and kills are tracked since ${formatLongDay(trackedSince)}.`,
    );
    if (firstDay < trackedSince) {
      notes.push(
        `Levels, drops and the collection log go back to ${formatMonth(firstDay)}.`,
      );
    }
  }
  if (late) {
    notes.push(
      `The XP and kills of ${formatFullDay(late.day)} can be from any time since ${formatFullDay(late.before)}: there was no update with new XP in between.`,
    );
  }
  if (notes.length === 0) return null;
  return (
    <p className="mb-4 text-[13px] text-muted-foreground">{notes.join(" ")}</p>
  );
}

/* ---------- the three numbers ---------- */

function Switch({
  progress,
  range,
  previous,
  view,
  onChange,
}: {
  progress: Progress;
  range: DayRange;
  /** The period before, to compare with. */
  previous: DayRange | null;
  view: ProgressView;
  onChange: (view: ProgressView) => void;
}) {
  const { xp, kills, log, skills, bosses } = progress;
  const levels = skills.reduce((sum, skill) => {
    const { before, after } = getLevels(skill, range);
    return sum + after - before;
  }, 0);

  const options: {
    view: ProgressView;
    title: string;
    icon: string;
    series: Series;
    detail: string;
  }[] = [
    {
      view: "xp",
      title: "XP gained",
      icon: XP_ICON,
      series: xp,
      detail: plural(levels, "level"),
    },
    {
      view: "kills",
      title: "Boss kills",
      icon: KILLS_ICON,
      series: kills,
      detail: plural(getTop(bosses, range).length, "boss", "bosses"),
    },
    {
      view: "log",
      title: "Collection log",
      icon: getCollectionLogRankIcon(log.all.total),
      series: log.all,
      detail: `${formatNumber(getTotalAt(log.all, range.to))} of ${formatNumber(log.all.max!)} slots`,
    },
  ];

  return (
    <div className="grid grid-cols-3 divide-x border-b">
      {options.map(({ view: option, title, icon, series, detail }) => {
        const known = isKnown(series, range);
        const gain = getGain(series, range);
        return (
          <button
            key={option}
            type="button"
            aria-pressed={option === view}
            onClick={() => onChange(option)}
            className="flex min-w-0 cursor-pointer flex-col items-start gap-x-3.5 gap-y-2 border-t-2 border-t-transparent p-3 text-left hover:bg-white/[0.04] aria-pressed:border-t-secondary-foreground aria-pressed:bg-white/[0.08] md:flex-row md:items-center md:px-5 md:py-3.5"
          >
            <Picture src={icon} size={32} className="max-md:!size-6" />
            <span className="min-w-0">
              <span className="block text-xs text-muted-foreground">
                {title}
              </span>
              <span className="block text-lg font-bold leading-tight tracking-tight md:text-2xl">
                {known ? `+${formatAmount(gain)}` : "–"}
              </span>
              <span className="block text-xs text-muted-foreground">
                {known && previous && (
                  <Change series={series} gain={gain} previous={previous} />
                )}
                {known ? detail : "not tracked yet"}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const MAX_CHANGE = 999;

/** Compared with the period before, when all of that was tracked. */
function Change({
  series,
  gain,
  previous,
}: {
  series: Series;
  gain: number;
  previous: DayRange;
}) {
  if (series.since === null || previous.from < series.since) return null;
  const before = getGain(series, previous);
  const change = Math.round((gain / before - 1) * 100);
  if (before === 0 || change > MAX_CHANGE) return null;
  return (
    <span
      title={`${formatRange(previous)}: +${formatAmount(before)}`}
      className="max-md:block"
    >
      <span className={cn(change >= 0 && "text-emerald-400")}>
        {change >= 0 ? "▲" : "▼"} {Math.abs(change)}%
      </span>
      <span className="max-md:hidden"> · </span>
    </span>
  );
}

/* ---------- the graph ---------- */

const ALL_BUTTONS = {
  xp: "Show all skills",
  kills: "Show all bosses",
  log: "Show the whole log",
};

function Graph({
  progress,
  series,
  period,
  range,
  latest,
  selection,
  onSelectDays,
  onShowAll,
}: {
  progress: Progress;
  series: Series;
  period: DayRange;
  range: DayRange;
  latest: DayRange;
  selection: DayRange | null;
  onSelectDays: (range: DayRange) => void;
  onShowAll: () => void;
}) {
  const known = isKnown(series, range);
  return (
    <>
      <div className="mb-3.5 flex items-center justify-between gap-x-4">
        <h2 className="flex min-w-0 items-center gap-x-2.5 font-semibold">
          <SeriesIcon series={series} size={34} />
          <span className="truncate">{series.label}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-x-4">
          {series.id !== ALL && (
            <button
              type="button"
              onClick={onShowAll}
              className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {ALL_BUTTONS[series.kind]}
            </button>
          )}
          <span className="text-2xl font-bold tracking-tight">
            {known ? `+${formatAmount(getGain(series, range))}` : "–"}
          </span>
        </div>
      </div>
      {known && <Stats {...{ progress, series, range, latest }} />}
      {hasChanges(series, period) ? (
        <ProgressChart
          series={series}
          range={getChartRange(series, period)}
          icons={getIcons(progress, series)}
          dots={getDots(progress, series)}
          getNotes={(range) => getNotes(progress, series, range)}
          selection={selection}
          onSelect={onSelectDays}
        />
      ) : (
        <p className="py-7 text-sm text-muted-foreground">
          {getEmptyText(progress, series, period)}
        </p>
      )}
    </>
  );
}

const hasChanges = (series: Series, range: DayRange) =>
  isKnown(series, range) &&
  getGain(series, range) + getBacklog(series, range) > 0;

function getEmptyText(
  { trackedSince, today }: Progress,
  series: Series,
  period: DayRange,
) {
  if (series.since === null) {
    return series.kind === "log"
      ? "Nothing here yet. New slots show up after opening the collection log in the game, with the plugin on."
      : "Nothing here yet.";
  }
  if (isKnown(series, period)) {
    const last = Math.max(
      ...[...series.gains, ...(series.backlog ?? [])]
        .map(([day]) => day)
        .filter((day) => day < period.from),
    );
    const nothing = {
      xp: "No XP gained",
      kills: "No kills",
      log: "No new slots",
    }[series.kind];
    return last > 0
      ? `${nothing} in these days. The last before was on ${formatFullDay(last)}.`
      : `${nothing} in these days.`;
  }
  if (series.kind === "log" || trackedSince === null) {
    return "Not tracked yet.";
  }
  return trackedSince >= today
    ? "Tracking started today. Gains show up here from tomorrow."
    : `XP and kills are only tracked since ${formatLongDay(trackedSince)}.`;
}

/** Without the empty part before tracking started, unless little is left. */
const getChartRange = (series: Series, { from, to }: DayRange): DayRange => ({
  from: Math.max(from, Math.min(series.since ?? from, to - 6)),
  to,
});

function Stats({
  progress,
  series,
  range,
  latest,
}: {
  progress: Progress;
  series: Series;
  range: DayRange;
  latest: DayRange;
}) {
  const { total, perDay, best, activeDays, days } = getSummary(series, range);
  const isOneDay = range.from === range.to;
  const isSkill = series.kind === "xp" && series.id !== ALL;
  const next = isSkill ? getNextLevel(series, progress, latest) : undefined;
  const nextRank =
    series.kind === "log" && series.id === ALL
      ? COLLECTION_LOG_RANKS.find(({ slots }) => slots > total)
      : undefined;
  const aside = (text: string) => (
    <span className="font-normal text-muted-foreground">{text}</span>
  );

  const stats: [string, React.ReactNode][] = [];
  if (isSkill) {
    stats.push(["Level", <Levels {...getLevels(series, range)} />]);
  }
  if (series.kind === "log") {
    stats.push([
      "Slots",
      <>
        {formatNumber(total)} {aside(`of ${formatNumber(series.max!)}`)}
      </>,
    ]);
  } else {
    stats.push([
      series.kind === "xp" ? "XP in total" : "Kills in total",
      total >= 1e6 ? formatAmount(total) : formatNumber(total),
    ]);
  }
  if (!isOneDay) {
    stats.push(
      series.kind === "log"
        ? ["A week", formatAverage(perDay * 7)]
        : ["A day", formatAverage(perDay)],
    );
    if (best) {
      stats.push([
        "Best day",
        <>
          +{formatAmount(best[1])} {aside(`on ${formatDay(best[0])}`)}
        </>,
      ]);
    }
    const activeLabel =
      series.kind === "log"
        ? "Days with a new slot"
        : series.kind === "kills"
          ? "Days with a kill"
          : isSkill
            ? "Days trained"
            : "Days played";
    stats.push([activeLabel, `${activeDays} of ${days}`]);
  }
  if (next) {
    stats.push([
      next.level === MAX_SKILL_LEVEL ? "Level 99" : `Level ${next.level}`,
      next.text,
    ]);
  }
  if (nextRank) {
    stats.push([
      "Next rank",
      <span className="flex items-center gap-x-1.5">
        <Picture src={getCollectionLogRankIcon(nextRank.slots)} size={16} />
        {formatNumber(nextRank.slots - total)} to go
      </span>,
    ]);
  }

  return (
    <dl className="mb-5 flex flex-wrap gap-x-8 gap-y-2.5 text-sm">
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Below this, an event isn't worth a place above the graph. */
const MIN_ICON_WEIGHT = 10;
const ICON_SIZE = 26;

function getIcons({ events, log }: Progress, series: Series): ChartIcon[] {
  if (series.kind === "log") {
    return log.newSlots
      .filter((slot) => isInSection(slot, series.id))
      .map((slot) => ({
        key: `${slot.itemId}`,
        day: slot.day,
        weight: slot.oneIn ?? 0,
        label: slot.name,
        icon: <SmallItem itemId={slot.itemId} size={ICON_SIZE} />,
      }));
  }
  if (series.id !== ALL) return [];
  return events
    .filter(
      ({ group, weight }) =>
        weight >= MIN_ICON_WEIGHT &&
        (series.kind === "xp" ? group !== "kills" : group !== "milestone"),
    )
    .map(({ key, day, weight, text, icon }) => ({
      key,
      day,
      weight,
      label: text,
      icon: <EventPicture icon={icon} size={ICON_SIZE} />,
    }));
}

/** Levels and kill counts on the line of a skill or boss, ranks on the log's. */
function getDots({ events }: Progress, series: Series): ChartDot[] {
  if (series.kind === "log") {
    if (series.id !== ALL) return [];
    return COLLECTION_LOG_RANKS.slice(1).flatMap(({ name, slots }) => {
      const day = findDayReached(series, slots);
      if (day === undefined) return [];
      const icon = getCollectionLogRankIcon(slots);
      return [
        {
          key: name,
          day,
          weight: slots,
          label: <Picture src={icon} size={18} />,
        },
      ];
    });
  }
  return events.flatMap(({ key, day, about }) =>
    about?.id === series.id
      ? [
          {
            key,
            day,
            // Where they are close to each other, the highest.
            weight: about.reached,
            label: formatAmount(about.reached),
          },
        ]
      : [],
  );
}

function findDayReached(series: Series, total: number) {
  if (series.total < total) return undefined;
  return [...series.gains, ...(series.backlog ?? [])]
    .map(([day]) => day)
    .sort((a, b) => a - b)
    .find((day) => getTotalAt(series, day) >= total);
}

const MAX_NOTES = 5;
/** What happened on some days. */
function getNotes(
  { events, log }: Progress,
  series: Series,
  range: DayRange,
): string[] {
  if (series.kind === "log") {
    const names = log.newSlots
      .filter((slot) => isWithin(slot, range) && isInSection(slot, series.id))
      .sort((a, b) => (b.oneIn ?? 0) - (a.oneIn ?? 0))
      .map((slot) => slot.name);
    return [...new Set(names)].slice(0, MAX_NOTES);
  }

  const texts = events
    .filter(
      (event) =>
        isWithin(event, range) &&
        (series.id === ALL
          ? event.weight >= 40 &&
            (series.kind === "xp"
              ? event.group !== "kills"
              : event.group !== "milestone")
          : event.about?.id === series.id),
    )
    .sort((a, b) => b.weight - a.weight)
    .map((event) => event.text);
  // The same drop can come twice.
  return [...new Set(texts)].slice(0, MAX_NOTES);
}
