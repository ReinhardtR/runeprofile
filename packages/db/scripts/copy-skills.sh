#!/usr/bin/env bash
# Copies `skills` to `player_skills`, 1,000 players at a time, then compares
# them. Safe to run again. Remove it together with the `skills` table.
#
#   DATABASE_URL=... copy-skills.sh copy [after this account id] [max batches]
#   DATABASE_URL=... copy-skills.sh compare
#
# Start copying a few minutes after a deploy, once nothing runs the old code.
set -euo pipefail

mode=$1
last=${2:-}
max=${3:-0}
# In the order of SKILL_METRICS in @runeprofile/runescape.
names='{Attack,Hitpoints,Mining,Strength,Agility,Smithing,Defence,Herblore,Fishing,Ranged,Thieving,Cooking,Prayer,Crafting,Firemaking,Magic,Fletching,Woodcutting,Runecraft,Slayer,Farming,Construction,Hunter,Sailing}'
query() { psql "$DATABASE_URL" -AtqX -v ON_ERROR_STOP=1 -v last="$last" -v names="$names"; }

# Syncs of these players wait from "create temp table" to "commit". Everything
# joined by \; goes to the server at once, so the distance to it doesn't count.
copy_batch() {
  query <<'SQL'
-- With this many players Postgres would rather read the whole old table.
set enable_seqscan = off;
-- Read once before locking: then the data is in memory and the lock is short.
select coalesce(max(a.id), '') as upto, count(s.xp) as skills
from (select id from accounts where id > :'last' order by id limit 1000) a
left join skills s on s.account_id = a.id \gset
begin \;
-- Gives up before Postgres would call it a deadlock and could cancel a sync.
set local lock_timeout = '500ms' \;
-- Lets these players go if the database stalls. The batch is then tried again.
set local statement_timeout = '4s' \;
set local transaction_timeout = '8s' \;
-- Every sync updates its account first, so these players' skills can't change.
create temp table batch on commit drop as
  select id from accounts where id > :'last' and id <= :'upto' order by id
  for no key update \;
-- Per player, or Postgres reads the whole table for every batch. Players without
-- skills too, so copying again can also empty a row.
insert into player_skills as p (account_id, xp)
select b.id, array(
  select coalesce(s.xp, -1) from unnest(:'names'::text[]) with ordinality n(name, place)
  left join skills s on s.account_id = b.id and s.name = n.name
  order by place)
from batch b
on conflict (account_id) do update set xp = excluded.xp
  where p.xp is distinct from excluded.xp \;
commit;
\echo :upto|0
SQL
}

# One statement sees both tables at the same moment, so no lock is needed. That
# many players at once, because Postgres reads the whole old table every time.
# A skill without a place, or a stored -1, counts as different.
compare_batch() {
  query <<'SQL'
with batch as (
  select id from accounts where id > :'last' order by id limit 50000
), old as (
  select account_id, array_agg(array[place, xp] order by place, xp) as xp
  from (
    select account_id, xp, array_position(:'names'::text[], name) as place
    from skills where account_id in (select id from batch)
  ) s
  group by account_id
)
select max(b.id), count(*) filter (where coalesce(o.xp, '{}') <> array(
  select array[place::int, xp] from unnest(n.xp) with ordinality u(xp, place)
  where xp <> -1 order by place))
from batch b
left join old o on o.account_id = b.id
left join player_skills n on n.account_id = b.id;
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
