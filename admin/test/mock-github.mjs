// 測試用的假 GitHub API（只實作後台用到的部分）＋假的 Google 登入（token 交換、公鑰）
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const blobSha = (buf) => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

/**
 * @param {{ token: string, repo: string, branch: string, seed: Record<string, string> }} opts
 *   seed：repo 內路徑 → 檔案內容；tokenExpires：token 到期日（GitHub 標頭的格式）；extraRuns：另外加的執行紀錄
 */
export function startMock({ token, repo, branch, seed, runDelay = 2000, tokenExpires = '2099-01-01 00:00:00 UTC', extraRuns = [], google = { clientId: 'test-client', clientSecret: 'test-google-secret' } }) {
  const files = new Map(); // path -> Buffer
  for (const [p, text] of Object.entries(seed)) files.set(p, Buffer.from(text, 'utf8'));
  let jwks = { keys: [] };
  let failNext = 0; // 下一次寫入回這個狀態碼（模擬 GitHub 同時有別的寫入）
  const codes = new Map(); // 假 Google：code -> { challenge, redirectUri, idToken }
  const commits = [];
  const log = [];
  // 修改紀錄（舊到新）：{ sha, message, date, paths, tree（那個時間點所有檔案） }
  const history = [];
  const record = (message, paths, sha = crypto.randomBytes(20).toString('hex'), date = new Date().toISOString()) => {
    history.push({ sha, message, date, paths, tree: new Map(files) });
    return sha;
  };
  record('initial import', [...files.keys()], undefined, new Date(Date.now() - 86400000).toISOString());

  const send = (res, status, data) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let body = '';
    for await (const chunk of req) body += chunk;
    log.push({ method: req.method, path: url.pathname });

    // ---- 假 Google ----
    if (url.pathname === '/oauth2/v3/certs') return send(res, 200, jwks);
    if (url.pathname === '/token' && req.method === 'POST') {
      const f = new URLSearchParams(body);
      if (f.get('client_id') !== google.clientId || f.get('client_secret') !== google.clientSecret) return send(res, 401, { error: 'invalid_client' });
      if (f.get('grant_type') !== 'authorization_code') return send(res, 400, { error: 'unsupported_grant_type' });
      const entry = codes.get(f.get('code'));
      codes.delete(f.get('code')); // 一個 code 只能用一次
      if (!entry) return send(res, 400, { error: 'invalid_grant' });
      if (f.get('redirect_uri') !== entry.redirectUri) return send(res, 400, { error: 'redirect_uri_mismatch' });
      const challenge = crypto.createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url');
      if (challenge !== entry.challenge) return send(res, 400, { error: 'invalid_grant', error_description: 'PKCE' });
      return send(res, 200, { access_token: 'x', token_type: 'Bearer', expires_in: 3600, id_token: entry.idToken });
    }

    if (req.headers.authorization !== `Bearer ${token}`) return send(res, 401, { message: 'Bad credentials' });

    if (url.pathname === '/rate_limit') {
      if (tokenExpires) res.setHeader('github-authentication-token-expiration', tokenExpires);
      return send(res, 200, { resources: { core: { limit: 5000, remaining: 4987, reset: Math.floor(Date.now() / 1000) + 1800 } } });
    }

    if (url.pathname === '/graphql' && req.method === 'POST') {
      const { variables } = JSON.parse(body || '{}');
      if (`${variables?.owner}/${variables?.name}` !== repo) return send(res, 200, { data: { repository: null }, errors: [{ message: 'not found' }] });
      const [ref, dir] = String(variables.expr).split(':');
      if (ref !== branch) return send(res, 200, { data: { repository: { object: null } } });
      const prefix2 = `${dir.replace(/\/$/, '')}/`;
      const keys = [...files.keys()].filter((k) => k.startsWith(prefix2) && !k.slice(prefix2.length).includes('/'));
      if (keys.length === 0) return send(res, 200, { data: { repository: { object: null } } });
      return send(res, 200, {
        data: { repository: { object: { entries: keys.map((k) => ({ name: path.posix.basename(k), type: 'blob', oid: blobSha(files.get(k)), object: { text: files.get(k).toString('utf8'), isTruncated: false } })) } } },
      });
    }

    const prefix = `/repos/${repo}`;
    if (!url.pathname.startsWith(prefix)) return send(res, 404, { message: 'Not Found' });
    const rest = url.pathname.slice(prefix.length);

    if (rest.startsWith('/actions/runs') || /^\/actions\/workflows\/[^/]+\/runs/.test(rest)) {
      // 和真的一樣：commit 之後過幾秒才出現這次的部署，再過幾秒才完成；[skip ci] 不部署
      const runs = history
        .filter((c) => c.date && !c.message.includes('[skip ci]'))
        .map((c) => ({ c, age: Date.now() - new Date(c.date).getTime() }))
        .filter((x) => x.age > runDelay)
        .reverse()
        .map(({ c, age }, i) => ({
          name: 'Deploy to GitHub Pages',
          status: age > runDelay * 3 ? 'completed' : 'in_progress',
          conclusion: age > runDelay * 3 ? 'success' : null,
          created_at: c.date,
          run_started_at: c.date,
          updated_at: new Date(new Date(c.date).getTime() + 74_000).toISOString(),
          event: 'push',
          html_url: `https://github.com/${repo}/actions/runs/${i + 1}`,
          display_title: c.message,
          head_sha: c.sha,
        }));
      // 沒指定 workflow 時，連其他工作的紀錄一起回傳
      if (rest.startsWith('/actions/runs')) runs.push(...extraRuns);
      return send(res, 200, { workflow_runs: runs.slice(0, Number(url.searchParams.get('per_page') ?? 30)) });
    }

    if (rest === '/commits' && req.method === 'GET') {
      if ((url.searchParams.get('sha') ?? branch) !== branch) return send(res, 404, { message: 'Not Found' });
      const only = url.searchParams.get('path');
      const n = Number(url.searchParams.get('per_page') ?? 30);
      const list = history.filter((c) => !only || c.paths.includes(only)).reverse().slice(0, n);
      return send(res, 200, list.map((c) => ({ sha: c.sha, html_url: `https://github.com/${repo}/commit/${c.sha}`, commit: { message: c.message, committer: { date: c.date } } })));
    }

    if (!rest.startsWith('/contents/')) return send(res, 404, { message: 'Not Found' });
    const p = decodeURIComponent(rest.slice('/contents/'.length));
    if (p.includes('..')) return send(res, 400, { message: 'bad path' });

    if (req.method === 'GET') {
      const ref = url.searchParams.get('ref') ?? branch;
      const tree = ref === branch ? files : history.find((c) => c.sha === ref)?.tree;
      if (!tree) return send(res, 404, { message: 'No commit found for the ref' });
      if (tree.has(p)) {
        const buf = tree.get(p);
        return send(res, 200, { type: 'file', path: p, name: path.posix.basename(p), sha: blobSha(buf), encoding: 'base64', content: buf.toString('base64').replace(/(.{60})/g, '$1\n') });
      }
      const dir = `${p.replace(/\/$/, '')}/`;
      const entries = [...files.keys()].filter((k) => k.startsWith(dir) && !k.slice(dir.length).includes('/'));
      if (entries.length === 0) return send(res, 404, { message: 'Not Found' });
      return send(res, 200, entries.map((k) => ({ type: 'file', name: path.posix.basename(k), path: k, sha: blobSha(files.get(k)) })));
    }

    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return send(res, 400, { message: 'Problems parsing JSON' });
    }
    if (data.branch !== branch) return send(res, 422, { message: 'branch mismatch' });

    if (req.method === 'PUT') {
      if (failNext) {
        const status = failNext;
        failNext = 0;
        return send(res, status, { message: 'simulated' });
      }
      const existing = files.get(p);
      if (existing && !data.sha) return send(res, 422, { message: '"sha" wasn\'t supplied.' });
      if (existing && data.sha !== blobSha(existing)) return send(res, 409, { message: `${p} does not match ${data.sha}` });
      if (!existing && data.sha) return send(res, 404, { message: 'Not Found' });
      const buf = Buffer.from(data.content, 'base64');
      files.set(p, buf);
      const commitSha = record(data.message, [p]);
      commits.push({ op: 'put', path: p, message: data.message, author: data.author });
      return send(res, existing ? 200 : 201, { content: { sha: blobSha(buf), path: p }, commit: { sha: commitSha, html_url: `https://github.com/${repo}/commit/${commitSha}` } });
    }

    if (req.method === 'DELETE') {
      const existing = files.get(p);
      if (!existing) return send(res, 404, { message: 'Not Found' });
      if (data.sha !== blobSha(existing)) return send(res, 409, { message: 'sha mismatch' });
      files.delete(p);
      const commitSha = record(data.message, [p]);
      commits.push({ op: 'delete', path: p, message: data.message });
      return send(res, 200, { commit: { sha: commitSha, html_url: `https://github.com/${repo}/commit/${commitSha}` } });
    }

    return send(res, 405, { message: 'Method not allowed' });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        port: server.address().port,
        files,
        commits,
        history,
        record,
        failNextPut: (status) => (failNext = status),
        log,
        text: (p) => files.get(p)?.toString('utf8'),
        setJwks: (j) => (jwks = j),
        issueCode: (code, entry) => codes.set(code, entry),
        close: () => server.close(),
      });
    });
  });
}

/** 讀 test/fixtures（個人網站內容的複本）當作假 repo 的初始檔案 */
export function seedFromSite(siteRoot) {
  const seed = {};
  for (const f of ['src/data/awards.yaml', 'src/data/projects.yaml', 'src/data/profile.yaml']) {
    seed[f] = fs.readFileSync(path.join(siteRoot, f), 'utf8');
  }
  const blogDir = path.join(siteRoot, 'src/content/blog');
  for (const f of fs.readdirSync(blogDir)) seed[`src/content/blog/${f}`] = fs.readFileSync(path.join(blogDir, f), 'utf8');
  return seed;
}
