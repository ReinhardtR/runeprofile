-- The formats, filled from `items`.

-- 1. Three lists, by item id: the i-th id, quantity and date belong together.
create table player_items (
  account_id text primary key references accounts on delete cascade,
  ids int[] not null, quantities int[] not null, logged_at timestamp[] not null,
  check (cardinality(ids) = cardinality(quantities) and cardinality(ids) = cardinality(logged_at))
);
alter table player_items alter ids set compression lz4, alter quantities set compression lz4, alter logged_at set compression lz4;
insert into player_items
select account_id, array_agg(id order by id), array_agg(quantity order by id), array_agg(created_at order by id)
from items group by account_id;

-- 1b. The same with the default compression, and 1c. with dates in seconds.
create table player_items_pglz (like player_items including indexes);
insert into player_items_pglz select account_id, ids || '{}'::int[], quantities || '{}'::int[], logged_at || '{}'::timestamp[] from player_items;
create table player_items_seconds (account_id text primary key, ids int[] compression lz4, quantities int[] compression lz4, logged_at int[] compression lz4);
insert into player_items_seconds select account_id, ids, quantities,
  array(select extract(epoch from t)::int from unnest(logged_at) with ordinality u(t, i) order by i) from player_items;

-- 2. Two jsonb objects by item id, merged with ||.
create table player_items_json (
  account_id text primary key references accounts on delete cascade,
  quantities jsonb compression lz4 not null, logged_at jsonb compression lz4 not null
);
insert into player_items_json
select account_id, jsonb_object_agg(id, quantity), jsonb_object_agg(id, (extract(epoch from created_at) * 1000000)::bigint)
from items group by account_id;

-- 3. Still a row per item, but with a number instead of the 28 character account id.
create table account_numbers (number int generated always as identity primary key, account_id text not null unique references accounts on delete cascade);
insert into account_numbers (account_id) select id from accounts order by created_at, id;
create table items_slim (
  created_at timestamp not null default now(),
  account int not null references account_numbers on delete cascade, id int not null, quantity int not null,
  primary key (account, id)
);
insert into items_slim select created_at, n.number, id, quantity from items i join account_numbers n using (account_id) order by i.created_at, account_id, id;

vacuum (analyze, freeze);
