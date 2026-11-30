-- v0.1.0 | 2026-11-30 | 各國說明書的顯示順序（類別順序＋產品順序）：業務在 ERP「全球服務中心 ▸ 網站排序」自己調整
--
-- 執行位置：Supabase 專案 pzvthhadlaoslebbmvlw 的 SQL Editor。可重複執行。只新增 warranty_display_order 一張表，不動其他表。
-- 每個國家一列；沒有資料的國家沿用原本的順序，所以執行後網站不會有任何變化。
-- 回復：drop table if exists public.warranty_display_order;（網站自動回到原本的順序）
--
-- 欄位：
--   country        國家代碼（tw、intl、us、jp…）
--   cat_order      類別順序（warranty_categories.key，例：{keyboard,stylus}）
--   product_order  產品順序（說明書的連結編號 slug）。沒列在裡面的產品（例如新上架）排在最後
--   updated_by     最後修改的 ERP 帳號

begin;

create table if not exists public.warranty_display_order (
  country        text primary key check (country ~ '^[a-z]{2,8}$'),
  cat_order      text[] not null default '{}' check (cardinality(cat_order) <= 50),
  product_order  text[] not null default '{}' check (cardinality(product_order) <= 500),
  updated_by     text check (updated_by is null or char_length(updated_by) <= 64),
  updated_at     timestamptz not null default now()
);

-- 權限：比照其他 warranty_ 表 —— RLS 開啟、不建 policy、只有伺服器端（service_role）能存取
alter table public.warranty_display_order enable row level security;
revoke all on public.warranty_display_order from anon, authenticated;

commit;

-- 執行後確認（唯讀）。預期：0 筆；rls = true；acl 只有 postgres 與 service_role。
-- select count(*) from public.warranty_display_order;
-- select relname, relrowsecurity as rls, relacl::text as acl from pg_class
-- where relnamespace = 'public'::regnamespace and relname = 'warranty_display_order';
