-- v0.1.0 | 2026-12-03 | 海外鍵盤說明書名稱統一用「Keyboard」（原「Keyboard Case」）
--
-- 執行位置：Supabase「eiP AI系統+全球保固」（pzvthhadlaoslebbmvlw）的 SQL Editor。可重複執行。
-- 只改 warranty_media_files 的標題文字；連結編號、檔案、國家都不變（印出去的 QR 不受影響）。
-- 2026-12-03 查詢：符合的有 7 筆，全部是海外說明書（台灣的中文名稱不受影響）。
-- 回復：用最下面的查詢先把舊標題記下來。

update public.warranty_media_files
   set title = replace(title, 'Keyboard Case', 'Keyboard'), updated_at = now()
 where title like '%Keyboard Case%' and not (countries @> array['tw']);

-- 執行後確認（唯讀）。預期 0 筆。
-- select slug, lang, title from public.warranty_media_files where title like '%Keyboard Case%';
