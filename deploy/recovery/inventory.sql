select jsonb_build_object(
  'migrations', (select jsonb_agg(name order by name) from fidelia.schema_migrations),
  'shops', (select count(*) from fidelia.shops),
  'cards', (select count(*) from fidelia.cards),
  'movements', (select count(*) from fidelia.movements),
  'deliveries', (select count(*) from fidelia.deliveries),
  'tables', (select jsonb_agg(table_schema || '.' || table_name order by table_schema, table_name)
    from information_schema.tables where table_schema in ('fidelia','fidelia_private') and table_type='BASE TABLE')
);
