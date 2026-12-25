// 給搜尋引擎的網址清單：/sitemap.xml（不需要額外套件；robots.txt 有指向它）
import type { APIRoute } from 'astro';
import { taipeiDay } from '../lib/activity';
import { getPosts, lastModified, postUrl } from '../lib/blog';
import { contests, solves } from '../lib/contests';
import { projects } from '../lib/data';

export const GET: APIRoute = async ({ site }) => {
  const base = site ?? new URL('https://friedturtleee.me');
  const posts = await getPosts();
  const urls = [
    { path: '/' },
    { path: '/activity/', lastmod: [...contests, ...solves].map((x) => x.day).sort().at(-1) },
    ...projects.map((p) => ({ path: `/projects/${p.slug}/`, lastmod: undefined })),
    { path: '/blog/', lastmod: posts.map((p) => taipeiDay(lastModified(p))).sort().at(-1) },
    ...posts.map((p) => ({ path: postUrl(p), lastmod: taipeiDay(lastModified(p)) })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${new URL(u.path, base).href}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
