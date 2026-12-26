// 全站共用的資料型別。scripts/fetch-ratings.mjs 產生的 ratings.json 必須符合這裡的格式。

export interface Profile {
  name: string;
  tagline: string;
  about: string;
  links: { github?: string; email?: string };
  handles: { codeforces?: string; atcoder?: string };
  atcoderHeuristic?: boolean;
}

export type AwardLevel = 'international' | 'national' | 'regional' | 'school';
/** contest：競程；project：專案（黑客松、專題競賽…） */
export type AwardType = 'contest' | 'project';

export interface Award {
  title: string;
  result: string;
  /** "YYYY-MM" 或 "YYYY" */
  date: string;
  level: AwardLevel;
  type: AwardType;
  link?: string;
}

export interface Project {
  name: string;
  /** 網址和資料夾的名稱：/projects/<slug>/、public/projects/<slug>/（檔案的規則見 lib/projects.ts） */
  slug: string;
  summary: string;
  /** "YYYY-MM" 或 "YYYY"；依它由新到舊排序，同日期照檔案裡的順序，沒填的排在最後。讀進來後一定是字串（沒填是空字串） */
  date: string;
  /** Markdown，顯示在專案頁 */
  description?: string;
  tags?: string[];
  github?: string;
  /** 其他連結（網站、Demo、影片…），顯示為「Link」按鈕 */
  link?: string;
  /** 舊欄位名稱，等同 link */
  demo?: string;
  /** 縮圖；沒填就用資料夾裡的 cover.* 或第一張圖 */
  image?: string;
}

/** 單場比賽的 rating 變化 */
export interface ContestResult {
  /** CF 為 contestId（數字），AtCoder 為 contest slug，例如 "abc380" */
  id: number | string;
  name: string;
  /** ISO 8601，比賽結束（rating 更新）時間 */
  date: string;
  oldRating: number;
  newRating: number;
  /** 名次 */
  place: number;
  /** 只有 AtCoder 有 */
  performance?: number;
}

export interface PlatformRating {
  handle: string;
  rating: number;
  maxRating: number;
  /** 只有 Codeforces 有，例如 "expert" */
  rank?: string;
  maxRank?: string;
  /** 依時間由舊到新，只包含 rated 場次 */
  contests: ContestResult[];
}

export interface RatingsData {
  /** 資料最後一次有變動的時間（ISO 8601） */
  updatedAt: string | null;
  codeforces: PlatformRating | null;
  atcoder: PlatformRating | null;
  atcoderHeuristic: PlatformRating | null;
}

export type Platform = 'codeforces' | 'atcoder' | 'atcoderHeuristic';

/** [題目代號, 題名, 比賽代號]；比賽代號和題目代號推得出來的一樣時省略 */
export type SolveTuple = [id: string, name: string, contest?: string];

/** solves.json 的一個平台：每題只算第一次 AC 的那一天（台北時間） */
export interface PlatformSolves {
  handle: string;
  /** "YYYY-MM-DD" → 那天解了哪些題（照時間順序） */
  days: Record<string, SolveTuple[]>;
}

export interface SolvesData {
  codeforces: PlatformSolves | null;
  atcoder: PlatformSolves | null;
}
