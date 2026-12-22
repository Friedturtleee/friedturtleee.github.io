# HANDOFF.md：交接文件

> **規則：每次修改功能，都要在同一次修改裡更新這份文件**（相關段落＋最下面的「變更紀錄」）。
> 設計細節（顏色、字級、動畫時間）以 `DESIGN.md` 為準，使用方式以 `GUIDE.md` 為準（`README.md` 只放一行簡介，使用者要求不要描述其他東西）；三份文件要保持一致。

最後更新：2026-12-23（Activity 熱力圖與動態頁）

---

## 1. 專案是什麼

friedturtleee（Codeforces／AtCoder 帳號都是 `friedturtleee`）的個人網站，部署在 GitHub Pages：
<https://friedturtleee.me>（自訂網域；<https://friedturtleee.github.io> 會自動轉址過去）

- repo 根目錄的 `CNAME`（內容 `friedturtleee.me`）是使用者在 GitHub 上建立的；`astro.config.mjs` 的 `site` 也設成 `https://friedturtleee.me`。
- 用 GitHub Actions 部署時，自訂網域以 repo 的 Settings → Pages 為準，`CNAME` 檔只是紀錄。

- **首頁（一頁式，由上往下捲）**：開頭大標題「Hello, I'm friedturtleee」→ Rating（CF／AtCoder 並排、數字＋走勢圖；下面是 Activity 練習熱力圖）→ Awards（獎項）→ Projects（專案）→ About（關於）→ Blogs（最新三篇）→ 頁尾。導覽列和區塊標題都用英文，內文是中文。
- **`/activity/`**（動態）：每天解了哪些題、打了哪些比賽；熱力圖可以點某一天，可依平台、類型、關鍵字篩選，打開時會抓最新紀錄。
- **`/blog/`**：文章列表（搜尋、標籤篩選）。
- **`/blog/<檔名>/`**：文章頁（目錄、程式碼複製、段落連結、圖片放大、相關文章、更新日期、上一篇／下一篇）。
- **`/rss.xml`**、**`/sitemap.xml`**、**`/404.html`**、**`/search.json`**（快速搜尋的資料）、**`/og.png`** 與 **`/og/<檔名>.png`**（分享預覽圖，建置時產生）。
- **`admin/`**：另一個子專案，**admin.friedturtleee.me 後台**（Cloudflare Worker），管理介面（側欄＋功能模組），個人網站只是 Websites 模組裡的一個網站；和個人網站的建置互不影響。詳見第 9 節與 `admin/README.md`。

使用者偏好（做任何修改前先知道）：

- 繁體中文介面與文件；回覆也用繁體中文。
- 黑白為主、簡潔精緻、動畫流暢但短；不要「一塊一塊」的卡片感，要連續閱讀的感覺；不希望風格太固定（有動態、會呼吸）。
- 這個網站是展示給別人看的：不要放「怎麼看這張圖」之類的說明文字，能用圖示就用圖示（文字留給滑鼠提示和螢幕閱讀器）。不喜歡圓點圖，不需要題目難度。
- 顏色只用在 rating／段位相關的地方；全站強調色＝目前 CF 段位色。
- 文字選取已關閉（輸入框、文章程式碼除外）。

## 2. 技術

| 項目 | 內容 |
|---|---|
| 框架 | Astro 7（靜態輸出），TypeScript |
| Node | 22.23 以上 |
| 套件 | `astro`、`yaml`；開發用 `subset-font`（建置時裁字型）、`katex`（建置時畫公式）、`@astrojs/markdown-satteri`（Astro 內建的 Markdown 處理器，明確列出來才能包一層）。**沒有其他 UI 套件**；動畫、平滑捲動、流體效果都是自己寫的。字型不用 @fontsource（見「字型」） |
| 文章 | Astro content collections（`src/content.config.ts`），Markdown，Shiki 上色（深色 `github-dark-default`／淺色 `github-light-high-contrast`） |
| 部署 | GitHub Actions → GitHub Pages（`withastro/action`） |
| Rating 資料 | GitHub Actions 每 6 小時執行 `scripts/fetch-ratings.mjs`，有變動才 commit `src/data/ratings.json` 並重新部署 |

## 3. 檔案地圖

```
.github/workflows/
  deploy.yml            push 到 master／被呼叫時建置並部署 Pages
  update-ratings.yml    cron 17 */6 * * *：抓 rating 與解題紀錄 → 有變動就 commit → 呼叫 deploy.yml；
  deploy-admin.yml      admin/（或後台外觀的來源檔）有變動時：測試 → 部署後台到 Cloudflare（environment `admin` 的兩個 secret）
scripts/fetch-ratings.mjs  抓 CF（官方 API）與 AtCoder（/users/X/history/json，Heuristic 用 ?contestType=heuristic）；
                        解題紀錄：CF user.status、AtCoder Problems（kenkoooo.com）的 v3/user/submissions 與 resources/problems.json（題名）
integrations/           建置時的處理：font-subset（裁字）、image-size（圖片尺寸）、math（公式）、og-image（分享預覽圖）
src/
  data/                 內容資料（使用者會改的地方）
    profile.yaml        名字、介紹、連結、handles、是否抓 AtCoder Heuristic（技能清單已移除）
    awards.yaml         獎項
    projects.yaml       專案（date＝YYYY-MM 或 YYYY；github＝原始碼、link＝其他連結；舊欄位 demo 仍可用）
    ratings.json        自動產生，不要手改（格式見 lib/types.ts 的 RatingsData）
    solves.json         自動產生，不要手改：解過的每一題（SolvesData）
  content/blog/*.md     文章（frontmatter：title, date, updated, summary, tags, draft）
  content.config.ts     文章欄位定義
  lib/
    types.ts            全站型別（Profile, Award, Project, RatingsData, Platform…）
    data.ts             讀 yaml/json、檢查欄位（格式錯就讓建置失敗）、依日期排序、日期格式化
    words.ts            大標題斷行用：英文單字不拆開、標點跟著前後的字
    contests.ts         所有比賽與解題合在一起（/activity/、快速搜尋、走勢圖共用的網址與漲跌格式）
    ranks.ts            段位與段位色（color＝深色主題、light＝淺色主題）、rankVars()
    blog.ts             getPosts()、readingMinutes()、postUrl()、lastModified()、relatedPosts()、plainText()（搜尋用）
    activity.ts         解題與比賽紀錄的計算（網址、日期、熱力圖深淺、連續天數、比賽當天是哪天）；純函式，建置時和瀏覽器共用
    heatmap.ts          熱力圖在瀏覽器裡的部分（提示框、鍵盤、點選、換資料）
    live.ts             /activity/ 打開時直接向 Codeforces、AtCoder Problems 抓最新紀錄
  layouts/Layout.astro  <head>（主題初始化、motion 開關、OG、RSS、字型預載、強調色）、
                        捲動淡入／離開效果、磁吸按鈕的 script；放 FluidCursor、SmoothScroll
  styles/global.css     所有 token（顏色／字級／間距）、淺色主題、共用元件、動畫基礎、列印樣式
  components/
    Turtle.astro        烏龜圖示（Claude Fable 繪製，currentColor）
    Nav.astro           導覽列（左上角是烏龜圖示，回頁首／首頁）（page="home" 錨點＋scrollspy；page="blog"／"activity" 連回首頁，目前位置固定是 Blogs／Rating）、進度線、滑動底線
    ThemeToggle.astro   深色／淺色切換（預設跟著系統、View Transition 圓形擴散、localStorage、跨分頁同步）
    Hero.astro          首頁大標題（逐字進場、hover、每 9 秒波浪、捲動淡出）
    PageTitle.astro     其他頁面的大標題（同樣效果，可換行）
    Section.astro       首頁區塊外框（逐字進場的 h2）
    CompetitiveProgramming.astro  Rating 區（兩平台並排、Profile 按鈕）
    RatingStats.astro   三個數字（目前／最高 rating 用段位色、參賽場數）
    Stats.astro         一列大數字的共用樣式與數字跑動（RatingStats、Activity 共用；有 icon 時用圖示代替文字標籤）
    Activity.astro      首頁的練習紀錄：三個數字＋熱力圖，點某一天到 /activity/
    Heatmap.astro       熱力圖（首頁和 /activity/ 共用）
    QuickSearch.astro   快速搜尋（Ctrl+K、/、導覽列放大鏡；放在 Nav 裡，每頁都有）
    RatingChart.astro   走勢圖（建置時產生 SVG；捲到時畫出；提示框、鍵盤操作）
    Awards.astro / Projects.astro / About.astro / Footer.astro
    Blogs.astro         首頁的 Blogs 區塊；PostList.astro 文章列表（首頁與 /blog/ 共用）
    Lightbox.astro      文章圖片放大（有圖片的文章才放進頁面，樣式用 is:inline 所以其他文章不會多載入）
    BackToTop.astro     右下角回到頂端
    FluidCursor.astro   WebGL2 滑鼠流體煙霧（CONFIG 在檔案開頭）
    SmoothScroll.astro  滾輪慣性捲動、站內連結緩動、鍵盤捲動
    Icon.astro          內嵌 SVG 圖示
  pages/
    index.astro, activity.astro, 404.astro, rss.xml.ts, sitemap.xml.ts, search.json.ts
    blog/index.astro, blog/[...slug].astro
public/  favicon.svg（黑底白烏龜）, apple-touch-icon.png（180×180）, og.png（分享圖的備用檔；正式的由 integrations/og-image.mjs 產生）, robots.txt
start-dev.cmd           Windows 雙擊啟動 dev server（CRLF）
upload-to-github.cmd    Windows 雙擊上傳：把「Claude outputs」裡的 workflow 移進 .github/workflows（只有第一次），
                        git add -A → commit → pull --rebase → push origin master（CRLF、純 ASCII）
CNAME                   自訂網域 friedturtleee.me（使用者在 GitHub 上建立）
README.md（一行簡介）/ GUIDE.md（使用說明）/ DESIGN.md / HANDOFF.md / CLAUDE.md
admin/                  後台子專案（見第 9 節）；根目錄 tsconfig 已排除它，.gitignore 排除 admin/node_modules、.wrangler、.dev.vars
```

## 4. 重要機制（改之前先看）

### 主題與顏色
- `<html data-theme="dark|light">`，在 `Layout.astro` 的 inline script 裡設定，不會閃爍：localStorage 有 `theme`（`light`／`dark`）就用它，沒有就跟著系統（`prefers-color-scheme`）。`ThemeToggle` 切換時，選的和系統相同就刪掉 `theme`（回到跟著系統），不同才存；沒存時系統改變會即時跟著換。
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
- **換頁**：CSS `@view-transition { navigation: auto }`（Chrome、Edge、Safari 18.2 以上）；主題切換時 `html.theme-vt` 讓換頁動畫不套用、改用圓形擴散。Astro `prefetch`（hover 預載）。

### 獎項
- `awards.yaml` 的 `highlight: true` = 重點獎項（`Awards.astro` 的 `.is-highlight`）：放大標題、強調色結果、左側亮線 `.award-mark`、標題光掃過。
- 光掃過是 `.award-name` 用 `background-clip: text` 的漸層，`background-position` 從 100% 過渡到 0（只在 `html.motion` 且年份群組 `.is-visible` 時）；延遲用 `--reveal-delay` ＋ `--n`（同一年第幾個）。標題文字一定要包在 `.award-name` 裡。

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
- 規則：`$…$` 中間有中文（`\text{}` 以外）就當一般文字；整段只有 `$$…$$` 會置中。後台預覽 `admin/public/math.js`、`ui.js` 的 `isMath` 是同一套規則，改一邊要改另一邊。

### 圖片
- 放在 `public/` 底下，用 `/projects/x.webp`、`/images/blog/x.webp` 引用。`integrations/image-size.mjs` 在建置完成後替站內圖片補上 width／height、延後載入，避免版面跳動。

### 動態頁（/activity/）與熱力圖
- 資料先內嵌在頁面裡（`solves.json`、`ratings.json`），`live.ts` 再補上最新的（暫存 5 分鐘在 sessionStorage）。抓不到就維持內嵌的資料，頁面照常。訪客的瀏覽器會直接連到 codeforces.com 和 kenkoooo.com。AtCoder 的 rating 和題名不開放跨網站讀取，所以新的 AtCoder 題目先只顯示題號，rating 等 GitHub Actions 更新。
- CF 的比賽日期是 rating 更新的時間，常常已經是隔天；`placeContests()` 用「往前三天內第一次解出這場題目的那天」當比賽日。
- 熱力圖的「今天」是訪客打開網頁那一刻的台北日期，不是建置日期。深淺門檻在 `heatLevel()`（1、3、5、7 題）。
- 清單用 DOM API 建立（題名來自外部，不要用 innerHTML），一次放 20 天，捲到底再接著放。篩選條件寫進網址：`?d=日期&p=平台&t=solve|contest&q=關鍵字`。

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

### 專案與按鈕
- 專案全部直接展開（不用 `<details>`），GitHub／Link 用全站共用的 `.pill-btn`（`global.css`，Rating 的 Profile 也用它）。
- 按鈕的 `aria-label` 要以畫面上的文字開頭（例如「GitHub：專案名（開新分頁）」），否則 axe 會報 label-content-name-mismatch。

### 字型與效能（2026-12-21 依 Lighthouse 報告優化）
- 原始字型在 `fonts/`：`noto-sans-tc-common.woff2`（Noto Sans TC，Big5 常用字 5401＋符號＋日文假名＋當時網站用到的字，可變字重 400–700，1.6 MB）、`jetbrains-mono-latin.woff2`（拉丁字母，400–700，16 KB），授權 OFL（`fonts/OFL-*.txt`）。
- `integrations/font-subset.mjs`：建置完成後掃 dist 所有 html／js／css／xml 的文字，用 `subset-font` 裁字，存成 `dist/fonts/<名稱>.<hash>.woff2`，再把 html／css 裡的 `/fonts/noto-sans-tc.woff2`、`/fonts/jetbrains-mono.woff2` 換成有 hash 的網址。開發模式由 middleware 直接提供原始字型。裁字失敗或沒裝 `subset-font` 時改用原始字型（網站照常、只是比較大）。
- `@font-face` 寫在 `global.css` 最上面；`Layout.astro` 預載兩個字型。
- `astro.config.mjs`：`build.inlineStylesheets: 'always'`（CSS 內嵌，沒有阻擋畫面的 CSS 請求）。
- 進場動畫（逐字、`[data-reveal]`）只動 opacity／transform，不用 filter（Lighthouse 的 non-composited animations）。離開效果（捲動時 inline filter blur）保留。
- 流體效果第一次移動滑鼠才初始化 WebGL（開頁不再有約 100ms 的長任務）。
- 結果（Lighthouse 行動版，本機）：97 分、FCP 1.5s、TBT 0、CLS 0；首次載入約 156 KB（原本約 885 KB）。LCP 2.4s 主要是 rating 數字的進場動畫（刻意的），要再快只能讓第一個畫面的內容不做進場動畫，等使用者決定。
- 快取：GitHub Pages 固定 10 分鐘，不能改。要長效快取得讓 Cloudflare proxy 網站並設 Cache Rule，或把網站搬到 Cloudflare 託管；字型縮小後效益不大，尚未處理。
- 寫到常用字以外的罕見字：那個字會用系統字型。要納入就用 fontTools 重新產生 `fonts/noto-sans-tc-common.woff2`（步驟見 `fonts/README.md`）。

### Rating 資料
- 型別：`src/lib/types.ts` 的 `RatingsData`。CF unrated 帳號 rating＝0、沒有 rank，元件用 `contests.length === 0` 判斷。
- 解題紀錄在 `src/data/solves.json`（型別 `SolvesData`）：`{ codeforces: { handle, days }, atcoder: { handle, days } }`，`days` 是「日期 → [[題目代號, 題名, 比賽代號?], …]」，一天一行。每題只算第一次 AC 的那一天（台北時間）。AtCoder 的比賽代號和題目代號推得出來的一樣時省略。
- AtCoder Problems 題名清單裡的 `problem_index` 不可靠（abc288_a 標成 B），題號一律從題目代號最後一段取。題名清單 1 MB 以上，有新題目時才下載。
- 解題紀錄抓失敗、題數比原本少時保留舊的（換帳號時不沿用），也不影響腳本的結束代碼。`update-ratings.yml` 會 commit `ratings.json` 和 `solves.json` 兩個檔案。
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

## 7. 待辦／還沒做的

- [ ] 使用者要換成自己的內容：`profile.yaml`（about 還是「TODO」）、`projects.yaml`（還是「範例」）、兩篇範例文章。`awards.yaml` 已是真實獎項（2026-12-22 用後台填的）。
- [x] 部署已正常：2026-12-21 使用者用 `upload-to-github.cmd` 上傳（commit 5a1d2c3「Update site」，含 workflows），friedturtleee.me 已是新網站（Pages Source = GitHub Actions）。
- [x] **後台已上線**：使用者完成設定並部署，2026-12-22 已用它改過獎項。之後改 `admin/` 的程式，push 到 master 就會自動部署（見下一項）。
- [ ] 後台之後的功能：使用者說會管理「其他所有網站」並加其他功能（目前的模組：Websites、Deployments、System）。加網站＝在 `admin/src/modules/site-content/sites.ts` 加一筆＋讓 token 能存取那個 repo；加功能＝新模組（見第 9 節）。
- [x] **後台自動部署**：使用者已設定好 environment `admin` 的兩個 secret，2026-12-22 21:50 第一次執行（commit fb944c1）就成功部署，線上已確認是新版。個人網站的 deploy.yml 目前任何 push 都會重建（含只改 admin/ 的時候），無害，要省時間可加 `paths-ignore: ['admin/**']`（`.github/` Claude 寫不進去，要使用者自己改或透過 upload 流程）。
- [x] 文章的數學公式（KaTeX）：2026-12-22 完成。
- [ ] `atcoderHeuristic` 目前關閉（使用者有 Heuristic rating，暫定 490）。

## 8. 變更紀錄

> 新的寫在最上面。格式：日期｜改了什麼｜動到哪些檔案。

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
- **顏色與字型和網站共用**：`wrangler.jsonc` 的 `build.command` 在 dev／deploy 前執行 `admin/scripts/sync-site.mjs`，從網站原始碼產生 `public/gen/`（gitignore）：`tokens.css`（`global.css` 的 @font-face、:root、淺色主題、手機尺寸，加上目前段位色）、兩個字型（完整常用字，不裁字）、KaTeX。`app.css` 是後台自己的版面、字級與密度（`--side-w`、`--fs-ui`…），顏色與字型用網站的 token（`--c-*`、`--f-*`）；不用強調色（段位色），只有文章預覽例外。改了 `global.css` 的結構（例如 `:root` 的寫法）時，這個腳本找不到會直接讓部署失敗並說明。

**安全**（任何修改都不能弱化這些）
1. Google 登入（`src/auth.ts`）：`/auth/login` 產生 state、nonce、PKCE（S256）放進簽章 cookie `__Host-admin_oauth`（10 分鐘）→ Google → `/auth/callback` 核對 state、用 code＋client secret＋verifier 換 ID token → jose 驗 ID token（Google JWKS、RS256、issuer accounts.google.com、audience＝GOOGLE_CLIENT_ID、必要 claims exp/iat/sub/email/nonce）、nonce、`email_verified === true`、email 白名單 ALLOWED_EMAILS → 發 session cookie `__Host-admin_session`（HMAC(SESSION_SECRET, "session|"+body) 簽章、12 小時、HttpOnly、Secure、SameSite=Lax）。沒有任何由使用者決定的轉址目標（登入後一律回 `/`）。
2. 每個請求都驗 session cookie（簽章、到期、白名單重新檢查）。沒登入：頁面 302 到 `/auth/login`、API 回 401。不用登入的只有 `/auth/*` 和 `src/index.ts` 的 `PUBLIC_FILES`（登入頁要用的樣式、圖示、字型，都是確切路徑、不含資料；不要改成前綴比對）。任何 `/api` 請求只要帶了 `Sec-Fetch-Site` 且不是 same-origin 就 403（包含 GET，避免別的網站消耗 GitHub API 額度）。登出是 `POST /api/logout`（有 CSRF 檢查）清 cookie；session 是無狀態的，換 `SESSION_SECRET` 會讓所有登入失效。
3. 寫入請求（POST/PUT/PATCH/DELETE `/api/*`）：Origin 必須是 ADMIN_ORIGIN、Sec-Fetch-Site（有的話）必須 same-origin、Content-Type 必須 JSON、`X-CSRF-Token` 必須等於 HMAC(SESSION_SECRET, csrf|email|sub|iat)（綁在這次登入）。介面從 `GET /api/session` 拿 token。
4. GitHub：fine-grained token（Wrangler secret `GITHUB_TOKEN`），只會送到 https://api.github.com（`GITHUB_API_BASE`、`GOOGLE_TEST_BASE` 只接受本機位址，給測試的假 GitHub／假 Google 用），只能改 `sites.ts` 設定裡的檔案；文章檔名限 `[a-z0-9-]`；用檔案 sha 防止覆蓋別處的修改（409）。commit 訊息一律 `admin: ` 開頭；不指定 author（用 token 擁有者、遵守 GitHub 隱藏 email 設定）。
5. `http://` 一律 301 轉到 `https://`（本機除外）。每次登入成功／失敗都 `console.log` 一行 JSON（`event: admin-login`、email、IP、國家），`wrangler.jsonc` 開了 `observability`，在 Cloudflare 的 Workers Logs 可以查（保留 3 天）。所有回應：CSP（只允許 'self'，img 另外允許 data:、blob: 和 `AdminModule.imageOrigins` 列出的自己的網站，不能用 inline script/style）、`frame-ancestors 'none'`、nosniff、HSTS。快取：API、頁面、登入流程 no-store；介面的 js／css 是 `private, no-cache`（每次都要向 Worker 確認，登出就拿不到）；只有字型存 7 天。
6. 本機開發捷徑要同時符合：建置時常數 `__DEV__`（`wrangler.jsonc` 的 `define` 是 false，只有 `npm run dev` 用 `--define __DEV__:true`）、`.dev.vars` 有 `DEV_AUTH_EMAIL`、網址是 localhost。`npm run dev` 用 `--infer-origin-from-routes=false` 保留真實網址，所以 DNS rebinding（別的網域解析到 127.0.0.1）送來的請求會被擋。**不要改回 `--local-upstream`**：它會把任何 Host 都改寫成 localhost，安全審查實測可被 DNS rebinding 利用。
7. 機密（GOOGLE_CLIENT_SECRET、SESSION_SECRET、GITHUB_TOKEN）只用 `wrangler secret put` 設定；`GOOGLE_CLIENT_ID`、`ALLOWED_EMAILS`、`ADMIN_ORIGIN` 不是機密，寫在 `wrangler.jsonc`，絕不進 repo；`.dev.vars` 已 gitignore。repo 公開沒問題（安全不靠藏程式碼）。

8. 圖片上傳（`uploads.ts`）：只收 WebP／PNG／JPEG，看檔案開頭判斷、不看副檔名；**不收 SVG**（放上網站會變成 XSS）；上限 1.5 MB；檔名只留 `a-z0-9-` 加內容雜湊，只能寫進 `sites.ts` 設定的 `uploads.dir`；commit 訊息加 `[skip ci]`，不單獨觸發部署。
9. 歷史版本是唯讀 API（commit 要是完整 40 碼 sha）；「復原」＝把舊內容載入畫面，再走正常存檔流程。

**模組（功能）架構**
- 伺服器：`src/modules/<id>/` 實作 `AdminModule`（`src/modules/types.ts`：id、name（英文）、icon、`routes(router)`），在 `src/modules/index.ts` 註冊；API 自動掛在 `/api/m/<id>/…`。
- 介面：`public/modules/<id>.js` export `mount(el, app, route, alive)`；選用 `nav`（側欄底下的項目）、`overview`、`attention`（需要處理的事）、`search`、`commands`。`app` 提供 `api()`（自動帶 CSRF）、`toast()`、`confirm()`、`setDirty()`、`navigate()`、`setCrumbs()`、`setNavInfo()`（側欄的筆數與狀態）、`onSave()`、`onLeave()`、`dock`…。網址 `#/m/<id>/…`。
- 介面檔案：`app.js`（路由、API、總覽、離開提醒；開頭的註解是模組介面的完整說明）、`shell.js`（側欄、頂列、手機抽屜、深淺色；不知道有哪些功能，內容都由模組提供）、`palette.js`（Ctrl+K）、`ui.js`（元素、頁首、表格、圖示、toast、Markdown 預覽）、`drafts.js`（沒存的內容暫存在 localStorage，14 天）、`upload.js`（圖片在瀏覽器縮到 1600px、轉 WebP，順便去掉 EXIF）、`modules/site-content/{shared,form,list,posts,markdown}.js`（`markdown.js`＝內文工具列與快捷鍵，指令都是純函式，改規則時同步改 `test/run.mjs` 的「Markdown 工具」測試）。清單的 `<li>` 是固定的，重排時只搬動 DOM，焦點和表單內容不會掉。
- **不能弄丟使用者內容的規則**（2026-12-22 審查後訂的，改介面時要守住）：表單只回報「有動過的那個欄位」，沒動過的照原樣送回；設定以外的 YAML 欄位原樣保留；有草稿時先選「接著改／丟掉」，選之前編輯區是 `inert`；草稿只在存檔成功、捨棄成功或確認離開後才刪，關分頁和登入過期時會重寫一份；載入歷史版本前若有未儲存的變更要先問；`await` 之後要確認畫面還在（`isConnected`）才動狀態；插入圖片只能插進內文。
- Deployments（`deployments`）讀 `SITES` 裡每個 repo 的 Actions 紀錄；System（`system`）讀 `/rate_limit`（到期日在 `github-authentication-token-expiration` 標頭，GitHub 沒給就顯示沒有）。兩個都只讀；System 的機密只回報有沒有設定，不能回傳內容。token 沒有 Actions 寫入權限，所以後台不能重跑工作，不要為了這個加大權限。
- Websites（`site-content`；id 不要改，草稿和書籤都用它）：`sites.ts` 設定每個網站的 repo 與可編輯的集合；集合類型 `yaml-list`（獎項、專案）、`yaml-object`（個人資料，只改列出的欄位、保留註解）、`markdown-folder`（文章，frontmatter＋內文）。欄位類型見 `schema.ts`，伺服器端驗證在 `validate.ts`，YAML 讀寫（保留開頭註解、同行註解）在 `yamlio.ts`。文章列表用 GitHub GraphQL 一次讀完（失敗時改成一篇一篇讀、最多 40 篇）。部署狀態只看 `sites.ts` 的 `deployWorkflow`。
- **個人網站的資料格式改了（例如 awards.yaml 加欄位），要同步改 `sites.ts` 的欄位設定**，以及 `admin/test/fixtures/` 的範例檔。

**測試**：`cd admin && npm test`（假 GitHub＋假 Google＋兩個本機 Worker：一個本機登入、一個和正式版一樣 `__DEV__=false` 走完整的 Google 登入流程；220 多項，包含日期排序、歷史版本、圖片上傳、偽造／過期／別人的 ID token、state／nonce／PKCE 攻擊、code 重放、竄改 session cookie、CSRF、DNS rebinding、跨站請求、路徑攻擊、衝突）。2026-12-21 有獨立的安全審查 subagent 看過 admin（第一次：Access 版本，修正了 DNS rebinding 等問題；第二次：Google 登入版本；第三次 2026-12-22：改版後，沒有安全漏洞，修正了 10 個會弄丟或寫錯內容的操作順序）。`npm run typecheck`。介面用 Playwright＋axe 檢查時要 `bypass_csp=True` 才能注入 axe。
