#!/usr/bin/env bash
# Prototype of packages/db/scripts/copy-quests.sh for items.
#   DATABASE_URL=... copy-items.sh copy|compare
set -euo pipefail
mode=$1 last='' failed=0 different=0 batches=0 slowest=0
query() { psql "$DATABASE_URL" -AtqX -v ON_ERROR_STOP=1 -v last="$last" 2>&1; }

copy_batch() {
  query <<'SQL'
\o /dev/null
select count(i.quantity) from (select id from accounts where id > :'last' order by id limit 50) a
join items i on i.account_id = a.id;
\o
begin;
set local lock_timeout = '500ms';
create temp table batch on commit drop as
  select id from accounts where id > :'last' order by id limit 50 for no key update;
insert into player_items
select account_id, array_agg(id order by id), array_agg(quantity order by id), array_agg(created_at order by id)
from items where account_id in (select id from batch) group by account_id
on conflict (account_id) do update
  set ids = excluded.ids, quantities = excluded.quantities, logged_at = excluded.logged_at;
select max(id), 0 from batch;
commit;
SQL
}

compare_batch() {
  query <<'SQL'
with batch as (
  select id from accounts where id > :'last' order by id limit 200
), old as (
  select account_id, array_agg(id order by id) as ids, array_agg(quantity order by id) as quantities,
    array_agg(created_at order by id) as logged_at
  from items where account_id in (select id from batch) group by account_id
)
select max(b.id), count(*) filter (where
  (coalesce(o.ids, '{}'), coalesce(o.quantities, '{}'), coalesce(o.logged_at, '{}'))
  is distinct from (coalesce(n.ids, '{}'), coalesce(n.quantities, '{}'), coalesce(n.logged_at, '{}')))
from batch b left join old o on o.account_id = b.id left join player_items n on n.account_id = b.id;
SQL
}

while :; do
  if ! result=$("${mode}_batch"); then
    failed=$((failed + 1))
    echo "try $failed: $result" >&2
    [ "$failed" -ge 50 ] && exit 1
    sleep 1
    continue
  fi
  [ -z "${result%%|*}" ] && break
  last=${result%%|*}
  different=$((different + ${result##*|}))
  batches=$((batches + 1))
done
echo "$mode: $batches batches, $failed failed tries, $different players different"
[ "$different" -eq 0 ]
