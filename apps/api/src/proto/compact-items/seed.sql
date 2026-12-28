-- Fake players with realistic collection logs. Variables: players, ids (comma
-- separated item ids). Players 1-300 have exactly 10 items, 301-600 have 200,
-- 601-900 have 1,200; the rest follow a long tail around 200.
select setseed(0.42);
insert into accounts (id, username, account_type)
select substr(md5('p' || g) || md5('q' || g), 1, 28), 'p' || g, 0 from generate_series(1, :players) g;

create table sizes as
select a.id as account_id, substr(a.username, 2)::int as player,
  case when substr(a.username, 2)::int <= 300 then 10
       when substr(a.username, 2)::int <= 600 then 200
       when substr(a.username, 2)::int <= 900 then 1200
       else least(1700, greatest(1, exp(4.65 + 1.15 * sqrt(-2 * ln(1 - random())) * cos(2 * pi() * random()))))::int end as n,
  timestamp '2025-06-01' + random() * interval '500 days' as first_sync
from accounts a;

-- Common items first: a player with n items mostly has the n commonest ones.
create table catalog as
select id::int, row_number() over (order by md5(id)) as rarity from unnest(string_to_array(:'ids', ',')) id;

-- 70% come from the first full sync and share one moment, the rest trickle in.
create table seeded as
select account_id, id,
  case when r < 0.6 then 1 + floor(random() * 5)::int when r < 0.95 then 1 + floor(random() * 250)::int
       else 1 + floor(random() * 60000)::int end as quantity,
  case when random() < 0.7 then first_sync
       else date_trunc('second', first_sync + random() * interval '60 days') + random() * interval '1 second' end as created_at
from (
  select s.account_id, s.first_sync, c.id, random() as r,
    row_number() over (partition by s.account_id order by c.rarity + random() * 300) as pick, s.n
  from sizes s join catalog c on c.rarity <= s.n * 1.2 + 300
) x where pick <= n;

-- In the order they'd have been written, so a player's later items are spread out.
insert into items select account_id, id, quantity, created_at from seeded order by created_at, account_id, id;
drop table seeded;
vacuum (analyze, freeze) items;
select count(*) as rows, count(distinct account_id) as players, round(count(*)::numeric / count(distinct account_id)) as per_player from items;
