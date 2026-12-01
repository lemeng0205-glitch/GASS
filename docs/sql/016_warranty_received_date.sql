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
