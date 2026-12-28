#!/usr/bin/env bash
# Three rounds of overlapping writes on a local Postgres. PGROOT is a server
# where a database called "overlap" may be created, as postgres://...:port
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
psql "$PGROOT/postgres" -qc 'drop database if exists overlap' -c 'create database overlap'
export OVERLAP_URL=$PGROOT/overlap DATABASE_URL=$PGROOT/overlap
q() { psql "$OVERLAP_URL" -q -v ON_ERROR_STOP=1 "$@"; }
for f in "$here"/../../../../../packages/db/drizzle/*.sql; do q -1 -f "$f" 2>/dev/null; done
q <<'SQL'
insert into accounts (id, username, account_type) select 'r' || lpad(g::text, 27, '0'), 'r' || g, 0 from generate_series(1, 2000) g;
insert into items select 'r' || lpad(g::text, 27, '0'), i, 1 + floor(random() * 300)::int, now() - random() * interval '300 days'
from generate_series(1, 1900) g, generate_series(1, 300) i where random() < 0.6;
create table copied (id text primary key);
SQL
sed -n '/^create table player_items (/,/^alter/p' "$here/formats.sql" | q
bash "$here/copy-items.sh" compare && exit 1 || echo "nothing copied yet: found"
for _ in 1 2 3; do
  q -c 'truncate player_items, copied'
  (cd "$here/../../.." && npx vitest run src/proto/compact-items/overlap.test.ts 2>&1 | grep -E '^\{|copy:|Tests |Error|✗|×|\+ ')
done
# The second test only wrote to the new table.
bash "$here/copy-items.sh" copy
echo "planted: an item gone, a quantity, a date and a whole row"
q <<'SQL'
update player_items set ids = ids[2:], quantities = quantities[2:], logged_at = logged_at[2:] where account_id = 'r' || lpad('100', 27, '0');
update player_items set quantities[3] = quantities[3] + 1 where account_id = 'r' || lpad('200', 27, '0');
update player_items set logged_at[3] = logged_at[3] + interval '1 microsecond' where account_id = 'r' || lpad('300', 27, '0');
delete from player_items where account_id = 'r' || lpad('400', 27, '0');
SQL
bash "$here/copy-items.sh" compare || true
bash "$here/copy-items.sh" copy
bash "$here/copy-items.sh" compare
