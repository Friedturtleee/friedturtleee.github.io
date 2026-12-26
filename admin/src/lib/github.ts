// GitHub REST API（Contents、Actions）的小包裝
import { HttpError } from '../http';
import type { Env } from '../env';
import { isLocalHttp } from '../auth';

export interface RepoRef {
  owner: string;
  name: string;
  branch: string;
}

export interface RepoFile {
  path: string;
  sha: string;
  text: string;
}

export interface DirEntry {
  name: string;
  path: string;
  sha: string;
  type: 'file' | 'dir' | string;
}

/** 資料夾裡的一個檔案（含子資料夾裡的），路徑從那個資料夾算起 */
export interface TreeFile {
  path: string;
  sha: string;
  /** bytes */
  size: number;
}

/** 分支在讀取之後又有新的 commit，要從頭再做一次 */
export class BranchMovedError extends HttpError {
  constructor() {
    super(503, 'GitHub 正在處理另一個修改，請再試一次。');
  }
}

export interface CommitResult {
  sha: string;
  commitSha: string;
  commitUrl: string;
}

export interface CommitInfo {
  sha: string;
  /** commit 訊息的第一行 */
  title: string;
  date: string;
  url: string;
}

export interface WorkflowRun {
  name: string;
  status: string;
  conclusion: string | null;
  createdAt: string;
  /** 跑了幾秒；還在跑或沒有資料時是 null */
  seconds: number | null;
  /** 觸發方式：push、schedule、workflow_dispatch… */
  event: string;
  url: string;
  title: string;
  /** 這次部署是哪一個 commit */
  commit: string;
}

export interface TokenInfo {
  /** token 到期時間（ISO）；沒有設定到期日或 GitHub 沒說時是 null */
  expiresAt: string | null;
  /** 這個小時還能呼叫幾次、上限多少、什麼時候重新計算（ISO） */
  rate: { remaining: number; limit: number; resetAt: string } | null;
}

// UTF-8 ⇄ base64（GitHub Contents API 用 base64）
export const encodeBase64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** 內容的 git blob sha（和 GitHub 算的一樣） */
export const blobSha = async (text: string): Promise<string> => {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map((x) => x.toString(16).padStart(2, '0')).join('');
};

export const decodeBase64 = (b64: string): string => {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
};

/** 建立檔案時同名的檔案已經存在 */
export class FileExistsError extends HttpError {
  constructor() {
    super(409, '已經有同名的檔案。');
  }
}

const encPath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

export class GitHub {
  private base: string;

  constructor(private token: string, base?: string) {
    this.base = (base || 'https://api.github.com').replace(/\/+$/, '');
  }

  static fromEnv(env: Env): GitHub {
    if (!env.GITHUB_TOKEN) throw new HttpError(500, '後台還沒設定 GITHUB_TOKEN。');
    // token 只會送到 api.github.com；GITHUB_API_BASE 只能指向本機（測試用的假 GitHub）
    let base: string | undefined;
    if (env.GITHUB_API_BASE) {
      let u: URL;
      try {
        u = new URL(env.GITHUB_API_BASE);
      } catch {
        throw new HttpError(500, 'GITHUB_API_BASE 設定不正確。');
      }
      if (isLocalHttp(env.GITHUB_API_BASE)) base = env.GITHUB_API_BASE;
      else if (u.origin !== 'https://api.github.com') throw new HttpError(500, 'GITHUB_API_BASE 設定不正確。');
    }
    return new GitHub(env.GITHUB_TOKEN, base);
  }

  /** body：物件，或已經是 JSON 的串流（大檔案直接轉送，不讀進記憶體） */
  private async call(method: string, path: string, body?: unknown): Promise<Response> {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'friedturtleee-admin',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body instanceof ReadableStream ? body : body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) throw new HttpError(502, 'GitHub token 無效或已過期。');
    if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') {
      throw new HttpError(503, 'GitHub API 次數用完了，請稍後再試。');
    }
    return res;
  }

  private repoPath(repo: RepoRef) {
    return `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
  }

  /** 讀檔；不存在回傳 null。ref 預設是網站的分支，也可以給 commit sha 讀舊版本 */
  async getFile(repo: RepoRef, path: string, ref: string = repo.branch): Promise<RepoFile | null> {
    const res = await this.call('GET', `${this.repoPath(repo)}/contents/${encPath(path)}?ref=${encodeURIComponent(ref)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw await this.fail(res, '讀取檔案');
    const data = (await res.json()) as { type: string; sha: string; content?: string; encoding?: string; path: string };
    if (data.type !== 'file' || data.encoding !== 'base64' || data.content === undefined) {
      throw new HttpError(502, `${path} 不是可以編輯的檔案。`);
    }
    return { path: data.path, sha: data.sha, text: decodeBase64(data.content) };
  }

  async listDir(repo: RepoRef, path: string): Promise<DirEntry[]> {
    const res = await this.call('GET', `${this.repoPath(repo)}/contents/${encPath(path)}?ref=${encodeURIComponent(repo.branch)}`);
    if (res.status === 404) return [];
    if (!res.ok) throw await this.fail(res, '讀取資料夾');
    const data = (await res.json()) as DirEntry[] | object;
    return Array.isArray(data) ? data.map(({ name, path, sha, type }) => ({ name, path, sha, type })) : [];
  }

  /** 分支現在的 commit */
  async head(repo: RepoRef): Promise<string> {
    const res = await this.call('GET', `${this.repoPath(repo)}/git/ref/heads/${encPath(repo.branch)}`);
    if (!res.ok) throw await this.fail(res, '讀取分支');
    return ((await res.json()) as { object: { sha: string } }).object.sha;
  }

  /** 資料夾裡所有的檔案，含子資料夾。資料夾不存在時是空的。git 沒有空的資料夾，所以只列檔案就夠了 */
  async listTree(repo: RepoRef, dir: string, ref: string = repo.branch): Promise<TreeFile[]> {
    const at = dir.lastIndexOf('/');
    const parent = at < 0 ? '' : dir.slice(0, at);
    const up = await this.call('GET', `${this.repoPath(repo)}/contents/${encPath(parent)}?ref=${encodeURIComponent(ref)}`);
    if (up.status === 404) return [];
    if (!up.ok) throw await this.fail(up, '讀取資料夾');
    const entries = (await up.json()) as DirEntry[] | object;
    const self = Array.isArray(entries) ? entries.find((e) => e.type === 'dir' && e.name === dir.slice(at + 1)) : undefined;
    if (!self) return [];
    const res = await this.call('GET', `${this.repoPath(repo)}/git/trees/${self.sha}?recursive=1`);
    if (!res.ok) throw await this.fail(res, '讀取資料夾');
    const data = (await res.json()) as { truncated?: boolean; tree: { path: string; type: string; sha: string; size?: number }[] };
    // 不完整的清單拿來搬資料夾會漏掉檔案
    if (data.truncated) throw new HttpError(502, `${dir} 裡的檔案太多，後台讀不完。`);
    return data.tree.filter((e) => e.type === 'blob').map(({ path, sha, size = 0 }) => ({ path, sha, size }));
  }

  /** 把一個檔案的內容先傳上去，還不屬於任何 commit；body 是 {"encoding":"base64","content":"…"} */
  async createBlob(repo: RepoRef, body: ReadableStream): Promise<string> {
    const res = await this.call('POST', `${this.repoPath(repo)}/git/blobs`, body);
    if (res.status === 413 || res.status === 422) throw new HttpError(413, 'GitHub 不收這個檔案，可能太大了。可以改放 GitHub Releases 或雲端硬碟，再把網址填在 Link。');
    if (res.status === 403 || res.status === 429) throw new HttpError(429, 'GitHub 說上傳得太快，請等一分鐘再試。');
    if (!res.ok) throw await this.fail(res, '上傳檔案');
    return ((await res.json()) as { sha: string }).sha;
  }

  /**
   * 一次改很多檔案，變成一個 commit。parent 是讀取內容時的 commit：之後分支有新的 commit 就丟 BranchMovedError，不會蓋掉。
   * files：sha 是 blob、text 是文字內容、都是 null 就是刪掉
   */
  async commitFiles(repo: RepoRef, parent: string, files: ({ path: string } & ({ sha: string | null } | { text: string }))[], message: string): Promise<{ commitSha: string; commitUrl: string }> {
    const base = this.repoPath(repo);
    const commitRes = await this.call('GET', `${base}/git/commits/${parent}`);
    if (!commitRes.ok) throw await this.fail(commitRes, '讀取 commit');
    const { tree } = (await commitRes.json()) as { tree: { sha: string } };
    const treeRes = await this.call('POST', `${base}/git/trees`, {
      base_tree: tree.sha,
      tree: files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', ...('text' in f ? { content: f.text } : { sha: f.sha }) })),
    });
    // 傳上去的內容沒有用到的話，GitHub 過一陣子會清掉（例如隔了很久才接著改的草稿）
    if (treeRes.status === 404 || treeRes.status === 422) throw new HttpError(409, '有檔案在 GitHub 上已經過期或被別處改過了，請重新載入，再上傳一次檔案。');
    if (!treeRes.ok) throw await this.fail(treeRes, '寫入檔案');
    const next = (await treeRes.json()) as { sha: string };
    const newRes = await this.call('POST', `${base}/git/commits`, { message, tree: next.sha, parents: [parent] });
    if (!newRes.ok) throw await this.fail(newRes, '寫入檔案');
    const commit = (await newRes.json()) as { sha: string; html_url: string };
    const refRes = await this.call('PATCH', `${base}/git/refs/heads/${encPath(repo.branch)}`, { sha: commit.sha, force: false });
    if (refRes.status === 409 || refRes.status === 422) throw new BranchMovedError();
    if (!refRes.ok) throw await this.fail(refRes, '寫入檔案');
    return { commitSha: commit.sha, commitUrl: commit.html_url };
  }

  /** 建立（sha 留空）或更新檔案；sha 不符（別處改過）時丟 409 */
  // 不指定 author：GitHub 會用 token 擁有者的身分，並遵守帳號的「隱藏 email」設定
  putFile(repo: RepoRef, path: string, text: string, message: string, sha: string | undefined): Promise<CommitResult> {
    return this.putBase64(repo, path, encodeBase64(text), message, sha);
  }

  /** 同 putFile，內容已經是 base64（圖片） */
  async putBase64(repo: RepoRef, path: string, content: string, message: string, sha: string | undefined): Promise<CommitResult> {
    const res = await this.call('PUT', `${this.repoPath(repo)}/contents/${encPath(path)}`, {
      message,
      content,
      branch: repo.branch,
      ...(sha ? { sha } : {}),
    });
    // 建立新檔：422＝同名檔案已存在；409＝同時有別的寫入，檔案並沒有建立，要請使用者再試一次
    if (!sha && res.status === 422) throw new FileExistsError();
    if (!sha && res.status === 409) throw new HttpError(503, 'GitHub 正在處理另一個修改，請再試一次。');
    if (res.status === 409 || res.status === 422) throw new HttpError(409, '這個檔案在你編輯時被別處改過了，請重新載入後再修改。');
    if (!res.ok) throw await this.fail(res, '寫入檔案');
    const data = (await res.json()) as { content: { sha: string }; commit: { sha: string; html_url: string } };
    return { sha: data.content.sha, commitSha: data.commit.sha, commitUrl: data.commit.html_url };
  }

  async deleteFile(repo: RepoRef, path: string, sha: string, message: string): Promise<{ commitSha: string; commitUrl: string }> {
    const res = await this.call('DELETE', `${this.repoPath(repo)}/contents/${encPath(path)}`, {
      message,
      sha,
      branch: repo.branch,
    });
    if (res.status === 409 || res.status === 422) {
      throw new HttpError(409, '這個檔案在你編輯時被別處改過了，請重新載入後再刪除。');
    }
    if (res.status === 404) throw new HttpError(404, '檔案已經不存在。');
    if (!res.ok) throw await this.fail(res, '刪除檔案');
    const data = (await res.json()) as { commit: { sha: string; html_url: string } };
    return { commitSha: data.commit.sha, commitUrl: data.commit.html_url };
  }

  /**
   * 一次讀出資料夾裡所有檔案的內容（GraphQL，只算一個請求，不受每個請求 50 個子請求的限制）。
   * GraphQL 不能用時回傳 null，由呼叫端改用一個一個讀的方式。
   */
  async readDir(repo: RepoRef, dir: string): Promise<{ name: string; sha: string; text: string | null }[] | null> {
    const query = `query($owner: String!, $name: String!, $expr: String!) {
      repository(owner: $owner, name: $name) {
        object(expression: $expr) {
          ... on Tree { entries { name type oid object { ... on Blob { text isTruncated } } } }
        }
      }
    }`;
    let res: Response;
    try {
      res = await this.call('POST', '/graphql', { query, variables: { owner: repo.owner, name: repo.name, expr: `${repo.branch}:${dir}` } });
    } catch (err) {
      if (err instanceof HttpError && err.status === 502) throw err; // token 無效
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json()) as {
      errors?: unknown[];
      data?: { repository?: { object?: { entries?: { name: string; type: string; oid: string; object?: { text?: string | null; isTruncated?: boolean } }[] } | null } | null };
    };
    if (data.errors?.length) return null;
    const obj = data.data?.repository?.object;
    if (obj === null) return []; // 資料夾不存在
    if (!obj?.entries) return null;
    return obj.entries
      .filter((e) => e.type === 'blob')
      .map((e) => ({ name: e.name, sha: e.oid, text: e.object && !e.object.isTruncated && typeof e.object.text === 'string' ? e.object.text : null }));
  }

  /** 最近的 commit（新到舊）；有指定 path 就只看改到那個檔案的 */
  async listCommits(repo: RepoRef, limit: number, path?: string): Promise<CommitInfo[]> {
    const q = new URLSearchParams({ sha: repo.branch, per_page: String(limit) });
    if (path) q.set('path', path);
    const res = await this.call('GET', `${this.repoPath(repo)}/commits?${q}`);
    if (!res.ok) throw await this.fail(res, '讀取修改紀錄');
    const data = (await res.json()) as { sha: string; html_url: string; commit: { message: string; committer?: { date?: string } | null } }[];
    return data.map((c) => ({ sha: c.sha, title: c.commit.message.split('\n', 1)[0], date: c.commit.committer?.date ?? '', url: c.html_url }));
  }

  /** 最近的 GitHub Actions 執行紀錄；有指定 workflow 檔名就只看那個（token 沒有 Actions 權限時回傳 null） */
  async latestRuns(repo: RepoRef, count = 5, workflow?: string): Promise<WorkflowRun[] | null> {
    const scope = workflow ? `/actions/workflows/${encodeURIComponent(workflow)}/runs` : '/actions/runs';
    const res = await this.call('GET', `${this.repoPath(repo)}${scope}?branch=${encodeURIComponent(repo.branch)}&per_page=${count}`);
    if (res.status === 403 || res.status === 404) return null;
    if (!res.ok) throw await this.fail(res, '讀取部署狀態');
    const data = (await res.json()) as {
      workflow_runs: {
        name: string;
        status: string;
        conclusion: string | null;
        created_at: string;
        run_started_at?: string;
        updated_at?: string;
        event?: string;
        html_url: string;
        display_title?: string;
        head_sha?: string;
      }[];
    };
    const seconds = (from: string, to?: string) => {
      const n = to ? Math.round((Date.parse(to) - Date.parse(from)) / 1000) : NaN;
      return Number.isFinite(n) && n >= 0 ? n : null;
    };
    return data.workflow_runs.map((r) => ({
      name: r.name,
      status: r.status,
      conclusion: r.conclusion,
      createdAt: r.created_at,
      seconds: r.status === 'completed' ? seconds(r.run_started_at ?? r.created_at, r.updated_at) : null,
      event: r.event ?? '',
      url: r.html_url,
      title: r.display_title ?? '',
      commit: r.head_sha ?? '',
    }));
  }

  /** token 的到期日與 API 剩餘次數（/rate_limit 不算次數；到期日在回應標頭裡） */
  async tokenInfo(): Promise<TokenInfo> {
    const res = await this.call('GET', '/rate_limit');
    if (!res.ok) throw await this.fail(res, '檢查 token');
    const data = (await res.json()) as { resources?: { core?: { limit: number; remaining: number; reset: number } } };
    const core = data.resources?.core;
    // 格式：「2027-03-21 13:00:00 UTC」，或「2027-03-21 13:00:00 +0800」
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) (?:UTC|([+-]\d{2}):?(\d{2}))$/.exec(res.headers.get('github-authentication-token-expiration') ?? '');
    const at = m ? Date.parse(`${m[1]}T${m[2]}${m[3] ? `${m[3]}:${m[4]}` : 'Z'}`) : NaN;
    return {
      expiresAt: Number.isFinite(at) ? new Date(at).toISOString() : null,
      rate: core ? { remaining: core.remaining, limit: core.limit, resetAt: new Date(core.reset * 1000).toISOString() } : null,
    };
  }

  private async fail(res: Response, what: string): Promise<HttpError> {
    let detail = '';
    try {
      detail = ((await res.json()) as { message?: string }).message ?? '';
    } catch {}
    console.error(`GitHub ${what} failed`, res.status, detail);
    if (res.status === 403) return new HttpError(502, `GitHub 拒絕了${what}：token 權限不足。`);
    if (res.status === 404) return new HttpError(502, `GitHub 找不到這個 repo 或分支（${what}）。`);
    return new HttpError(502, `GitHub ${what}失敗（${res.status}）。`);
  }
}
