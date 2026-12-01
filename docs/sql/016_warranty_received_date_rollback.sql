-- v0.1.0 | 2026-12-01 | 回復用：撤銷 016_warranty_received_date.sql
--
-- -- 警告：會刪除 received_date 欄位裡的資料。
-- 若表內已有 purchase_date 為空的登錄（也就是 016 之後進來的海外登錄），
-- 最後一步把 purchase_date 改回必填會失敗並整份取消；那種情況要先決定那些資料怎麼處理。可重複執行。

begin;

drop index if exists public.warranty_registrations_lookup_idx;

alter table public.warranty_registrations drop constraint if exists warranty_registrations_some_date_check;
alter table public.warranty_registrations drop constraint if exists warranty_registrations_received_date_check;

alter table public.warranty_registrations drop column if exists received_date;

alter table public.warranty_registrations alter column purchase_date set not null;

commit;
