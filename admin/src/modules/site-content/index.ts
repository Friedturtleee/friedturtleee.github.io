// 功能模組 Websites：編輯各網站存在 GitHub 上的內容檔，存檔＝一個 commit，網站的 GitHub Actions 會自動重新部署
import type { AdminModule } from '../types';
import type { Ctx } from '../../router';
import { HttpError, json, readJson } from '../../http';
import { FileExistsError, GitHub } from '../../lib/github';
import { SITES, findSite } from './sites';
import type { Collection, MarkdownFolderCollection, SiteConfig } from './schema';
import { SLUG, checkUnique, validateRecord, type FieldError } from './validate';
import { readList, writeList, readObject, writeObject, readMarkdown, writeMarkdown, sortByDate } from './yamlio';
import { MAX_UPLOAD_BODY, checkImage } from './uploads';
import { brokenImages, type BrokenImage } from './images';

const MAX_POSTS_FALLBACK = 40; // GraphQL 不能用時改成一篇一篇讀；免費方案每個請求最多 50 個子請求

const getSite = (ctx: Ctx): SiteConfig => {
  const site = findSite(ctx.params.site);
  if (!site) throw new HttpError(404, '找不到這個網站。');
  return site;
};

const getCollection = (ctx: Ctx): { site: SiteConfig; col: Collection } => {
  const site = getSite(ctx);
  const col = site.collections.find((c) => c.id === ctx.params.col);
  if (!col) throw new HttpError(404, '找不到這個內容類別。');
  return { site, col };
};

const getFolder = (ctx: Ctx) => {
  const { site, col } = getCollection(ctx);
  if (col.type !== 'markdown-folder') throw new HttpError(404, '這個類別沒有個別項目。');
  const slug = ctx.params.slug;
  if (!SLUG.test(slug) || slug.length > 80) throw new HttpError(400, '檔名只能用小寫英文、數字和 -，例如 my-first-post。');
  return { site, col, slug, path: `${col.dir}/${slug}.md` };
};

/** 歷史版本的 commit：完整的 40 碼 sha */
const getCommit = (ctx: Ctx): string => {
  const c = ctx.params.commit;
  if (!/^[0-9a-f]{40}$/.test(c)) throw new HttpError(400, '版本編號格式錯誤。');
  return c;
};

const HISTORY_LIMIT = 20;

/** 訊息裡有這些字，GitHub 就不會執行 push 的 workflow（不分大小寫都換掉比較保險） */
const SKIP_CI = /\[(skip ci|ci skip|no ci|skip actions|actions skip)\]/gi;

/**
 * commit 訊息：一律以「admin:」開頭，使用者輸入的只取一行。
 * 文章標題或輸入的說明裡剛好有 [skip ci] 時換成全形括號，不然存檔後網站不會更新（只有上傳圖片是故意不部署的）
 */
const commitMessage = (given: unknown, fallback: string): string => {
  const s = typeof given === 'string' ? given.replace(/[\r\n]+/g, ' ').trim().slice(0, 120) : '';
  return `admin: ${(s || fallback).replace(SKIP_CI, '［$1］')}`;
};

/** 自動更新 rating 的 commit 每 6 小時一筆，不是使用者改的，不列在「最近的修改」 */
const recentEdits = async (gh: GitHub, site: SiteConfig) => {
  const list = async (n: number) => (await gh.listCommits(site.repo, n)).filter((c) => !c.title.startsWith('chore: update ratings')).slice(0, 10);
  const recent = await list(30);
  // 一陣子沒改內容時，最近 30 筆可能都是自動更新，再往前多看一些
  return recent.length > 0 ? recent : list(100);
};

const badImage = ({ url, reason }: BrokenImage, count: number) =>
  `內文的圖片網址「${url.slice(0, 100)}」${count > 1 ? `等 ${count} 個` : ''}${
    reason === 'percent'
      ? '裡的 % 寫法不對，存檔後網站會無法更新。單獨的 % 要寫成 %25，或把圖片存下來再按「插入圖片」上傳。'
      : '不能用，存檔後網站會無法更新。站內圖片要用 / 開頭的路徑（或按「插入圖片」上傳），其他網站的圖片要用完整網址。'
  }`;

const failIfErrors = (errors: FieldError[]) => {
  if (errors.length > 0) throw new HttpError(400, '有欄位需要修正。', errors);
};

const publicCollection = (c: Collection) => ({
  id: c.id,
  label: c.label,
  title: c.title,
  type: c.type,
  description: c.description ?? '',
  fields: c.fields,
  titleField: 'titleField' in c ? c.titleField : undefined,
  summaryField: c.type === 'yaml-list' ? c.summaryField : undefined,
  metaFields: c.type === 'yaml-list' ? c.metaFields : undefined,
  highlightField: c.type === 'yaml-list' ? c.highlightField : undefined,
  sortField: 'sortField' in c ? c.sortField : undefined,
  uploads: c.uploads ? { publicPath: c.uploads.publicPath } : undefined,
  publicUrl: c.type === 'markdown-folder' ? c.publicUrl : undefined,
  source: c.type === 'markdown-folder' ? `${c.dir}/` : c.path,
});

/** 依序（最多同時 limit 個）執行 */
const mapLimit = async <T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> => {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
};

const isPost = (name: string) => name.endsWith('.md') && SLUG.test(name.slice(0, -3));

const parsePost = (slug: string, sha: string, text: string | null, path: string) => {
  if (text === null) return { slug, sha, data: {} as Record<string, unknown>, broken: true };
  try {
    return { slug, sha, data: readMarkdown(text, path).data, broken: false };
  } catch {
    return { slug, sha, data: {} as Record<string, unknown>, broken: true };
  }
};

const listPosts = async (gh: GitHub, site: SiteConfig, col: MarkdownFolderCollection) => {
  let list: ReturnType<typeof parsePost>[];
  let total: number;
  // 先用 GraphQL 一次讀完；不行的話才一篇一篇讀（最多 MAX_POSTS_FALLBACK 篇）
  const all = await gh.readDir(site.repo, col.dir);
  if (all) {
    const posts = all.filter((f) => isPost(f.name));
    total = posts.length;
    list = posts.map((f) => parsePost(f.name.slice(0, -3), f.sha, f.text, `${col.dir}/${f.name}`));
  } else {
    const files = (await gh.listDir(site.repo, col.dir)).filter((e) => e.type === 'file' && isPost(e.name));
    total = files.length;
    const read = await mapLimit(files.slice(0, MAX_POSTS_FALLBACK), 8, async (f) => {
      const file = await gh.getFile(site.repo, f.path);
      return file ? parsePost(f.name.slice(0, -3), file.sha, file.text, f.path) : null;
    });
    list = read.filter((e): e is NonNullable<typeof e> => e !== null);
  }
  const key = col.sortField;
  if (key) list.sort((a, b) => String(b.data[key] ?? '').localeCompare(String(a.data[key] ?? '')));
  return { entries: list, truncated: list.length < total, total };
};

/** 讀一個 YAML 集合（清單會先依日期排好） */
const parseYaml = (col: Exclude<Collection, MarkdownFolderCollection>, text: string) => {
  if (col.type === 'yaml-object') return { data: readObject(text, col.fields.map((f) => f.key), col.path) };
  const items = readList(text, col.path);
  return { items: col.sortField ? sortByDate(items, col.sortField) : items };
};

interface Summary {
  count: number;
  latest: string;
  /** 草稿與格式有錯的篇數（只有文章有） */
  drafts?: number;
  broken?: number;
}

/** 總覽用：這個類別有幾筆、最新的是哪一筆。讀不到或格式有錯時回傳 null，不影響其他類別 */
const summarize = async (gh: GitHub, site: SiteConfig, col: Collection): Promise<Summary | null> => {
  try {
    if (col.type === 'yaml-object') return null;
    if (col.type === 'markdown-folder') {
      const { entries, total } = await listPosts(gh, site, col);
      return {
        count: total,
        latest: entries[0] ? String(entries[0].data[col.titleField] ?? entries[0].slug) : '',
        drafts: entries.filter((e) => e.data.draft === true).length,
        broken: entries.filter((e) => e.broken).length,
      };
    }
    const file = await gh.getFile(site.repo, col.path);
    const items = file ? (parseYaml(col, file.text).items ?? []) : [];
    return { count: items.length, latest: items[0] ? String(items[0][col.titleField] ?? '') : '' };
  } catch (err) {
    if (err instanceof HttpError && (err.status === 502 || err.status === 503)) throw err; // token 或 GitHub 本身有問題
    return null;
  }
};

export const siteContent: AdminModule = {
  id: 'site-content',
  name: 'Websites',
  icon: 'globe',

  imageOrigins: SITES.map((s) => new URL(s.url).origin),

  routes(r) {
    r.get('/sites', () =>
      json({
        sites: SITES.map((s) => ({
          id: s.id,
          name: s.name,
          url: s.url,
          repo: `${s.repo.owner}/${s.repo.name}`,
          repoUrl: `https://github.com/${s.repo.owner}/${s.repo.name}`,
          branch: s.repo.branch,
          collections: s.collections.map(publicCollection),
        })),
      }),
    );

    // ---- 讀取一個內容類別 ----
    r.get('/sites/:site/collections/:col', async (ctx) => {
      const { site, col } = getCollection(ctx);
      const gh = GitHub.fromEnv(ctx.env);
      if (col.type === 'markdown-folder') return json(await listPosts(gh, site, col));
      const file = await gh.getFile(site.repo, col.path);
      if (!file) {
        if (col.type === 'yaml-list') return json({ sha: null, items: [] });
        throw new HttpError(404, `${col.path} 不存在。`);
      }
      return json({ sha: file.sha, ...parseYaml(col, file.text) });
    });

    // ---- 總覽：每個類別的筆數、最近的修改 ----
    r.get('/sites/:site/overview', async (ctx) => {
      const site = getSite(ctx);
      const gh = GitHub.fromEnv(ctx.env);
      const [collections, commits] = await Promise.all([
        Promise.all(site.collections.map(async (c) => ({ id: c.id, ...(await summarize(gh, site, c)) }))),
        recentEdits(gh, site),
      ]);
      return json({ collections, commits });
    });

    // ---- 歷史版本：列出改過這個檔案的 commit、讀某一版的內容（只讀；復原＝載入舊內容後再正常存檔） ----
    r.get('/sites/:site/collections/:col/history', async (ctx) => {
      const { site, col } = getCollection(ctx);
      if (col.type === 'markdown-folder') throw new HttpError(404, '文章的紀錄要一篇一篇看。');
      return json({ commits: await GitHub.fromEnv(ctx.env).listCommits(site.repo, HISTORY_LIMIT, col.path) });
    });

    r.get('/sites/:site/collections/:col/history/:commit', async (ctx) => {
      const { site, col } = getCollection(ctx);
      if (col.type === 'markdown-folder') throw new HttpError(404, '文章的紀錄要一篇一篇看。');
      const file = await GitHub.fromEnv(ctx.env).getFile(site.repo, col.path, getCommit(ctx));
      if (!file) throw new HttpError(404, '那個版本裡沒有這個檔案。');
      return json(parseYaml(col, file.text));
    });

    r.get('/sites/:site/collections/:col/entries/:slug/history', async (ctx) => {
      const { site, path } = getFolder(ctx);
      return json({ commits: await GitHub.fromEnv(ctx.env).listCommits(site.repo, HISTORY_LIMIT, path) });
    });

    r.get('/sites/:site/collections/:col/entries/:slug/history/:commit', async (ctx) => {
      const { site, path } = getFolder(ctx);
      const file = await GitHub.fromEnv(ctx.env).getFile(site.repo, path, getCommit(ctx));
      if (!file) throw new HttpError(404, '那個版本裡沒有這篇文章。');
      return json(readMarkdown(file.text, path));
    });

    // ---- 上傳圖片 ----
    // commit 訊息加 [skip ci]：圖片本身不觸發部署，等內容存檔時一起上線
    r.post('/sites/:site/collections/:col/uploads', async (ctx) => {
      const { site, col } = getCollection(ctx);
      if (!col.uploads) throw new HttpError(404, '這個類別不能上傳圖片。');
      const body = await readJson<{ name?: unknown; data?: unknown }>(ctx.req, MAX_UPLOAD_BODY);
      const { fileName, base64 } = await checkImage(body.name, body.data);
      const url = `${col.uploads.publicPath}${fileName}`;
      try {
        await GitHub.fromEnv(ctx.env).putBase64(site.repo, `${col.uploads.dir}/${fileName}`, base64, `admin: 上傳圖片 ${fileName} [skip ci]`, undefined);
      } catch (err) {
        // 檔名含內容雜湊，已經存在＝同一張圖，直接用
        if (!(err instanceof FileExistsError)) throw err;
      }
      return json({ url });
    });

    // ---- 儲存清單或物件 ----
    r.put('/sites/:site/collections/:col', async (ctx) => {
      const { site, col } = getCollection(ctx);
      if (col.type === 'markdown-folder') throw new HttpError(400, '文章要一篇一篇存。');
      const body = await readJson<{ sha?: unknown; items?: unknown; data?: unknown; message?: unknown }>(ctx.req);
      const sha = typeof body.sha === 'string' && /^[0-9a-f]{40}$/.test(body.sha) ? body.sha : undefined;
      const gh = GitHub.fromEnv(ctx.env);
      const current = await gh.getFile(site.repo, col.path);
      if (current && current.sha !== sha) {
        throw new HttpError(409, '這個檔案在你編輯時被別處改過了，請重新載入後再修改。');
      }

      let text: string;
      if (col.type === 'yaml-list') {
        if (!Array.isArray(body.items)) throw new HttpError(400, '請求格式錯誤。');
        if (body.items.length > 500) throw new HttpError(400, '項目太多。');
        const errors: FieldError[] = [];
        const items = body.items.map((it, i) => {
          const r = validateRecord(col.fields, it, `items[${i}]`, 'item');
          errors.push(...r.errors.map((e) => ({ ...e, message: `第 ${i + 1} 筆的${e.message}` })));
          return r.value;
        });
        errors.push(...checkUnique(col.fields, items));
        failIfErrors(errors);
        text = writeList(current?.text ?? '', col.sortField ? sortByDate(items, col.sortField) : items, col.path);
      } else {
        const r = validateRecord(col.fields, body.data, 'data', 'object');
        failIfErrors(r.errors);
        if (!current) throw new HttpError(404, `${col.path} 不存在。`);
        text = writeObject(current.text, r.value, col.path);
      }

      if (current && current.text === text) return json({ sha: current.sha, unchanged: true });
      const res = await gh.putFile(site.repo, col.path, text, commitMessage(body.message, `更新${col.label}`), current?.sha);
      return json({ sha: res.sha, commit: res.commitSha, commitUrl: res.commitUrl });
    });

    // ---- 文章 ----
    r.get('/sites/:site/collections/:col/entries/:slug', async (ctx) => {
      const { site, path } = getFolder(ctx);
      const file = await GitHub.fromEnv(ctx.env).getFile(site.repo, path);
      if (!file) throw new HttpError(404, '找不到這篇文章。');
      const { data, body } = readMarkdown(file.text, path);
      return json({ slug: ctx.params.slug, sha: file.sha, data, body });
    });

    r.put('/sites/:site/collections/:col/entries/:slug', async (ctx) => {
      const { site, col, slug, path } = getFolder(ctx);
      const req = await readJson<{ sha?: unknown; data?: unknown; body?: unknown; message?: unknown }>(ctx.req);
      if (typeof req.body !== 'string' || req.body.length > 500_000) throw new HttpError(400, '內文格式錯誤或太長。');
      const r = validateRecord(col.fields, req.data, 'data', 'item');
      failIfErrors(r.errors);
      const images = brokenImages(req.body);
      if (images.length > 0) throw new HttpError(400, badImage(images[0], images.length));
      const sha = typeof req.sha === 'string' && /^[0-9a-f]{40}$/.test(req.sha) ? req.sha : undefined;

      const gh = GitHub.fromEnv(ctx.env);
      const current = await gh.getFile(site.repo, path);
      if (!sha && current) throw new HttpError(409, `已經有一篇叫 ${slug} 的文章，請換一個檔名。`);
      if (sha && !current) throw new HttpError(404, '這篇文章已經被刪除了。');
      if (sha && current && current.sha !== sha) throw new HttpError(409, '這篇文章在你編輯時被別處改過了，請重新載入後再修改。');

      const text = writeMarkdown(r.value, req.body, col.fields);
      if (current && current.text === text) return json({ sha: current.sha, unchanged: true });
      const title = String(r.value[col.titleField] ?? slug);
      const res = await gh.putFile(site.repo, path, text, commitMessage(req.message, `${sha ? '更新' : '新增'}文章「${title}」`), current?.sha);
      return json({ sha: res.sha, commit: res.commitSha, commitUrl: res.commitUrl, created: !sha });
    });

    r.delete('/sites/:site/collections/:col/entries/:slug', async (ctx) => {
      const { site, slug, path } = getFolder(ctx);
      const req = await readJson<{ sha?: unknown; message?: unknown }>(ctx.req);
      if (typeof req.sha !== 'string' || !/^[0-9a-f]{40}$/.test(req.sha)) throw new HttpError(400, '請求格式錯誤。');
      const res = await GitHub.fromEnv(ctx.env).deleteFile(site.repo, path, req.sha, commitMessage(req.message, `刪除文章 ${slug}`));
      return json({ commit: res.commitSha, commitUrl: res.commitUrl });
    });

    // ---- 部署狀態 ----
    r.get('/sites/:site/deploys', async (ctx) => {
      const site = getSite(ctx);
      const runs = await GitHub.fromEnv(ctx.env).latestRuns(site.repo, 5, site.deployWorkflow);
      return json({ available: runs !== null, runs: runs ?? [] });
    });
  },
};
