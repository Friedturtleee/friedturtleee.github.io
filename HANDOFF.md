# HANDOFF.md：交接文件

> **規則：每次修改功能，都要在同一次修改裡更新這份文件**（相關段落＋最下面的「變更紀錄」）。
> 設計細節（顏色、字級、動畫時間）以 `DESIGN.md` 為準，使用方式以 `README.md` 為準；三份文件要保持一致。

最後更新：2026-12-21（重點獎項）

---

## 1. 專案是什麼

friedturtleee（Codeforces／AtCoder 帳號都是 `friedturtleee`）的個人網站，部署在 GitHub Pages：
<https://friedturtleee.me>（自訂網域；<https://friedturtleee.github.io> 會自動轉址過去）

- repo 根目錄的 `CNAME`（內容 `friedturtleee.me`）是使用者在 GitHub 上建立的；`astro.config.mjs` 的 `site` 也設成 `https://friedturtleee.me`。
- 用 GitHub Actions 部署時，自訂網域以 repo 的 Settings → Pages 為準，`CNAME` 檔只是紀錄。

- **首頁（一頁式，由上往下捲）**：開頭大標題「Hello, I'm friedturtleee」→ Rating（CF／AtCoder 並排、數字＋走勢圖）→ 獎項 → 專案 → 關於 → Blogs（最新三篇）→ 頁尾。
- **`/blog/`**：文章列表（搜尋、標籤篩選）。
- **`/blog/<檔名>/`**：文章頁（目錄、程式碼複製、段落連結、上一篇／下一篇）。
- **`/rss.xml`**、**`/404.html`**。

使用者偏好（做任何修改前先知道）：

- 繁體中文介面與文件；回覆也用繁體中文。
- 黑白為主、簡潔精緻、動畫流暢但短；不要「一塊一塊」的卡片感，要連續閱讀的感覺；不希望風格太固定（有動態、會呼吸）。
- 顏色只用在 rating／段位相關的地方；全站強調色＝目前 CF 段位色。
- 文字選取已關閉（輸入框、文章程式碼除外）。

## 2. 技術

| 項目 | 內容 |
|---|---|
| 框架 | Astro 7（靜態輸出），TypeScript |
| Node | 22.23 以上 |
| 套件 | `astro`、`yaml`、`@fontsource-variable/noto-sans-tc`、`@fontsource/jetbrains-mono`。**沒有其他 UI 套件**；動畫、平滑捲動、流體效果都是自己寫的 |
| 文章 | Astro content collections（`src/content.config.ts`），Markdown，Shiki 上色（深色 `github-dark-default`／淺色 `github-light-high-contrast`） |
| 部署 | GitHub Actions → GitHub Pages（`withastro/action`） |
| Rating 資料 | GitHub Actions 每 6 小時執行 `scripts/fetch-ratings.mjs`，有變動才 commit `src/data/ratings.json` 並重新部署 |

## 3. 檔案地圖

```
.github/workflows/
  deploy.yml            push 到 master／被呼叫時建置並部署 Pages
  update-ratings.yml    cron 17 */6 * * *：抓 rating → 有變動就 commit → 呼叫 deploy.yml
scripts/fetch-ratings.mjs  抓 CF（官方 API）與 AtCoder（/users/X/history/json，Heuristic 用 ?contestType=heuristic）
src/
  data/                 內容資料（使用者會改的地方）
    profile.yaml        名字、介紹、技能、連結、handles、是否抓 AtCoder Heuristic
    awards.yaml         獎項
    projects.yaml       專案
    ratings.json        自動產生，不要手改（格式見 lib/types.ts 的 RatingsData）
  content/blog/*.md     文章（frontmatter：title, date, summary, tags, draft）
  content.config.ts     文章欄位定義
  lib/
    types.ts            全站型別（Profile, Award, Project, RatingsData, Platform…）
    data.ts             讀 yaml/json、日期格式化
    ranks.ts            段位與段位色（color＝深色主題、light＝淺色主題）、rankVars()
    blog.ts             getPosts()、readingMinutes()、postUrl()
  layouts/Layout.astro  <head>（主題初始化、motion 開關、OG、RSS、字型預載、強調色）、
                        捲動淡入／離開效果、磁吸按鈕的 script；放 FluidCursor、SmoothScroll
  styles/global.css     所有 token（顏色／字級／間距）、淺色主題、共用元件、動畫基礎、列印樣式
  components/
    Nav.astro           導覽列（page="home" 錨點＋scrollspy；page="blog" 連回首頁、Blogs 為目前頁）、進度線、滑動底線
    ThemeToggle.astro   深色／淺色切換（View Transition 圓形擴散、localStorage、跨分頁同步）
    Hero.astro          首頁大標題（逐字進場、hover、每 9 秒波浪、捲動淡出）
    PageTitle.astro     其他頁面的大標題（同樣效果，可換行）
    Section.astro       首頁區塊外框（逐字進場的 h2）
    CompetitiveProgramming.astro  Rating 區（兩平台並排、Profile 按鈕）
    RatingStats.astro   三個數字（目前／最高 rating 用段位色、參賽場數；數字跑動）
    RatingChart.astro   走勢圖（建置時產生 SVG；捲到時畫出；提示框、鍵盤操作）
    Awards.astro / Projects.astro / About.astro / Footer.astro
    Blogs.astro         首頁的 Blogs 區塊；PostList.astro 文章列表（首頁與 /blog/ 共用）
    BackToTop.astro     右下角回到頂端
    FluidCursor.astro   WebGL2 滑鼠流體煙霧（CONFIG 在檔案開頭）
    SmoothScroll.astro  滾輪慣性捲動、站內連結緩動、鍵盤捲動
    Icon.astro          內嵌 SVG 圖示
  pages/
    index.astro, 404.astro, rss.xml.ts
    blog/index.astro, blog/[...slug].astro
public/  favicon.svg, og.png（1200×630 分享圖）, robots.txt
start-dev.cmd           Windows 雙擊啟動 dev server（CRLF）
upload-to-github.cmd    Windows 雙擊上傳：把「Claude outputs」裡的 workflow 移進 .github/workflows（只有第一次），
                        git add -A → commit → pull --rebase → push origin master（CRLF、純 ASCII）
CNAME                   自訂網域 friedturtleee.me（使用者在 GitHub 上建立）
DESIGN.md / README.md / HANDOFF.md / CLAUDE.md
```

## 4. 重要機制（改之前先看）

### 主題與顏色
- `<html data-theme="dark|light">`，在 `Layout.astro` 的 inline script 裡依 localStorage 設定（預設深色），不會閃爍。
- 顏色一律用 `global.css` 的 token（`--c-bg`、`--c-text`、`--c-text-2`、`--c-text-3`、`--c-line`…），淺色主題只覆寫 token。
- 段位色：元件用 `rankVars(band)` 產生 `--rc`／`--rc-l`，CSS 用 `.rank-color` 或自己的 `var(--rc)`、淺色時 `var(--rc-l)`。
- 強調色 `--c-accent`：`Layout.astro` 依目前 CF rating 設 `--accent-d`／`--accent-l`（沒有 CF 資料就用 AtCoder）。

### 動畫（全部在「減少動態效果」時關閉）
- `html.motion`：沒有 prefers-reduced-motion 時才加上；所有動畫都以它為前提。3 秒內轉場 script 沒啟動就自動拿掉（保險）。
- **捲動淡入**：元素加 `data-reveal`。IntersectionObserver 加 `.is-visible`；動畫結束後加 `.is-settled`（拿掉 transition）。
- **離開效果**：`.is-settled` 的 `data-reveal` 元素，底部接近導覽列時由 script 寫 inline `opacity`／`filter`／`translate`。**所以不要在 data-reveal 元素本身放會被覆蓋的 opacity／filter 動畫**；需要時包一層（例：PostList 的 `li` 負責篩選收合、裡面的 `.post-item` 負責 data-reveal）。
- **大標題**：Hero／PageTitle／Section 的 h2 都是逐字 span；進場動畫用 `backwards` fill，hover 用 `transform`，波浪用 `translate`，三者不能互相覆蓋。
- **磁吸**：加 `data-magnetic`；元件若自己有 `transition`，要把 `var(--magnet-t)` 加進清單。
- **平滑捲動**：`SmoothScroll.astro` 接手滾輪、`a[href^="#"]` 與鍵盤（焦點在 body 時）；有滑鼠的裝置才啟用，手機用原生捲動。`html.smooth-scroll` 時 CSS 的 `scroll-behavior` 是 auto。
- **流體煙霧**：`FluidCursor.astro`，canvas 在最底層（z-index 極小）；`CONFIG.COLOR_MODE`（mono 預設／tinted／colorful）、`STRENGTH`（目前 0.13）、`SPLAT_RADIUS`、`DENSITY_DISSIPATION`…；停下後淡出並停止運算；只在有滑鼠的裝置啟用。body 背景是透明、背景畫在 html 上，canvas 才看得到。
- **換頁**：CSS `@view-transition { navigation: auto }`（Chrome／Edge）；主題切換時 `html.theme-vt` 讓換頁動畫不套用、改用圓形擴散。Astro `prefetch`（hover 預載）。

### 獎項
- `awards.yaml` 的 `highlight: true` = 重點獎項（`Awards.astro` 的 `.is-highlight`）：放大標題、強調色結果、左側亮線 `.award-mark`、標題光掃過。
- 光掃過是 `.award-name` 用 `background-clip: text` 的漸層，`background-position` 從 100% 過渡到 0（只在 `html.motion` 且年份群組 `.is-visible` 時）；延遲用 `--reveal-delay` ＋ `--n`（同一年第幾個）。標題文字一定要包在 `.award-name` 裡。

### Rating 資料
- 型別：`src/lib/types.ts` 的 `RatingsData`。CF unrated 帳號 rating＝0、沒有 rank，元件用 `contests.length === 0` 判斷。
- Claude 的沙盒連不到 codeforces.com／atcoder.jp；目前的 `ratings.json` 是用使用者電腦的內建瀏覽器抓真實資料後產生的（2026-12-21）。之後由 GitHub Actions 自動更新。

## 5. 怎麼跑、怎麼驗證

使用者電腦（Windows，PowerShell）：

```powershell
Set-Location "C:\Users\MAX\Desktop\friedturtleee.github.io"; if (-not (Test-Path node_modules)) { npm.cmd install }; npm.cmd start
```

- `npm start` = `astro dev --open`（http://localhost:4321）。PowerShell 擋指令碼時用 `npm.cmd`。也可雙擊 `start-dev.cmd`。
- 新增或改了 `content.config.ts`、`astro.config.mjs` 後要重開 dev server。
- **上傳到 GitHub**：使用者雙擊 `upload-to-github.cmd`（或 PowerShell `.\upload-to-github.cmd "commit 訊息"`），用使用者自己電腦上的 git 帳號 push；push 到 master 會自動部署。
- 修改後至少：`npm run build` 成功；深色／淺色、桌機／手機（390、360px）看過；設定「減少動態效果」時內容要直接顯示；捲到底所有 `data-reveal` 都要出現。
- 之前每次修改都用 axe-core 跑過所有頁面（兩種主題）＝ 0 個問題，維持這個標準。

## 6. Claude 工作時的注意事項

- 使用者的專案資料夾：`C:\Users\MAX\Desktop\friedturtleee.github.io`（雲端 session 透過 device 工具存取，`$HOME/mnt/friedturtleee.github.io`）。
- **`.github/` 是受保護位置，遠端工具寫不進使用者電腦**；workflow 要改時，用 SendUserFile 傳給使用者（會存到 `Claude outputs/`），下次執行 `upload-to-github.cmd` 時會自動移進 `.github/workflows/`。
- **Claude 目前不能直接 push**：使用者沒有把 GitHub 帳號連到 Claude（add_repo 回報需要連結帳號）。要上傳時請使用者雙擊 `upload-to-github.cmd`；只有使用者明確要求時才上傳。
- 使用者電腦上的專案資料夾本身就是 git repo（origin = github.com/Friedturtleee/friedturtleee.github.io，branch master）。在 device_bash 裡跑 git 只用唯讀指令，並加 `--no-optional-locks`（沒有刪除權限時 git 會留下 .lock 檔，弄壞使用者的 repo）。
- 遠端工具寫入前先比對檔案 md5，確認使用者沒有在本機改過同一個檔案。使用者的 Windows git（autocrlf）在 pull／rebase 後會把檔案改成 CRLF，比對時先去掉 `\r`；內容相同但被 git 改寫過的檔案，寫入時要先 device_stage_files 取得 mtime 再寫。
- 傳給使用者的檔案會存到專案裡的 `Claude outputs/`（已加入 `.gitignore`）。
- 不要在使用者沒要求時 commit／push。
- 不要加新的 npm 套件，除非必要；加了要提醒使用者重新 `npm install`（啟動指令只在沒有 node_modules 時才安裝）。

## 7. 待辦／還沒做的

- [ ] 使用者要換成自己的內容：`profile.yaml`（tagline、about、email）、`awards.yaml`、`projects.yaml`（現在都是「範例」）、兩篇範例文章。
- [x] 部署已正常：2026-12-21 使用者用 `upload-to-github.cmd` 上傳（commit 5a1d2c3「Update site」，含 workflows），friedturtleee.me 已是新網站（Pages Source = GitHub Actions）。
- [ ] 文章的數學公式（KaTeX）：需要 `remark-math`、`rehype-katex` 套件，還沒加。
- [ ] `atcoderHeuristic` 目前關閉（使用者有 Heuristic rating，暫定 490）。

## 8. 變更紀錄

> 新的寫在最上面。格式：日期｜改了什麼｜動到哪些檔案。

- **2026-12-21**｜重點獎項：放大、強調色結果、左側亮線、進場光掃過；範例資料改成兩個重點獎項｜`Awards.astro`、`awards.yaml`、文件
- 2026-12-21｜網址改用自訂網域 friedturtleee.me（`site`、RSS）；上傳腳本先 pull --rebase 再 push｜`astro.config.mjs`、`rss.xml.ts`、`upload-to-github.cmd`、文件
- 2026-12-21｜文字選取關閉（輸入框、文章程式碼除外）；煙霧不透明度 0.2 → 0.13；新增 HANDOFF.md、CLAUDE.md、upload-to-github.cmd｜`global.css`、`FluidCursor.astro`、文件
- 2026-12-21｜Blogs：首頁區塊、`/blog/` 列表（搜尋、標籤篩選）、文章頁（目錄、程式碼複製、段落連結、上一篇／下一篇）、RSS、換頁動畫、hover 預載｜`content.config.ts`、`content/blog/`、`pages/blog/`、`PostList`、`Blogs`、`PageTitle`、`Nav`、`astro.config.mjs`
- 2026-12-21｜全站離開效果、區塊標題改等寬字並逐字進場、圖表色帶不做漸層、資料點半透明、只有選到的點有外框、深色段位色加飽和＋數字光暈、煙霧改白色變淡變小｜`Layout`、`Section`、`RatingChart`、`ranks.ts`、`RatingStats`、`FluidCursor`
- 2026-12-21｜平滑捲動、標題逐字進場與波浪、磁吸按鈕、強調色＝段位色、回到頂端按鈕、捲動尾流、無障礙修正（axe 0）｜`SmoothScroll`、`Hero`、`BackToTop`、`Layout`、`global.css`
- 2026-12-21｜深色／淺色切換、滑鼠流體效果、閱讀進度線、404、分享預覽圖、手機導覽｜`ThemeToggle`、`FluidCursor`、`Nav`、`404.astro`、`public/og.png`
- 2026-12-21｜版面改單欄連續閱讀、Rating 區改成並排不用卡片、Profile 按鈕、標題「Hello, I'm friedturtleee」｜多個元件
- 2026-12-21｜初版：Astro 架構、資料檔、rating 抓取腳本與 workflows、各區塊元件、DESIGN.md、README.md
