#!/usr/bin/env bash
# Copies `achievement_diary_tiers` to `player_diaries`, 100 players at a time,
# then compares them. Safe to run again. Remove it together with the
# `achievement_diary_tiers` table.
#
#   DATABASE_URL=... copy-diaries.sh copy [after this account id] [max batches]
#   DATABASE_URL=... copy-diaries.sh compare
#
# Start copying a few minutes after a deploy, once nothing runs the old code.
set -euo pipefail

mode=$1
last=${2:-}
max=${3:-0}
query() { psql "$DATABASE_URL" -AtqX -v ON_ERROR_STOP=1 -v last="$last" 2>&1; }

copy_batch() {
  query <<'SQL'
-- Read once before locking: then the data is in memory and the lock is short.
\o /dev/null
select count(d.completed_count) from (select id from accounts where id > :'last' order by id limit 100) a
join achievement_diary_tiers d on d.account_id = a.id;
\o
begin;
-- Gives up before Postgres would call it a deadlock and could cancel a sync.
set local lock_timeout = '500ms';
-- Every sync updates its account first, so these players' diaries can't change.
create temp table batch on commit drop as
  select id from accounts where id > :'last' order by id limit 100 for no key update;
insert into player_diaries (account_id, tiers, counts)
select account_id,
  array_agg(area_id * 10 + tier order by area_id, tier),
  array_agg(completed_count order by area_id, tier)
from achievement_diary_tiers
-- Others don't fit in "tiers". Skipped here, so comparing finds them.
where account_id in (select id from batch) and area_id >= 0 and tier between 0 and 9
group by account_id
on conflict (account_id) do update
  set tiers = excluded.tiers, counts = excluded.counts;
select max(id), 0 from batch;
commit;
SQL
}

# One statement sees both tables at the same moment, so no lock is needed.
compare_batch() {
  query <<'SQL'
with batch as (
  select id from accounts where id > :'last' order by id limit 500
), old as (
  select account_id,
    array_agg((area_id, tier, completed_count) order by area_id, tier) as diaries
  from achievement_diary_tiers where account_id in (select id from batch)
  group by account_id
), new as (
  select account_id,
    array_agg((tier / 10, tier % 10, count) order by tier, count) as diaries
  from player_diaries, unnest(tiers, counts) as stored(tier, count)
  where account_id in (select id from batch)
  group by account_id
)
select max(b.id), count(*) filter (where o.diaries is distinct from n.diaries)
from batch b
left join old o on o.account_id = b.id
left join new n on n.account_id = b.id;
SQL
}

batches=0 failed=0 different=0
while :; do
  if ! result=$("${mode}_batch"); then
    failed=$((failed + 1))
    echo "try $failed after '$last': $result" >&2
    [ "$failed" -ge 50 ] && exit 1
    sleep 1
    continue
  fi
  next=${result%%|*}
  [ -z "$next" ] && break
  last=$next
  different=$((different + ${result##*|}))
  batches=$((batches + 1))
  [ $((batches % 100)) -eq 0 ] && echo "$(date -u +%T) $batches batches, different: $different, last: $last"
  [ "$batches" -eq "$max" ] && break
done
echo "$mode: $batches batches, $failed failed tries, $different players different, last: $last"
[ "$different" -eq 0 ]
