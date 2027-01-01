// 熱力圖的時間軸（src/lib/activity.ts 是純函式，Node 可以直接讀）
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WEEKS, addDays, spanOf, timeline, weekOf, yearLabels } from '../src/lib/activity.ts';

test('時間軸：從星期日開始、最後一筆在最右邊；不到一年時往前補滿 53 週', () => {
  const t = timeline('2025-06-10', '2027-01-01');
  assert.equal(t.start, '2025-06-08');
  assert.equal(addDays(t.start, t.last), '2027-01-01');
  assert.equal(weekOf(t, '2027-01-01'), t.weeks - 1);
  const short = timeline('2026-12-30', '2027-01-01');
  assert.equal(short.weeks, WEEKS);
  assert.equal(addDays(short.start, short.last), '2027-01-01');
  assert.deepEqual(spanOf(['2026-02-01', '2025-06-10', '2026-02-01']), { from: '2025-06-10', to: '2026-02-01' });
});

test('時間條上的年份：不超出去、不互相重疊、不壓到滑塊的邊', () => {
  for (const [from, to] of [['2025-06-10', '2027-01-01'], ['2026-12-30', '2027-01-01'], ['2025-06-10', '2036-07-01']])
    for (const width of [200, 382]) {
      const t = timeline(from, to);
      for (let at = 0; at <= t.weeks - WEEKS; at += 0.5) {
        const shown = yearLabels(t, at, width).filter((y) => y.shown);
        assert.ok(shown.length > 0);
        shown.forEach((y, i) => {
          assert.ok(y.left >= 20 && y.left <= width - 20, `${y.year} 超出去`);
          if (i > 0) assert.ok(y.left - shown[i - 1].left >= 40, `${y.year} 重疊`);
          for (const edge of [(at / t.weeks) * width, ((at + WEEKS) / t.weeks) * width]) assert.ok(Math.abs(edge - y.left) >= 20, `${y.year} 壓到邊`);
        });
      }
    }
});
