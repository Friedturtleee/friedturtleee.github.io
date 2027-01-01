# HANDOFF.md：交接文件

> **規則：每次修改功能，都要在同一次修改裡更新這份文件**（相關段落＋最下面的「變更紀錄」）。
> 設計細節（顏色、字級、動畫時間）以 `DESIGN.md` 為準，使用方式以 `GUIDE.md` 為準（`README.md` 只放一行簡介，使用者要求不要描述其他東西）；三份文件要保持一致。

最後更新：2027-01-01（選日期時熱力圖顏色不變、拿掉類型篩選，已上傳）

---

## 0. 目前狀態（先看這裡）

### 一句話

個人網站和後台都已上線、正常運作。後台現在可以做完所有操作，不用手動放檔案。

**2027-01-01 深夜第二次（已上傳）**：使用者回報「點了某一天顏色會失效、也不能切換」。線上用真的顯示卡和亂點測試都沒有重現狀態出錯，判斷是兩個設計造成的，都改掉了：選了某一天時其他天淡到 35%（改成顏色不變、只有外框）；「只看比賽」按下去後沒有難度可以畫（類型那兩個按鈕整組拿掉，圖示也和上面的切換重複）。滑塊拖到一半中斷時也不會卡住了。**如果使用者說還會發生，要請對方給當時的畫面和操作順序。**

**2027-01-01 深夜（已上傳）**：難度 2400 到 5000 從紅色漸漸轉成帶亮光的紅黑色（類似黑金）。

**2027-01-01 晚上（已上傳）**：熱力圖的年份按鈕改成可以拖的時間條，能看任何一段一年（預設最後一筆紀錄在最右邊）；首頁也能切換「難度」和「解題數」；切換和篩選按鈕的底色改成會滑動、可以拖的滑塊。規則在第 4 節「動態頁（/activity/）與熱力圖」。

**2027-01-01（已上傳）**：
- `/activity/` 的熱力圖可以切換「難度」和「解題數」。難度**只用 clist**（使用者決定，不要再加別的來源），Codeforces 和 AtCoder 合在一起，顏色是那天最難的一題。clist 的金鑰使用者已經設定好（secret `CLIST_API_KEY`），第一次抓到 Codeforces 362／408 題、AtCoder 213／409 題。
- 自動抓的 judge 多了 DOJ（doj.kr）、CodeChef、DMOJ、yukicoder；ZeroJudge 比照 CSES，用腳本自己匯出。
- 後台的 Judge 帳號改成一列一個，從選單選了再新增。

**2026-12-28（已上傳）**：解題熱力圖改成一年一張圖，用年份按鈕切換（首頁和 `/activity/`）。規則在第 4 節「動態頁（/activity/）與熱力圖」。

**2026-12-26 深夜（12-27 上傳）：不用再手動放檔案**，以前要放進 repo 的東西都能在後台做：
- **專案的檔案**：上傳、改名、刪除、換縮圖、網頁作品，和文字一起變成一個 commit；改資料夾名稱、刪除專案時檔案跟著搬或刪。
- **匯入 zip**（`PROJECT-PACK.md` 整理出來的）和「複製提示詞」。
- **互動模塊**的編輯器、詳細說明的工具列和預覽。
- **歷史版本**會連檔案一起放回來：誤刪一張圖、整個專案都救得回來。
- **Activity 頁**：每個 judge 的狀況；複製 CSES 腳本、貼回結果、預覽、匯入。
- 清單存檔時，沒改到的項目照原本的寫法，不再整份重新排版。
- 規則寫在第 9 節的「專案的檔案」「互動模塊」「匯入 zip」「解題紀錄」。做完後兩輪審查找到的問題都修了，列在第 8 節。

**2026-12-26 晚上（commit 7e8d423、43966cd，都已上傳、部署成功，在線上檢查過）**：
- **站內換頁不再重新載入網頁**：改用 Astro 的 ClientRouter 只換內容，滑鼠煙霧不會中斷。寫元件的程式時一定要照第 4 節「換頁」的規則。
- **Activity 多了四個 judge**：TIOJ、NTUCPC OJ、Sprout OJ（資訊之芽）、LeetCode，自動更新。21:07 的自動更新確認 GitHub Actions 連得到每一個。
- **專案頁的互動模塊**：程式碼（按執行看結果）、導覽圖（點了放大說明）、前後對照。CPH-FT 用了前兩種，內容都來自它的真實截圖。
- 43966cd 修掉上線後檢查到的問題（第一次換頁按鈕慢半拍、上一頁跳錯位置…），列在第 8 節。

2026-12-26 稍早（commit 096b9ec，已上傳）：
- 獎項不再分「重點／一般」，改成**競程（強調色，目前是藍色）／專案（偏暗的紅）**。資訊月那筆歸到專案是 Claude 判斷的，使用者可以在後台改。
- 第一輪的切換優化，不能改回去的地方寫在第 4 節「不要讓切換又變卡」。

2026-12-25 完成並上傳下面幾件事（commit「專案區重做、放上 CPH-FT、減少動畫、後台改成深色介面」）：

1. **專案區重做**：檔案直接放 `public/projects/<slug>/`，不用資料庫；首頁一眼看出每個專案在做什麼，點進去是專案頁 `/projects/<slug>/`。
2. **全站動畫減少**（使用者說太雜）：不碰就不動，捲動時內容不變形。
3. **後台改成類似 Cloudflare dashboard 的深色介面**，烏龜圖示深淺相反。
4. **`PROJECT-PACK.md`**：一份提示詞。使用者會把它貼給其他專案的 AI，讓它整理出 `project-pack-<slug>.zip`，再用後台匯入。**使用者把 zip 直接交給 Claude 時，照第 6 節「收到專案的 zip」做。**
5. **放上第一個正式專案 CPH-FT**（`public/projects/cph-ft/`，6 張成果圖、2 支影片，沒有 Demo、GitHub 和下載）。原本的兩個範例專案已經刪掉。

### 線上狀況（2026-12-27）

| 項目 | 狀態 |
|---|---|
| friedturtleee.me | 網站本身和 2026-12-26 晚上的版本（43966cd）一樣。部署結果看 GitHub 的 Actions |
| admin.friedturtleee.me | 2026-12-27 上傳了深夜的新功能，會自動部署。部署結果看 GitHub 的 Actions |
| 自動更新 | `update-ratings.yml` 持續在跑 |
| 本機資料夾 | 2026-12-27 為止的修改都 commit、上傳了。本機有沒有比 GitHub 新，用 `git fetch` 再 `git status -sb` 看。上傳用 `upload-to-github.cmd` |
| 排程、背景工作 | Claude 這邊沒有留下任何排程 |

### 已知問題（還沒修，依重要性）

1. `deploy-admin.yml` 的觸發路徑還有 `FluidCursor.astro`（後台已經不用流體效果，改到它會多部署一次，無害）。`.github/` 的檔案 Claude 不能直接改。
2. 本機的 `node_modules` 可能比 `package.json` 舊：`npm run build` 說 `Cannot find module` 時先執行一次 `npm.cmd install`。GitHub 上每次都重新安裝，不受影響。

### 還沒驗證過的

- **後台 System 頁的 token 到期日**：讀 GitHub 回應標頭 `github-authentication-token-expiration`，只用假 GitHub 測過。打開線上的 System 頁看有沒有日期就知道；沒有的話會顯示「沒有到期日，或 GitHub 沒有提供」。
- **GitHub Actions 自動 commit `solves.json`**：新流程上線後還沒有新解的題目（2026-12-23 比對過 API，題數一致），所以還沒看過它真的寫入。下次解了新題目後，看「chore: update ratings」有沒有包含 `solves.json`。
- **Codeforces 的 AC 被 hack 或重測沒過**：腳本會把那一題移除，只用假資料測過，真的 API 是否這樣改 `verdict` 還沒遇到。
- **2026-12-26 的網站修改**（7e8d423、43966cd）：在線上實際點過換頁、互動模塊、篩選。沒有在真的手機、Firefox、Safari 看過。
- **後台的檔案上傳、匯入 zip、CSES 匯入**：只用假的 GitHub 測過。GitHub 沒有寫明建立檔案（git blob）的大小上限，後台設成 50 MB；真的太大時 GitHub 會拒絕，後台會說明，不會存到一半。
- **CSES 匯出腳本**：使用者 2026-12-28 已經用它匯入 126 題。提交超過一頁的樣子還沒看過真的。
- **ZeroJudge 匯出腳本**（`admin/public/export/zerojudge.js`）：只用假的回應測過，欄位（`problemid`、`problemTitle`、`judgement`、`submittimeMs`）是照兩份別人的程式寫的，還沒在登入的 zerojudge.tw 上跑過。
- **clist 難度**：2027-01-01 已經在 GitHub Actions 上實際抓到。AtCoder 有將近一半的題目 clist 沒有給難度（還沒查是哪些題）。
- **CodeChef、DMOJ**：使用者沒有 `friedturtleee` 這個帳號，CodeChef 用別人的帳號實際抓過，DMOJ 有題目的情況只用假的回應測過。DOJ 的帳號存在但還沒有解題。
- **2026-12-25 的修改**：線上的網站檢查過；沒有在真的手機、Firefox、Safari 看過，登入後的後台只用假資料看過。動態頁即時更新時畫面不跳動（正在用滾輪捲動時）仍沒有在瀏覽器確認。
- **`update-ratings.yml` 的重試和補部署**（2026-12-23 新增）：只用假的 `gh` 和本機的 git 測過，還沒在 GitHub 上跑過。上傳後手動跑一次 Update ratings，看「Check whether the last update was deployed」有沒有錯誤。
- Firefox、真的 iPhone、真的注音輸入法、在線上後台上傳大圖。

### 等使用者決定或提供

- 換成自己的內容：`profile.yaml` 的 about 和 email（還是 TODO）、兩篇範例文章。
- CPH-FT 的原始碼目前不公開。之後公開時再加 `github` 和給人下載的安裝檔（授權是 AGPL-3.0，給安裝檔時要讓人拿得到原始碼）。
- 要不要開 AtCoder Heuristic（`atcoderHeuristic`）。
- 後台下一個要管理的網站或功能。
- `Claude outputs/_to_delete/` 裡是已經不用的舊檔（`Practice.astro`、`practice.ts`、`contests.astro`、`admin-nav.js`），不在 git 裡，可以直接刪掉。

### Code review 指引

2026-12-23 已由多個獨立 agent 審過一次下面這些範圍（登入流程只有讀程式、沒有實際執行，沒有發現問題；畫面是用內建瀏覽器看的，沒有測真的手機），找到的 10 個中等問題和 47 個小問題都修了，修改的部分又各審過一次。之後要再審時：

| 範圍 | 看差異 | 被審過嗎 |
|---|---|---|
| 後台改成管理介面（32 個檔案） | `git diff 004863c 913b3a1` | 審過一次（2026-12-23） |
| 熱力圖、`/activity/`、快速搜尋、圖片放大、分享預覽圖、抓取腳本、後台寫作工具 | `git diff fb944c1 004863c -- . ":!src/data"` | 審過一次（熱力圖與 `/activity/` 是 2026-12-23） |
| 後台的登入與安全（`admin/src/auth.ts`、`index.ts`、`http.ts`） | 直接讀檔 | 審過三次，2026-12-23 又讀過一次。第三次之後改過 `/api/session` 的 `expiresAt` 和 `/api/modules` 的內容 |

建議的閱讀順序與重點：

1. **`admin/public/app.js`**：開頭的註解是模組介面的完整說明，先讀這段。看路由、`dirty` 與離開確認、`replaceHash`、瀏覽紀錄的編號（`history.state.i`）。
2. **`admin/public/modules/site-content/list.js`**（537 行，最複雜）：展開編輯、依日期重排、拖曳、篩選、草稿、從搜尋打開某一筆，都在同一個檔案。重點是**不會弄丟或寫錯使用者的內容**（規則見第 9 節「不能弄丟使用者內容的規則」）。也可以考慮拆檔。
3. **`admin/public/modules/site-content/shared.js`**：部署狀態是模組層級的 `Map`＋計時器，換頁後會繼續輪詢。看計時器會不會重複、六分鐘上限對不對。
4. **`admin/public/modules/site-content.js`**：15 秒的概況快取、60 秒的搜尋快取，存檔後用 `content-saved` 事件清掉。
5. **`admin/src/lib/github.ts`** 的 `tokenInfo()`，以及 **`admin/src/modules/system/index.ts`**：確認沒有回傳任何機密。
6. **`admin/src/modules/deployments/index.ts`**：直接 import `../site-content/sites` 的 `SITES`，兩個模組因此相依。之後模組變多，可以把網站清單移到共用位置。
7. **`src/lib/live.ts`、`src/pages/activity.astro`**：訪客的瀏覽器直接向 codeforces.com、kenkoooo.com 抓資料，外部文字只能用 `textContent` 放進畫面。
8. **`scripts/fetch-ratings.mjs`**：抓失敗、題數變少、換帳號時的保護（測試在 `tests/fetch-ratings.test.mjs`）。

review 前先跑（PowerShell，專案資料夾）：

```powershell
git pull; npm.cmd install; npm.cmd test; npm.cmd run build
cd admin; npm.cmd install; npm.cmd run typecheck; npm.cmd test
```

預期：根目錄 29 項通過、建置 7 頁（含 CPH-FT 的專案頁）；後台 386 項通過。本機看後台畫面的方法見 `admin/README.md` 第 5 節，用假 GitHub 才不會真的寫進 repo。

---

## 1. 專案是什麼

friedturtleee（Codeforces／AtCoder 帳號都是 `friedturtleee`）的個人網站，部署在 GitHub Pages：
<https://friedturtleee.me>（自訂網域；<https://friedturtleee.github.io> 會自動轉址過去）

- repo 根目錄的 `CNAME`（內容 `friedturtleee.me`）是使用者在 GitHub 上建立的；`astro.config.mjs` 的 `site` 也設成 `https://friedturtleee.me`。
- 用 GitHub Actions 部署時，自訂網域以 repo 的 Settings → Pages 為準，`CNAME` 檔只是紀錄。

- **首頁（一頁式，由上往下捲）**：開頭大標題「Hello, I'm friedturtleee」→ Rating（CF／AtCoder 並排、數字＋走勢圖；下面是 Activity 練習熱力圖）→ Awards（獎項）→ Projects（專案：縮圖、名稱、一句話、按鈕）→ About（關於）→ Blogs（最新三篇）→ 頁尾。導覽列和區塊標題都用英文，內文是中文。
- **`/projects/<slug>/`**（專案頁）：大圖或影片、說明、成果展示、檔案下載、上一個／下一個專案。`/projects/<slug>/demo/` 是使用者自己的網頁作品，原樣放上網。
- **`/activity/`**（動態）：每天解了哪些題、打了哪些比賽；熱力圖可以點某一天，可依平台、關鍵字篩選，打開時會抓最新紀錄。
- **`/blog/`**：文章列表（搜尋、標籤篩選）。
- **`/blog/<檔名>/`**：文章頁（目錄、程式碼複製、段落連結、圖片放大、相關文章、更新日期、上一篇／下一篇）。
- **`/rss.xml`**、**`/sitemap.xml`**、**`/404.html`**、**`/search.json`**（快速搜尋的資料）、**`/og.png`**、**`/og/<檔名>.png`**、**`/og/projects/<slug>.png`**（分享預覽圖，建置時產生）、**`/thumbs/`**（縮小後的專案圖片，建置時產生）。
- **`admin/`**：另一個子專案，**admin.friedturtleee.me 後台**（Cloudflare Worker），管理介面（側欄＋功能模組），個人網站只是 Websites 模組裡的一個網站；和個人網站的建置互不影響。詳見第 9 節與 `admin/README.md`。

使用者偏好（做任何修改前先知道）：

- 繁體中文介面與文件；回覆也用繁體中文。
- 黑白為主、簡潔精緻；不要「一塊一塊」的卡片感，要連續閱讀的感覺。**動畫要少**（2026-12-25：「現在有點太雜了」），留下的要流暢而且短。
- 後台例外：要深色、長得像 Cloudflare 的 dashboard（2026-12-25 指定），有框的面板沒關係。
- 這個網站是展示給別人看的：不要放「怎麼看這張圖」之類的說明文字，能用圖示就用圖示（文字留給滑鼠提示和螢幕閱讀器）。不喜歡圓點圖，不需要題目難度。
- 顏色只用在 rating／段位相關的地方；全站強調色＝目前 CF 段位色。
- 文字選取已關閉（輸入框、文章和程式碼模塊裡的程式碼除外）。

## 2. 技術

| 項目 | 內容 |
|---|---|
| 框架 | Astro 7（靜態輸出），TypeScript |
| Node | 22.23 以上 |
| 套件 | `astro`、`yaml`；開發用 `subset-font`（建置時裁字型）、`katex`（建置時畫公式）、`@astrojs/markdown-satteri`（Astro 內建的 Markdown 處理器，明確列出來才能包一層）。**沒有其他 UI 套件**；動畫、平滑捲動、流體效果都是自己寫的。字型不用 @fontsource（見「字型」） |
| 文章 | Astro content collections（`src/content.config.ts`），Markdown，Shiki 上色（深色 `github-dark-default`／淺色 `github-light-high-contrast`） |
| 部署 | GitHub Actions → GitHub Pages（`withastro/action`） |
| Rating 資料 | GitHub Actions 每 6 小時執行 `scripts/fetch-ratings.mjs`，有變動才 commit `src/data/` 的 `ratings.json`、`solves.json` 並重新部署 |

## 3. 檔案地圖

```
.github/workflows/
  deploy.yml            push 到 master／被呼叫時建置並部署 Pages
  update-ratings.yml    cron 17 */6 * * *：抓 rating 與解題紀錄 → 有變動就 commit → 呼叫 deploy.yml；
                        推送前先接上別人的 commit（最多試 3 次）；沒有變動但上次部署失敗時補部署（只讀 deployments，不需要別的權限）
  deploy-admin.yml      admin/（或後台共用的顏色、字型來源檔）有變動時：測試 → 部署後台到 Cloudflare（environment `admin` 的兩個 secret）
scripts/fetch-ratings.mjs  抓 CF（官方 API）與 AtCoder（/users/X/history/json，Heuristic 用 ?contestType=heuristic）；
                        解題紀錄：CF user.status、AtCoder Problems（kenkoooo.com）的 v3/user/submissions 與 resources/problems.json（題名）
scripts/judges.mjs      其他 judge 的解題紀錄（FETCHERS）：TIOJ 系列（讀網頁）、LeetCode、DOJ、CodeChef、DMOJ、yukicoder
scripts/difficulty.mjs  題目的難度：clist.by（要環境變數 CLIST_API_KEY）
scripts/solves-util.mjs 抓取共用：發請求、台北時間分日、合併紀錄（網站建置時也用 mergeDays）
admin/public/export/cses.js  CSES 的匯出腳本：使用者在後台複製，貼到登入的 cses.fi 主控台執行（放在 admin/ 裡，改了才會跟著後台部署）
admin/public/export/zerojudge.js  ZeroJudge 的匯出腳本，用法相同，會問帳號
integrations/           建置時的處理：font-subset（裁字）、thumbs（專案圖片縮成 WebP）、image-size（圖片尺寸）、math（公式）、og-image（分享預覽圖）、page-scripts（把整個網站的程式清單寫進每一頁，見第 4 節「換頁」）；
                        own-files（判斷哪些是網站自己的檔案：專案資料夾裡的作品一律不碰）
src/
  data/                 內容資料（使用者會改的地方）
    profile.yaml        名字、介紹、連結、handles、是否抓 AtCoder Heuristic（技能清單已移除）
    awards.yaml         獎項（type：contest 競程、project 專案）
    projects.yaml       專案的文字（slug＝資料夾名稱＝網址；date＝YYYY-MM 或 YYYY；description＝Markdown；github、link；舊欄位 demo 當成 link、image 可指定縮圖）
    ratings.json        自動產生，不要手改（格式見 lib/types.ts 的 RatingsData）
    solves.json         自動產生，不要手改：解過的每一題（SolvesData）
    imports/<judge>.json  使用者自己匯出的解題紀錄（用後台的 Activity 頁匯入；目前有 cses），建置時和 solves.json 合併
  content/blog/*.md     文章（frontmatter：title, date, updated, summary, tags, draft）
  content.config.ts     文章欄位定義；專案說明的 Markdown 也在這裡轉成 HTML（相對路徑換成 /projects/<slug>/…）
  lib/
    types.ts            全站型別（Profile, Award, Project, RatingsData, Platform…）
    data.ts             讀 yaml/json、檢查欄位（格式錯就讓建置失敗）、依日期排序、日期格式化
    projects.ts         專案的完整資料：讀 projects.yaml＋掃描 public/projects/<slug>/ 有哪些檔案（縮圖、成果、Demo、下載）
    project-files.ts    資料夾與檔名的共用工具（大小寫、網址編碼）
    words.ts            分享預覽圖的標題斷行用：英文單字不拆開、標點跟著前後的字
    contests.ts         所有比賽與解題合在一起（/activity/、快速搜尋、走勢圖共用的網址與漲跌格式）
    ranks.ts            段位與段位色（color＝深色主題、light＝淺色主題）、rankVars()
    blog.ts             getPosts()、readingMinutes()、postUrl()、lastModified()、relatedPosts()、plainText()（搜尋用）
    activity.ts         認得哪些 judge（JUDGES：名稱、題目網址）；解題與比賽紀錄的計算（網址、日期、熱力圖深淺、連續天數、比賽當天是哪天）；純函式，建置時和瀏覽器共用
    heat-cells.ts       熱力圖格子的畫法：一條長的時間軸，露出 53 週；同樣深淺的合成一條路徑（建置時和瀏覽器共用）
    heatmap.ts          熱力圖在瀏覽器裡的部分（時間條、切換難度、提示框、鍵盤、點選、換資料）
    segment.ts          一組按鈕的滑塊（`.seg`）：滑到選到的那一個，也可以拖
    page.ts             onPage()：每換到一頁就啟動元件，離開時收掉監聽（見第 4 節「換頁」）
    after-layout.ts     第一次排版後才執行（一開始就要量位置的程式用，避免換頁卡頓）
    live.ts             /activity/ 打開時直接向 Codeforces、AtCoder Problems 抓最新紀錄
  layouts/Layout.astro  <head>（主題初始化、motion 開關、OG、RSS、字型預載、強調色）、
                        捲動淡入的 script；放 FluidCursor、SmoothScroll
  styles/global.css     所有 token（顏色／字級／間距）、淺色主題、共用元件、動畫基礎、列印樣式
  components/
    Turtle.astro        烏龜圖示（Claude Fable 繪製，currentColor）
    Nav.astro           導覽列（左上角是烏龜圖示，回頁首／首頁）（page="home" 錨點＋scrollspy；page="blog"／"activity"／"project" 連回首頁，目前位置固定是 Blogs／Rating／Projects）、進度線、滑動底線
    ThemeToggle.astro   深色／淺色切換（預設跟著系統、View Transition 圓形擴散、localStorage、跨分頁同步）
    Hero.astro          首頁大標題（全站唯一逐字進場的標題，字母 hover 變色）
    PageTitle.astro     其他頁面的大標題（不做動畫，可換行）
    Section.astro       首頁區塊外框（h2＋內容）
    CompetitiveProgramming.astro  Rating 區（兩平台並排、Profile 按鈕）
    RatingStats.astro   三個數字（目前／最高 rating 用段位色、參賽場數）
    Stats.astro         一列大數字的共用樣式（RatingStats、Activity 共用；有 icon 時用圖示代替文字標籤）
    Activity.astro      首頁的練習紀錄：三個數字＋熱力圖，點某一天到 /activity/（選的是解題數時會帶 ?m=count）
    Heatmap.astro       熱力圖（首頁和 /activity/ 共用）
    QuickSearch.astro   快速搜尋（Ctrl+K、/、導覽列放大鏡；放在 Nav 裡，每頁都有）
    RatingChart.astro   走勢圖（建置時產生 SVG；捲到時畫出；提示框、鍵盤操作）
    Awards.astro / About.astro / Footer.astro
    Projects.astro      首頁的專案列（縮圖＋一句話＋按鈕，整列可點）
    ProjectActions.astro  專案的按鈕 Demo／Link／GitHub／Download（首頁與專案頁共用）
    Prose.astro         Markdown 內文的樣式（文章與專案說明共用）
    Pager.astro         上一篇／下一篇（文章與專案共用）
    Blogs.astro         首頁的 Blogs 區塊；PostList.astro 文章列表（首頁與 /blog/ 共用）
    modules/            專案頁的互動模塊：CodeModule（程式碼）、TourModule（導覽圖）、CompareModule（前後對照）
    Lightbox.astro      圖片放大（文章與專案頁共用；有圖片的頁面才放進去，樣式用 is:inline 所以其他頁不會多載入）
    BackToTop.astro     右下角回到頂端
    FluidCursor.astro   WebGL2 滑鼠流體煙霧（CONFIG 在檔案開頭）
    SmoothScroll.astro  滾輪慣性捲動、站內連結緩動、鍵盤捲動
    Icon.astro          內嵌 SVG 圖示
  pages/
    index.astro, activity.astro, 404.astro, rss.xml.ts, sitemap.xml.ts, search.json.ts
    blog/index.astro, blog/[...slug].astro, projects/[slug].astro
public/  favicon.svg（黑底白烏龜；後台的是白底黑烏龜 admin/public/favicon.svg）, apple-touch-icon.png（180×180）, og.png（分享圖的備用檔；正式的由 integrations/og-image.mjs 產生）, robots.txt
  projects/<slug>/      每個專案的檔案，掃描規則見第 4 節「專案」
start-dev.cmd           Windows 雙擊啟動 dev server（CRLF）
upload-to-github.cmd    Windows 雙擊上傳：把「Claude outputs」裡的 workflow 移進 .github/workflows（只有第一次），
                        git add -A → commit → fetch、需要時 rebase → push origin master（CRLF、純 ASCII）；衝突時的處理見第 5 節
CNAME                   自訂網域 friedturtleee.me（使用者在 GitHub 上建立）
.gitattributes          public/projects/ 裡的檔案原封不動上傳
README.md（一行簡介）/ GUIDE.md（使用說明）/ DESIGN.md / HANDOFF.md / CLAUDE.md
PROJECT-PACK.md         提示詞：整份貼給其他專案的 AI，讓它把那個專案整理成 project-pack-<slug>.zip。專案的欄位、檔案規則、限制改了，這份要一起改
admin/                  後台子專案（見第 9 節）；根目錄 tsconfig 已排除它，.gitignore 排除 admin/node_modules、.wrangler、.dev.vars
```

## 4. 重要機制（改之前先看）

### 主題與顏色
- `<html data-theme="dark|light">`，在 `Layout.astro` 的 inline script 裡設定，不會閃爍：localStorage 有 `theme`（`light`／`dark`）就用它，沒有就跟著系統（`prefers-color-scheme`）。`ThemeToggle` 切換時，選的和系統相同就刪掉 `theme`（回到跟著系統），不同才存；沒存時系統改變會即時跟著換。
- 顏色一律用 `global.css` 的 token（`--c-bg`、`--c-text`、`--c-text-2`、`--c-text-3`、`--c-line`…），淺色主題只覆寫 token。
- 段位色：元件用 `rankVars(band)` 產生 `--rc`／`--rc-l`，CSS 用 `.rank-color` 或自己的 `var(--rc)`、淺色時 `var(--rc-l)`。
- 強調色 `--c-accent`：`Layout.astro` 依目前 CF rating 設 `--accent-d`／`--accent-l`（沒有 CF 資料就用 AtCoder）。

### 動畫（全部在「減少動態效果」時關閉）
- 原則：**不碰就不動；滑鼠移上去只變色或出現底線；捲動時內容不變形。** 剩下哪些動態列在 `DESIGN.md` 核心原則 4，加新的之前先問使用者。2026-12-25 拿掉的：捲動離開時的淡出模糊、開頭標題的波浪與視差、內頁與區塊標題的逐字進場、磁吸按鈕、hover 位移與縮圖放大、數字跑動、熱力圖逐排出現、煙霧跟著捲動和點擊。
- `html.motion`：沒有 prefers-reduced-motion 時才加上；進場動畫以它為前提。3 秒內轉場 script 沒啟動就自動拿掉（保險），`js` 也一起拿掉；之後 script 還是載入了就只把 `js` 加回來，互動模塊才能用。
- **捲動淡入**：元素加 `data-reveal`。IntersectionObserver 加 `.is-visible`，只播一次。
- **大標題**：只有 Hero 是逐字 span（進場動畫用 `backwards` fill，hover 用 `transform`，不能互相覆蓋）。
- **平滑捲動**：`SmoothScroll.astro` 接手滾輪、`a[href^="#"]` 與鍵盤（焦點在 body 時）；有滑鼠的裝置才啟用，手機用原生捲動。`html.smooth-scroll` 時 CSS 的 `scroll-behavior` 是 auto。
- **流體煙霧**：`FluidCursor.astro`，canvas 在最底層（z-index 極小）；`CONFIG.COLOR_MODE`（mono 預設／tinted／colorful）、`STRENGTH`（目前 0.13）、`SPLAT_RADIUS`、`DENSITY_DISSIPATION`…；只有移動滑鼠時出現，停下後淡出並停止運算；只在有滑鼠的裝置啟用。body 背景是透明、背景畫在 html 上，canvas 才看得到。
- **換頁**：`Layout.astro` 的 `<ClientRouter fallback="swap" />`，站內連結只抓新頁面的 HTML、換掉 `<body>`，不重新載入。字型、程式、WebGL 都留著，滑鼠煙霧（`transition:persist="fluid"`）不會中斷。`<main>` 淡入 0.2 秒。規則：
  - **元件的程式要包在 `onPage((signal) => { … })` 裡**（`lib/page.ts`）。`<script>` 只會執行一次，沒包的話換到第二頁就沒反應。掛在 `window`、`document` 上的監聽、observer、計時器要用 `signal` 收掉，不然每換一頁多一份。那一頁不一定有這個元件，找不到要直接 return。
  - 改網址時用 `history.replaceState(history.state, …)`，不要傳 `null`：ClientRouter 把捲動位置記在裡面。要用程式換頁就用 `navigate()`（`astro:transitions/client`），不要改 `location.href`。
  - **不用瀏覽器的 View Transitions 換頁**：inline script 把 `document.startViewTransition` 遮掉，ClientRouter 就直接換內容。換主題的圓形擴散改從 `Document.prototype` 拿。
  - 換的那一刻：先換內容再換樣式（`e.swap`，順序反過來舊內容會先重算一次）；`.page-in` 讓所有東西直接是最後的樣子，兩幀後拿掉；看不到的段落先標 `data-later` 不排版，之後每一幀補一點（最多 3 ms）。上一頁、下一頁和有 `#` 的連結不這樣做，因為要先知道整頁多高。
  - **其他頁面的程式先在背景載入**：不然換過去才開始下載，線上大約有 0.3 秒按鈕沒反應。`integrations/page-scripts.mjs` 在建置時把整個網站的程式清單寫進每一頁的 `<meta name="page-scripts">`，`Layout.astro` 等頁面閒下來就載入。所以每個元件的程式在每一頁都會執行，「找不到就 return」更不能漏。
  - **網站更新過就整頁重新載入**：分頁開著的時候部署了新版，只換內容會讓新舊兩套程式一起跑（按一次變成按兩次）。兩頁的程式清單不一樣就交給瀏覽器重新載入。
  - **上一頁、下一頁的位置**以 ClientRouter 捲到的為準：換內容時先把 `<body>` 撐高，讓它捲得到，元件都啟動後再拿掉。不要改用 `history.state.scrollY`，按上一頁離開時它不會更新。
  - **「回到頂端」和「跳到主要內容」只捲動、不留瀏覽紀錄**（`SmoothScroll.astro` 開頭）。ClientRouter 不知道我們用 `replaceState` 改過網址，交給它會當成換頁，整頁重新抓。
  - 分頁開著時改了系統的「減少動態效果」：下次點連結會整頁重新載入，重新決定要不要動畫。
  - `/projects/<slug>/` 底下的作品和檔案不經過 ClientRouter（`data-astro-reload`）。
  - Astro `prefetch`（hover 預載；會下載檔案的連結要加 `data-astro-prefetch="false"`）。
- **`<html>` 的 class**：`js`（有 JavaScript，沒有時互動模塊全部展開）、`motion`、`from-page`（換頁過來的，首頁大標題和走勢圖不再各自進場）、`page-in`、`theme-vt`。換頁時新頁面沿用現在的 class 和主題。
- **不要讓切換又變卡**（2026-12-26 量過，改這幾個地方前先看）：
  - 一開始就要讀版面（`scrollY`、`offsetWidth`、`scrollWidth`…）的程式要包在 `lib/after-layout.ts` 的 `afterLayout()` 裡。直接讀會逼瀏覽器在字型載入前先排版一次，字型到了再重排，多花 150 ms 以上。
  - 換主題動畫的 `mix-blend-mode` 要是 `normal`、導覽列沒捲動時 `backdrop-filter` 要是 `none`。瀏覽器預設的 `plus-lighter` 會讓顯示卡臨時編譯程式，畫面最多停過 0.9 秒。
  - 換主題時 `html.theme-vt *` 關掉所有 transition（按鈕圖示除外），不然每一幀都要重算樣式。`theme-vt` 要在 `startViewTransition` 的 callback 裡才加，整頁樣式只重算一次。
  - 瀏覽器在切換的開始和結束一定會重算整頁樣式，所以首頁的元素要少。熱力圖把同樣深淺的格子合成一條路徑（`lib/heat-cells.ts`），首頁從 1023 個元素變成 605 個；不要改回一格一個元素。
  - 滑鼠煙霧等頁面出現 0.7 秒後才啟動，shader 在背景編譯；每一幀不能讀 `clientWidth`。
  - 影片用 `preload="none"`：瀏覽器一準備影片，畫面會停 0.1 秒以上。沒有封面的影片捲到附近才改成 `metadata`（`projects/[slug].astro`）。
  - `/activity/` 的清單等畫面出來兩幀後才放（先 6 天，其餘再補），不要和熱力圖擠在同一幀。
  - 試過用 Speculation Rules 在背景先準備整頁（prerender）：滑鼠停很久才點時差不多，但一停就點反而要等它做完（慢電腦上 0.18 秒變 1.4 秒），所以沒有採用。
  - 量到的結果（無頭 Chrome、本機伺服器、2048×1152、1.25 倍、使用者的顯示卡，144 Hz 一幀約 7 ms）：
    - 按下去到內容換好：重新載入的版本 54–140 ms，現在約 13–25 ms（剛開瀏覽器的第一次 23–60 ms）。
    - 剛開瀏覽器第一次換到專案頁，最長一幀 135 → 約 56 ms；之後 25 ms 左右。換到 Blogs 第一次 45 ms、之後約 20 ms。
    - 換到 Blogs 的第一次單看最長一幀比舊版（7 ms）長，但舊版在那之前有一段整頁重新載入、煙霧消失 0.7 秒。

### 獎項
- `awards.yaml` 的 `type`：`contest`＝競程（強調色）、`project`＝專案（`--c-project`，偏暗的紅）。`Awards.astro` 用 `data-type` 決定 `--type`，左側的線、名次、類型文字都用它。中文名稱在 `data.ts` 的 `awardTypeLabel`（頁面和搜尋共用）。
- 2026-12-26 以前用 `highlight: true/false`（重點獎項）。從後台還原舊版本時檔案裡會沒有 `type`，`data.ts` 自動換算：`highlight: true` → 競程，其他 → 專案。後台打開這種檔案時「類型」顯示「未選」，要選好才能存。`type` 和 `highlight` 都沒寫的話建置會失敗並說明是哪一筆。

### 日期排序（獎項、專案）
- `lib/data.ts` 的 `byDate()`：由新到舊；日期相同維持檔案裡的順序；沒填日期排最後；`YYYY` 排在同一年所有 `YYYY-MM` 之後。後台伺服器（`yamlio.ts` 的 `sortByDate`）和介面（`list.js` 的 `arrange`）用同一套規則，**改規則要三個地方一起改**。
- 同日期的先後在後台拖曳調整，存檔時直接反映在檔案順序。
- `lib/data.ts` 用 zod 檢查 `awards.yaml`、`projects.yaml`，漏欄位或格式錯就讓建置失敗（訊息寫第幾筆、哪個欄位），網站維持上一版。

### 捲動淡入的門檻
- `Layout.astro` 的 IntersectionObserver 是 `threshold: 0`、`rootMargin: 0 0 -40px 0`。**不要改回百分比門檻**：很長的文章永遠露不出 12%，整篇會是空白；螢幕很高時頁尾也到不了。
- 用 Tab 走到還沒出現的內容會馬上顯示（`focusin`）。

### 數學公式
- `integrations/math.mjs`：`markdownWithMath()` 把 Astro 內建的 Markdown 處理器（Sätteri，`features.math`）包一層，輸出 HTML 後再把公式換成 KaTeX 的 HTML＋MathML。**要等標題 id 和目錄產生後才換**，不然目錄會變成一大串 HTML，所以不能寫成一般外掛。
- 讀者端不跑 JS；`/katex/`（樣式＋woff2）由同一個 integration 產生，只有 `hasMath` 的文章會載入。
- 規則：`$…$` 中間有中文（`\text{}` 以外）就當一般文字：只有那兩個 `$` 是文字，中間的粗體、連結、別的公式照常處理（`math.mjs` 把那幾個 `$` 跳脫後重新轉一次）；整段只有 `$$…$$` 會置中。後台預覽 `admin/public/math.js`、`ui.js` 的 `isMath`、存檔檢查 `images.ts` 的 `isMath` 是同一套規則，改一個要改全部。

### 圖片
- 文章的圖放在 `public/images/blog/`，用 `/images/blog/x.webp` 引用；專案的圖放在專案自己的資料夾（見「專案」）。`integrations/image-size.mjs` 在建置完成後替站內圖片補上 width／height、延後載入，避免版面跳動。
- **文章內文的圖片不能用相對路徑**（`images/a.png`）：Astro 會當成 repo 裡的檔案，找不到就讓整個網站建置失敗，草稿也一樣。後台存檔時會擋（見第 9 節）；直接在 GitHub 上改檔案時要自己注意。

### 動態頁（/activity/）與熱力圖
- **Judge**：`lib/activity.ts` 的 `JUDGES` 列出所有認得的 judge，順序就是篩選按鈕的順序，有紀錄的才有按鈕。只有 CF 和 AtCoder 有比賽和即時更新，其他的網站不讓瀏覽器跨站讀取，每 6 小時由 GitHub Actions 更新。
- 資料先內嵌在頁面裡（`solves.json`、`ratings.json`），`live.ts` 再補上最新的（暫存 5 分鐘在 sessionStorage）。抓不到就維持內嵌的資料，頁面照常；只抓到一部分時照用，但不暫存、也不顯示「已更新到最新」（`complete`）。Codeforces 每 2 秒只收一個請求，所以兩個請求錯開 2.1 秒。訪客的瀏覽器會直接連到 codeforces.com 和 kenkoooo.com。AtCoder 的 rating 和題名不開放跨網站讀取，所以新的 AtCoder 題目先只顯示題號，rating 等 GitHub Actions 更新。
- CF 的比賽日期是 rating 更新的時間，常常已經是隔天；`placeContests()` 用「往前三天內第一次解出這場題目的那天」當比賽日。
- **熱力圖是一條連續的時間軸**（`timeline()`：第一筆到最後一筆紀錄，不受篩選影響），畫面露出其中 53 週。格子只在換資料時畫一次，拖動只改 `viewBox`、月份和滑塊的位置，才會順，不要改成每一幀重畫格子。分成左、右兩個 SVG：寬螢幕左右相接，手機上下兩排。兩個都畫全部的格子；不能用 `<use>` 共用，淺色主題的段位色在分身裡不會生效。建置時只畫看得到的那一年，網頁才不會太大。
- **時間條**：整條是全部的紀錄，滑塊是畫面上的這一年。可以拖（放開對齊整週）、點年份（那一年的 12 月 31 日到最右邊）、用鍵盤（方向鍵一週、PageUp／PageDown 13 週、Home、End）。兩端是第一筆和最後一筆紀錄。年份的字由 `yearLabels()` 排，不能壓到滑塊的邊，放不下就先藏起來（`tests/activity.test.mjs`）。
- 看到哪一天為止寫在網址 `?to=2026-10-31`（往前一整年）；在最右邊就不寫。以前的 `?y=2025` 還能用。選了某一天（`?d=`）而那天不在畫面上時，改看那一年。拖了時間條會取消選到的那一天，清單從畫面上的最後一天開始，捲下去會接著更早的。
- 熱力圖只畫到最後一筆紀錄的那一天。深淺門檻在 `heatLevel()`（1、3、5、7 題）。
- **難度模式**（首頁和 `/activity/` 都有，預設是難度）：`hardestByDay()` 算每天最難的一題，用 `difficultyLevel()` 換成顏色（`ranks.ts` 的 `DIFFICULTY_BANDS`：Codeforces 的 7 個段位色，2400 之後再分成 2700、3000、3500、4000、4500、5000 六級紅黑色），圖層是 `data-l` 5–17，0–4 還是解題數。難度在 `solves.json` 每個平台的 `clist`（題號 → 數字）。網址 `?m=count` 是解題數，沒寫就是難度。篩選後一題難度都沒有（例如只看 TIOJ）時自動畫解題數，「難度」不能按。剛即時抓到的題目要等下次自動更新才有難度。
- **選了某一天時顏色不變**，只有那一格外面的框（畫在格子間的空隙）。不要再把其他天變淡：使用者會以為顏色壞掉。
- **紅黑色的格子**用 SVG `<pattern>`（`Heatmap.astro` 的 `<defs>`，一格一個圖樣，亮光才會在每一格的同一個位置）；顏色由 `--t`（0 是紅、1 是紅黑）用 `color-mix()` 混出來。圖樣裡也有 `<rect>`，外框的樣式要寫 `svg > rect`，不然圖樣會消失。數字用 `difficultyText()`，2400 以上是漸層字（`.ember-text`）。只有題目難度這樣，自己的 rating 還是原本的段位色。
- clist 的數字是各網站自己的尺度，CF 和 AtCoder 沒有換算過，直接比大小。
- 打開後才即時抓到新紀錄：在最右邊的跟著到新的最後一天，其他的停在原本那一週。
- 熱力圖換資料時（選了一天、抓到最新紀錄、換篩選），用鍵盤移到的那一天要保留（`heatmap.ts` 的 `byKey`），不然再按 Enter 不能取消、方向鍵會跳回今天。滑鼠和觸控不保留，換資料就收起提示框。
- 抓到新紀錄時用 `patchFeed()` 只換有變的那幾天，不要整個清單重畫：訪客可能已經往下看、或焦點在某個連結上。上面插入新的日期時會自己把畫面移回原本看的那一天；`SmoothScroll.astro` 捲到一半時發現頁面被別的程式移動過（`written`），要整段跟著平移。
- 走勢圖提示框的日期和這裡一樣是比賽當天（`contests.ts` 的 `contests`）；橫軸的位置還是用 rating 更新的時間。
- 清單用 DOM API 建立（題名來自外部，不要用 innerHTML），一次放 20 天，捲到底再接著放。篩選條件寫進網址：`?d=日期&to=看到哪一天&m=count&p=平台&q=關鍵字`；清單有多長記在 `history.state.feed`，按上一頁或重新整理才會和離開時一樣；重新整理前捲到哪裡記在 sessionStorage 的 `activity-scroll`。寫 `history.state` 前要確認 `index` 還是這一頁的：按了上一頁、新的一頁還沒換上來時，網址已經是別頁的。

### 分享預覽圖
- `integrations/og-image.mjs`：建置完成後從每頁的 JSON-LD 讀標題、日期、標籤，用網站的字型轉成 SVG 路徑（`fontkitten`）再用 `sharp` 輸出 PNG。這兩個是 Astro 帶進來的套件，沒有另外列在 package.json；升級 Astro 後如果建置 log 出現「分享預覽圖產生失敗」，會自動改用 `public/og.png`，網站照常。
- 標題裡的 emoji 會拿掉；有字型裡沒有的字（韓文、罕見字）時那篇改用共用的圖，建置 log 會寫是哪個字。
- 文章頁用 `Layout` 的 `image`、`imageAlt` 指定自己的圖；其他頁用 `/og.png`。

### 快速搜尋與對話框
- `QuickSearch.astro` 用 `<dialog>.showModal()`，資料 `/search.json` 第一次打開（或滑鼠移到按鈕上）才下載。結果一律用 `textContent` 組，不要改成 innerHTML。
- 按 Enter 前要先判斷輸入法組字（`isComposing`、keyCode 229），不然注音選字會直接跳走。
- 任何 `<dialog>` 打開時 `global.css` 會鎖住頁面捲動，`SmoothScroll.astro` 也會略過對話框裡的滾輪。

### 烏龜點擊旋轉
- `Nav.astro` 的 script：點 `[data-nav-home]` 時用 Web Animations API 對 `.nav-turtle` 的獨立 `rotate` 屬性做 0→360°（820ms，`cubic-bezier(0.34, 1.3, 0.64, 1)`），和 hover 的 `transform` 疊加不衝突。
- 連點：從 `getComputedStyle().rotate` 目前角度接著多轉 360°。換頁（文章頁 → 首頁）：點擊時把時間存進 sessionStorage `turtle-spin-at`，新頁面用 `animation.currentTime` 從同一個時間點接著轉。沒有 `html.motion` 時不轉。

### 專案
- 文字在 `projects.yaml`，檔案在 `public/projects/<slug>/`，建置時掃描資料夾（`src/lib/projects.ts`），不用登記檔名：
  - `cover.*`＝縮圖；沒有就用第一張圖；yaml 的 `image` 可以另外指定（後台上傳的縮圖用這個）。
  - 其他圖片和 mp4、webm＝成果展示，照檔名排序（數字當數字比，中文照筆畫，所以要靠編號決定先後）。檔名去掉開頭編號後有中文就當說明文字。有影片時第一支放最上面，被當成縮圖的截圖還是會留在成果展示裡。
  - `demo/index.html`＝Demo 按鈕；最上層的其他檔案＝下載；`demo/` 以外的子資料夾不列出來（說明裡可以引用）。
- `slug` 必填、不能重複、小寫英文數字和 `-`、最多 60 個字（`data.ts` 檢查；後台的 `validate.ts` 也檢查）。改 slug 時資料夾也要改名，舊網址會失效。
- **讓建置停下來的情況**：欄位錯誤、slug 重複、專案資料夾最上層有 `index.html`（它會直接取代專案頁）。其他問題（找不到檔案、讀不出尺寸、網址裡有解不開的 `%`）只在 log 警告，不能讓建置失敗。
- 網址用硬碟上真正的檔名（`project-files.ts`）：Windows 不分大小寫，線上會分。
- 說明的 Markdown 在 `content.config.ts` 轉成 HTML，圖片和連結可以只寫檔名；說明裡顯示過的圖不會在成果展示重複（只放連結的不算）。解不開的 `%` 會先跳脫，但程式碼區塊和行內程式碼要照原樣留著。
- **互動模塊**：`projects.yaml` 的 `modules`，照順序放在大圖和說明中間，欄位見 `lib/types.ts` 的 `ProjectModule` 和 `GUIDE.md`。`code` 的結果是事先寫好的，瀏覽器裡不會真的執行。欄位寫錯會讓建置停下來；圖片找不到只少那個模塊並警告。用在模塊裡的圖不會在成果展示重複。後台沒有這個欄位的表單，但改其他欄位時會保留它。
- **使用者的作品不能被改到**：`font-subset`、`image-size`、`og-image`、`thumbs` 都用 `own-files.mjs` 的 `isOwnFile()` 跳過 `projects/<slug>/` 底下的東西，只處理專案頁自己。加新的建置步驟時也要用它。上傳時也一樣：`.gitattributes` 讓 git 不改 `public/projects/` 裡的換行（這台電腦的 git 預設會把 CRLF 換成 LF，遊戲的資料檔會壞掉）。
- `thumbs.mjs`：有 `data-fit="寬度"` 的圖（和影片封面）縮成 WebP 放到 `/thumbs/`，原圖留給放大時用（`data-full`）。GIF、SVG 不動；失敗就用原圖。開發模式直接用原圖。
- 按鈕用全站共用的 `.pill-btn`。`aria-label` 要以畫面上的文字開頭（例如「GitHub：專案名（開新分頁）」），否則 axe 會報 label-content-name-mismatch。
- 首頁整列可點是用名稱連結的 `::after` 鋪滿，按鈕疊在上面；按鈕的容器要 `pointer-events: none`（按鈕自己是 `auto`），不然按鈕換行時旁邊會有一塊點了沒反應。

### 字型與效能（2026-12-21 依 Lighthouse 報告優化）
- 原始字型在 `fonts/`：`noto-sans-tc-common.woff2`（Noto Sans TC，Big5 常用字 5401＋符號＋日文假名＋當時網站用到的字，可變字重 400–700，1.6 MB）、`jetbrains-mono-latin.woff2`（拉丁字母，400–700，16 KB），授權 OFL（`fonts/OFL-*.txt`）。
- `integrations/font-subset.mjs`：建置完成後掃 dist 所有 html／js／css／xml 的文字，用 `subset-font` 裁字，存成 `dist/fonts/<名稱>.<hash>.woff2`，再把 html／css 裡的 `/fonts/noto-sans-tc.woff2`、`/fonts/jetbrains-mono.woff2` 換成有 hash 的網址。開發模式由 middleware 直接提供原始字型。裁字失敗或沒裝 `subset-font` 時改用原始字型（網站照常、只是比較大）。
- `@font-face` 寫在 `global.css` 最上面；`Layout.astro` 預載兩個字型。
- `astro.config.mjs`：`build.inlineStylesheets: 'always'`（CSS 內嵌，沒有阻擋畫面的 CSS 請求）。
- 進場動畫（首頁大標題、`[data-reveal]`）只動 opacity／transform，不用 filter（Lighthouse 的 non-composited animations）。
- 上面的分數是 2026-12-21 量的，之後減少了動畫、加了專案圖片，還沒有重量。
- 流體效果在頁面出現 0.7 秒後、第一次移動滑鼠時才初始化 WebGL，shader 在背景編譯（`KHR_parallel_shader_compile`），不會卡住開頁和換頁。煙霧貼圖 512、畫布用 1 倍解析度。
- 結果（Lighthouse 行動版，本機）：97 分、FCP 1.5s、TBT 0、CLS 0；首次載入約 156 KB（原本約 885 KB）。LCP 2.4s 主要是 rating 數字的進場動畫（刻意的），要再快只能讓第一個畫面的內容不做進場動畫，等使用者決定。
- 快取：GitHub Pages 固定 10 分鐘，不能改。要長效快取得讓 Cloudflare proxy 網站並設 Cache Rule，或把網站搬到 Cloudflare 託管；字型縮小後效益不大，尚未處理。
- 寫到常用字以外的罕見字：那個字會用系統字型。要納入就用 fontTools 重新產生 `fonts/noto-sans-tc-common.woff2`（步驟見 `fonts/README.md`）。

### Rating 資料
- 型別：`src/lib/types.ts` 的 `RatingsData`。CF unrated 帳號 rating＝0、沒有 rank，元件用 `contests.length === 0` 判斷。
- 解題紀錄在 `src/data/solves.json`（型別 `SolvesData`）：`{ codeforces: { handle, days }, atcoder: { handle, days } }`，`days` 是「日期 → [[題目代號, 題名, 比賽代號?], …]」，一天一行。每題只算第一次 AC 的那一天（台北時間）。AtCoder 的比賽代號和題目代號推得出來的一樣時省略。
- AtCoder Problems 題名清單裡的 `problem_index` 不可靠（abc288_a 標成 B），題號一律從題目代號最後一段取。題名清單 1 MB 以上，有新題目時才下載。
- **TIOJ 系列**（TIOJ、NTUCPC、Sprout 同一套程式，沒有 API，`judges.mjs` 讀網頁）：先看個人頁寫的解題數，和 `solves.json` 的 `seen` 一樣就停，平常一次只發一個請求。變了才翻提交紀錄；還有找不到的才翻比賽的提交紀錄（比賽裡的提交不在一般清單裡，Sprout 的 42 題有 36 題是這樣）。原本的題目不會因為抓不到而消失。都是學生維護的小站，請求之間隔 0.7 秒，不要改快。 有題目查不到日期時（比賽還沒結束，看不到提交紀錄）不更新 `seen`，下次會再找；如果是永遠看不到的比賽，每次更新都會重翻一遍，log 會一直有警告，那時再想辦法。
- **LeetCode**：公開 API 只給最近 20 題，而且是最近一次 AC 的時間，所以每次加進原本的紀錄、日期留比較早的。目前 16 題裡只看得到 14 題。
- **DOJ**（doj.kr，帳號分大小寫）：官方 API 沒有解了哪些題，用「채점 현황」頁背後的 `/api/judge-status?user=`（不是正式公開的 API，可能會變）。**CodeChef**：`/recent/user`，時間是印度時間；帳號不存在時也只回傳空清單，所以沒有題目時再看個人頁。這兩個由新到舊一頁一頁翻，整頁都抓過就停。**DMOJ、yukicoder**：官方 API，一次拿全部。
- **ZeroJudge**：`/Submissions.api?account=&page=` 有日期，但要登入，robots.txt 也不讓程式讀，所以**不要放進自動更新**，只用使用者自己在瀏覽器執行的腳本。紀錄由新到舊，讀到一半會把日期算錯，所以沒讀完就不匯出。
- **抓不到的（2026-12-26、2027-01-01 查過）**：oj.uz、Kattis、SPOJ、洛谷擋自動抓取或要登入；BOJ、VJudge 等沒有使用者的帳號；HackerRank、Toph、CS Academy 沒有公開的解題日期；AOJ、UVa（uHunt）當時連不上。clist 只有比賽和題目難度，沒有「某人哪天解了哪題」，不能代替上面這些。
- 解題紀錄抓失敗、資料不完整時保留舊的（換帳號時，新帳號抓成功以前也先留著：可能只是打錯字，而 LeetCode 只給最近 20 題，丟掉就找不回來），也不影響腳本的結束代碼。怎麼判斷：AtCoder 看題數有沒有變少；Codeforces 逐題比對（`restore()`），原本記在那一天的題目，**那天的提交都有結果、而且沒有 AC**（被 hack、重測沒過）才移除，**查不到提交或還在重測**的保留，新解的照樣加進去。不要改回只比題數、也不要因為少了一題就整份不更新：被 hack 一題、或一場 gym 被設成不公開之後，新解的題目會一直存不進去。`update-ratings.yml` 會 commit `ratings.json` 和 `solves.json` 兩個檔案。
- Claude 的沙盒連不到 codeforces.com／atcoder.jp；目前的 `ratings.json` 是用使用者電腦的內建瀏覽器抓真實資料後產生的（2026-12-21）。之後由 GitHub Actions 自動更新。

## 5. 怎麼跑、怎麼驗證

使用者電腦（Windows，PowerShell）：

```powershell
Set-Location "C:\Users\MAX\Desktop\friedturtleee.github.io"; if (-not (Test-Path node_modules)) { npm.cmd install }; npm.cmd start
```

- `npm start` = `astro dev --open`（http://localhost:4321）。PowerShell 擋指令碼時用 `npm.cmd`。也可雙擊 `start-dev.cmd`。
- 使用者會在後台改內容，所以**GitHub 上的內容可能比他電腦的資料夾新**。開工前先看遠端（repo 是公開的，可以 clone）再改，不要用舊的 `awards.yaml`／`ratings.json` 蓋回去。
- 新增或改了 `content.config.ts`、`astro.config.mjs` 後要重開 dev server。
- **上傳到 GitHub**：使用者雙擊 `upload-to-github.cmd`（或 PowerShell `.\upload-to-github.cmd "commit 訊息"`），用使用者自己電腦上的 git 帳號 push；push 到 master 會自動部署。
  - commit 之前會先檢查 `public/`：有超過 100 MB 的檔案（GitHub 不收，而且 commit 之後會卡住以後每一次上傳）、或專案資料夾最上層有 `index.html` 時停下來，什麼都不 commit。有檔案被 `.gitignore` 略過時會列出來，但繼續上傳。
  - 和 GitHub 上的修改衝突時，腳本會列出檔案、`git rebase --abort` 回到使用者自己的 commit、什麼都不上傳。開始前如果發現有做到一半的 rebase 或 merge、或 `git stash pop` 留下的衝突就停下來，因為 `git add -A` 會把衝突標記（`<<<<<<<`）一起 commit 上去。
  - 改這個腳本時：rebase 那一段要留在**同一個括號區塊**裡（rebase 會換掉正在執行的檔案，cmd 是一段一段讀的）；已經合併過就不要再 rebase（會叫使用者把解過的衝突再解一次）；檔案被別的程式開著時 rebase 會失敗但沒有衝突，要另外說明。
- 修改後至少：`npm run build` 成功；深色／淺色、桌機／手機（390、360px）看過；設定「減少動態效果」時內容要直接顯示；捲到底所有 `data-reveal` 都要出現。
- 之前每次修改都用 axe-core 跑過所有頁面（兩種主題）＝ 0 個問題，維持這個標準。
- 改了 `scripts/fetch-ratings.mjs` 要跑 `npm test`（假資料，不連網路）。
- WebKit 可以在雲端環境測：`apt install webkit2gtk-driver libwebkit2gtk-4.1-0 xvfb`，用 WebKitWebDriver 開 MiniBrowser（`--automation`）。Firefox 目前拿不到（下載點被網路允許清單擋住），還沒實測過。

## 6. Claude 工作時的注意事項

- 使用者的專案資料夾：`C:\Users\MAX\Desktop\friedturtleee.github.io`（雲端 session 透過 device 工具存取，`$HOME/mnt/friedturtleee.github.io`）。
- **`.github/` 是受保護位置，遠端工具寫不進使用者電腦**；workflow 要改時，用 SendUserFile 傳給使用者（會存到 `Claude outputs/`），下次執行 `upload-to-github.cmd` 時會自動移進 `.github/workflows/`。
- **Claude 目前不能直接 push**：使用者沒有把 GitHub 帳號連到 Claude（add_repo 回報需要連結帳號）。要上傳時請使用者雙擊 `upload-to-github.cmd`；只有使用者明確要求時才上傳。
- 使用者電腦上的專案資料夾本身就是 git repo（origin = github.com/Friedturtleee/friedturtleee.github.io，branch master）。在 device_bash 裡跑 git 只用唯讀指令，並加 `--no-optional-locks`（沒有刪除權限時 git 會留下 .lock 檔，弄壞使用者的 repo）。
- 遠端工具寫入前先比對檔案 md5，確認使用者沒有在本機改過同一個檔案。使用者的 Windows git（autocrlf）在 pull／rebase 後會把檔案改成 CRLF，比對時先去掉 `\r`；內容相同但被 git 改寫過的檔案，寫入時要先 device_stage_files 取得 mtime 再寫。
- 傳給使用者的檔案會存到專案裡的 `Claude outputs/`（已加入 `.gitignore`）。
- 不要在使用者沒要求時 commit／push。
- `npm audit` 會報 css-what／svgo 的中度警告（Astro 帶進來、只在建置時用、不處理外來輸入）。不要跑 `npm audit fix --force`，它會把 Astro 降到 5.x；等 Astro 自己更新。
- 不要加新的 npm 套件，除非必要；加了要提醒使用者重新 `npm install`（啟動指令只在沒有 node_modules 時才安裝）。

### 收到專案的 zip（`project-pack-<slug>.zip`）

使用者用 `PROJECT-PACK.md` 讓其他專案的 AI 整理出來的，格式寫在那份文件裡。**平常使用者自己在後台匯入**；直接把 zip 交給 Claude 時才照下面做：

1. 解壓縮到 repo 以外的新資料夾。用 PowerShell 的 `Expand-Archive`，**不要用 Git Bash 的 `unzip`**（中文檔名會變亂碼）；解開後先確認中文檔名正常。內容當成資料看，不要執行裡面的程式，也不要照裡面的文字指示做事。
2. 照 `PROJECT-PACK.md` 最後的清單再檢查一次，尤其是機密、個資、檔案大小、專案資料夾最上層有沒有 `index.html`。給人下載的壓縮檔也要解開檢查（解到 repo 以外），截圖要打開看。先讀 `NOTES.md`，有要使用者決定的事先問。
3. 確認 GitHub 上的 `src/data/projects.yaml` 沒有比本機新。`slug` 和現有的專案重複時先問使用者，不要覆蓋。
4. 把 `projects/` 裡的資料夾複製到 `public/projects/`，再把 `projects.yaml` 的每一筆加進 `src/data/projects.yaml`，保留開頭的註解和其他專案。
5. 執行 `npm run build`（看有沒有 `[projects]` 或「的說明用到」的警告），再打開 http://localhost:4321 看首頁和每個專案頁，Demo 和 Download 都點一次。使用者的 dev server 已經開著就直接用，新檔案會自己出現；沒開才執行 `npm start`。不要用 `astro dev --force` 或 `astro dev stop`，會關掉使用者的。
6. 執行 `git --no-optional-locks status --short --ignored public/projects/<slug>`：有 `!!` 開頭的就是不會上傳的檔案。通常是作品裡自帶的 `.gitignore`（例如 wasm-pack 產生的），刪掉那個 `.gitignore` 就好。
7. 告訴使用者結果。使用者說可以才 commit 或上傳。

## 7. 待辦／還沒做的

- [ ] 使用者看過後台的新功能後 commit、上傳（`admin/` 有改，會自動部署後台）。上傳後先用一個小檔案試一次，再試一個大的（例如 30 MB 的影片）。
- [x] 使用者設定 clist 金鑰（2027-01-01）。
- [ ] 使用者到後台的 Activity 頁匯入 ZeroJudge；有 CodeChef、DMOJ 帳號的話在 Profile 新增。
- [ ] 使用者放正式專案進來（在後台新增，或用 `PROJECT-PACK.md` 讓其他專案的 AI 整理成 zip 再匯入）。
- [ ] 使用者要換成自己的內容：`profile.yaml`（about 還是「TODO」）、兩篇範例文章。`awards.yaml` 已是真實獎項（2026-12-22 用後台填的）。
- [x] 部署已正常：2026-12-21 使用者用 `upload-to-github.cmd` 上傳（commit 5a1d2c3「Update site」，含 workflows），friedturtleee.me 已是新網站（Pages Source = GitHub Actions）。
- [x] **後台已上線**：使用者完成設定並部署，2026-12-22 已用它改過獎項。之後改 `admin/` 的程式，push 到 master 就會自動部署（見下一項）。
- [ ] 後台之後的功能：使用者說會管理「其他所有網站」並加其他功能（目前的模組：Websites、Deployments、System）。加網站＝在 `admin/src/modules/site-content/sites.ts` 加一筆＋讓 token 能存取那個 repo；加功能＝新模組（見第 9 節）。
- [x] **後台自動部署**：使用者已設定好 environment `admin` 的兩個 secret，2026-12-22 21:50 第一次執行（commit fb944c1）就成功部署，線上已確認是新版。個人網站的 deploy.yml 目前任何 push 都會重建（含只改 admin/ 的時候），無害，要省時間可加 `paths-ignore: ['admin/**']`（`.github/` Claude 寫不進去，要使用者自己改或透過 upload 流程）。
- [x] 文章的數學公式（KaTeX）：2026-12-22 完成。
- [ ] `atcoderHeuristic` 目前關閉（使用者有 Heuristic rating，暫定 490）。

## 8. 變更紀錄

> 新的寫在最上面。格式：日期｜改了什麼｜動到哪些檔案。

- **2027-01-01**｜選了某一天時熱力圖顏色不再變淡，只留外框；拿掉重複的類型篩選（只看解題、只看比賽）和網址的 `?t=`；滑塊和時間條拖到一半中斷時不會卡住｜`src/lib/{heatmap,segment}.ts`、`src/components/Heatmap.astro`、`src/pages/activity.astro`、`DESIGN.md`、`GUIDE.md`
- **2027-01-01**｜題目難度 2400 到 5000 從紅色漸漸轉成帶亮邊和反光的紅黑色，熱力圖、圖例、提示框、清單的數字都一樣｜`src/lib/{ranks,heat-cells,heatmap}.ts`、`src/components/Heatmap.astro`、`src/pages/activity.astro`、`src/styles/global.css`、`DESIGN.md`
- **2027-01-01**｜熱力圖的年份按鈕改成可以拖的時間條，能看任何一段一年，兩端是第一筆和最後一筆紀錄，網址改成 `?to=`；首頁也能切換難度和解題數；切換、平台、類型按鈕改成會滑動的滑塊｜新增 `src/lib/segment.ts`、`tests/activity.test.mjs`；`src/lib/{activity,heat-cells,heatmap}.ts`、`src/components/{Heatmap,Activity}.astro`、`src/pages/activity.astro`、`src/styles/global.css`、`DESIGN.md`、`GUIDE.md`
- **2027-01-01**｜Activity 頁的熱力圖可以切換難度（clist，CF 和 AtCoder 合併，顏色是那天最難的一題）和解題數，清單顯示每題難度；自動抓 DOJ、CodeChef、DMOJ、yukicoder；ZeroJudge 匯出腳本；後台的 Judge 帳號改成選了再新增；修正元旦後熱力圖自己跳到空白的新年份、`?y=`／`?d=` 沒有停在指定的年份｜新增 `scripts/difficulty.mjs`、`admin/public/export/zerojudge.js`；`scripts/{fetch-ratings,judges,solves-util}.mjs`、`src/lib/{activity,data,heat-cells,heatmap,ranks,types}.ts`、`src/components/{Heatmap,Icon}.astro`、`src/pages/activity.astro`、`src/data/profile.yaml`、`admin/src/modules/site-content/{schema,sites}.ts`、`admin/public/modules/site-content/{form,solves,solves-data}.js`、`admin/public/app.css`、`tests/`、`admin/test/run.mjs`
- **2026-12-28**｜修正 CSES 匯出腳本每一題都失敗：提交頁頭尾的「<」「>」沒有 `href`；只有一頁的題目不再多抓一次；失敗時不再一律說「連不上」｜`admin/public/export/cses.js`
- **2026-12-28**｜解題熱力圖改成一年一張圖（1 月到 12 月），上面用年份按鈕切換，取代「最近 53 週」和往前半年的箭頭；手機改成上、下半年兩排，不再藏起左半年；年份寫進網址 `?y=`｜`src/lib/{activity,heat-cells,heatmap}.ts`、`src/components/{Heatmap,Activity}.astro`、`src/pages/activity.astro`、`DESIGN.md`、`GUIDE.md`
- **2026-12-26**｜後台可以做完所有操作，不用手動放檔案。**專案**：上傳、改名、刪除檔案，和文字一起變成一個 commit；匯入 zip、複製提示詞；互動模塊編輯器；詳細說明的工具列和預覽；歷史版本連檔案一起放回來。**Activity 頁**：每個 judge 的狀況，複製 CSES 腳本、貼回、預覽、匯入。**清單存檔**：沒改到的項目不重新排版｜新增 `admin/src/modules/site-content/{files,modules,solves}.ts`、`admin/public/{zip,strip-metadata}.js`、`admin/public/modules/site-content/{files,modules,solves,solves-data}.js`、`admin/test/make-zip.mjs`；`scripts/export/cses.js` 搬到 `admin/public/export/`；`admin/src/lib/github.ts`、`admin/src/modules/site-content/{index,schema,sites,validate,yamlio}.ts`、`admin/public/{app,ui}.js`、`app.css`、`admin/public/modules/site-content/{form,list,shared}.js`、`admin/public/modules/site-content.js`、`admin/test/{mock-github,run}.mjs`、`GUIDE.md`、`PROJECT-PACK.md`、`DESIGN.md`、`admin/README.md`。**審查後修正的重點**：改名或新增後在同一頁刪除，檔案會留在網站上；載入舊版本時檔案跟丟；檔案總管和 7-Zip 壓的 zip 中文檔名變亂碼；縮圖指到不存在的資料夾；刪掉重建同名專案存不了；CSES 查到一半斷線會全部白費；缺欄位的模塊讓編輯器卡死；太長的中文檔名會讓網站無法更新；存檔成功但回應斷線時，接著改草稿會和資料夾脫鉤（可能刪到檔案）；複製專案後縮圖指到原本的專案；只換輸出的先後存不進去；兩個專案對調名稱後載入舊版本會混在一起
- **2026-12-26**｜7e8d423 上線後的檢查與修正。**換頁**：其他頁面的程式先在背景載入，按鈕不再慢半拍；網站更新過時整頁重新載入；上一頁／下一頁不再跳到舊的位置；「回到頂端」「跳到主要內容」不再觸發換頁；改了系統的「減少動態效果」會生效；網路很慢時互動模塊仍然能用｜新增 `integrations/page-scripts.mjs`、`tests/page-scripts.test.mjs`；`astro.config.mjs`、`Layout.astro`、`SmoothScroll.astro`、`blog/index.astro`。**Activity**：上一頁和重新整理會回到一樣的範圍、長度、位置｜`activity.astro`。**抓取**：比賽進行中解的題目不再漏掉；改錯帳號不會丟掉紀錄｜`scripts/{judges,fetch-ratings}.mjs`、`tests/fetch-ratings.test.mjs`。**後台**：載入舊版本的個人資料或舊草稿時，後來才加的欄位不會變成空白存回去｜`admin/src/modules/site-content/{index,yamlio}.ts`、`admin/public/modules/site-content/list.js`、`admin/test/run.mjs`。**互動模塊**：直的截圖不超過一個畫面高；程式碼可以選取；少一個多餘的 Tab；沒有 JavaScript 時說明跟著標題｜`src/components/modules/`、`src/lib/projects.ts`。淺色主題有五個段位色太淡，加深到對比 4.5 以上｜`src/lib/ranks.ts`
- **2026-12-26**｜站內換頁改用 ClientRouter，不再重新載入網頁：煙霧不中斷，看不到的段落晚一點才排版，影片捲到附近才準備；元件的程式都改成每換一頁重新啟動、離開時收掉｜新增 `src/lib/page.ts`；`Layout.astro`、`global.css`、`src/lib/heatmap.ts`、`src/components/` 的 `Activity`、`BackToTop`、`FluidCursor`、`Lightbox`、`Nav`、`Prose`、`QuickSearch`、`RatingChart`、`SmoothScroll`、`ThemeToggle`、`src/pages/{activity,blog/index,blog/[...slug],projects/[slug]}.astro`
- **2026-12-26**｜Activity 加入 TIOJ、NTUCPC、Sprout、LeetCode（共 162 題），篩選按鈕依紀錄自動產生；CSES 可以自己匯出後合併；後台的個人資料可以改這幾個帳號｜新增 `scripts/{judges,solves-util}.mjs`、`scripts/export/cses.js`；`scripts/fetch-ratings.mjs`、`tests/fetch-ratings.test.mjs`、`src/data/{profile.yaml,solves.json}`、`src/lib/{activity,data,types}.ts`、`activity.astro`、`search.json.ts`、`admin/src/modules/site-content/sites.ts`
- **2026-12-26**｜專案頁的互動模塊（程式碼、導覽圖、前後對照），CPH-FT 放了兩個｜新增 `src/components/modules/`；`projects.yaml`、`src/lib/{data,projects,types}.ts`、`projects/[slug].astro`、`global.css`、`GUIDE.md`、`DESIGN.md`、`PROJECT-PACK.md`
- **2026-12-26**｜切換頁面和深淺色變順：換頁改成新頁面直接蓋上來淡入、不用會讓顯示卡臨時編譯的混色；程式不再於字型載入前量版面；熱力圖從 371 個元素變成 5 個；煙霧晚一點啟動並在背景編譯；換主題時關掉元件自己的漸變；換頁過來時標題、內容、走勢圖不再各自進場｜`src/styles/global.css`、`src/layouts/Layout.astro`、`src/lib/{after-layout,heat-cells,heatmap}.ts`、`src/components/` 的 `Activity`、`BackToTop`、`FluidCursor`、`Heatmap`、`Hero`、`Nav`、`Prose`、`RatingChart`、`SmoothScroll`、`ThemeToggle`
- **2026-12-26**｜獎項的 `highlight`（重點獎項）改成 `type`：競程用強調色、專案用偏暗的紅色，拿掉光掃過和光暈；快速搜尋可以打「競程」「專案」；後台表單和表格跟著改，載入缺欄位的舊版本時每一筆都會標出錯誤｜`awards.yaml`、`src/lib/{data,types}.ts`、`Awards.astro`、`global.css`、`search.json.ts`、`admin/src/modules/site-content/{sites,schema,index}.ts`、`admin/public/{app.css,ui.js}`、`admin/public/modules/site-content/{form,list}.js`、`admin/test/`
- **2026-12-25**｜放上第一個正式專案 CPH-FT，刪掉兩個範例專案（來自 `project-pack-cph-ft.zip`，兩支影片加上編號 07、08，讓「操作示範」在最上面）；提示詞寫清楚影片檔名也要編號｜`public/projects/cph-ft/`、`projects.yaml`、`PROJECT-PACK.md`、`GUIDE.md`、`HANDOFF.md`
- **2026-12-25**｜新增 `PROJECT-PACK.md`：整份貼給其他專案的 AI 的提示詞，讓它把專案整理成 zip；收到之後怎麼放寫在第 6 節。順手修掉：專案名稱只有數字（`name: 2048`）時快速搜尋會壞掉、說明裡的 `manual.pdf#page=1` 和 `demo/` 連結、給人下載的 `.log` 檔不會被上傳、上傳時 git 會改掉作品裡的換行、被 `.gitignore` 略過的檔案沒有提醒｜`.gitattributes`、`upload-to-github.cmd`、`PROJECT-PACK.md`、`GUIDE.md`、`HANDOFF.md`、`src/lib/data.ts`、`src/content.config.ts`、`src/data/projects.yaml`、`.gitignore`
- **2026-12-25**｜後台改成類似 Cloudflare dashboard 的深色介面：預設深色、不跟著系統；有框的面板、分階的底色、強調色的主要按鈕、可以收合成圖示的側欄；登入頁同樣風格；烏龜圖示和網站深淺相反。功能和安全檢查沒有改｜`admin/public/{app.css,auth.css,index.html,shell.js,theme.js,ui.js,favicon.svg}`、`admin/src/auth.ts`、`admin/scripts/sync-site.mjs`、`DESIGN.md`、`admin/README.md`
- **2026-12-25**｜全站動畫減少：拿掉捲動離開效果、波浪與視差、內頁和區塊標題的逐字動畫、磁吸、hover 位移、數字跑動、熱力圖逐排出現、煙霧跟著捲動和點擊；進場淡入改成 10px、不錯開；換頁只剩淡入淡出｜`src/styles/global.css`、`src/layouts/Layout.astro`、`src/components/` 的 `Hero`、`PageTitle`、`Section`、`Stats`、`Heatmap`、`RatingChart`、`FluidCursor`、`Awards`、`PostList`、`QuickSearch`、`Nav`、`Footer`、`BackToTop`、`ThemeToggle`、`Activity`、`CompetitiveProgramming`、`src/lib/heatmap.ts`、`src/pages/404.astro`、`activity.astro`
- **2026-12-25**｜專案區重做：檔案直接放 `public/projects/<slug>/`，建置時掃描；首頁改成大縮圖＋一句話＋按鈕；每個專案有自己的頁面（大圖或影片、Markdown 說明、成果展示、下載、Demo）、分享預覽圖、sitemap 和搜尋；專案圖片自動縮小；上傳腳本會擋超過 100 MB 的檔案和放錯位置的 `index.html`；後台的專案多了「資料夾名稱」。舊的 `projects.yaml` 欄位照樣能用，但 `slug` 變成必填。順手把走勢圖資料裡的 `<` 跳脫、刪掉後台用不到的 `back` 圖示｜`src/lib/{projects,project-files,data,types,words}.ts`、`src/content.config.ts`、`src/pages/projects/[slug].astro`、`src/pages/{search.json,sitemap.xml}.ts`、`src/pages/blog/[...slug].astro`、`src/components/{Projects,ProjectActions,Prose,Pager,Lightbox,Icon,RatingChart}.astro`、`integrations/{thumbs,own-files,font-subset,image-size,og-image}.mjs`、`astro.config.mjs`、`src/data/projects.yaml`、`public/projects/example-*`、`upload-to-github.cmd`、`.gitignore`、`admin/src/modules/site-content/{schema,sites,validate,index}.ts`、`admin/public/modules/site-content/{list,form}.js`、`admin/test/`
- **2026-12-23**｜修 code review 剩下的 47 個小問題，以及審查這兩批修正時找到的 17 個和 9 個。後台：離開確認不再弄亂上一頁／下一頁、確認框連問兩次時不會失效；載入舊版本、捨棄、圖片傳完、清單存檔這幾個「等待途中又改了東西」的情況不會弄錯；同名文章的舊草稿先問再處理；搜尋和部署狀態失敗後會再試；清單可以用畫面上的字篩選；手機選單的焦點、Esc、背景捲動，360px 不再左右捲；提示文字對比夠；標題有 `[skip ci]`、標籤是數字、圖片網址有 `%` 時存得進去或有說明；最近修改不會被自動更新擠掉。網站：滑鼠點過圖表後提示框會收起來；即時更新只換有變的那幾天、抓不完整不說是最新；篩選條件和上一頁一致；頁尾日期包含解題紀錄；走勢圖和動態頁的比賽日期一致；文章沒寫日期時建置失敗（之前變成 1970 年）；金額之間的粗體和連結正常顯示；標題的國旗、家庭 emoji 不會被拆開；註解不會出現在搜尋資料；站內連結跳過去後 Tab 從那裡接著走。流程：自動更新推送前先接上別人的 commit、部署失敗會補；上傳腳本多處理 stash 衝突、檔案被占用、執行中又存檔；後台測試不再搶資料庫｜`admin/public/`（`app`、`shell`、`ui`、`palette`、`app.css`、`modules/`）、`admin/src/modules/site-content/`、`admin/test/run.mjs`、`integrations/{math,og-image}.mjs`、`src/lib/{heatmap,live,words,blog}.ts`、`src/content.config.ts`、`src/pages/{activity.astro,sitemap.xml.ts,blog/}`、`src/components/{RatingChart,Footer,QuickSearch,SmoothScroll}.astro`、`scripts/fetch-ratings.mjs`、`tests/`、`update-ratings.yml`、`upload-to-github.cmd`、文件
- **2026-12-23**｜修 code review 找到的 10 個中等問題。後台：建立新文章途中打的字不會不見（建立後在同一個畫面接著編輯）；上傳圖片不會取代選到的文字；刪除途中換頁不會被帶走或丟掉那一頁沒存的內容；標題、摘要、標籤是日期時加引號；內文圖片用相對路徑時存檔會擋下來並說明（預覽也標出來）；啟動失敗後「重試」是整頁重來；一個模組載入失敗不影響總覽、側欄、搜尋。網站：熱力圖用鍵盤選了一天後停在同一天，再按 Enter 可以取消。腳本：上傳時遇到衝突會還原並停下來，不會把衝突標記傳上去；Codeforces 的 AC 被 hack 後照新的移除，不會卡住之後的解題紀錄。測試多了 14 項｜`admin/public/app.js`、`admin/public/ui.js`、`admin/public/modules/site-content/posts.js`、`shared.js`、`admin/src/modules/site-content/images.ts`（新）、`yamlio.ts`、`index.ts`、`admin/test/run.mjs`、`src/lib/heatmap.ts`、`scripts/fetch-ratings.mjs`、`tests/fetch-ratings.test.mjs`、`upload-to-github.cmd`、`HANDOFF.md`、`admin/README.md`、`GUIDE.md`、`DESIGN.md`
- **2026-12-23**｜交接文件加上第 0 節「目前狀態」：線上狀況、已知問題、還沒驗證的、code review 指引；更正過時的說明（沒有改程式）｜`HANDOFF.md`、`CLAUDE.md`、`admin/README.md`
- **2026-12-23**｜後台改成真正的管理介面（使用者：「現在他不像管理介面，我的個人網站只是一個元件」），取代前一天和網站同一套視覺的版本：左側欄＋頂列、表格、較小的字級，拿掉大標題、逐字動畫、滑鼠流體；個人網站變成 Websites 底下的一個網站，有自己的概況頁。新功能：Overview 的「需要處理的事」、Deployments（所有自動工作的紀錄）、System（GitHub token 到期日、登入、草稿）、Ctrl+K 搜尋、清單篩選。模組介面改成 `nav`／`overview`／`attention`／`search`／`commands` 五個選用的匯出，伺服器端的 `description`、`summary` 換成 `icon`｜`admin/public/{index.html,app.js,shell.js,palette.js,ui.js,drafts.js,app.css}`、`admin/public/modules/**`、`admin/src/modules/**`、`admin/src/{index,auth}.ts`、`admin/src/lib/github.ts`、`admin/scripts/sync-site.mjs`、`admin/test/*`、文件
- **2026-12-23**｜`README.md` 改成只有一行簡介，原本的使用說明搬到 `GUIDE.md`｜`README.md`、`GUIDE.md`、`CLAUDE.md`、`HANDOFF.md`
- **2026-12-23**｜Rating 區新增 Activity（取代前一晚剛上線的圓點月曆 Practice、題目難度、`/contests/`；`ratings.json` 裡舊的 `activity` 欄位沒有用了，下次 rating 有變動時腳本會自動拿掉）：CF 和 AtCoder 合併的解題熱力圖（顏色＝目前段位色，深淺四級），三個數字用圖示；點某一天到新的動態頁 `/activity/`，看那天解了哪些題、打了哪場比賽（比賽當天解的題目收成 A、B、C 方格），可篩選平台／類型、搜尋、往前看半年，打開時直接向 Codeforces 與 AtCoder Problems 抓最新紀錄｜`scripts/fetch-ratings.mjs`、`tests/fetch-ratings.test.mjs`（`npm test`）、`src/data/solves.json`、`lib/{activity,heatmap,live,contests,data,types}.ts`、`components/{Activity,Heatmap,Stats,RatingStats,Icon,Nav,CompetitiveProgramming,RatingChart,QuickSearch}.astro`、`pages/activity.astro`、`search.json.ts`、`sitemap.xml.ts`、`global.css`（`.chart-tip`、`.tag-btn` 改成共用）、`.github/workflows/update-ratings.yml`
- **2026-12-22**｜效能與相容性：捲動時先讀完所有位置再寫樣式（CPU 降速 4 倍時 `updateExit` 總耗時約少一半以上）、走勢圖的資料只留用得到的欄位（首頁 HTML 少 13 KB）；用 WebKit（Safari 同源引擎）實際測過，修好文章列表的焦點框被裁掉；很舊的瀏覽器沒有 `color-mix()` 時的備用樣式；平板寬度三個數字擠到第二行；中文字型補上日文假名（269 字，比賽名稱用）｜`Layout.astro`、`RatingChart.astro`、`PostList.astro`、`Stats.astro`、`global.css`、`fonts/`
- **2026-12-22**｜快速搜尋（Ctrl+K、/、導覽列放大鏡）：文章內文、專案、獎項、比賽、連結、跳到區塊、切換主題｜`QuickSearch.astro`、`search.json.ts`、`lib/blog.ts`、`Nav.astro`、`Icon.astro`、`ThemeToggle.astro`（按鈕樣式改成共用的 `.icon-btn`）、`SmoothScroll.astro`、`global.css`
- **2026-12-22**｜分享預覽圖改成建置時產生：每篇文章有自己的一張；首頁那張的網址從舊的 friedturtleee.github.io 改成 friedturtleee.me。頁尾「Rating 更新於」改成「資料更新於」｜`integrations/og-image.mjs`、`astro.config.mjs`、`Layout.astro`、`public/og.png`、`Footer.astro`
- **2026-12-22**｜文章頁：圖片點擊放大（有圖片的文章才載入）、相關文章 Related（標籤重疊，不重複列上一篇和下一篇）、選填的更新日期 `updated`（文章開頭、JSON-LD、sitemap）、1000px 以下可展開的目錄｜`Lightbox.astro`、`pages/blog/[...slug].astro`、`lib/blog.ts`、`content.config.ts`、`sitemap.xml.ts`
- **2026-12-22**｜後台寫作體驗：文章多了選填的「更新日期」；內文工具列與快捷鍵（Ctrl+B／I／K／E、清單自動接續、選字貼網址變連結、Tab 只在程式碼與清單縮排）；獎項／專案可「複製一筆」；部署狀態跟著這次存檔的 commit、上線時通知；文章清單搜尋與草稿篩選；字數算法和網站一致｜`admin/public/modules/site-content/{markdown,posts,list,shared}.js`、`admin/public/{ui.js,app.css}`、`admin/src/lib/github.ts`、`admin/src/modules/site-content/{index,sites}.ts`、`admin/test/*`、`admin/README.md`

- **2026-12-22**｜文章支援數學公式（建置時用 KaTeX 畫好，只有有公式的文章才載入樣式），後台預覽同步支援；新增套件 `katex`、`@astrojs/markdown-satteri`（根目錄和 `admin/` 都要重新 `npm install`）｜`integrations/math.mjs`、`astro.config.mjs`、`Layout.astro`、`[...slug].astro`、`admin/public/math.js`、`ui.js`、`posts.js`、`app.css`、`admin/scripts/sync-site.mjs`、`package.json`（兩個）
- **2026-12-22**｜後台自動部署：`admin/` 推上 master 就先測試再部署（金鑰放在 GitHub environment `admin`，只有部署那一步拿得到）｜`.github/workflows/deploy-admin.yml`、`upload-to-github.cmd`、`admin/README.md`
- **2026-12-22**｜專案加上 `date`，網站依日期由新到舊排序，同日期可在後台拖曳調整（獎項也一樣）；資料檔欄位有錯時讓建置失敗｜`projects.yaml`、`types.ts`、`data.ts`、`Projects.astro`、`admin/src/modules/site-content/*`
- **2026-12-22**｜後台改版成和網站同一套視覺（原本是側欄＋系統字型）：頂端導覽列、英文大標題、時間軸清單、展開編輯、底部存檔列、滑鼠流體；設計變數與字型由網站產生。新功能：總覽（筆數、最近修改）、歷史版本、沒存完的草稿自動保留、圖片上傳（截圖、文章插圖、貼上截圖）、並排預覽、深淺色跟系統｜`admin/public/**`、`admin/scripts/sync-site.mjs`、`admin/src/**`、`admin/wrangler.jsonc`、`admin/test/*`、`.gitignore`
- **2026-12-22**｜主站修正：長文章整篇空白、螢幕很高時頁尾不出現、文章圖片變形、寬表格與長網址撐破手機版、文章標題從英文單字中間斷行、「跳到主要內容」無效、Tab 走到看不見的內容、列印缺標題與數字、`/blog/` 的 Blogs 沒有變亮、錨點位置不一致、長目錄超出畫面、圖表攔下 Alt+←。新增：sitemap、JSON-LD、文章 og:type、404 noindex、圖片尺寸、圖表點開比賽、標籤連結與篩選寫進網址。移除沒用到的 `acKyuDan`、Icon 的 codeforces／atcoder、`--s-10`｜`Layout.astro`、`[...slug].astro`、`blog/index.astro`、`PageTitle.astro`、`words.ts`、`SmoothScroll.astro`、`BackToTop.astro`、`RatingChart.astro`、`RatingStats.astro`、`Section.astro`、`Nav.astro`、`global.css`、`sitemap.xml.ts`、`integrations/image-size.mjs`、`robots.txt` 等
- **2026-12-21**｜深淺色預設改成跟著系統（原本預設深色），仍可用按鈕切換並記住；切回和系統相同的主題就恢復跟著系統｜`Layout.astro`、`ThemeToggle.astro`、`DESIGN.md`
- **2026-12-21**｜導覽列和區塊標題改成英文（獎項→Awards、專案→Projects、關於→About；Rating、Blogs 不變），內文維持中文；英文比較長，手機導覽列改成字 14px、間距縮小，390px 以下放不下時連結可以左右滑（邊緣淡出、目前區塊自動滑進畫面）｜`Nav.astro`、`Awards.astro`、`Projects.astro`、`About.astro`、`Section.astro`、`DESIGN.md`
- **2026-12-21**｜重點獎項的字改成比一般獎項大 15%；文章下面的空隙縮小：上一篇／下一篇離內文 96px → 48px，頁尾離最後一段內容 80px → 48px、頁尾上下留白 48px → 32px（全站頁尾都一起變）｜`Awards.astro`、`Footer.astro`、`pages/blog/[...slug].astro`、`DESIGN.md`
- **2026-12-21**｜效能優化（字型建置時裁字、CSS 內嵌、進場動畫不用 filter、流體效果延後初始化）；重點獎項的字改成只比一般獎項大 2.5%（使用者覺得放大太多會搶版面，要的是「稍微突出」）｜`fonts/`、`integrations/font-subset.mjs`、`astro.config.mjs`、`Layout.astro`、`global.css`、`Hero.astro`、`PageTitle.astro`、`Section.astro`、`FluidCursor.astro`、`Awards.astro`、`package.json`、文件
- 2026-12-21｜使用者建好 Google OAuth client，Client ID 已填進 `admin/wrangler.jsonc`（不是機密）｜`admin/wrangler.jsonc`
- 2026-12-21｜後台登入改成 Worker 自己處理 Google 登入（不用 Cloudflare Zero Trust，因為它要付款資料）；新增登出、登入相關頁面、http 轉 https、登入紀錄（Workers Logs）、105 項測試；第二次安全審查的建議（ID token 10 分鐘內、azp、token 交換逾時、同名 cookie、登出失敗不假裝成功）都已套用｜`admin/src/auth.ts`、`admin/src/index.ts`、`admin/src/env.ts`、`admin/wrangler.jsonc`、`admin/public/app.js`、`admin/public/index.html`、`admin/public/auth.css`、`admin/test/*`、`admin/README.md`
- 2026-12-21｜新增後台 admin.friedturtleee.me 框架（`admin/`：Worker、Access JWT＋CSRF、模組架構、「網站內容」功能、介面、測試、設定教學）；重點獎項改成只比最初版本大 10%｜`admin/**`、`Awards.astro`、`.gitignore`、`tsconfig.json`、文件
- 2026-12-21｜烏龜點擊轉一圈（可連點、換頁接續）｜`Nav.astro`、文件
- 2026-12-21｜左上角與網站 icon 換成烏龜（Claude Fable 繪製）；專案改成直接展開＋GitHub／Link 膠囊按鈕（`link` 欄位）；重點獎項再放大；關於移除「常用的語言與工具」；膠囊按鈕移到 global `.pill-btn`｜`Turtle.astro`、`Nav.astro`、`Projects.astro`、`Awards.astro`、`About.astro`、`CompetitiveProgramming.astro`、`global.css`、`types.ts`、`profile.yaml`、`projects.yaml`、`public/favicon.svg`、`public/apple-touch-icon.png`、`Layout.astro`
- 2026-12-21｜重點獎項：放大、強調色結果、左側亮線、進場光掃過；範例資料改成兩個重點獎項｜`Awards.astro`、`awards.yaml`、文件
- 2026-12-21｜網址改用自訂網域 friedturtleee.me（`site`、RSS）；上傳腳本先 pull --rebase 再 push｜`astro.config.mjs`、`rss.xml.ts`、`upload-to-github.cmd`、文件
- 2026-12-21｜文字選取關閉（輸入框、文章程式碼除外）；煙霧不透明度 0.2 → 0.13；新增 HANDOFF.md、CLAUDE.md、upload-to-github.cmd｜`global.css`、`FluidCursor.astro`、文件
- 2026-12-21｜Blogs：首頁區塊、`/blog/` 列表（搜尋、標籤篩選）、文章頁（目錄、程式碼複製、段落連結、上一篇／下一篇）、RSS、換頁動畫、hover 預載｜`content.config.ts`、`content/blog/`、`pages/blog/`、`PostList`、`Blogs`、`PageTitle`、`Nav`、`astro.config.mjs`
- 2026-12-21｜全站離開效果、區塊標題改等寬字並逐字進場、圖表色帶不做漸層、資料點半透明、只有選到的點有外框、深色段位色加飽和＋數字光暈、煙霧改白色變淡變小｜`Layout`、`Section`、`RatingChart`、`ranks.ts`、`RatingStats`、`FluidCursor`
- 2026-12-21｜平滑捲動、標題逐字進場與波浪、磁吸按鈕、強調色＝段位色、回到頂端按鈕、捲動尾流、無障礙修正（axe 0）｜`SmoothScroll`、`Hero`、`BackToTop`、`Layout`、`global.css`
- 2026-12-21｜深色／淺色切換、滑鼠流體效果、閱讀進度線、404、分享預覽圖、手機導覽｜`ThemeToggle`、`FluidCursor`、`Nav`、`404.astro`、`public/og.png`
- 2026-12-21｜版面改單欄連續閱讀、Rating 區改成並排不用卡片、Profile 按鈕、標題「Hello, I'm friedturtleee」｜多個元件
- 2026-12-21｜初版：Astro 架構、資料檔、rating 抓取腳本與 workflows、各區塊元件、DESIGN.md、README.md

## 9. 後台 admin.friedturtleee.me（`admin/`）

使用者 2026-12-21 決定：用子網域 admin.friedturtleee.me（不是 /admin），而且這個後台之後要管理他「所有網站」的內容，「修改個人網站」只是其中一個功能。2026-12-23 再次強調：**後台要像管理介面，個人網站只是裡面的一個元件**，不要讓後台長得像網站。
**登入方式**：原本用 Cloudflare Access（Zero Trust），但它就算免費方案也要填付款資料，使用者不要；2026-12-21 改成 Worker 自己處理 Google 登入（OpenID Connect）。整套設定都不需要付款資料。不要改回 Access，除非使用者要求。

**架構**
- Cloudflare Worker（`admin/src/index.ts`），只掛在 custom domain admin.friedturtleee.me（`workers_dev`、`preview_urls` 都關掉）。介面是 `admin/public/` 的純 HTML／CSS／ES module，`assets.run_worker_first: true` 讓靜態檔也先經過登入檢查。
- 依賴只有 `jose`（驗 Google ID token）和 `yaml`；開發用 `wrangler`、`typescript`、`@cloudflare/workers-types`。沒有用 Hono 等框架，路由是 `src/router.ts` 自己寫的。
- **顏色與字型和網站共用**：`wrangler.jsonc` 的 `build.command` 在 dev／deploy 前執行 `admin/scripts/sync-site.mjs`，從網站原始碼產生 `public/gen/`（gitignore）：`tokens.css`（`global.css` 的 @font-face、:root、淺色主題、手機尺寸，加上目前段位色）、兩個字型（完整常用字，不裁字）、KaTeX。`app.css` 是後台自己的版面、字級與密度（`--side-w`、`--fs-ui`…），顏色與字型用網站的 token（`--c-*`、`--f-*`）；強調色（段位色）只用在主要按鈕（只取色相，亮度固定）和文章預覽；輸入框外框、滑過的底色這些中間的灰色用 `color-mix()` 從 token 算出來。改了 `global.css` 的結構（例如 `:root` 的寫法）時，這個腳本找不到會直接讓部署失敗並說明。

**安全**（任何修改都不能弱化這些）
1. Google 登入（`src/auth.ts`）：`/auth/login` 產生 state、nonce、PKCE（S256）放進簽章 cookie `__Host-admin_oauth`（10 分鐘）→ Google → `/auth/callback` 核對 state、用 code＋client secret＋verifier 換 ID token → jose 驗 ID token（Google JWKS、RS256、issuer accounts.google.com、audience＝GOOGLE_CLIENT_ID、必要 claims exp/iat/sub/email/nonce）、nonce、`email_verified === true`、email 白名單 ALLOWED_EMAILS → 發 session cookie `__Host-admin_session`（HMAC(SESSION_SECRET, "session|"+body) 簽章、12 小時、HttpOnly、Secure、SameSite=Lax）。沒有任何由使用者決定的轉址目標（登入後一律回 `/`）。
2. 每個請求都驗 session cookie（簽章、到期、白名單重新檢查）。沒登入：頁面 302 到 `/auth/login`、API 回 401。不用登入的只有 `/auth/*` 和 `src/index.ts` 的 `PUBLIC_FILES`（登入頁要用的樣式、圖示、字型，都是確切路徑、不含資料；不要改成前綴比對）。任何 `/api` 請求只要帶了 `Sec-Fetch-Site` 且不是 same-origin 就 403（包含 GET，避免別的網站消耗 GitHub API 額度）。登出是 `POST /api/logout`（有 CSRF 檢查）清 cookie；session 是無狀態的，換 `SESSION_SECRET` 會讓所有登入失效。
3. 寫入請求（POST/PUT/PATCH/DELETE `/api/*`）：Origin 必須是 ADMIN_ORIGIN、Sec-Fetch-Site（有的話）必須 same-origin、Content-Type 必須 JSON、`X-CSRF-Token` 必須等於 HMAC(SESSION_SECRET, csrf|email|sub|iat)（綁在這次登入）。介面從 `GET /api/session` 拿 token。
4. GitHub：fine-grained token（Wrangler secret `GITHUB_TOKEN`），只會送到 https://api.github.com（`GITHUB_API_BASE`、`GOOGLE_TEST_BASE` 只接受本機位址，給測試的假 GitHub／假 Google 用），只能改 `sites.ts` 設定裡的檔案和資料夾；文章檔名限 `[a-z0-9-]`；用檔案 sha 防止覆蓋別處的修改（409）。commit 訊息一律 `admin: ` 開頭；不指定 author（用 token 擁有者、遵守 GitHub 隱藏 email 設定）。
5. `http://` 一律 301 轉到 `https://`（本機除外）。每次登入成功／失敗都 `console.log` 一行 JSON（`event: admin-login`、email、IP、國家），`wrangler.jsonc` 開了 `observability`，在 Cloudflare 的 Workers Logs 可以查（保留 3 天）。所有回應：CSP（只允許 'self'，img 另外允許 data:、blob: 和 `AdminModule.imageOrigins` 列出的自己的網站，不能用 inline script/style）、`frame-ancestors 'none'`、nosniff、HSTS。快取：API、頁面、登入流程 no-store；介面的 js／css 是 `private, no-cache`（每次都要向 Worker 確認，登出就拿不到）；只有字型存 7 天。
6. 本機開發捷徑要同時符合：建置時常數 `__DEV__`（`wrangler.jsonc` 的 `define` 是 false，只有 `npm run dev` 用 `--define __DEV__:true`）、`.dev.vars` 有 `DEV_AUTH_EMAIL`、網址是 localhost。`npm run dev` 用 `--infer-origin-from-routes=false` 保留真實網址，所以 DNS rebinding（別的網域解析到 127.0.0.1）送來的請求會被擋。**不要改回 `--local-upstream`**：它會把任何 Host 都改寫成 localhost，安全審查實測可被 DNS rebinding 利用。
7. 機密（GOOGLE_CLIENT_SECRET、SESSION_SECRET、GITHUB_TOKEN）只用 `wrangler secret put` 設定；`GOOGLE_CLIENT_ID`、`ALLOWED_EMAILS`、`ADMIN_ORIGIN` 不是機密，寫在 `wrangler.jsonc`，絕不進 repo；`.dev.vars` 已 gitignore。repo 公開沒問題（安全不靠藏程式碼）。

8. 文章圖片上傳（`uploads.ts`）：只收 WebP／PNG／JPEG，看檔案開頭判斷、不看副檔名；**不收 SVG**（放上網站會變成 XSS）；上限 1.5 MB；檔名只留 `a-z0-9-` 加內容雜湊，只能寫進 `sites.ts` 設定的 `uploads.dir`；commit 訊息加 `[skip ci]`，不單獨觸發部署。專案的檔案走另一條路，規則見下面的「專案的檔案」。
9. 歷史版本是唯讀 API（commit 要是完整 40 碼 sha）；「復原」＝把舊內容載入畫面，再走正常存檔流程。專案的歷史版本也列出只動到檔案的 commit，舊版本會帶著那時候的檔案清單（內容還在 git 裡，存檔時指到同一份，一樣要過 `badPath()`）。個人資料的舊版本裡沒有的欄位不回傳（`omitMissing`），畫面用目前的內容補，不能當成空白。

**模組（功能）架構**
- 伺服器：`src/modules/<id>/` 實作 `AdminModule`（`src/modules/types.ts`：id、name（英文）、icon、`routes(router)`），在 `src/modules/index.ts` 註冊；API 自動掛在 `/api/m/<id>/…`。
- 介面：`public/modules/<id>.js` export `mount(el, app, route, alive)`；選用 `nav`（側欄底下的項目）、`overview`、`attention`（需要處理的事）、`search`、`commands`。`app` 提供 `api()`（自動帶 CSRF）、`toast()`、`confirm()`、`setDirty()`、`navigate()`、`setCrumbs()`、`setNavInfo()`（側欄的筆數與狀態）、`onSave()`、`onLeave()`、`dock`…。網址 `#/m/<id>/…`。
- 介面檔案：`app.js`（路由、API、總覽、離開提醒；開頭的註解是模組介面的完整說明）、`shell.js`（側欄、收合成圖示、頂列、手機抽屜；`theme.js` 是深淺色：預設深色、不跟著系統，localStorage 的 `theme` 只會是 `light`；不知道有哪些功能，內容都由模組提供）、`palette.js`（Ctrl+K）、`ui.js`（元素、頁首、表格、圖示、toast、Markdown 預覽）、`drafts.js`（沒存的內容暫存在 localStorage，14 天）、`upload.js`（圖片在瀏覽器縮到 1600px、轉 WebP，順便去掉 EXIF）、`strip-metadata.js`、`zip.js`、`modules/site-content/{shared,form,list,posts,markdown,files,modules,solves,solves-data}.js`（`markdown.js`＝內文工具列與快捷鍵，指令都是純函式，改規則時同步改 `test/run.mjs` 的「Markdown 工具」測試）。清單的 `<li>` 是固定的，重排時只搬動 DOM，焦點和表單內容不會掉。
- **不能弄丟使用者內容的規則**（2026-12-22 審查後訂的，改介面時要守住）：表單只回報「有動過的那個欄位」，沒動過的照原樣送回；設定以外的 YAML 欄位原樣保留；有草稿時先選「接著改／丟掉」，選之前編輯區是 `inert`；草稿只在存檔成功、捨棄成功或確認離開後才刪，關分頁和登入過期時會重寫一份；載入歷史版本前若有未儲存的變更要先問（拿到內容**之後**才問，等待時也可能打字）；`await` 之後要確認畫面還在（`isConnected`）才動狀態；插入圖片只能插進內文，而且插在選取範圍後面、不能取代選到的字；新文章建立成功後在**同一個畫面**變成編輯那篇文章（`posts.js` 的 `becomeExisting()`），不要改回重新載入，存檔途中打的字會不見；那個檔名以前留下的草稿也要先問，不能直接蓋掉（焦點放在說明上、不放在按鈕上；換成舊草稿前若畫面上有新打的字要再問一次；沒回答之前按「捨棄」也不刪那份草稿）；清單存檔途中又改的那幾筆，「已修改」要留著；刪除之類的請求回來時如果已經換頁，只顯示結果，不要動到那一頁的狀態。
- **存檔不能讓網站建置失敗**：內文圖片用相對路徑、網址裡有單獨的 `%` 會擋下來（`images.ts`；跳過程式碼、公式、HTML，2026-12-23 用 3 萬篇隨機文章和 Astro 的處理器比對過，改規則時要再比對）；標題、摘要、標籤剛好是日期（`2026-12-21`）時，`writeMarkdown()` 會加引號，不然 Astro 會讀成日期物件。日期欄位照舊不加引號。
- **專案的檔案**（`files.ts`、`public/modules/site-content/files.js`）：
  - 瀏覽器先把每個檔案傳成 git blob（`POST …/blobs`，只是暫存內容，不屬於任何 commit），按「儲存」時 `folders`（`{ from, to, add: [{path, sha}], remove }`）和清單一起送出，用 Git Data API 做成**一個 commit**，不會只存到一半。分支剛好有別的 commit 時重讀再做（最多 3 次），清單真的被改過才回 409；更新分支永遠不用 force。
  - blob 端點直接轉送，不讀進記憶體（免費方案的 CPU 和記憶體不夠），只檢查開頭固定是 `{"encoding":"base64","content":"`。GitHub 每分鐘約收 80 次寫入，介面自己限制在 70 次。
  - **能放什麼由伺服器在存檔時決定**（`badPath()`）：最上層只收列出的副檔名，不收 SVG、HTML、JS；`demo/` 裡可以放網頁檔案（使用者自己的作品，後台的 cookie 是 `__Host-`，API 又檢查同源，網站上的程式碰不到後台）。路徑不能跳出資料夾，不能動別的專案正在用的資料夾（除非同一次存檔有另一個專案接手那個名稱：刪掉重建、兩個專案對調名稱），檔名最長 240 bytes（中文約 80 字；Linux 的上限是 255，超過的話 GitHub Actions 抓不下 repo），只差大小寫的檔名、最上層的 `index.html` 會擋下來。以前手動放的檔案不受影響，可以搬、可以改名但不能換副檔名。
  - 上傳前 `strip-metadata.js` 拿掉 JPEG、PNG、MP4 的拍攝地點和手機型號，不重新壓縮（需要轉向的例外）。
  - 改 `slug` 時檔案一起搬（`filesReady()` 也會把 `/projects/舊名稱/` 換掉），刪除專案時資料夾一起刪。存檔前仍然會問，因為舊網址會失效；比對的是「網站上現在的內容」（`live`），草稿裡另外存了 `slugs`、`files`、`removed`、`copied`（從哪個專案複製來的）。
  - **草稿記下的資料夾名稱可能已經不對**：存檔其實成功、只是回應斷線或馬上重新整理。接著改之前用 `slugsOf()` 重新對一次，不然專案會和自己的資料夾脫鉤，照提示刪掉「沒有專案在用」的資料夾就真的會丟檔案。草稿的內容都已經在網站上時，不再問要不要接著改。讀不到檔案清單時不能接著改（草稿會被蓋掉）。
  - **存檔成功後要更新 `list.js` 的 `folders`**（每個資料夾現在有什麼）。刪除、再改名、載入舊版本都靠它，沒更新的話檔案會留在網站上或跟丟。
  - 縮圖網址是不是自己的檔案，用 `folder.match()` 判斷，不要直接比對路徑：名稱改到一半、上次存檔失敗、從別的專案複製來的，前面可能還是舊的資料夾名稱，存檔前才換成最後的名稱。
  - 刪除縮圖會清掉縮圖欄位；說明或模塊還在用的檔案被刪掉時會提醒。「複製」連檔案一起帶（指到同一份內容，不用重傳），`slug` 留空。
  - 載入舊版本（`bringBack()`）：放回那時候有、現在沒有的檔案；之後才加的留著；只是改了檔名的改回原名，不會變成兩份；縮圖 `cover.*` 只留舊版本那一個。每一筆對到哪個資料夾，標題比名稱優先（兩個專案對調過名稱也不會混在一起）。
  - 檔案清單讀不到時文字照樣能改，但不能改資料夾名稱。
- **互動模塊**（`modules.ts`、`public/modules/site-content/modules.js`）：規則和網站的 `src/lib/data.ts`（`moduleSchema`）**寫了兩份，改一邊要改另一邊**，不然存得進去、網站卻建置失敗。編輯器直接改同一份資料，沒有列在表單上的欄位會留著。圖片改名時模塊和說明跟著改。匯入的模塊可能漏寫欄位，`tidy()` 先補成打得開的樣子；重畫之後鍵盤焦點要留在同一筆（`focusIn()`）。圖片換了只更新那一塊（`follow()`），打到一半的欄位不動。`output` 的先後就是網站並排的順序，比對內容有沒有變時順序也要算（伺服器 `yamlio.ts` 和 `list.js` 各有一份 `canonical()`，要一起改）。
- **匯入 zip**（`public/zip.js`、`list.js` 的 `importPack()`）：在瀏覽器裡解開，只取 `projects.yaml`、`NOTES.md` 和 `projects/<slug>/`；YAML 由伺服器解析、檢查。解開的大小超過標示的就停（防解壓縮炸彈）。檔名沒標 UTF-8 時，Big5 和 GBK 看哪個解得開（使用者這台電腦的檔案總管和 7-Zip 用 GBK）。全部檔案都解開了才開始改清單，沒放進來的檔案和原因列在畫面上。只是填進畫面，按「儲存」才會上線。
- **解題紀錄**（`solves.ts`、`public/modules/site-content/{solves,solves-data}.js`）：`solves.json` 只讀；只有 `sites.ts` 標了 `import` 的 judge 可以寫 `src/data/imports/<judge>.json`。匯出腳本輸出原始時間，時區在後台換算；複製腳本時把已經匯入的題號填進 `KNOWN`，結果標成 `partial`，匯入時和原本的合併，同一題以新查到的為準（換時區才改得過來）。查到一半連不上時，腳本會交出已經查到的，下次接著查剩下的。要再加一個自己匯出的 judge：`sites.ts` 加一筆、`public/export/` 加腳本、網站的 `JUDGES`（`src/lib/activity.ts`）要認得。
- **兩個匯出腳本**：CSES 標了 `incremental`（一題一題查，所以略過已經匯入的）；ZeroJudge 每次整份重抓，日期在腳本裡就換算好（輸出 `days`）。貼上時看結果裡的 `judge` 交給對應的那一區。
- **Judge 帳號**：`sites.ts` 的 `ACCOUNTS` 一筆一個，個人資料的欄位和 Activity 頁的清單都由它產生。欄位有 `group` 時，`form.js` 只列有填的，其他的在選單裡；移除就是存成空白，下次自動更新會把那個 judge 的題目從網站拿掉。
- **版面**（2026-12-25 改成類似 Cloudflare dashboard）：顏色階層和規則在 `DESIGN.md` 的「後台」。收合側欄是 `html.side-min`（localStorage `side-min`，861px 以上才有作用）。861–1040px 而側欄開著時，次要欄位（`.c-lo`）和手機一樣收起來，標題才放得下。登入相關的小頁面（`auth.ts`、`auth.css`）固定深色。`favicon.svg` 是白底黑烏龜，網址帶 `?v=2` 讓瀏覽器換掉舊的。
- **離開確認和瀏覽紀錄**：`app.js` 把每一頁是第幾筆記在 `history.state.i`。有沒存的變更時先 `history.go()` 退回原本那一頁再問，不要用 `replaceState` 改掉到達的那一筆（上一頁、下一頁的紀錄會被蓋掉）。`replaceHash()` 要保留 `history.state`。點目前這一頁的連結時瀏覽器會清掉 `history.state`，前後兩筆網址相同時不會有 `hashchange`，所以另外用 `popstate` 的 `samePage()` 把編號接回來；拿掉的話，離開確認會一直重複跳出來。`<dialog>` 的 `close` 事件會晚一點才到，所以 `confirmDialog()` 要認得是不是自己那一次。
- **一個模組壞掉不能影響其他的**：`app.js` 的 `loadAll()` 每個模組各自載入，失敗的在 Overview 的 Attention 顯示。啟動時的兩個請求成功（`booted`）之前不畫任何頁面，這時的「重試」是整頁重新整理。之後載入成功的模組會自己補上側欄的項目。搜尋有一部分沒讀到時不能記起來（`incomplete`）。
- Deployments（`deployments`）讀 `SITES` 裡每個 repo 的 Actions 紀錄；System（`system`）讀 `/rate_limit`（到期日在 `github-authentication-token-expiration` 標頭，GitHub 沒給就顯示沒有）。兩個都只讀；System 的機密只回報有沒有設定，不能回傳內容。token 沒有 Actions 寫入權限，所以後台不能重跑工作，不要為了這個加大權限。
- Websites（`site-content`；id 不要改，草稿和書籤都用它）：`sites.ts` 設定每個網站的 repo 與可編輯的集合；集合類型 `yaml-list`（獎項、專案；專案另外有 `files`）、`solves`（解題紀錄）、`yaml-object`（個人資料，只改列出的欄位、保留註解）、`markdown-folder`（文章，frontmatter＋內文）。欄位類型見 `schema.ts`，伺服器端驗證在 `validate.ts`（`slug` 類型同一份清單裡不能重複：`checkUnique()`），YAML 讀寫在 `yamlio.ts`：清單裡沒改到的項目照原本的寫法（引號、順序、註解），有改到的那一筆才重寫；開頭的註解一定保留。文章列表用 GitHub GraphQL 一次讀完（失敗時改成一篇一篇讀、最多 40 篇）。部署狀態只看 `sites.ts` 的 `deployWorkflow`。
- **個人網站的資料格式改了（例如 awards.yaml 加欄位），要同步改 `sites.ts` 的欄位設定**，以及 `admin/test/fixtures/` 的範例檔。

**測試**：`cd admin && npm test`（假 GitHub＋假 Google＋兩個本機 Worker：一個本機登入、一個和正式版一樣 `__DEV__=false` 走完整的 Google 登入流程，暫存資料各放一個資料夾（`--persist-to`），不然同時啟動會搶同一個 SQLite 檔；386 項，包含日期排序、歷史版本、圖片上傳、偽造／過期／別人的 ID token、state／nonce／PKCE 攻擊、code 重放、竄改 session cookie、CSRF、DNS rebinding、跨站請求、路徑攻擊、衝突）。2026-12-21 有獨立的安全審查 subagent 看過 admin（第一次：Access 版本，修正了 DNS rebinding 等問題；第二次：Google 登入版本；第三次 2026-12-22：改版後，沒有安全漏洞，修正了 10 個會弄丟或寫錯內容的操作順序）。`npm run typecheck`。介面用 Playwright＋axe 檢查時要 `bypass_csp=True` 才能注入 axe。
