-- "Who owns these event items", four ways. Needs seed.sql and formats.sql.
select string_agg(id::text, ',') as event, '{' || string_agg(id::text, ',') || '}' as list from (select id from catalog order by rarity offset 900 limit 6) x \gset
\echo event items :event
\set owners 'select account_id, s.id, s.quantity, s.logged_at from player_items, unnest(ids, quantities, logged_at) s(id, quantity, logged_at) where ids && \'{':event'}\' and s.id = any(\'{':event'}\')'
select count(distinct account_id) as owners, count(*) as rows from (:owners) x;
vacuum (analyze) player_items;

\echo now: items by id
explain (analyze, buffers, costs off, timing off) select account_id, count(*), max(created_at) from items where id in (:event) group by 1;
\echo every player, no index
explain (analyze, buffers, costs off, timing off) select account_id, count(*), max(logged_at) from (:owners) x group by 1;

\echo a partial index per event
\timing on
create index event_owners on player_items (account_id) where ids && :'list';
\timing off
analyze player_items;
explain (analyze, buffers, costs off, timing off) select account_id, count(*), max(logged_at) from (:owners) x group by 1;
select pg_size_pretty(pg_relation_size('event_owners')) as partial_index;
drop index event_owners;

\echo a small table with only the event items
create table event_items (account_id text, id int, quantity int not null, logged_at timestamp not null, primary key (account_id, id));
insert into event_items :owners;
vacuum (analyze) event_items;
explain (analyze, buffers, costs off, timing off) select account_id, count(*), max(logged_at) from event_items where id in (:event) group by 1;
select pg_size_pretty(pg_total_relation_size('event_items')) as event_items;
drop table event_items;

\echo a gin index over all items, and what 300 syncs of players with 1,200 items write without and with it
create function wal_of_syncs() returns text language plpgsql as $$
declare before pg_lsn := pg_current_wal_insert_lsn();
begin
  update player_items p set ids = ids || 99999, quantities = quantities || 1, logged_at = logged_at || now()::timestamp
  from sizes s where s.account_id = p.account_id and s.player between 601 and 900;
  return pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_insert_lsn(), before) / 300);
end $$;
begin; select wal_of_syncs() as wal_per_sync_without; rollback;
\timing on
create index owners_gin on player_items using gin (ids);
\timing off
select pg_size_pretty(pg_relation_size('owners_gin')) as gin;
begin; select wal_of_syncs() as wal_per_sync_with; rollback;
drop function wal_of_syncs;
drop index owners_gin;
