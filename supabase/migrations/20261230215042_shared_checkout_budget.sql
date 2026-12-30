create table private.checkout_budget (
  operation text primary key,
  minute_start timestamptz not null,
  hour_start timestamptz not null,
  minute_count integer not null,
  hour_count integer not null
);
alter table private.checkout_budget enable row level security;
revoke all on private.checkout_budget from public, anon, authenticated, service_role;

create function private.consume_checkout_budget(operation_name text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  minute_floor timestamptz := date_trunc('minute', statement_timestamp());
  hour_floor timestamptz := date_trunc('hour', statement_timestamp());
  minute_limit integer;
  hour_limit integer;
begin
  case operation_name
    when 'order' then minute_limit := 20; hour_limit := 120;
    when 'quote' then minute_limit := 240; hour_limit := 2400;
    else raise exception 'Operação inválida';
  end case;
  insert into private.checkout_budget as budget
    values (operation_name, minute_floor, hour_floor, 1, 1)
  on conflict (operation) do update
    set minute_start = greatest(budget.minute_start, excluded.minute_start),
        hour_start = greatest(budget.hour_start, excluded.hour_start),
        minute_count = case when budget.minute_start < excluded.minute_start then 1 else budget.minute_count + 1 end,
        hour_count = case when budget.hour_start < excluded.hour_start then 1 else budget.hour_count + 1 end
    where (budget.minute_start < excluded.minute_start or budget.minute_count < minute_limit)
      and (budget.hour_start < excluded.hour_start or budget.hour_count < hour_limit);
  if not found then
    raise sqlstate 'PT429' using message = 'Muitas solicitações. Aguarde e tente novamente.';
  end if;
end;
$$;
revoke all on function private.consume_checkout_budget(text) from public, anon, authenticated, service_role;

do $migration$
declare
  order_def text := pg_get_functiondef('private.register_priced_cart(uuid,jsonb,jsonb,jsonb)'::regprocedure);
  quote_def text := pg_get_functiondef('private.quote_wholesale_cart(jsonb)'::regprocedure);
  insert_line text := 'insert into public.orders(';
  quote_line text := 'return private.price_bag(p_items, false)';
begin
  if position(insert_line in order_def) = 0 or position(quote_line in quote_def) = 0 then
    raise exception 'Definição da loja diferente da esperada';
  end if;
  execute replace(order_def, insert_line, 'perform private.consume_checkout_budget(''order''); ' || insert_line);
  execute replace(quote_def, quote_line, 'perform private.consume_checkout_budget(''quote''); ' || quote_line);
end;
$migration$;
