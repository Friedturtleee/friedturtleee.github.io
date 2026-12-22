// 給搜尋引擎的網址清單：/sitemap.xml（不需要額外套件；robots.txt 有指向它）
import type { APIRoute } from 'astro';
import { getPosts, postUrl } from '../lib/blog';

export const GET: APIRoute = async ({ site }) => {
  const base = site ?? new URL('https://friedturtleee.me');
  const posts = await getPosts();
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const urls = [
    { path: '/' },
    { path: '/blog/', lastmod: posts[0] && day(posts[0].data.date) },
    ...posts.map((p) => ({ path: postUrl(p), lastmod: day(p.data.date) })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${new URL(u.path, base).href}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
