#!/usr/bin/env bash
# Copies `quests` to `player_quests`, 100 players at a time, then compares them.
# Safe to run again. Remove it together with the `quests` table.
#
#   DATABASE_URL=... copy-quests.sh copy [after this account id] [max batches]
#   DATABASE_URL=... copy-quests.sh compare
#
# Start copying a few minutes after a deploy, once nothing runs the old code.
set -euo pipefail

mode=$1
last=${2:-}
max=${3:-0}
query() { psql "$DATABASE_URL" -AtqX -v ON_ERROR_STOP=1 -v last="$last"; }

copy_batch() {
  query <<'SQL'
-- Read once before locking: then the data is in memory and the lock is short.
\o /dev/null
select count(q.state) from (select id from accounts where id > :'last' order by id limit 100) a
join quests q on q.account_id = a.id;
\o
begin;
-- Gives up before Postgres would call it a deadlock and could cancel a sync.
set local lock_timeout = '500ms';
-- Every sync updates its account first, so these players' quests can't change.
create temp table batch on commit drop as
  select id from accounts where id > :'last' order by id limit 100 for no key update;
analyze batch;
insert into player_quests (account_id, started, finished)
-- Players without quests too, so copying again can also empty a row.
select b.id,
  coalesce(array_agg(q.id order by q.id) filter (where q.state = 1), '{}'),
  coalesce(array_agg(q.id order by q.id) filter (where q.state = 2), '{}')
from batch b left join quests q on q.account_id = b.id
group by b.id
on conflict (account_id) do update
  set started = excluded.started, finished = excluded.finished;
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
    coalesce(array_agg(id order by id) filter (where state = 1), '{}') as started,
    coalesce(array_agg(id order by id) filter (where state = 2), '{}') as finished,
    -- The new table can't hold these.
    bool_or(state not in (0, 1, 2)) as unknown
  from quests where account_id in (select id from batch)
  group by account_id
)
select max(b.id), count(*) filter (where
  o.unknown or
  coalesce(o.started, '{}') <> array(select unnest(n.started) order by 1) or
  coalesce(o.finished, '{}') <> array(select unnest(n.finished) order by 1))
from batch b
left join old o on o.account_id = b.id
left join player_quests n on n.account_id = b.id;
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
  [ $((batches % 100)) -eq 0 ] && echo "$(date -u +%T) $batches batches, different: $different, last: $last"
  [ "$batches" -eq "$max" ] && break
done
echo "$mode: $batches batches, $different players different, last: $last"
[ "$different" -eq 0 ]
