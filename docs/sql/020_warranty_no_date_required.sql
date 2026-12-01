-- v0.2.0 | 2026-12-01 | 專案內編號改為 020（017 已被使用）
-- v0.1.0 | 2026-12-01 | 全球保固頁第三輪調整：登錄表單不再收任何日期
--
-- 執行位置：Supabase 專案 pzvthhadlaoslebbmvlw 的 SQL Editor。須先執行過 016。
-- 可重複執行。只動 warranty_registrations 的一個檢查條件；不改欄位、不改資料。
--
-- 為什麼要改：
--   業務決定海外登錄表單不讓顧客填「收到產品日」，只顯示一句說明
--   「Your warranty covers 365 days from the date you received the product.」
--   所以海外登錄從此沒有任何日期（purchase_date 與 received_date 都是空的）。
--   014 加的檢查條件「兩個日期至少要有一個」會讓這種登錄寫不進去，必須拿掉。
--
--   received_date 與 warranty_until 兩個欄位保留不刪（日後若改回收日期還能用），
--   只是海外登錄不再填它們。台灣版照舊填 purchase_date，不受影響。
--
-- 回復（表內若已有兩個日期都為空的登錄，這一行會失敗；要先處理那些資料）：
--   alter table public.warranty_registrations
--     add constraint warranty_registrations_some_date_check
--     check (purchase_date is not null or received_date is not null);

begin;

alter table public.warranty_registrations drop constraint if exists warranty_registrations_some_date_check;

commit;

-- 執行後確認（唯讀）。預期：查不到這個條件。
-- select conname from pg_constraint where conname = 'warranty_registrations_some_date_check';
