// 讀取 src/data 底下的資料檔。元件一律從這裡 import，不要直接讀檔。
import { parse } from 'yaml';
import profileRaw from '../data/profile.yaml?raw';
import awardsRaw from '../data/awards.yaml?raw';
import projectsRaw from '../data/projects.yaml?raw';
import ratingsJson from '../data/ratings.json';
import type { Award, Profile, Project, RatingsData } from './types';

export const profile = parse(profileRaw) as Profile;

export const awards = ((parse(awardsRaw) as Award[] | null) ?? [])
  .map((a) => ({ ...a, date: String(a.date) }))
  .sort((a, b) => b.date.localeCompare(a.date));

export const projects = (parse(projectsRaw) as Project[] | null) ?? [];

export const ratings = ratingsJson as RatingsData;

/** "2025-12" → "2025 年 12 月"；"2025" → "2025 年" */
export function formatYearMonth(date: string): string {
  const [y, m] = date.split('-');
  return m ? `${y} 年 ${Number(m)} 月` : `${y} 年`;
}

/** ISO → "2025/12/21"（台北時間） */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}
