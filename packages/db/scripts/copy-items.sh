#!/usr/bin/env bash
# Copies `items` to `player_items`, 250 players at a time, then compares them.
# Safe to run again. Remove it together with the `items` table.
#
#   DATABASE_URL=... copy-items.sh copy [after this account id] [max batches]
#   DATABASE_URL=... copy-items.sh compare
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
select coalesce(max(a.id), '') as upto, count(i.quantity) as items
from (select id from accounts where id > :'last' order by id limit 250) a
left join items i on i.account_id = a.id \gset
begin \;
-- Gives up before Postgres would call it a deadlock and could cancel a sync.
set local lock_timeout = '500ms' \;
-- Lets these players go if the database stalls. The batch is then tried again.
set local statement_timeout = '4s' \;
set local transaction_timeout = '8s' \;
-- Every write locks its account first, so these players' items can't change.
create temp table batch on commit drop as
  select id from accounts where id > :'last' and id <= :'upto' order by id
  for no key update \;
analyze batch \;
insert into player_items as p (account_id, ids, quantities, logged_at)
-- Players without items too, so copying again can also empty a row.
select b.id,
  coalesce(array_agg(i.id order by i.id) filter (where i.id is not null), '{}'),
  coalesce(array_agg(i.quantity order by i.id) filter (where i.id is not null), '{}'),
  coalesce(array_agg(i.created_at order by i.id) filter (where i.id is not null), '{}')
from batch b left join items i on i.account_id = b.id
group by b.id
on conflict (account_id) do update
  set ids = excluded.ids, quantities = excluded.quantities, logged_at = excluded.logged_at
  where (p.ids, p.quantities, p.logged_at)
    is distinct from (excluded.ids, excluded.quantities, excluded.logged_at) \;
commit;
\echo :upto|0
SQL
}

# One statement sees both tables at the same moment, so no lock is needed. That
# many players at once, because Postgres reads the whole old table every time.
# `player_items` can hold every value of `items`, so different is all there is.
compare_batch() {
  query <<'SQL'
with batch as (
  select id from accounts where id > :'last' order by id limit 50000
), old as (
  select account_id, array_agg(id order by id) as ids,
    array_agg(quantity order by id) as quantities,
    array_agg(created_at order by id) as logged_at
  from items where account_id in (select id from batch)
  group by account_id
)
select max(b.id), count(*) filter (where
  (coalesce(o.ids, '{}'), coalesce(o.quantities, '{}'), coalesce(o.logged_at, '{}'))
  is distinct from
  (coalesce(n.ids, '{}'), coalesce(n.quantities, '{}'), coalesce(n.logged_at, '{}')))
from batch b
left join old o on o.account_id = b.id
left join player_items n on n.account_id = b.id;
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
