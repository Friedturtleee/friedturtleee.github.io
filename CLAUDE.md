# CLAUDE.md

這是 friedturtleee 的個人網站（Astro 7）。開始任何工作前：

1. **先讀 `HANDOFF.md`**（第 0 節是目前狀態與已知問題，接著是檔案地圖、重要機制、注意事項、待辦），再讀 `DESIGN.md`（設計規範）。
2. **每次修改功能，都要在同一次修改裡更新 `HANDOFF.md`**：
   - 改到的段落（第 0 節的狀態與已知問題、檔案地圖、機制、待辦…）
   - 最下面「變更紀錄」加一行（日期｜改了什麼｜動到哪些檔案）
   - 也影響設計或使用方式時，一併更新 `DESIGN.md`、`GUIDE.md`（使用說明；`README.md` 只放一行簡介，不要加內容）
3. 用繁體中文和使用者溝通、寫文件與註解。
4. 修改後至少跑 `npm run build`，並確認深色／淺色、手機版、「減少動態效果」都正常。
5. 使用者沒有要求時，不要 commit 或 push。
6. `admin/` 是後台（Cloudflare Worker），安全規則寫在 HANDOFF.md 第 9 節，修改時不能弱化；改完跑 `cd admin && npm test` 和 `npm run typecheck`。後台是管理介面，不要做得像個人網站；只有顏色和字型和網站共用（`admin/scripts/sync-site.mjs` 產生），`admin/public/app.css` 除了狀態色以外不要寫死色碼。
7. 使用者會用後台直接改 GitHub 上的內容，所以開工前先確認遠端有沒有比本機新的 `src/data/`、`src/content/`，不要用舊內容蓋回去。
