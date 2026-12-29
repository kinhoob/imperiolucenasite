-- Keep the existing validated implementations and their locked search paths.
-- Only the two invoker functions below belong in the exposed schema.
alter function public.quote_wholesale_cart(jsonb) set schema private;
alter function public.place_order_with_quote(uuid,jsonb,jsonb,jsonb) set schema private;

create function public.quote_wholesale_cart(p_items jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.quote_wholesale_cart(p_items) $$;

create function public.place_order_with_quote(
  p_request_id uuid, p_customer jsonb, p_items jsonb, p_expected_prices jsonb
) returns jsonb language sql security invoker set search_path = ''
as $$
  select private.place_order_with_quote(p_request_id,p_customer,p_items,p_expected_prices)
$$;

revoke all on function public.quote_wholesale_cart(jsonb),
  public.place_order_with_quote(uuid,jsonb,jsonb,jsonb),
  private.quote_wholesale_cart(jsonb),
  private.place_order_with_quote(uuid,jsonb,jsonb,jsonb)
from public, anon, authenticated, service_role;

grant execute on function public.quote_wholesale_cart(jsonb),
  public.place_order_with_quote(uuid,jsonb,jsonb,jsonb),
  private.quote_wholesale_cart(jsonb),
  private.place_order_with_quote(uuid,jsonb,jsonb,jsonb)
to anon, authenticated;

notify pgrst, 'reload schema';
