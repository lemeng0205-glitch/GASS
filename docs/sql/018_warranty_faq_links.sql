-- v0.2.0 | 2026-12-01 | 採用（專案內編號 018）：獨立小表，以說明書 slug 為主鍵；ERP「海外產品 FAQ」維護
-- v0.1.0 | 2026-12-01 | 全球保固頁第二輪調整：各產品的 FAQ 網址（提案）
--
-- 需求：國家頁每張說明書卡片上，「Manual →」旁邊多一個「FAQ →」按鈕，
--       每個產品可以連到不同的網址；沒有設定網址的產品不顯示按鈕。
--       業務要能在 ERP 後台自己維護這些網址。
--
-- 執行位置：Supabase 專案 pzvthhadlaoslebbmvlw 的 SQL Editor。可重複執行。
-- 回復：drop table if exists public.warranty_faq_links;

begin;

create table if not exists public.warranty_faq_links (
  -- 對應說明書卡片的 slug（warranty_media_files.slug）。一個產品在各語言共用同一個 slug，所以用它當主鍵。
  slug       text primary key check (slug ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  -- 只接受 https 網址，避免被填入 javascript: 之類的內容
  faq_url    text not null check (faq_url ~ '^https://[^\s]+$' and char_length(faq_url) <= 500),
  updated_by text check (updated_by is null or char_length(updated_by) <= 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 比照其他 warranty_ 表：只給伺服器端用
alter table public.warranty_faq_links enable row level security;
revoke all on public.warranty_faq_links from anon, authenticated;

commit;

-- 執行後確認（唯讀）。預期 acl 只有 postgres 與 service_role、rls = true。
-- select relname, relrowsecurity, relacl::text from pg_class
-- where relnamespace = 'public'::regnamespace and relname = 'warranty_faq_links';
