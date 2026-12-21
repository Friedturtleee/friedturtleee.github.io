// 段位與段位色。color 針對黑底調亮，light 針對白底加深，數值與 DESIGN.md 一致。

/** 給元件用的 inline style：同時帶深色與淺色主題的顏色，CSS 依主題選用（見 global.css 的 .rank-color） */
export function rankVars(b: Pick<Band, 'color' | 'light'>): string {
  return `--rc:${b.color};--rc-l:${b.light}`;
}

export interface Band {
  min: number;
  /** 不含上界；最後一段為 Infinity */
  max: number;
  title: string;
  /** 深色主題（黑底）用的顏色 */
  color: string;
  /** 淺色主題（白底）用的顏色 */
  light: string;
}

export const CF_BANDS: Band[] = [
  { min: -Infinity, max: 1200, title: 'Newbie', color: '#b8b8b8', light: '#7a7a7a' },
  { min: 1200, max: 1400, title: 'Pupil', color: '#3fe060', light: '#16872f' },
  { min: 1400, max: 1600, title: 'Specialist', color: '#1fe6d4', light: '#03998f' },
  { min: 1600, max: 1900, title: 'Expert', color: '#5c84ff', light: '#2b50e6' },
  { min: 1900, max: 2100, title: 'Candidate Master', color: '#ea5cf2', light: '#a400a4' },
  { min: 2100, max: 2300, title: 'Master', color: '#ffa31a', light: '#d97000' },
  { min: 2300, max: 2400, title: 'International Master', color: '#ffa31a', light: '#d97000' },
  { min: 2400, max: 2600, title: 'Grandmaster', color: '#ff4848', light: '#dc1f1f' },
  { min: 2600, max: 3000, title: 'International Grandmaster', color: '#ff4848', light: '#dc1f1f' },
  { min: 3000, max: Infinity, title: 'Legendary Grandmaster', color: '#ff4848', light: '#dc1f1f' },
];

export const AC_BANDS: Band[] = [
  { min: -Infinity, max: 400, title: '灰', color: '#b8b8b8', light: '#7a7a7a' },
  { min: 400, max: 800, title: '茶', color: '#d98c48', light: '#7d4012' },
  { min: 800, max: 1200, title: '綠', color: '#3fe060', light: '#16872f' },
  { min: 1200, max: 1600, title: '水', color: '#1fe6e6', light: '#00959a' },
  { min: 1600, max: 2000, title: '青', color: '#5c84ff', light: '#2b50e6' },
  { min: 2000, max: 2400, title: '黃', color: '#f2f23a', light: '#8f8a00' },
  { min: 2400, max: 2800, title: '橙', color: '#ffa31a', light: '#d97000' },
  { min: 2800, max: Infinity, title: '赤', color: '#ff4848', light: '#dc1f1f' },
];

function findBand(bands: Band[], rating: number): Band {
  return bands.find((b) => rating >= b.min && rating < b.max) ?? bands[0];
}

export function cfRank(rating: number): Band {
  return findBand(CF_BANDS, rating);
}

export function acRank(rating: number): Band {
  return findBand(AC_BANDS, rating);
}

/** AtCoder 級／段，例如 1628 → "2 級"，2050 → "初段" */
export function acKyuDan(rating: number): string {
  if (rating < 2000) {
    const kyu = Math.max(1, 10 - Math.floor(Math.max(rating, 0) / 200));
    return `${kyu} 級`;
  }
  const dan = Math.floor((rating - 2000) / 200) + 1;
  const names = ['初段', '二段', '三段', '四段', '五段', '六段', '七段', '八段', '九段', '十段'];
  return names[Math.min(dan, names.length) - 1];
}
