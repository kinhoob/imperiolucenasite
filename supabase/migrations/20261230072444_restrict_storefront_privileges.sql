-- Ordinary clients never need table-maintenance privileges.
revoke truncate, references, trigger, maintain on table
  public.products, public.categories, public.banners, public.settings,
  public.orders, public.product_costs, public.product_wholesale_prices
from anon, authenticated;
-- Apply the storefront allowlist in addition to the existing preview rules.
create policy storefront_setting_keys on public.settings
  as restrictive for select to anon
  using (key in ('store_name','whatsapp','instagram','preview_mode','show_featured',
    'show_best','freight_estimate_enabled','wholesale_cart_rule','wholesale_notice_rule'));
