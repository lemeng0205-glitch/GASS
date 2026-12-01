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
