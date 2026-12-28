select t as format,
  pg_size_pretty(pg_relation_size(t::regclass)) as heap,
  pg_size_pretty(coalesce(pg_total_relation_size(nullif(c.reltoastrelid, 0)), 0)) as toast,
  pg_size_pretty(pg_indexes_size(t::regclass)) as indexes,
  pg_size_pretty(pg_total_relation_size(t::regclass)) as total,
  round(pg_total_relation_size(t::regclass) / (select count(*) from accounts)::numeric) as bytes_per_player
from unnest(string_to_array(:'tables', ',')) t join pg_class c on c.oid = t::regclass;
