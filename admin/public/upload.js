// 上傳前在瀏覽器裡處理圖片：縮到網站用得到的大小、轉成 WebP。
// 重新編碼也會去掉照片裡的 EXIF（拍攝地點、手機型號），不會跟著公開到網站上。

const MAX_SIDE = 1600;
const MAX_BYTES = 480_000;
export const ACCEPT = 'image/png,image/jpeg,image/webp,image/avif,image/gif,image/bmp';

const toBlob = (canvas, type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q));

/** File → { blob, width, height }；不是圖片或太大壓不下來時丟出錯誤（訊息可以直接顯示） */
export async function prepareImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('這個檔案不是可以使用的圖片（支援 PNG、JPEG、WebP、AVIF）。');
  }
  let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  try {
    for (let round = 0; round < 4; round++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const q of [0.86, 0.76, 0.64]) {
        let blob = await toBlob(canvas, 'image/webp', q);
        // Safari 不會輸出 WebP，會變成 PNG：改用 JPEG（先鋪白底，JPEG 沒有透明）
        if (blob && blob.type !== 'image/webp') {
          ctx.globalCompositeOperation = 'destination-over';
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          blob = await toBlob(canvas, 'image/jpeg', q);
        }
        if (blob && blob.size <= MAX_BYTES) return { blob, width: canvas.width, height: canvas.height };
      }
      scale *= 0.7;
    }
  } finally {
    bitmap.close();
  }
  throw new Error('圖片壓縮後還是太大，請先裁小一點再試。');
}

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',', 2)[1]);
    r.onerror = () => reject(new Error('讀不到這個檔案。'));
    r.readAsDataURL(blob);
  });

// 剛上傳、還沒部署的圖片在網站上還打不開，預覽時先用本機的版本
const local = new Map();
/** 站內路徑（/projects/x.webp）→ 可以在後台顯示的網址；外部網址受 CSP 限制不能顯示，回傳 null */
export function previewUrl(src, site) {
  if (!src) return null;
  if (local.has(src)) return local.get(src);
  if (src.startsWith('/') && !src.startsWith('//')) return new URL(src, site.url).href;
  try {
    return new URL(src).origin === new URL(site.url).origin ? src : null;
  } catch {
    return null;
  }
}

/** 壓縮並上傳，回傳網站上的路徑，例如 /projects/my-app-1a2b3c4d.webp */
export async function uploadImage(app, site, col, file) {
  const { blob } = await prepareImage(file);
  const { url } = await app.api('POST', `/m/site-content/sites/${site.id}/collections/${col.id}/uploads`, { name: file.name || 'image', data: await toBase64(blob) });
  if (!local.has(url)) local.set(url, URL.createObjectURL(blob));
  return url;
}
