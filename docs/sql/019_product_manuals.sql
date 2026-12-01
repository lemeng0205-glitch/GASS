-- v0.1.0 | 2026-12-01 | 產品總覽：保固表單的產品（warranty_products）連到它的說明書（可多個連結編號，例如同一款鍵盤的英文／西文／德文／日文說明書）
--
-- 執行位置：Supabase 專案 pzvthhadlaoslebbmvlw（保固網站）的 SQL Editor。可重複執行。只動 warranty_products。
-- 用途：保固表單依國家列出產品——產品的說明書有指定給哪些國家，那些國家的表單才列出它；沒有連任何說明書的產品，所有國家都列出。
-- 回復：alter table public.warranty_products drop column if exists manual_slugs;

begin;

alter table public.warranty_products
  add column if not exists manual_slugs text[] not null default '{}';

alter table public.warranty_products drop constraint if exists warranty_products_manual_slugs_check;
alter table public.warranty_products
  add constraint warranty_products_manual_slugs_check check (cardinality(manual_slugs) <= 50);

-- 現有 10 個產品的對應（依名稱逐一指定；只連海外說明書，台灣專用的中文版不連）
update public.warranty_products set manual_slugs = '{eip-pencil-2}'                                                  where name = 'eiP Pencil 2';
update public.warranty_products set manual_slugs = '{pencil-x}'                                                      where name = 'eiP Pencil X';
update public.warranty_products set manual_slugs = '{eip-pencil-x-classic-manual}'                                   where name = 'eiP Pencil X Classic';
update public.warranty_products set manual_slugs = '{usi2-ultra}'                                                    where name = 'eiP USI 2.0 Ultra';
update public.warranty_products set manual_slugs = '{penoval-usi2}'                                                  where name = 'Penoval USI 2.0';
update public.warranty_products set manual_slugs = '{penoval-usi2-lite}'                                             where name = 'Penoval USI 2.0 Lite';
update public.warranty_products set manual_slugs = '{hyperkeys,hyperkeysuk}'                                         where name = 'eiP HyperKeys Keyboard';
update public.warranty_products set manual_slugs = '{magnetix-2,eip-magnetix-ipad-japanese}'                         where name = 'eiP Magnetix Keyboard (iPad)';
update public.warranty_products set manual_slugs = '{magnetix-pixel,eip-gpt-magnetix-spanish,eipmagnetixgptgerman,mx2pixeljp}' where name = 'eiP Magnetix Keyboard (Pixel Tablet)';
-- eiP Magnetix Keyboard Lite：目前沒有說明書 → 不連（所有國家的表單都列出）

commit;

-- 執行後確認（唯讀）：
-- select name, manual_slugs from public.warranty_products order by sort;
