begin;

do $$
begin
  if exists (
    select 1
    from public.produtos
    where "Nome" is null
      or nullif(regexp_replace("Nome", '[[:space:]]', '', 'g'), '') is null
      or char_length("Nome") > 500
  ) then
    raise exception 'Existem nomes de produtos vazios ou com mais de 500 caracteres.';
  end if;

  if exists (
    select 1
    from public.produtos
    where codigo is null
      or nullif(regexp_replace(codigo, '[[:space:]]', '', 'g'), '') is null
      or char_length(codigo) > 100
  ) then
    raise exception 'Existem códigos de produto vazios ou com mais de 100 caracteres.';
  end if;

  if exists (
    select codigo
    from public.produtos
    group by codigo
    having count(*) > 1
  ) then
    raise exception 'Existem códigos de produto duplicados.';
  end if;

  if exists (
    select 1
    from public.produtos
    where preco is null or preco < 0
  ) then
    raise exception 'Existem preços nulos ou negativos.';
  end if;

  if exists (
    select 1
    from public.produtos
    where codigo_barras is not null
      and codigo_barras <> ''
      and (
        nullif(regexp_replace(codigo_barras, '[[:space:]]', '', 'g'), '') is null
        or char_length(codigo_barras) > 100
      )
  ) then
    raise exception 'Existem códigos de barras inválidos ou com mais de 100 caracteres.';
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.produtos'::regclass
      and conname = 'produtos_nome_valido_check'
  ) then
    alter table public.produtos
      add constraint produtos_nome_valido_check
      check (
        "Nome" is not null
        and nullif(regexp_replace("Nome", '[[:space:]]', '', 'g'), '') is not null
        and char_length("Nome") <= 500
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.produtos'::regclass
      and conname = 'produtos_codigo_valido_check'
  ) then
    alter table public.produtos
      add constraint produtos_codigo_valido_check
      check (
        codigo is not null
        and nullif(regexp_replace(codigo, '[[:space:]]', '', 'g'), '') is not null
        and char_length(codigo) <= 100
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.produtos'::regclass
      and conname = 'produtos_preco_nao_negativo_check'
  ) then
    alter table public.produtos
      add constraint produtos_preco_nao_negativo_check
      check (preco is not null and preco >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.produtos'::regclass
      and conname = 'produtos_codigo_barras_valido_check'
  ) then
    alter table public.produtos
      add constraint produtos_codigo_barras_valido_check
      check (
        codigo_barras is null
        or codigo_barras = ''
        or (
          nullif(regexp_replace(codigo_barras, '[[:space:]]', '', 'g'), '') is not null
          and char_length(codigo_barras) <= 100
        )
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.produtos'::regclass
      and conname = 'produtos_codigo_unique'
  ) then
    alter table public.produtos
      add constraint produtos_codigo_unique unique (codigo);
  end if;
end;
$$;

commit;
