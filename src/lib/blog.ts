// 部落格文章的共用工具
import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

/** 所有已發布的文章，新到舊 */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog', (p) => !p.data.draft);
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

/** 閱讀時間（分鐘）：中文約每分鐘 400 字、英文約 200 字 */
export function readingMinutes(body: string | undefined): number {
  const text = (body ?? '').replace(/```[\s\S]*?```/g, ' ');
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length;
  const words = (text.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+/g) ?? []).length;
  return Math.max(1, Math.round(cjk / 400 + words / 200));
}

export function postUrl(p: Post): string {
  return `/blog/${p.id}/`;
}

/** Markdown → 純文字（搜尋用，不求完整）：拿掉程式碼區塊、連結網址、標記符號 */
export function plainText(body: string | undefined): string {
  return (body ?? '')
    // 註解不會出現在網頁上，也不能出現在 search.json。和程式碼一起由左到右找，才不會互相切斷；
    // 行內程式碼留著（文章可能在介紹 `<!--`）；沒有結尾的註解只有寫在行首才算，會一直到文章結束
    .replace(/(```|~~~)[\s\S]*?\1|(`+[^`\n]+`+)|<!--[\s\S]*?-->|(?<=^|\n) {0,3}<!--[\s\S]*$/g, (_, fence, code) => code ?? ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(?:#{1,6}|>|[-*+]|\d+\.)[ \t]+/gm, '')
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, ' ')
    // 底線不拿掉，lower_bound 這種名稱才搜得到
    .replace(/[*`~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 最後修改的日期：有填 updated 且比發布日期晚就用它，否則是發布日期 */
export function lastModified(p: Post): Date {
  const { date, updated } = p.data;
  return updated && updated > date ? updated : date;
}

/** 相關文章：標籤重疊最多的排前面，一樣多時新的優先；完全沒有重疊的不列 */
export function relatedPosts(post: Post, posts: Post[], exclude: (Post | null)[] = [], limit = 3): Post[] {
  const skip = new Set([post.id, ...exclude.map((p) => p?.id)]);
  const norm = (t: string) => t.toLowerCase();
  const tags = new Set(post.data.tags.map(norm));
  return posts
    .filter((p) => !skip.has(p.id))
    .map((p) => ({ p, n: new Set(p.data.tags.map(norm).filter((t) => tags.has(t))).size }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || b.p.data.date.getTime() - a.p.data.date.getTime())
    .slice(0, limit)
    .map((x) => x.p);
}
