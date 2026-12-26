// 快速搜尋（QuickSearch.astro）用的資料；第一次打開搜尋時才下載
import type { APIRoute } from 'astro';
import { JUDGES, showDay, type SolvePlatform } from '../lib/activity';
import { PLATFORM_NAME, contests, formatDelta } from '../lib/contests';
import { awards, awardTypeLabel, formatDate, formatYearMonth, profile, projects } from '../lib/data';
import { getPosts, plainText, postUrl } from '../lib/blog';

export interface SearchItem {
  group: 'Blogs' | 'Projects' | 'Awards' | 'Contests' | 'Links';
  title: string;
  /** 站內區塊寫成 "/#awards"；站外連結是完整網址 */
  url: string;
  /** 標題右邊的小字 */
  meta?: string;
  /** 標題下面的一行，也會被搜尋 */
  text?: string;
  /** 只用來搜尋（標籤、內文），搜到時顯示前後幾個字 */
  body?: string;
}

const MAX_BODY = 6000;

export const GET: APIRoute = async () => {
  const items: SearchItem[] = [
    ...(await getPosts()).map((p) => ({
      group: 'Blogs' as const,
      title: p.data.title,
      url: postUrl(p),
      meta: formatDate(p.data.date.toISOString()),
      text: p.data.summary,
      body: [p.data.tags.map((t) => `#${t}`).join(' '), plainText(p.body)].join(' ').slice(0, MAX_BODY),
    })),
    ...projects.map((p) => ({
      group: 'Projects' as const,
      title: p.name,
      url: `/projects/${p.slug}/`,
      meta: p.date ? formatYearMonth(p.date) : undefined,
      text: p.summary,
      body: [p.tags?.join(' '), plainText(p.description)].join(' ').slice(0, MAX_BODY),
    })),
    ...awards.map((a) => ({
      group: 'Awards' as const,
      title: a.title,
      url: '/#awards',
      meta: `${a.result}，${formatYearMonth(a.date)}`,
      body: awardTypeLabel[a.type],
    })),
    ...contests.map((c) => ({
      group: 'Contests' as const,
      title: c.name,
      url: c.url,
      meta: `${showDay(c.day)}，rating ${c.rating}（${formatDelta(c.delta)}）`,
      // 搜 abc489、abc 489 都找得到
      body: `${PLATFORM_NAME[c.platform]} ${c.id}`,
    })),
    ...(
      [
        ['GitHub', profile.links.github],
        ...Object.entries(profile.handles).map(([key, handle]) => {
          const judge: { name: string; user?: (handle: string) => string } | undefined = JUDGES[key as SolvePlatform];
          return [judge?.name ?? key, handle && judge?.user?.(handle)] as const;
        }),
        ['RSS', '/rss.xml'],
      ] as const
    ).flatMap(([title, url]) => (url ? [{ group: 'Links' as const, title, url }] : [])),
  ];
  return new Response(JSON.stringify(items), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
