#!/usr/bin/env bash
# Copies `achievement_diary_tiers` to `player_diaries`, 1,000 players at a time,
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
query() { psql "$DATABASE_URL" -AtqX -v ON_ERROR_STOP=1 -v last="$last"; }

# Syncs of these players wait from "create temp table" to "commit". Everything
# joined by \; goes to the server at once, so the distance to it doesn't count.
copy_batch() {
  query <<'SQL'
-- With this many players Postgres would rather read the whole old table.
set enable_seqscan = off;
-- Read once before locking: then the data is in memory and the lock is short.
select coalesce(max(a.id), '') as upto, count(x.completed_count) as diaries
from (select id from accounts where id > :'last' order by id limit 1000) a
left join achievement_diary_tiers x on x.account_id = a.id \gset
begin \;
-- Gives up before Postgres would call it a deadlock and could cancel a sync.
set local lock_timeout = '500ms' \;
-- Lets these players go if the database stalls. The batch is then tried again.
set local statement_timeout = '4s' \;
set local transaction_timeout = '8s' \;
-- Every sync updates its account first, so these players' diaries can't change.
create temp table batch on commit drop as
  select id from accounts where id > :'last' and id <= :'upto' order by id
  for no key update \;
analyze batch \;
insert into player_diaries as p (account_id, tiers, counts)
-- Players without diaries too, so copying again can also empty a row. Areas and
-- tiers that don't fit in "tiers" are skipped, so comparing finds them.
select b.id,
  coalesce(array_agg(d.area_id * 10 + d.tier order by d.area_id, d.tier) filter (where d.tier is not null), '{}'),
  coalesce(array_agg(d.completed_count order by d.area_id, d.tier) filter (where d.tier is not null), '{}')
from batch b left join achievement_diary_tiers d
  on d.account_id = b.id and d.area_id >= 0 and d.tier between 0 and 9
group by b.id
on conflict (account_id) do update
  set tiers = excluded.tiers, counts = excluded.counts
  where (p.tiers, p.counts) is distinct from (excluded.tiers, excluded.counts) \;
commit;
\echo :upto|0
SQL
}

# One statement sees both tables at the same moment, so no lock is needed. That
# many players at once, because Postgres reads the whole old table every time.
compare_batch() {
  query <<'SQL'
with batch as (
  select id from accounts where id > :'last' order by id limit 50000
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
    echo "failed after '$last', $failed times in a row" >&2
    [ "$failed" -ge 50 ] && exit 1
    sleep 1
    continue
  fi
  failed=0
  next=${result%%|*}
  [ -z "$next" ] && break
  last=$next
  different=$((different + ${result##*|}))
  batches=$((batches + 1))
  [ $((batches % 10)) -eq 0 ] && echo "$(date -u +%T) $batches batches, different: $different, last: $last"
  [ "$batches" -eq "$max" ] && break
done
echo "$mode: $batches batches, $different players different, last: $last"
[ "$different" -eq 0 ]
