# 使用說明

friedturtleee 的個人網站：一頁式、深色、黑白配色。用 [Astro](https://astro.build) 建置，部署在 GitHub Pages。

網址：https://friedturtleee.me（https://friedturtleee.github.io 會自動轉址過去）

> 要接手或修改這個專案，先看 [`HANDOFF.md`](HANDOFF.md)。

## 網站內容

由上往下捲動依序是：

- **開頭**：「Hello, I'm friedturtleee」大標題
- **Rating**：Codeforces 與 AtCoder 並排，顯示目前 rating、最高 rating、參賽場數與歷史曲線（自動更新），右上角連到個人頁面
- **Activity**：所有 judge 合併的解題熱力圖（Codeforces、AtCoder、TIOJ、NTUCPC、Sprout、CSES、ZeroJudge、DOJ、CodeChef、DMOJ、yukicoder、LeetCode，有紀錄的才會出現）；一次看一整年，拖上面的時間條可以看任何一段（例如 2025 年中到 2026 年中），點年份會跳到那一年；右邊可以切換顏色代表難度或解題數；點某一天到 `/activity/`，看那天解了哪些題、打了哪場比賽，也可以依平台、類型、關鍵字篩選。打開動態頁時會直接抓 Codeforces 和 AtCoder 最新的紀錄，其他的每 6 小時更新
- **快速搜尋**：按 `Ctrl+K` 或 `/`（或導覽列的放大鏡），搜尋文章內文、專案、獎項，也能跳到區塊、切換主題
- **深色／淺色主題**：導覽列右上角切換，會記住選擇
- **滑鼠流體效果**：移動滑鼠時內容後方出現淡淡的白色煙霧（淺色主題為深灰），停下後淡去（參數在 `src/components/FluidCursor.astro` 的 `CONFIG`）
- **平滑捲動與動態**：滾輪慣性捲動、首頁大標題逐字進場、內容淡入，其他地方盡量不動；全部細節見 `DESIGN.md`；系統設定「減少動態效果」時全部關閉
- **獎項**：依年份排列的時間軸
- **專案**：依日期由新到舊，每個專案一張縮圖和一句話，加上 Demo／Link／GitHub／Download 按鈕；點進去是專案頁（`/projects/資料夾名稱/`），有互動模塊、說明、成果圖片和影片、檔案下載
- **關於**：自我介紹
- **Blogs**：最新三篇文章，點「所有文章」進入 `/blog/` 文章列表（可搜尋、依標籤篩選）；每篇文章有自己的頁面（`/blog/檔名/`），附目錄、程式碼複製按鈕、圖片點擊放大、相關文章、上一篇／下一篇，貼連結時有自己的預覽圖；RSS 在 `/rss.xml`

## 目錄結構

```
src/
  content/blog/      部落格文章（一篇一個 .md 檔）
  content.config.ts  文章欄位定義（標題、日期、摘要、標籤）
  data/
    profile.yaml     個人資料、競程 handle、連結
    awards.yaml      獎項清單
    projects.yaml    專案清單
    ratings.json     rating 與比賽紀錄（由腳本自動產生，不要手動改）
    solves.json      解過的每一題（由腳本自動產生，不要手動改）
    imports/         自己匯出的解題紀錄（例如 cses.json）
  components/        各區塊元件
  layouts/           頁面外框
  lib/               型別、資料讀取、段位色
  pages/index.astro  首頁
  pages/blog/        文章列表（index.astro）與文章頁（[...slug].astro）
  pages/projects/    專案頁（[slug].astro）
  pages/activity.astro  動態頁（每天的解題與比賽）
  pages/404.astro    找不到頁面
  styles/global.css  全站樣式變數
public/              靜態檔案（favicon…）
  projects/<專案>/   每個專案的縮圖、成果圖片和影片、給人下載的檔案
scripts/
  fetch-ratings.mjs  抓取 Codeforces / AtCoder 的 rating 與各個 judge 的解題紀錄
integrations/        建置時的處理：字型裁字、專案縮圖、圖片尺寸、數學公式、分享預覽圖
.github/workflows/
  deploy.yml         推送到 master 時自動部署
  update-ratings.yml 每 6 小時自動更新 rating
DESIGN.md            設計規範（配色、字體、間距、元件）
HANDOFF.md           交接文件（現況、檔案地圖、重要機制、待辦、變更紀錄）
PROJECT-PACK.md      提示詞：貼給其他專案的 AI，讓它把專案整理成一份 zip（見「放專案」）
CLAUDE.md            給 Claude 的工作規則（每次修改都要更新 HANDOFF.md）
```

## 本機開發

需要 Node.js 22.23 以上。

```bash
npm install          # 安裝套件
npm start            # 開發伺服器並自動開啟瀏覽器，網址 http://localhost:4321
npm run dev          # 同上，但不自動開瀏覽器
npm run build        # 建置到 dist/
npm run preview      # 預覽建置結果
npm run fetch-ratings  # 手動抓一次最新 rating 與解題紀錄，寫入 src/data/
npm test             # 測試抓取腳本（不連網路）
```

Windows PowerShell 如果出現「已停用指令碼執行」的錯誤，把 `npm` 換成 `npm.cmd` 即可，例如 `npm.cmd start`。也可以直接雙擊專案裡的 `start-dev.cmd`。

## 修改內容

最簡單的方法是用後台 <https://admin.friedturtleee.me>，所有內容都可以在那裡改，不用碰檔案。後台的說明見 [`admin/README.md`](admin/README.md)。

也可以直接改檔案：內容都在 `src/data/`，改完存檔、上傳就好，不用動程式碼。

- **個人資料**：`profile.yaml`。`handles` 是各個 judge 的帳號，在後台的 Profile 頁從選單選 judge 再按「新增」就可以加；刪掉帳號後，下次自動更新會把那個 judge 的題目從網站拿掉；`atcoderHeuristic: true` 會一併抓 AtCoder Heuristic rating。
- **新增獎項**：在 `awards.yaml` 照現有格式加一筆。`level` 可填 `international`、`national`、`regional`、`school`；`type` 填 `contest`（競程，藍色）或 `project`（專案，紅色；黑客松、專題競賽這類）。網站會依日期自動排序。
- **新增專案**：看下面的「放專案」。
- 欄位漏寫或格式錯誤（例如獎項沒有日期）時，建置會失敗並說明是哪一筆，網站維持上一版。

### 加入 CSES 的解題紀錄

CSES 要登入才看得到解了哪些題，所以不能自動抓，要自己匯出。全部在後台的 [Activity](https://admin.friedturtleee.me/#/m/site-content/personal/solves) 頁做：

1. 按「複製腳本」。
2. 用同一個瀏覽器登入 [cses.fi](https://cses.fi)，按 `F12` 打開 Console，貼上，按 Enter。Chrome 第一次會擋貼上，照它的提示輸入 `allow pasting` 再貼一次。一題大約一秒，跑完會自動複製結果（也會下載一份 `cses.json`）。
3. 回到後台按「貼上結果」（或直接按 `Ctrl+V`、把 `cses.json` 拖進來），看過預覽再按「匯入」。

第一次匯入前，找一題記得日期的對一下。差一天的話，換掉「網站上的時間是」就好，不用重跑。之後解了新題目，再做一次同樣的步驟：腳本只會查新的題目。

### 加入 ZeroJudge 的解題紀錄

和 CSES 一樣要登入才看得到。在後台的 Activity 頁找到 ZeroJudge 那一區：按「複製腳本」→ 登入 [zerojudge.tw](https://zerojudge.tw/) 後按 F12 打開 Console，貼上、按 Enter，再輸入你的帳號 → 回後台按「貼上結果」，看過沒問題再按「匯入」。之後想更新就再做一次，每次都會整份重抓。

### 題目難度

首頁和 `/activity/` 的熱力圖可以用難度上色（那天最難的一題），Codeforces 和 AtCoder 合在一起，難度來自 [clist](https://clist.by/)。clist 要免費的金鑰，設定一次就好；還沒設定前只會顯示解題數。

1. 在 clist.by 註冊、登入，到 [API 說明頁](https://clist.by/api/v4/doc/)找到自己的金鑰。
2. GitHub repo 的 Settings → Secrets and variables → Actions → New repository secret：名稱 `CLIST_API_KEY`，內容是 `帳號:金鑰`。金鑰不要寫進任何檔案。
3. 在 `.github/workflows/update-ratings.yml` 的 `Fetch ratings` 步驟，`run: npm run fetch-ratings` 下面加上（和 `run` 對齊）：

   ```yaml
        env:
          CLIST_API_KEY: ${{ secrets.CLIST_API_KEY }}
   ```

4. 到 Actions 手動跑一次 Update ratings。clist 每分鐘只能問 10 次，第一次會多花幾分鐘。

### 放專案

一個專案＝`projects.yaml` 的一筆文字＋`public/projects/` 底下的一個資料夾。**檔案丟進資料夾就會出現在網站上**，不用登記，也不需要資料庫。

在後台的 [Projects](https://admin.friedturtleee.me/#/m/site-content/personal/projects) 就能做完：

- **新的專案**：按「新增專案」，填名稱、資料夾名稱（也是網址 `/projects/名稱/`）和一句話介紹，把圖片、影片、要給人下載的檔案拖進「檔案」，按「儲存」。
- **AI 整理好的 zip**：按「匯入 zip」，看過內容再按「儲存」。怎麼讓 AI 整理，見下面。
- **檔案**：點檔名可以改名；右邊的圖示是當成縮圖、放進說明、刪除。說明和互動模塊用到的檔名會跟著改。
- **網頁作品**：按「放網頁作品」，選建置好的資料夾（裡面有 `index.html`）。
- **互動模塊**：在表單裡加程式碼、導覽圖或前後對照。導覽圖直接在圖上點位置。

文字和檔案會一起變成一次修改，沒按「儲存」之前網站不會變。照片和影片裡的拍攝地點會先拿掉。後台一個檔案最大 50 MB。

檔案放進去之後會變成什麼：

| 放什麼 | 網站上會變成 |
|---|---|
| `cover.png`（或 `.jpg`、`.webp`、`.gif`） | 首頁的縮圖。沒有就用第一張圖 |
| 其他圖片 | 成果展示，照檔名排序。檔名有中文就會變成圖片下面的說明，例如 `01-主畫面.png` → 「主畫面」 |
| `.mp4`、`.webm` | 可以播放的影片。第一支放在專案頁最上面，縮圖當封面。有兩支以上時檔名加編號（`01-操作示範.mp4`），沒有編號的中文檔名會照筆畫排 |
| `demo/index.html` | 可以直接玩的網頁作品，多一個 Demo 按鈕。整個 `demo` 資料夾原樣放上網 |
| `.zip`、`.pdf`、`.exe`… | 給人下載，會顯示檔名和大小 |

**不用後台，直接改檔案也可以**：建立 `public/projects/my-app/`，把檔案放進去；在 `projects.yaml` 加一筆，`slug` 填資料夾名稱；再雙擊 `upload-to-github.cmd` 上傳。

```yaml
- name: 專案名稱
  slug: my-app
  date: 2026-12
  summary: 一句話說明在做什麼（首頁只顯示這句）
  description: |
    專案頁的說明，可以用 Markdown。
    資料夾裡的圖直接寫檔名：![主畫面](01-主畫面.png)
  tags: [Python, Discord API]
  github: https://github.com/…
  link: https://…
```

**互動模塊**（選用）：用後台編輯，或在 `projects.yaml` 的那一筆加 `modules`，會放在大圖和說明中間。三種可以混著用，照順序排：

```yaml
  modules:
    - type: code              # 程式碼：按執行看結果，點結果標出是哪幾行
      title: 試試看
      files:
        - name: main.cpp      # 好幾個檔案時，檔名是上面的按鈕
          lang: cpp
          info: ~O(n)         # 按鈕旁邊的小字，可以不寫
          code: |
            int main() {
              return 0;
            }
          cases:              # 結果要自己寫好，網頁不會真的執行
            - name: "#1"
              badge: AC
              tone: good      # good 綠、warn 橘、bad 紅
              info: 31 ms
              text: 一句說明
              marks: [{ line: 2, text: 接在這一行後面的字 }]
              output: { Expected: "1", Output: "1" }
    - type: tour              # 導覽圖：點圖上的點，放大並說明
      title: 畫面導覽
      image: 01-主畫面.png     # 資料夾裡的檔名
      points:
        - { x: 20, y: 50, title: 搜尋, text: 一句說明 }   # x、y 是離左邊、上面幾 %；zoom 可以指定放大幾倍，預設 2
    - type: compare           # 前後對照：兩張一樣大的圖，拖曳中間的線
      before: 舊版.png
      after: 新版.png
      labels: [舊版, 新版]
```

**讓 AI 幫忙整理**：在後台的 Projects 按「複製提示詞」（就是 [`PROJECT-PACK.md`](PROJECT-PACK.md)），貼給你其他專案的 AI（例如 Claude Code），它會整理出一份 `project-pack-<slug>.zip`。再到後台按「匯入 zip」。一個專案一份 zip。

不要的專案，在後台刪除就好，資料夾會一起刪掉。刪錯了，用標題下面的「歷史版本」載入之前的版本再儲存，文字和檔案都會回來。自己改檔案的話，`projects.yaml` 的那一筆和 `public/projects/` 裡同名的資料夾都要刪。

要注意的：

- 縮圖用 16:10 左右的橫圖最好看（例如 1600×1000）。直的手機截圖也可以，會完整顯示。原始截圖直接放就好，網站會自動縮小；點開時才看原圖。
- 想讓人下載整個資料夾，先壓縮成一個 zip。
- 網頁作品一定要放在 `demo/` 裡面。`index.html` 直接放在專案資料夾最上層會取代專案頁，所以建置會停下來，上傳腳本也會先擋。作品裡的檔案要用相對路徑（`./main.js`，不是 `/main.js`）。
- 上傳時如果出現 `Not uploaded, because a .gitignore skips it`，代表那個檔案不會上線。通常是作品裡自帶的 `.gitignore`，刪掉再上傳一次就好。
- 改 `slug` 之後舊的網址會失效。用後台改時資料夾會一起搬；自己改檔案的話，資料夾也要一起改名。
- 線上分大小寫：說明裡寫的檔名和資料夾裡的盡量完全一樣。
- **單一檔案不能超過 100 MB**（GitHub 的限制；後台是 50 MB），上傳腳本會先擋下來。更大的檔案放 [GitHub Releases](https://docs.github.com/repositories/releasing-projects-on-github) 或雲端硬碟，再把網址填在 `link`。整個網站加起來建議不超過 1 GB。
- repo 是公開的：放進去的檔案任何人都看得到，刪掉之後在 git 紀錄裡還是找得到。不要放密碼、金鑰或別人的個資。
- 後台不收 SVG（可以夾帶程式），先存成 PNG；網頁作品裡的不受影響。
- `date` 寫 `YYYY-MM` 或年份：由新到舊排序，日期相同的照檔案裡的先後順序，沒寫日期的排在最後。

### 寫部落格文章

在 `src/content/blog/` 新增一個 `.md` 檔，檔名就是網址（例如 `my-first-post.md` → `/blog/my-first-post/`，建議用英文和 `-`）。開頭寫：

```markdown
---
title: 文章標題
date: 2026-12-21
summary: 列表上顯示的一兩句摘要
tags: [心得, Codeforces]
draft: false   # 改成 true 就不會出現在網站上
updated: 2027-01-05   # 選填：大幅修改後的日期，會顯示在文章開頭
---

這裡開始是內文，用一般的 Markdown 語法。
程式碼用三個反引號包起來並寫語言（例如 cpp），會自動上色。
```

數學公式：行內寫 `$O(n \log n)$`；自己一段的 `$$ … $$`（同一行或分三行都可以）會置中放大。語法是 LaTeX，支援的指令見 [KaTeX 文件](https://katex.org/docs/supported.html)。公式裡要寫中文就放在 `\text{…}` 裡。兩個 `$` 中間有中文時（`$5 元到 $10`）會當成一般文字；其他情況金額的錢字號寫成 `\$`，才不會被當成公式。公式打錯時文章會用紅字顯示原文，建置的 log 會說是哪一條。表格裡的公式不能直接寫 `|`，改用 `\mid` 或 `\lvert`。

文章會依日期自動排序，首頁顯示最新三篇。現在的兩篇是範例，可以直接刪掉。

## 部署

### 第一次部署前

到 GitHub repo 的 **Settings → Pages → Build and deployment → Source**，選 **GitHub Actions**。

之後每次推送到 `master` 都會自動建置並部署。

### 上傳

雙擊專案裡的 `upload-to-github.cmd`：會把所有變更 commit 並推送到 `master`（第一次執行時，也會把 `Claude outputs` 裡的兩個 workflow 檔移進 `.github/workflows/`）。也可以在 PowerShell 指定 commit 訊息：

```powershell
.\upload-to-github.cmd "更新獎項"
```

上傳前會先檢查 `public/`：有超過 100 MB 的檔案，或專案資料夾最上層有 `index.html` 時會停下來說明，什麼都不會上傳。接著抓 GitHub 上的新內容（例如用後台改的）合併。如果同一個地方兩邊都改過，腳本會列出檔案並停下來：什麼都不會上傳，你的修改已經存成本機的 commit，照畫面上的步驟處理完再執行一次就好。檔案被別的程式開著、或執行途中又存了檔時也會停下來說明，關掉或存好後再執行一次。

### Rating 自動更新

`update-ratings.yml` 每 6 小時執行一次：

1. 執行 `scripts/fetch-ratings.mjs`，從 Codeforces API 和 AtCoder 抓取最新 rating 與比賽歷史，以及各個 judge 解過的每一題（AtCoder 官方沒有提供提交紀錄，用的是 [AtCoder Problems](https://kenkoooo.com/atcoder/) 的公開 API；TIOJ、NTUCPC、Sprout 讀公開的網頁；LeetCode 只公開最近 20 題，所以是慢慢累積的）。每題只算第一次 AC 的那一天，以台北時間分日。
2. 如果 `src/data/` 的 `ratings.json` 或 `solves.json` 有變化，就以 `github-actions[bot]` 身分 commit 並 push。
3. 有變化時接著重新部署網站。上次推送了資料但部署失敗時，這次就算沒有變化也會補部署。

某個平台抓取失敗時會沿用舊資料，網站不會壞掉；解題紀錄抓不到也只是沿用舊的，不影響 rating；所有平台都失敗時 workflow 會留下警告，但不會變紅燈。

**手動觸發**：到 repo 的 **Actions** 頁面 → 左側選 **Update ratings** → **Run workflow**。

> **注意**：公開 repo 如果 60 天內沒有任何活動（commit 等），GitHub 會自動停用排程 workflow。只要有解題或比賽 rating 變動就會有自動 commit，但如果長時間都沒有，記得到 **Actions → Update ratings** 重新啟用（Enable workflow）。
