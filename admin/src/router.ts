// 很小的路由器：/api/... 路徑比對，支援 :param
import type { Env } from './env';
import type { User } from './auth';

export interface Ctx {
  req: Request;
  env: Env;
  url: URL;
  user: User;
  params: Record<string, string>;
}

export type Handler = (ctx: Ctx) => Promise<Response> | Response;

interface Route {
  method: string;
  parts: string[];
  handler: Handler;
}

export class Router {
  private routes: Route[] = [];

  constructor(private prefix = '') {}

  /** 建立一個掛在 prefix 底下的子路由器（功能模組用） */
  scope(prefix: string): Router {
    const child = new Router(this.prefix + prefix);
    child.routes = this.routes; // 共用同一張表
    return child;
  }

  private add(method: string, path: string, handler: Handler) {
    const parts = (this.prefix + path).split('/').filter(Boolean);
    this.routes.push({ method, parts, handler });
  }

  get(path: string, h: Handler) {
    this.add('GET', path, h);
  }
  post(path: string, h: Handler) {
    this.add('POST', path, h);
  }
  put(path: string, h: Handler) {
    this.add('PUT', path, h);
  }
  delete(path: string, h: Handler) {
    this.add('DELETE', path, h);
  }

  /** 找到對應的 handler；路徑存在但方法不對時回傳 'method-not-allowed' */
  match(method: string, pathname: string): { handler: Handler; params: Record<string, string> } | 'method-not-allowed' | null {
    const segs = pathname.split('/').filter(Boolean);
    let pathMatched = false;
    for (const r of this.routes) {
      if (r.parts.length !== segs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < segs.length; i++) {
        const p = r.parts[i];
        if (p.startsWith(':')) {
          let v: string;
          try {
            v = decodeURIComponent(segs[i]);
          } catch {
            ok = false;
            break;
          }
          params[p.slice(1)] = v;
        } else if (p !== segs[i]) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      pathMatched = true;
      if (r.method === method) return { handler: r.handler, params };
    }
    return pathMatched ? 'method-not-allowed' : null;
  }
}
