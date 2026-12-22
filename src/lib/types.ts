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

export interface Award {
  title: string;
  result: string;
  /** "YYYY-MM" 或 "YYYY" */
  date: string;
  level: AwardLevel;
  highlight?: boolean;
  link?: string;
}

export interface Project {
  name: string;
  summary: string;
  /** "YYYY-MM" 或 "YYYY"；依它由新到舊排序，同日期照檔案裡的順序，沒填的排在最後。讀進來後一定是字串（沒填是空字串） */
  date: string;
  description?: string;
  tags?: string[];
  github?: string;
  /** 其他連結（網站、Demo、影片…），顯示為「Link」按鈕 */
  link?: string;
  /** 舊欄位名稱，等同 link */
  demo?: string;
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

/** 練習紀錄：每題只算第一次 AC 的那一天（台北時間） */
export interface PracticeRecord {
  handle: string;
  /** 總解題數 */
  solved: number;
  /** "YYYY-MM-DD" → 那天解了幾題 */
  days: Record<string, number>;
  /** 題目難度 → 幾題；只有 Codeforces 有，沒有難度的題目不列 */
  difficulty?: Record<string, number>;
}

export interface RatingsData {
  /** 資料最後一次有變動的時間（ISO 8601） */
  updatedAt: string | null;
  codeforces: PlatformRating | null;
  atcoder: PlatformRating | null;
  atcoderHeuristic: PlatformRating | null;
  /** 還沒抓過時沒有這個欄位 */
  activity?: { codeforces: PracticeRecord | null; atcoder: PracticeRecord | null } | null;
}

export type Platform = 'codeforces' | 'atcoder' | 'atcoderHeuristic';
