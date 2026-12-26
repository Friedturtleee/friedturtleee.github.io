/**
 * 熱力圖的格子怎麼畫：同樣深淺的格子合成一條路徑，整張圖只有五個元素。
 * 一格一個元素的話有 371 個，佔首頁將近一半；換頁和換主題時瀏覽器要把整頁的樣式重算，元素越多越卡。
 * 建置時（Heatmap.astro）和瀏覽器裡（heatmap.ts）共用。
 */
import { WEEKS } from './activity';

/** 格子的間隔、邊長、圓角 */
const PITCH = 20;
const SIZE = 16;
export const RADIUS = 3.5;

export const CELLS = WEEKS * 7;
export const VIEW_W = WEEKS * PITCH - (PITCH - SIZE);
export const VIEW_H = 7 * PITCH - (PITCH - SIZE);
export const LEVELS = [0, 1, 2, 3, 4];

/** 第 i 格的位置（由上往下、再由左往右） */
export const cellBox = (i: number) => ({ x: Math.floor(i / 7) * PITCH, y: (i % 7) * PITCH, size: SIZE });

/** 每一種深淺的路徑。levels[i]：第 i 格的深淺，'x'＝還沒到的日子，不畫 */
export const levelPaths = (levels: (number | 'x')[]) => {
  // 一格圓角方塊。不能用描邊做圓角：空格是半透明的，填色和描邊疊到的地方會比較深
  const r = RADIUS;
  const side = SIZE - r * 2;
  const corner = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  const square = `h${side}${corner(r, r)}v${side}${corner(-r, r)}h-${side}${corner(-r, -r)}v-${side}${corner(r, -r)}z`;
  const paths = LEVELS.map(() => '');
  levels.forEach((level, i) => {
    if (level === 'x') return;
    const { x, y } = cellBox(i);
    paths[level] += `M${x + r} ${y}${square}`;
  });
  return paths;
};
