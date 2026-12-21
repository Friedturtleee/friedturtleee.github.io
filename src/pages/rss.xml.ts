// RSS 訂閱：/rss.xml（不需要額外套件）
import type { APIRoute } from 'astro';
import { getPosts, postUrl } from '../lib/blog';
import { profile } from '../lib/data';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const GET: APIRoute = async ({ site }) => {
  const base = site ?? new URL('https://friedturtleee.github.io');
  const posts = await getPosts();
  const items = posts
    .map((p) => {
      const url = new URL(postUrl(p), base).href;
      return `    <item>
      <title>${esc(p.data.title)}</title>
      <link>${url}</link>
      <guid>${url}</guid>
      <pubDate>${p.data.date.toUTCString()}</pubDate>
      <description>${esc(p.data.summary)}</description>
${p.data.tags.map((t) => `      <category>${esc(t)}</category>`).join('\n')}
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${esc(profile.name)} Blogs</title>
    <link>${new URL('/blog/', base).href}</link>
    <description>${esc(`${profile.name} 的文章：解題筆記、比賽心得與一些想法。`)}</description>
    <language>zh-TW</language>
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
