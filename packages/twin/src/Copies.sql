-- Prepares a database to be copied: the time and the dice come from settings,
-- and every change to a row is written down. One block, as the client sends one
-- statement at a time.
do $setup$
declare t record;
begin
  create schema twin;

  create function twin.now() returns timestamptz language sql stable
    as $$ select current_setting('twin.now')::timestamptz $$;
  create function twin.clock_timestamp() returns timestamptz language sql stable
    as $$ select twin.now() $$;
  create function twin.statement_timestamp() returns timestamptz language sql stable
    as $$ select twin.now() $$;
  create function twin.transaction_timestamp() returns timestamptz language sql stable
    as $$ select twin.now() $$;
  create function twin.random() returns double precision language sql volatile
    as $$ select 0.5::double precision $$;
  -- Ours comes first in the search path, which nobody should notice.
  create function twin.current_schema() returns name language sql stable
    as $$ select 'public'::name $$;
  create sequence twin.ids start 32768;
  create function twin.gen_random_uuid() returns uuid language sql volatile
    as $$ select ('7e57' || to_hex(nextval('twin.ids')) || '-7e57-4e57-8e57-7e577e577e57')::uuid $$;

  create table twin.changes (
    id bigint generated always as identity primary key,
    table_name text not null,
    key_columns text[] not null,
    before jsonb,
    after jsonb
  );
  create function twin.note_change() returns trigger language plpgsql as $$
  begin
    insert into twin.changes (table_name, key_columns, before, after) values (
      tg_table_name,
      array(select unnest(tg_argv)),
      case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
      case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) end
    );
    return null;
  end $$;

  for t in
    select c.oid::regclass as name,
      string_agg(quote_literal(a.attname), ', ' order by a.attnum)
        filter (where i.indexrelid is not null) as key
    from pg_class c
    left join pg_index i on i.indrelid = c.oid and i.indisprimary
    left join pg_attribute a on a.attrelid = c.oid and a.attnum = any(i.indkey)
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    group by c.oid
  loop
    if t.key is null then
      raise 'Table % has no primary key, so its changes can not be compared', t.name;
    end if;
    execute format('create trigger twin_rows after insert or update or delete on %s for each row execute function twin.note_change(%s)', t.name, t.key);
    execute format('create trigger twin_truncate after truncate on %s execute function twin.note_change()', t.name);
  end loop;

  for t in
    select format('%I.%I', table_schema, table_name) as name, column_name,
      replace(column_default, 'now()', 'twin.now()') as value
    from information_schema.columns
    where table_schema = 'public' and column_default like '%now()%'
  loop
    execute format('alter table %s alter column %I set default %s', t.name, t.column_name, t.value);
  end loop;
end $setup$;
