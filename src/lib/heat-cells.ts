/**
 * 熱力圖的格子怎麼畫：所有日子畫在一條很長的時間軸上，畫面只露出其中 53 週，拖動時只改 viewBox。
 * 分成左、右兩塊：寬螢幕左右相接，手機上下兩排。兩塊畫的是一樣的格子，只是看的位置不同
 * （不能用 <use> 共用：淺色主題的段位色在分身裡不會生效）。
 * 同樣深淺的格子合成一條路徑。一格一個元素的話有幾百個，佔首頁將近一半；
 * 換頁和換主題時瀏覽器要把整頁的樣式重算，元素越多越卡。
 * 建置時（Heatmap.astro）和瀏覽器裡（heatmap.ts）共用。
 */
import { WEEKS, addDays, heatLevel, weekOf, type Timeline } from './activity';
import { DIFFICULTY_BANDS, difficultyLevel } from './ranks';

/** 格子的間隔、邊長、圓角 */
export const PITCH = 20;
const SIZE = 16;
export const RADIUS = 3.5;

/** 左邊那塊有幾直排 */
export const HALF = 26;
export const VIEW_H = 7 * PITCH - (PITCH - SIZE);
/** 兩塊的寬度。左邊的包含右邊的間隔，和右邊那塊才接得起來 */
export const WIDTHS = [HALF * PITCH, (WEEKS - HALF) * PITCH - (PITCH - SIZE)];
/** 從第 at 週開始看時，某一塊的 viewBox */
export const viewBox = (half: number, at: number) => `${((at + half * HALF) * PITCH).toFixed(2)} 0 ${WIDTHS[half]} ${VIEW_H}`;

/** 解題數的深淺：0 是沒有，1–4 越來越深 */
export const LEVELS = [0, 1, 2, 3, 4];
/** 難度的顏色接在後面：5 是灰色，依序到紅色、紅黑色 */
const RATED = LEVELS.length;
export const RATED_LEVELS = DIFFICULTY_BANDS.map((band, i) => ({ level: RATED + i, band }));
/** 紅色以後的格子用的圖樣（Heatmap.astro 的 <defs>）；其他的是單色，沒有圖樣 */
export const emberFill = (level: number) => (RATED_LEVELS[level - RATED]?.band.ember ? `url(#ember-${level})` : '');

/** 第 i 格在時間軸上的位置（由上往下、再由左往右） */
export const cellBox = (i: number) => ({ x: Math.floor(i / 7) * PITCH, y: (i % 7) * PITCH, size: SIZE });

/** 每一格的深淺；'x'＝最後一筆紀錄之後，不畫。ratings：每天最難的一題，有給就畫難度 */
export const dayLevels = (t: Timeline, solves: Record<string, number>, contests: Record<string, number> = {}, contestLevel = 0, ratings?: Record<string, number>) =>
  Array.from({ length: t.weeks * 7 }, (_, i): number | 'x' => {
    if (i > t.last) return 'x';
    const day = addDays(t.start, i);
    if (ratings) return ratings[day] === undefined ? 0 : RATED + difficultyLevel(ratings[day]);
    return heatLevel(solves[day] ?? 0) || (contests[day] ? contestLevel : 0);
  });

/** 每一種深淺的路徑。from、to：只畫第幾週到第幾週（建置時只畫看得到的，網頁才不會太大） */
export const levelPaths = (levels: (number | 'x')[], from = 0, to = Infinity) => {
  // 一格圓角方塊。不能用描邊做圓角：空格是半透明的，填色和描邊疊到的地方會比較深
  const r = RADIUS;
  const side = SIZE - r * 2;
  const corner = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  const square = `h${side}${corner(r, r)}v${side}${corner(-r, r)}h-${side}${corner(-r, -r)}v-${side}${corner(r, -r)}z`;
  const paths = Array.from({ length: RATED + RATED_LEVELS.length }, () => '');
  levels.forEach((level, i) => {
    if (level === 'x' || i < from * 7 || i >= to * 7) return;
    const { x, y } = cellBox(i);
    paths[level] += `M${x + r} ${y}${square}`;
  });
  return paths;
};

/**
 * 從第 at 週開始看時，每一塊上面的月份：放在 1 號那一週。1 月寫年份，才知道跨到哪一年。
 * left 是佔那一塊寬度的百分比
 */
export const monthLabels = (t: Timeline, at: number) => {
  const out: { half: number; left: string; text: string }[] = [];
  const first = addDays(t.start, Math.floor(at) * 7);
  let [y, m] = first.split('-').map(Number);
  for (let n = 0; n < 15; n++) {
    const x = (weekOf(t, `${y}-${String(m).padStart(2, '0')}-01`) - at) * PITCH;
    const half = x < WIDTHS[0] - 1 ? 0 : 1;
    const inside = x - half * WIDTHS[0];
    // 最右邊放不下四個字
    if (x > -PITCH / 4 && inside < WIDTHS[half] - 1) out.push({ half, left: `${((inside / WIDTHS[half]) * 100).toFixed(3)}%`, text: String(m === 1 && inside < WIDTHS[half] - PITCH * 2.5 ? y : m) });
    if (++m > 12) [y, m] = [y + 1, 1];
  }
  return out;
};
