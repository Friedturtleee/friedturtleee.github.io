/**
 * 熱力圖的格子怎麼畫：一張圖是一個年度，分成上、下半年兩塊（寬螢幕左右相接，手機上下兩排）。
 * 同樣深淺的格子合成一條路徑，一塊只有五個元素。一格一個元素的話有 371 個，佔首頁將近一半；
 * 換頁和換主題時瀏覽器要把整頁的樣式重算，元素越多越卡。
 * 建置時（Heatmap.astro）和瀏覽器裡（heatmap.ts）共用。
 */
import { addDays, heatLevel, type YearGrid } from './activity';
import { DIFFICULTY_BANDS, difficultyLevel } from './ranks';

/** 格子的間隔、邊長、圓角 */
const PITCH = 20;
const SIZE = 16;
export const RADIUS = 3.5;

/** 上半年有幾直排；7 月 1 日那一週開始是下半年 */
const HALF = 26;
export const VIEW_H = 7 * PITCH - (PITCH - SIZE);
/** 解題數的深淺：0 是沒有，1–4 越來越深 */
export const LEVELS = [0, 1, 2, 3, 4];
/** 難度的顏色接在後面：5 是灰色，依序到紅色 */
const RATED = LEVELS.length;
export const RATED_LEVELS = DIFFICULTY_BANDS.map((band, i) => ({ level: RATED + i, band }));

/** 兩塊的寬度。上半年包含右邊的間隔，和下半年才接得起來；下半年看那一年有幾週 */
export const halfWidths = ({ weeks }: YearGrid) => [HALF * PITCH, (weeks - HALF) * PITCH - (PITCH - SIZE)];

/** 第 i 格的位置（由上往下、再由左往右）：在哪一塊、那一塊裡的座標 */
export const cellBox = (i: number) => {
  const col = Math.floor(i / 7);
  const half = col < HALF ? 0 : 1;
  return { half, x: (col - half * HALF) * PITCH, y: (i % 7) * PITCH, size: SIZE };
};

/** 某一塊的座標 → 第幾格 */
export const cellAt = (half: number, x: number, y: number) => (Math.floor(x / PITCH) + half * HALF) * 7 + Math.min(6, Math.floor(y / PITCH));

/**
 * 每一格的深淺；'x'＝不是這一年，不畫。還沒到的日子和沒解題一樣，每年的圖形狀才相同。
 * ratings：每天最難的一題，有給就畫難度
 */
export const yearLevels = (grid: YearGrid, solves: Record<string, number>, contests: Record<string, number> = {}, contestLevel = 0, ratings?: Record<string, number>) =>
  Array.from({ length: grid.weeks * 7 }, (_, i): number | 'x' => {
    if (i < grid.first || i > grid.last) return 'x';
    const day = addDays(grid.start, i);
    if (ratings) return ratings[day] === undefined ? 0 : RATED + difficultyLevel(ratings[day]);
    return heatLevel(solves[day] ?? 0) || (contests[day] ? contestLevel : 0);
  });

/** 兩塊裡每一種深淺的路徑 */
export const levelPaths = (levels: (number | 'x')[]) => {
  // 一格圓角方塊。不能用描邊做圓角：空格是半透明的，填色和描邊疊到的地方會比較深
  const r = RADIUS;
  const side = SIZE - r * 2;
  const corner = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  const square = `h${side}${corner(r, r)}v${side}${corner(-r, r)}h-${side}${corner(-r, -r)}v-${side}${corner(r, -r)}z`;
  const paths = [0, 1].map(() => Array.from({ length: RATED + RATED_LEVELS.length }, () => ''));
  levels.forEach((level, i) => {
    if (level === 'x') return;
    const { half, x, y } = cellBox(i);
    paths[half][level] += `M${x + r} ${y}${square}`;
  });
  return paths;
};

/** 月份的標籤放在 1 號那一週上面；left 是佔那一塊寬度的百分比 */
export const monthLabels = (grid: YearGrid) => {
  const widths = halfWidths(grid);
  return Array.from({ length: 12 }, (_, m) => {
    const { half, x } = cellBox(grid.first + Math.round((Date.UTC(grid.year, m, 1) - Date.UTC(grid.year, 0, 1)) / 86_400_000));
    return { half, left: `${(x / widths[half]) * 100}%`, month: m + 1 };
  });
};
