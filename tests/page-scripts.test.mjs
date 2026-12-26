// 建置時列出程式檔的步驟（integrations/page-scripts.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import { importsOf, withImports } from '../integrations/page-scripts.mjs';

test('讀出壓縮過的程式載入哪些檔案', () => {
  assert.deepEqual(importsOf('import{t as e}from"./page.CAfm.js";import"./prefetch.SWb-Q_1.js";const a=`./no.js`;'), ['page.CAfm.js', 'prefetch.SWb-Q_1.js']);
  assert.deepEqual(importsOf('import x from"other";const b="from ./x.js"'), []);
});

test('被用到的檔案排前面，不重複，互相載入也不會卡住', () => {
  const graph = new Map([
    ['a.js', ['b.js', 'c.js']],
    ['b.js', ['c.js']],
    ['c.js', []],
    ['x.js', ['y.js', 'missing.js']],
    ['y.js', ['x.js']],
  ]);
  assert.deepEqual(withImports(['a.js', 'b.js'], graph), ['c.js', 'b.js', 'a.js']);
  assert.deepEqual(withImports(['x.js'], graph), ['y.js', 'x.js']);
});
