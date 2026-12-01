-- v0.1.0 | 2026-12-01 | 第二輪調整：016＋017＋018 合併，一次貼到 SQL Editor 執行即可（三份各自可重複執行）
-- 執行位置：Supabase 專案 pzvthhadlaoslebbmvlw（保固網站）的 SQL Editor。不是 ERP。

-- v0.2.0 | 2026-12-01 | 專案內編號改為 016（014、015 已被使用）；查詢索引改為 (email, order_no)：網站存的是小寫 Email 與整理過的訂單編號
-- v0.1.0 | 2026-12-01 | 全球保固頁第二輪調整：登錄改用「收到產品日」，保固＝收到日＋365 天
--
-- -- 執行位置：Supabase 專案 pzvthhadlaoslebbmvlw 的 SQL Editor。須先執行過 012、013。
-- 可重複執行。回復用 SQL 在 016_warranty_received_date_rollback.sql。
-- 只動 warranty_registrations；不改任何既有資料。
--
-- 為什麼要改：
--   業務決定海外登錄表單不再問購買日期，改問「收到產品的日期」，保固從那天起算 365 天。
--   - 新增 received_date。
--   - purchase_date 原本是必填，海外登錄不再提供，所以改成可留空；
--     台灣版照舊填 purchase_date，不受影響。
--   - 兩個日期至少要有一個，避免出現完全沒有日期的登錄。
--   warranty_until（既有欄位，目前都是空的）由伺服器在寫入時填 received_date + 365 天。

begin;

alter table public.warranty_registrations
  add column if not exists received_date date;

alter table public.warranty_registrations alter column purchase_date drop not null;

alter table public.warranty_registrations drop constraint if exists warranty_registrations_received_date_check;
alter table public.warranty_registrations
  add constraint warranty_registrations_received_date_check
  check (received_date is null or received_date >= date '2000-01-01');

-- 既有資料都有 purchase_date，所以這條不會擋到舊資料
alter table public.warranty_registrations drop constraint if exists warranty_registrations_some_date_check;
alter table public.warranty_registrations
  add constraint warranty_registrations_some_date_check
  check (purchase_date is not null or received_date is not null);

-- 查詢保固用「Email＋訂單編號」比對；兩欄各自已有索引，這裡補一個合併索引
-- （網站寫入時 Email 已轉小寫、訂單編號已整理成標準格式，所以直接用欄位本身）
create index if not exists warranty_registrations_lookup_idx
  on public.warranty_registrations (email, order_no);

commit;

-- 執行後確認（唯讀）。預期：received_date 存在且可留空；purchase_date 的 is_nullable = YES；權限不變。
-- select column_name, is_nullable from information_schema.columns
-- where table_schema = 'public' and table_name = 'warranty_registrations'
--   and column_name in ('purchase_date', 'received_date', 'warranty_until');
-- select relrowsecurity, relacl::text from pg_class
-- where relnamespace = 'public'::regnamespace and relname = 'warranty_registrations';

-- v0.3.0 | 2026-12-01 | 專案內編號改為 017
-- v0.2.0 | 2026-12-01 | 同時加入 channel（購買通路），供訂單編號格式檢查使用
-- v0.1.0 | 2026-12-01 | 全球保固頁第二輪調整：諮詢維修必須填訂單編號
--
-- -- 執行位置：Supabase 專案 pzvthhadlaoslebbmvlw 的 SQL Editor。須先執行過 012、013。
-- 可重複執行。只動 warranty_claims；不改任何既有資料。
--
-- 為什麼要改：
--   1. 業務決定：沒登錄過保固的顧客也可以聯繫客服，但必須填訂單編號。
--      warranty_claims 目前沒有地方存訂單編號。
--   2. 訂單編號要依購買通路檢查格式（Amazon、eBay、Newegg 各有格式），
--      所以申請也要記下購買通路。
--
-- 為什麼欄位在資料庫是「可留空」：
--   表內已有 1 筆沒有這兩項資料的測試申請，直接設成必填會失敗。
--   「必填」由表單與伺服器端 API 負責檢查。
--   等測試資料清掉之後，若想讓資料庫也強制，可以再跑最下面註解掉的兩行。
--
-- 回復：
--   alter table public.warranty_claims drop constraint if exists warranty_claims_order_no_check;
--   alter table public.warranty_claims drop constraint if exists warranty_claims_channel_check;
--   alter table public.warranty_claims drop column if exists order_no;   -- 會刪掉這一欄的資料
--   alter table public.warranty_claims drop column if exists channel;    -- 會刪掉這一欄的資料

begin;

alter table public.warranty_claims
  add column if not exists order_no text,
  add column if not exists channel  text;

-- 長度與 warranty_registrations 的同名欄位相同
alter table public.warranty_claims drop constraint if exists warranty_claims_order_no_check;
alter table public.warranty_claims
  add constraint warranty_claims_order_no_check
  check (order_no is null or char_length(order_no) between 1 and 64);

alter table public.warranty_claims drop constraint if exists warranty_claims_channel_check;
alter table public.warranty_claims
  add constraint warranty_claims_channel_check
  check (channel is null or char_length(channel) between 1 and 60);

commit;

-- 測試資料清除後，可選：
-- alter table public.warranty_claims alter column order_no set not null;
-- alter table public.warranty_claims alter column channel  set not null;

-- 執行後確認（唯讀）：
-- select column_name, is_nullable from information_schema.columns
-- where table_schema = 'public' and table_name = 'warranty_claims' and column_name in ('order_no', 'channel');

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
