alter policy storefront_setting_keys on public.settings to anon
  using (key in ('store_name','whatsapp','instagram','preview_mode','show_featured',
    'show_best','freight_estimate_enabled','wholesale_cart_rule','wholesale_notice_rule',
    'announcement_messages'));

alter table public.settings add constraint store_announcements_format check (
  case when key = 'announcement_messages' then
    case when jsonb_typeof(value::jsonb) = 'array' then
      jsonb_array_length(value::jsonb) <= 3
      and not jsonb_path_exists(value::jsonb, '$[*] ? (@.type() != "string")')
      and length(value) <= 1000
    else false end
  else true end
);
