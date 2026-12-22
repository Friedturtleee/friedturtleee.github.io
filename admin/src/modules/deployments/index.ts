// 功能模組 Deployments：所有網站的 GitHub Actions 執行紀錄（部署、自動更新資料…），只讀
import type { AdminModule } from '../types';
import { json } from '../../http';
import { GitHub, type RepoRef, type WorkflowRun } from '../../lib/github';
import { SITES } from '../site-content/sites';

const PER_REPO = 30;

/** 每個 repo 只查一次（兩個網站可能在同一個 repo） */
const repos = (): { ref: RepoRef; name: string }[] => {
  const map = new Map<string, RepoRef>();
  for (const s of SITES) map.set(`${s.repo.owner}/${s.repo.name}`, s.repo);
  return [...map].map(([name, ref]) => ({ name, ref }));
};

export const deployments: AdminModule = {
  id: 'deployments',
  name: 'Deployments',
  icon: 'pulse',

  routes(r) {
    r.get('/runs', async ({ env }) => {
      const gh = GitHub.fromEnv(env);
      const all = await Promise.all(repos().map(async ({ ref, name }) => ({ repo: name, runs: await gh.latestRuns(ref, PER_REPO) })));
      const runs: (WorkflowRun & { repo: string })[] = all.flatMap(({ repo, runs }) => (runs ?? []).map((run) => ({ ...run, repo })));
      runs.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
      // token 沒有 Actions 讀取權限的 repo
      return json({ runs, unavailable: all.filter((x) => x.runs === null).map((x) => x.repo) });
    });
  },
};
