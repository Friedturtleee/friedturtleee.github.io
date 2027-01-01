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
  { min: -Infinity, max: 1200, title: 'Newbie', color: '#b8b8b8', light: '#757575' },
  { min: 1200, max: 1400, title: 'Pupil', color: '#3fe060', light: '#16872f' },
  { min: 1400, max: 1600, title: 'Specialist', color: '#1fe6d4', light: '#03837a' },
  { min: 1600, max: 1900, title: 'Expert', color: '#5c84ff', light: '#2b50e6' },
  { min: 1900, max: 2100, title: 'Candidate Master', color: '#ea5cf2', light: '#a400a4' },
  { min: 2100, max: 2300, title: 'Master', color: '#ffa31a', light: '#b45d00' },
  { min: 2300, max: 2400, title: 'International Master', color: '#ffa31a', light: '#b45d00' },
  { min: 2400, max: 2600, title: 'Grandmaster', color: '#ff4848', light: '#dc1f1f' },
  { min: 2600, max: 3000, title: 'International Grandmaster', color: '#ff4848', light: '#dc1f1f' },
  { min: 3000, max: Infinity, title: 'Legendary Grandmaster', color: '#ff4848', light: '#dc1f1f' },
];

export const AC_BANDS: Band[] = [
  { min: -Infinity, max: 400, title: '灰', color: '#b8b8b8', light: '#757575' },
  { min: 400, max: 800, title: '茶', color: '#d98c48', light: '#7d4012' },
  { min: 800, max: 1200, title: '綠', color: '#3fe060', light: '#16872f' },
  { min: 1200, max: 1600, title: '水', color: '#1fe6e6', light: '#008287' },
  { min: 1600, max: 2000, title: '青', color: '#5c84ff', light: '#2b50e6' },
  { min: 2000, max: 2400, title: '黃', color: '#f2f23a', light: '#7c7800' },
  { min: 2400, max: 2800, title: '橙', color: '#ffa31a', light: '#b45d00' },
  { min: 2800, max: Infinity, title: '赤', color: '#ff4848', light: '#dc1f1f' },
];

/** 難度 2400 是紅色，越難越接近紅黑色，到 5000 為止；中間分成這幾級 */
const EMBER_STEPS = [2400, 2700, 3000, 3500, 4000, 4500, 5000];
/** 0 是紅色，1 是紅黑色 */
const ember = (rating: number) => Math.min(1, Math.max(0, (rating - 2400) / 2600));

export interface DifficultyBand extends Band {
  /** 紅色之後才有：多接近紅黑色（0–1） */
  ember?: number;
}

/** 題目難度的顏色：照 Codeforces 的段位，同色的合併（灰、綠、青、藍、紫、橙、紅），紅色再往紅黑色分級 */
export const DIFFICULTY_BANDS: DifficultyBand[] = CF_BANDS.filter((b, i) => b.color !== CF_BANDS[i - 1]?.color)
  .flatMap((b): DifficultyBand[] => (b.min < 2400 ? [b] : EMBER_STEPS.map((min) => ({ ...b, min, ember: ember(min) }))))
  .map((b, i, all) => ({ ...b, max: all[i + 1]?.min ?? Infinity }));
export const difficultyLevel = (rating: number) => DIFFICULTY_BANDS.findLastIndex((b) => rating >= b.min);

/** 寫難度數字用的 class 和 style；2400 以上是帶亮光的漸層字（global.css 的 .ember-text） */
export const difficultyText = (rating: number) => {
  const style = rankVars(cfRank(rating));
  return rating > 2400 ? { class: 'rank-color ember-text', style: `${style};--t:${ember(rating).toFixed(3)}` } : { class: 'rank-color', style };
};

function findBand(bands: Band[], rating: number): Band {
  return bands.find((b) => rating >= b.min && rating < b.max) ?? bands[0];
}

export function cfRank(rating: number): Band {
  return findBand(CF_BANDS, rating);
}

export function acRank(rating: number): Band {
  return findBand(AC_BANDS, rating);
}
