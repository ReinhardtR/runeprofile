#!/usr/bin/env bash
# Size of player_items after many syncs, vacuumed whenever 20% of it is dead
# (what autovacuum does by default). DATABASE_URL points at the seeded server.
set -euo pipefail
q() { psql "$DATABASE_URL" -AtqX -v ON_ERROR_STOP=1 "$@"; }
size() { q -c "select pg_size_pretty(pg_total_relation_size('player_items'))"; }
q -c 'vacuum full player_items'
echo "start: $(size)"
for round in $(seq 1 40); do
  # A fifth of the players, each one sync: one item that may be new, one raise.
  q >/dev/null <<'SQL'
update player_items p set (ids, quantities, logged_at) = (
  select array_agg(id order by id), array_agg(greatest(s.quantity, n.quantity) order by id), array_agg(coalesce(s.logged_at, now()::timestamp) order by id)
  from unnest(p.ids, p.quantities, p.logged_at) s(id, quantity, logged_at)
  full join (select distinct on (id) id, quantity from (values
    ((select id from catalog where rarity = 1 + abs(hashtext(p.account_id || now()::text)) % 1700), 1),
    (p.ids[1], 1 + abs(hashtext(p.account_id)) % 60000)) v(id, quantity) order by id) n using (id))
where random() < 0.2;
vacuum player_items;
SQL
  [ $((round % 10)) -eq 0 ] && echo "after $round rounds: $(size)"
done
q -c 'vacuum full player_items'
echo "of which live: $(size)"
