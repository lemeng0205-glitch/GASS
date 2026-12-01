// v0.3.0 | 2026-12-01 | 主圖改用固定網址 /m/<slug>/c/<id>（簽名連結會過期，頁面快取後破圖）
// v0.2.0 | 2026-11-26 | 電子模板預覽圖的簽名連結改為同時取得（原本逐張等待）
// v0.1.0 | 2026-11-18 | 媒體庫資料存取（warranty_media_files / warranty_media_versions + bucket warranty-media）
// 只能在伺服器端使用。所有放進網址的值（id、slug）都先驗證格式，不拼接使用者原文。
import 'server-only'
import {
  rest, storageExists, storageRemove, storageSignedUpload, storageSignedUrl,
} from './supabaseRest'
import {
  ALLOWED_LABEL, ALLOWED_MIME, MAX_VERSIONS, MEDIA_BUCKET, buildFilePath, isPathFor, isSlug, isUuid, mimeNameOk, sizeError,
  type MediaKind, type MediaScope,
} from './mediaConfig'

export interface MediaVersion {
  id: string; media_id: string; version_no: number; file_path: string; file_name: string
  mime_type: string; size_bytes: number; uploaded_by: string | null; created_at: string
}
export interface MediaFile {
  id: string; slug: string; lang: string; title: string; kind: MediaKind; sku: string | null
  is_published: boolean; current_version_id: string | null; view_count: number
  countries: string[]
  listed: boolean
  scope: MediaScope
  cover_path: string | null          // 預覽圖（例如 PDF 第一頁），存在同一個 bucket
  category?: string | null           // 說明書類別：stylus／keyboard／自訂名稱（009）
  created_by: string | null; created_at: string; updated_at: string
}
export interface MediaItem extends MediaFile { versions: MediaVersion[] }
export interface UploadedFileInfo { file_path: string; file_name: string; mime_type: string; size_bytes: number }

const FILES = 'warranty_media_files'
const VERS = 'warranty_media_versions'

// ---------- 後台 ----------
export async function listAll(): Promise<MediaItem[] | null> {
  const f = await rest<MediaFile[]>(`${FILES}?select=*&order=updated_at.desc`)
  const v = await rest<MediaVersion[]>(`${VERS}?select=*&order=version_no.desc`)
  if (!f.ok || !v.ok) return null
  const by = new Map<string, MediaVersion[]>()
  for (const x of v.data ?? []) by.set(x.media_id, [...(by.get(x.media_id) ?? []), x])
  return (f.data ?? []).map(m => ({ ...m, versions: by.get(m.id) ?? [] }))
}

/** 檢查 client 回報的上傳資訊；合法回 null，否則回中文錯誤訊息 */
export async function validateUpload(slug: string, lang: string, f: Partial<UploadedFileInfo> | undefined): Promise<string | null> {
  if (!f || typeof f.file_path !== 'string' || typeof f.file_name !== 'string' || typeof f.mime_type !== 'string') return '缺少檔案資訊'
  if (!ALLOWED_MIME[f.mime_type]) return `只支援 ${ALLOWED_LABEL}`
  const tooBig = sizeError(f.mime_type, Number(f.size_bytes ?? 0))
  if (tooBig) return tooBig
  if (f.file_name.length > 255) return '檔名過長'
  if (!mimeNameOk(f.mime_type, f.file_name)) return '這種檔案只接受 GoodNotes（.goodnotes）、Notability（.nbn／.note）或 ZIP'
  if (!isPathFor(f.file_path, slug, lang)) return '檔案路徑不正確'
  if (!(await storageExists(MEDIA_BUCKET, f.file_path))) return '找不到已上傳的檔案，請重新上傳'
  return null
}

/** 新增版本並設為目前版本（「覆蓋」就是這個動作），只保留最近 MAX_VERSIONS 版 */
export async function addVersion(mediaId: string, f: UploadedFileInfo, username: string): Promise<{ version?: MediaVersion; error?: string }> {
  const last = await rest<Array<{ version_no: number }>>(
    `${VERS}?select=version_no&media_id=eq.${mediaId}&order=version_no.desc&limit=1`)
  if (!last.ok) return { error: '儲存版本失敗，請再試一次' }
  const nextNo = (last.data?.[0]?.version_no ?? 0) + 1

  const ins = await rest<MediaVersion[]>(VERS, {
    method: 'POST', returning: true,
    body: { media_id: mediaId, version_no: nextNo, file_path: f.file_path, file_name: f.file_name,
            mime_type: f.mime_type, size_bytes: f.size_bytes, uploaded_by: username },
  })
  if (ins.code === '23505') return { error: '這個檔案已經登記過了' }
  const ver = ins.data?.[0]
  if (!ins.ok || !ver) return { error: '儲存版本失敗，請再試一次' }

  const up = await rest(`${FILES}?id=eq.${mediaId}`, {
    method: 'PATCH', body: { current_version_id: ver.id, updated_at: new Date().toISOString() },
  })
  if (!up.ok) return { error: '更新目前版本失敗，請再試一次' }

  const all = await rest<Array<{ id: string; file_path: string }>>(
    `${VERS}?select=id,file_path&media_id=eq.${mediaId}&order=version_no.desc`)
  const stale = (all.data ?? []).slice(MAX_VERSIONS)
  if (stale.length) {
    await storageRemove(MEDIA_BUCKET, stale.map(v => v.file_path))
    await rest(`${VERS}?id=in.(${stale.map(v => v.id).join(',')})`, { method: 'DELETE' })
  }
  return { version: ver }
}

export async function createFile(
  input: { slug: string; lang: string; title: string; kind: MediaKind; sku: string | null; countries: string[]; listed: boolean; scope: MediaScope; category?: string | null; file: UploadedFileInfo },
  username: string,
): Promise<{ data?: MediaFile; error?: string; status?: number }> {
  const ins = await rest<MediaFile[]>(FILES, {
    method: 'POST', returning: true,
    body: { slug: input.slug, lang: input.lang, title: input.title, kind: input.kind, sku: input.sku, countries: input.countries, listed: input.listed, scope: input.scope, created_by: username,
            ...(input.category ? { category: input.category } : {}) },   // 沒指定就不送，009 還沒執行時照常能上傳
  })
  if (ins.code === '23505') return { error: '這個編號與語言已經有文件了，請改用該文件的「覆蓋」', status: 400 }
  const media = ins.data?.[0]
  if (!ins.ok || !media) return { error: '建立失敗，請稍後再試', status: 500 }
  const r = await addVersion(media.id, input.file, username)
  if (r.error) {
    await rest(`${FILES}?id=eq.${media.id}`, { method: 'DELETE' })
    return { error: r.error, status: 500 }
  }
  return { data: media }
}

export async function patchFile(id: string, patch: Record<string, unknown>): Promise<{ data?: MediaFile; error?: string; status?: number }> {
  const r = await rest<MediaFile[]>(`${FILES}?id=eq.${id}`, {
    method: 'PATCH', returning: true, body: { ...patch, updated_at: new Date().toISOString() },
  })
  if (r.code === '23505') return { error: '這個編號與語言已經有文件了，請換一個', status: 400 }
  const row = r.data?.[0]
  if (!r.ok || !row) return { error: '更新失敗，請稍後再試', status: 500 }
  return { data: row }
}

/** 設定／清除預覽圖。路徑必須屬於該文件（slug／lang）、副檔名是圖片、檔案真的已上傳；舊預覽圖檔會一併刪除 */
export async function setCover(id: string, path: string | null): Promise<{ error?: string; status?: number }> {
  const m = await rest<Array<{ slug: string; lang: string; cover_path: string | null }>>(`${FILES}?select=slug,lang,cover_path&id=eq.${id}`)
  const row = m.data?.[0]
  if (!m.ok || !row) return { error: '找不到這份文件', status: 404 }
  if (path !== null) {
    if (path.length > 300 || !/\.(webp|jpg|png)$/.test(path) || !isPathFor(path, row.slug, row.lang)) return { error: '預覽圖路徑不正確', status: 400 }
    if (!(await storageExists(MEDIA_BUCKET, path))) return { error: '找不到已上傳的預覽圖，請重新上傳', status: 400 }
  }
  const up = await rest(`${FILES}?id=eq.${id}`, { method: 'PATCH', body: { cover_path: path, updated_at: new Date().toISOString() } })
  if (!up.ok) return { error: '儲存預覽圖失敗，請稍後再試', status: 500 }
  if (row.cover_path && row.cover_path !== path) await storageRemove(MEDIA_BUCKET, [row.cover_path])
  return {}
}

export async function deleteFile(id: string): Promise<boolean> {
  const v = await rest<Array<{ file_path: string }>>(`${VERS}?select=file_path&media_id=eq.${id}`)
  if (!v.ok) return false
  const c = await rest<Array<{ cover_path: string | null }>>(`${FILES}?select=cover_path&id=eq.${id}`)
  const cover = c.data?.[0]?.cover_path
  await storageRemove(MEDIA_BUCKET, [...(v.data ?? []).map(x => x.file_path), ...(cover ? [cover] : [])])
  const d = await rest(`${FILES}?id=eq.${id}`, { method: 'DELETE' })   // 版本會連帶刪除
  return d.ok
}

export async function restoreVersion(id: string, versionId: string): Promise<{ data?: MediaFile; error?: string; status?: number }> {
  const v = await rest<Array<{ id: string }>>(`${VERS}?select=id&id=eq.${versionId}&media_id=eq.${id}`)
  if (!v.ok || !v.data?.length) return { error: '找不到這個版本（可能已超過保留的 3 版）', status: 404 }
  const r = await patchFile(id, { current_version_id: versionId })
  return r.error ? { error: '還原失敗，請稍後再試', status: 500 } : r
}

export async function uploadUrl(slug: string, lang: string, mime: string, size: number): Promise<{ path: string; token: string } | { error: string }> {
  if (!ALLOWED_MIME[mime]) return { error: `只支援 ${ALLOWED_LABEL}` }
  const tooBig = sizeError(mime, size)
  if (tooBig) return { error: tooBig }
  const path = buildFilePath(slug, lang, mime)
  const s = await storageSignedUpload(MEDIA_BUCKET, path)
  return s ? { path, token: s.token } : { error: '無法建立上傳連結，請稍後再試' }
}

/** 後台下載：簽名連結 60 秒有效，並以原檔名下載。版本必須屬於該文件 */
export async function downloadUrl(id: string, versionId?: string): Promise<{ url: string } | { error: string; status: number }> {
  let vid = versionId
  if (vid === undefined) {
    const m = await rest<Array<{ current_version_id: string | null }>>(`${FILES}?select=current_version_id&id=eq.${id}`)
    vid = m.data?.[0]?.current_version_id ?? undefined
  }
  if (!vid || !isUuid(vid)) return { error: '這份文件目前沒有可下載的檔案', status: 404 }
  const v = await rest<Array<{ file_path: string; file_name: string }>>(
    `${VERS}?select=file_path,file_name&id=eq.${vid}&media_id=eq.${id}`)
  const row = v.data?.[0]
  if (!v.ok || !row) return { error: '找不到這個版本（可能已超過保留的 3 版）', status: 404 }
  const url = await storageSignedUrl(MEDIA_BUCKET, row.file_path, 60, row.file_name)
  return url ? { url } : { error: '產生下載連結失敗，請稍後再試', status: 500 }
}

// ---------- 公開（消費者） ----------
export interface PublicDoc {
  id: string; slug: string; title: string; kind: string; lang: string; countries: string[]
  current_version_id: string; updated_at: string
  category?: string | null
  cover_path?: string | null     // 主圖（專員在 ERP 上傳；說明書卡片用）
}
type RawPublic = Omit<PublicDoc, 'current_version_id'> & { current_version_id: string | null }
const PUBLIC_COLS = 'id,slug,title,kind,lang,countries,current_version_id,updated_at'

/** 某編號底下「已上架且有目前版本」的文件。只讀公開需要的欄位 */
export async function publishedBySlug(slug: string): Promise<PublicDoc[]> {
  if (!isSlug(slug)) return []
  const r = await rest<RawPublic[]>(`${FILES}?select=${PUBLIC_COLS}&slug=eq.${slug}&is_published=eq.true`)
  return (r.data ?? []).filter((d): d is PublicDoc => !!d.current_version_id)
}

/** 所有「已上架、類型為說明書、勾選顯示在保固網站、有目前版本」的文件（國家頁的產品清單由這裡自動產生）。
 *  沒勾「顯示在保固網站」的文件不會出現在清單，但 /m/<編號> 的 QR 連結照常可用（那邊用 publishedBySlug）。 */
export async function publishedManuals(): Promise<PublicDoc[]> {
  const q = `is_published=eq.true&kind=eq.manual&listed=eq.true&scope=eq.global&order=slug.asc`
  let r = await rest<RawPublic[]>(`${FILES}?select=${PUBLIC_COLS},category,cover_path&${q}`)
  if (!r.ok) r = await rest<RawPublic[]>(`${FILES}?select=${PUBLIC_COLS},category&${q}`)
  if (!r.ok) r = await rest<RawPublic[]>(`${FILES}?select=${PUBLIC_COLS}&${q}`)   // 類別欄位（009）還沒建時，退回沒有類別的版本，頁面不壞
  return (r.data ?? []).filter((d): d is PublicDoc => !!d.current_version_id)
}

export async function publishedFile(slug: string, id: string): Promise<{ id: string; current_version_id: string } | null> {
  if (!isSlug(slug) || !isUuid(id)) return null
  const r = await rest<Array<{ id: string; current_version_id: string | null }>>(
    `${FILES}?select=id,current_version_id&id=eq.${id}&slug=eq.${slug}&is_published=eq.true`)
  const m = r.data?.[0]
  return m?.current_version_id ? { id: m.id, current_version_id: m.current_version_id } : null
}

/** 主圖的公開網址（固定不變）。頁面會被快取很久，不能直接放 1 小時就過期的簽名連結（會破圖），
 *  改放 /m/<slug>/c/<id>，每次請求由伺服器重新簽名再轉址。?v= 讓換圖後瀏覽器不會拿到舊圖 */
export function coverUrl(slug: string, id: string, path: string): string {
  let h = 0
  for (let i = 0; i < path.length; i++) h = (h * 31 + path.charCodeAt(i)) | 0
  return `/m/${encodeURIComponent(slug)}/c/${id}?v=${(h >>> 0).toString(36)}`
}

/** 已上架文件的主圖路徑（給 /m/<slug>/c/<id> 用）。下架、沒主圖一律 null */
export async function publishedCoverPath(slug: string, id: string): Promise<string | null> {
  if (!isSlug(slug) || !isUuid(id)) return null
  const r = await rest<Array<{ cover_path: string | null }>>(
    `${FILES}?select=cover_path&id=eq.${id}&slug=eq.${slug}&is_published=eq.true`)
  return r.data?.[0]?.cover_path || null
}

/** 所有「已上架、類型為電子模板、勾選顯示、有目前版本」的文件，附目前版本的檔名與大小（給國家頁的模板清單） */
export interface PublicTemplate extends PublicDoc { file_name: string; size_bytes: number; cover_url: string | null }
export async function publishedTemplates(): Promise<PublicTemplate[]> {
  type Row = RawPublic & { cover_path?: string | null }
  const q = `is_published=eq.true&kind=eq.template&listed=eq.true&scope=eq.global&order=title.asc`
  let r = await rest<Row[]>(`${FILES}?select=${PUBLIC_COLS},cover_path&${q}`)
  if (!r.ok) r = await rest<Row[]>(`${FILES}?select=${PUBLIC_COLS}&${q}`)   // 預覽圖欄位（008）還沒建時，退回沒有預覽圖的版本，頁面不壞
  const docs = (r.data ?? []).filter((d): d is Row & { current_version_id: string } => !!d.current_version_id)
  const ids = docs.map(d => d.current_version_id).filter(isUuid)
  if (!ids.length) return []
  const v = await rest<Array<{ id: string; file_name: string; size_bytes: number }>>(
    `${VERS}?select=id,file_name,size_bytes&id=in.(${ids.join(',')})`)
  const by = new Map((v.data ?? []).map(x => [x.id, x]))
  // 預覽圖：固定網址，實際檔案由 /m/<slug>/c/<id> 每次重新簽名
  const out = await Promise.all(docs.map(async (d): Promise<PublicTemplate | null> => {
    const ver = by.get(d.current_version_id)
    if (!ver) return null
    const cover_url = d.cover_path ? coverUrl(d.slug, d.id, d.cover_path) : null
    const { cover_path: _c, ...rest0 } = d
    return { ...rest0, current_version_id: d.current_version_id, file_name: ver.file_name, size_bytes: Number(ver.size_bytes) || 0, cover_url }
  }))
  return out.filter((x): x is PublicTemplate => !!x)
}

export async function versionInfo(versionId: string): Promise<{ file_path: string; mime_type: string; file_name: string } | null> {
  if (!isUuid(versionId)) return null
  const r = await rest<Array<{ file_path: string; mime_type: string; file_name: string }>>(
    `${VERS}?select=file_path,mime_type,file_name&id=eq.${versionId}`)
  return r.data?.[0] ?? null
}

export async function incView(id: string): Promise<void> {
  await rest('rpc/warranty_media_inc_view', { method: 'POST', body: { p_id: id } })
}
