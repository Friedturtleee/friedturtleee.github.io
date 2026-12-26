# admin.friedturtleee.me 後台

friedturtleee 的管理後台，跑在 Cloudflare Worker 上。它由一個個功能模組組成，個人網站只是其中一個模組管理的一個網站：

| 模組 | 內容 |
| --- | --- |
| Websites | 管理的網站。目前有個人網站（https://friedturtleee.me）：獎項、專案（含圖片、影片、下載檔案和互動模塊）、文章、解題紀錄、個人資料。按下儲存，後台會透過 GitHub API 在 repo 建立一個 commit，網站的 GitHub Actions 接著自動重新部署 |
| Deployments | 所有網站的自動工作（部署、更新 rating…）成功或失敗、花了多久 |
| System | GitHub token 到期日與連線、登入設定、這台電腦的草稿 |

要管理其他網站或加新功能，都在這個 Worker 裡擴充（見第 6 節）。

## 目錄

1. [運作方式](#1-運作方式)
2. [安全設計](#2-安全設計)
3. [第一次設定](#3-第一次設定)
4. [日常使用](#4-日常使用)
5. [本機開發與測試](#5-本機開發與測試)
6. [擴充：加網站、加功能](#6-擴充加網站加功能)
7. [疑難排解](#7-疑難排解)
8. [維護](#8-維護)

## 1. 運作方式

```
瀏覽器 ─► https://admin.friedturtleee.me
            │
            ▼
         Cloudflare Worker（這個資料夾）
            ├ ① 沒登入：/auth/login → Google 登入頁 → 回到 /auth/callback
            │   Worker 向 Google 換 ID token 並驗證，只放行 friedturtleee@gmail.com，
            │   再發一個 12 小時的 session cookie
            ├ ② 其他請求：先驗 session cookie（簽章、到期、email 白名單）
            ├ ③ API 請求檢查來源；會改資料的請求再檢查 Origin＋CSRF token
            └ ④ 用 GitHub token 呼叫 GitHub Contents API ─► 在 repo 建立 commit
                                                              │
                         GitHub Actions 建置並部署網站 ◄──────┘
                                     ▼
                         https://friedturtleee.me 約 1–2 分鐘後更新
```

| 位置 | 內容 |
| --- | --- |
| `wrangler.jsonc` | Worker 設定：網址、Google Client ID（`GOOGLE_CLIENT_ID`）、允許的 email（`ALLOWED_EMAILS`） |
| `src/index.ts` | 入口：登入流程（`/auth/*`）→ session 檢查 → API／靜態檔案 → 安全標頭 |
| `src/auth.ts` | Google 登入（OpenID Connect）、session cookie、本機開發登入、CSRF token |
| `src/lib/github.ts` | GitHub API（讀檔、寫檔、刪檔、修改紀錄、部署紀錄） |
| `src/modules/` | 功能模組。`site-content/`（Websites，網站清單在 `site-content/sites.ts`）、`deployments/`、`system/` |
| `public/` | 介面（純 HTML/CSS/JS，不用建置）。`app.js` 路由、API、總覽；`shell.js` 側欄、頂列；`theme.js` 深淺色；`palette.js` 搜尋面板；`ui.js` 元件；`drafts.js` 草稿、`upload.js` 圖片壓縮；模組介面在 `public/modules/<id>.js`；`auth.css` 是登入相關小頁面的樣式 |
| `scripts/sync-site.mjs` | 從個人網站的原始碼產生 `public/gen/`（字型、顏色、公式樣式），兩邊共用同一份。`wrangler dev`／`deploy` 之前會自動執行（`wrangler.jsonc` 的 `build`），`public/gen/` 不進 git |
| `test/` | 整合測試（假 GitHub＋假 Google，不會碰到真的 repo 或 Google 帳號） |

Worker 只有 `admin.friedturtleee.me` 一個入口：`wrangler.jsonc` 關掉了 `*.workers.dev` 和預覽網址，Google 的回呼網址也只登記這一個。主網站 `friedturtleee.me` 的 DNS 記錄（僅 DNS，指向 GitHub Pages）不受影響，不用改。

## 2. 安全設計

### 每一層擋什麼

| 層 | 做什麼 | 擋住什麼 |
| --- | --- | --- |
| Google 登入（Worker 自己處理） | `/auth/login` 產生 state、nonce、PKCE（S256），放進 10 分鐘有效的簽章 cookie，再轉到 Google。`/auth/callback` 核對 state，用 `GOOGLE_CLIENT_SECRET`＋PKCE 向 Google 換 ID token，再驗：Google 公鑰簽章（只接受 RS256）、issuer 是 Google、audience 是 `GOOGLE_CLIENT_ID`、沒過期、nonce 相符、`email_verified` 為 true、email 在 `ALLOWED_EMAILS` 裡 | 其他 Google 帳號；偽造的 ID token、發給別的 app 的 ID token；被攔截的 code（沒有 PKCE verifier 和 Client secret 換不到 token）；別人把他的登入塞進你的瀏覽器（state 檢查） |
| Session cookie | 用 `SESSION_SECRET` 做 HMAC 簽章，12 小時到期，`HttpOnly`、`Secure`、`SameSite=Lax`、`__Host-` 前綴。每個請求都驗簽章和到期，並再查一次 `ALLOWED_EMAILS` | 偽造或竄改 cookie；頁面上的 JavaScript 讀到 cookie；從 `ALLOWED_EMAILS` 拿掉的帳號立即失效 |
| 每個路徑都要登入 | 除了 `/auth/*` 和登入頁要用的幾個檔案（`/auth.css`、`/favicon.svg`、`/gen/` 裡的字型與顏色，都不含資料；清單在 `src/index.ts` 的 `PUBLIC_FILES`），所有路徑（介面、靜態檔案、API）都要有效的 session；靜態檔案也先經過 Worker（`run_worker_first`）。沒登入時，頁面轉到 `/auth/login`，API 回 401 | 沒登入的人看到介面或任何資料 |
| 只有一個入口 | `workers_dev: false`、`preview_urls: false`；Google 只會把登入結果送回登記的 `https://admin.friedturtleee.me/auth/callback` | 從其他網址連到 Worker |
| 一律 HTTPS | `http://` 的請求直接轉到 `https://`，不處理任何內容；HTTPS 回應帶 HSTS | 連線被竊聽或竄改 |
| API 來源檢查 | 所有 `/api` 請求：瀏覽器標的 `Sec-Fetch-Site` 不是 same-origin 就拒絕（GET 也一樣） | 別的網站讀取或觸發 API |
| 防偽造請求（CSRF） | POST／PUT／DELETE（包括登出）還必須：Origin 是 `https://admin.friedturtleee.me`、內容是 JSON、帶正確的 `X-CSRF-Token`（以 `SESSION_SECRET` 對這次登入算出的 HMAC） | 別的網站趁你登入時偷偷送出修改，或把你登出 |
| GitHub token 最小權限 | 只能存取指定的 repo；只有 Contents 讀寫、Actions 唯讀；有到期日。token 只會送到 `https://api.github.com` | token 外洩時的損害範圍。它不能改 workflow 檔（那需要 Workflows 權限），也不能改 repo 設定 |
| 伺服器端檢查 | 欄位格式、網址只接受 http(s) 或 `/` 開頭、檔名只能小寫英數與 `-`（不能 `..`）、大小上限 | 惡意或錯誤的資料寫進網站 |
| 圖片上傳 | 只收 WebP、PNG、JPEG，看檔案內容判斷、不看副檔名；不收 SVG；上限 1.5 MB；檔名重新產生，只能寫進設定好的資料夾 | 夾帶程式碼的檔案放上網站、寫到預期外的位置 |
| 安全標頭 | CSP（圖片只多允許自己管理的網站）、禁止被嵌入（防點擊劫持）、API 與頁面不快取、HSTS | 注入的腳本、被別的網站用 iframe 包住 |
| 本機開發捷徑 | 只有 `npm run dev` 建置的版本（`__DEV__` 為 true）、有設 `DEV_AUTH_EMAIL`、網址是 localhost／127.0.0.1 三者都成立才生效；其他 Host 一律拒絕 | 正式環境被誤開捷徑；別的網站用 DNS rebinding 打到你電腦上的 dev 伺服器 |
| 紀錄 | 每次修改都是 git commit（`admin:` 開頭）。每次登入（成功或失敗、email、IP、國家）都會寫進 Workers Logs，保留 3 天：Cloudflare → **Workers & Pages** → `friedturtleee-admin` → **Logs**，搜尋 `admin-login` | 出事時查得到、改得回來 |

### 少了一層：沒有 Cloudflare Access

原本的設計在 Worker 前面還有 Cloudflare Access（Zero Trust）：沒登入的請求在 Cloudflare 就被擋下，到不了 Worker。Zero Trust 就算免費方案也要填付款資料，所以拿掉了。現在任何人都連得到 Worker，**Worker 自己的檢查就是唯一的門**。沒登入的人只拿得到轉往 Google 的轉址、登入相關的小頁面、`auth.css` 和 `favicon.svg`，都不含資料。

這代表：

- 改了 `src/auth.ts` 或 `src/index.ts`，一定要跑 `npm.cmd test`。測試包含偽造、過期、別人的 ID token，state／nonce／PKCE 攻擊，竄改 session cookie 等情況。
- 登出只清掉這個瀏覽器的 cookie。session 不存在伺服器上，被複製走的 cookie 在到期前（最多 12 小時）仍然有效。懷疑外洩時換 `SESSION_SECRET`（第 8 節），所有 session 立即失效。

Google、GitHub、Cloudflare 這三個帳號任何一個被盜，都能繞過上面的保護改到網站或後台，三個都請開啟兩步驟驗證。

### repo 公開沒有問題

- 安全性靠的是機密（Google 帳號本身、`GOOGLE_CLIENT_SECRET`、`SESSION_SECRET`、`GITHUB_TOKEN`），不是靠程式碼保密。看得到程式碼也進不來。
- `wrangler.jsonc` 裡的 `GOOGLE_CLIENT_ID`、`ALLOWED_EMAILS`、`ADMIN_ORIGIN` 都不是機密：Client ID 本來就會出現在 Google 登入頁的網址裡，只有它換不到 token，而且 Google 只會把登入結果送回登記過的網址；email 本來就會出現在 commit 裡。
- 後台網址公開也沒關係，沒登入只會被轉到 Google 登入。

### 絕對不能 commit 的東西

- `admin/.dev.vars`、`.env` 開頭的檔案（都已在 `.gitignore`，`.env.example` 和 `.dev.vars.example` 例外），以及任何寫了 token 的檔案
- `GITHUB_TOKEN`（`github_pat_` 開頭）、`SESSION_SECRET`、`GOOGLE_CLIENT_SECRET`（Google 的 Client secret）
- `admin/.wrangler/`（本機暫存，已在 `.gitignore`）

機密只用 `npx.cmd wrangler secret put` 設定，不要寫進 `wrangler.jsonc` 的 `vars`（`vars` 是明文，會跟著 repo 公開）。`.example` 檔會被 commit，裡面只能放假值。commit 前看一下 `git status`。如果 token 曾經被 push 上去，立刻撤銷並換新（刪掉 commit 不夠，別人可能已經看到）。

另外，repo 公開代表**草稿文章、commit 說明也是公開的**，不要寫不想讓人看到的內容。

## 3. 第一次設定

需要：friedturtleee.me 所在的 Cloudflare 帳號、Google 帳號 friedturtleee@gmail.com、GitHub 帳號 Friedturtleee、Node.js 22.19 以上（和主網站一樣裝 22.23 以上即可）。

> **整個設定都不需要填付款資料。** Cloudflare Workers 免費方案不用信用卡，也不需要 Cloudflare Zero Trust。Google 這邊只建立同意畫面和一個 OAuth client，沒有啟用任何付費的 Google API，所以不需要帳單帳戶（billing account）。Google Cloud 如果跳出免費試用或設定帳單的提示，關掉即可。

> **順序**：三個機密（步驟 6）都設好之後才 `deploy`。就算不小心先部署了也不會被闖入：缺少 Client ID、`GOOGLE_CLIENT_SECRET` 或 `SESSION_SECRET` 時，打開後台只會看到「後台設定未完成」頁面，誰都進不去。

> Windows PowerShell 如果出現「已停用指令碼執行」的錯誤，把 `npm`、`npx` 換成 `npm.cmd`、`npx.cmd`。下面的指令都已經這樣寫。

> **之前照舊版說明（Cloudflare Access）做過一部分的話：**
> - Google 專案和同意畫面可以沿用，從步驟 1 檢查一遍即可。舊的 OAuth client（回呼網址是 `cloudflareaccess.com` 的那個）刪掉，照步驟 2 建新的。
> - Zero Trust 裡如果已經建了 `admin.friedturtleee.me` 的 Access 應用程式，到 **Zero Trust** → **Access controls** → **Applications** 刪掉，不然 Cloudflare 會在 Worker 前面多擋一層。Zero Trust 沒開成就不用管。
> - 設過 `CSRF_SECRET` 的話，執行 `npx.cmd wrangler secret delete CSRF_SECRET`，新版不用它。

### 步驟 1：建立 Google Cloud 專案和同意畫面

這一步不需要帳單帳戶，也不用啟用任何 API。下面寫的是英文介面的名稱；介面是中文的話，名稱會換成對應的中文，位置相同。

1. 到 https://console.cloud.google.com ，用 friedturtleee@gmail.com 登入。第一次使用會要你選國家並同意服務條款。
2. 上方的專案選單 → **New project** → Project name 填 `friedturtleee-admin`，Location 維持 **No organization** → **Create**。建好後確認上方選的是這個專案。
3. 打開 https://console.cloud.google.com/auth/overview （或左上選單 → **APIs & Services** → **OAuth consent screen**；這一區現在叫 **Google Auth Platform**）→ **Get started**：
   - **App Information**：App name 填 `friedturtleee admin`，User support email 選 friedturtleee@gmail.com
   - **Audience**：選 **External**（不要選 Personal mode：選了不能改回，這份文件也沒有用它測試過）
   - **Contact Information**：填 friedturtleee@gmail.com
   - 最後勾選同意 Google API Services: User Data Policy → **Continue** → **Create**
4. 左側 **Branding**：
   - 不要上傳 logo（會牽涉 Google 的品牌審核）。首頁、隱私權政策等連結留空。
   - **Authorized domains** → **Add domain** → 填 `friedturtleee.me` → **Save**。Google 要求 OAuth client 用到的網域先登記在這裡；已經出現在清單裡就不用再加。
5. 左側 **Data Access**：不用加任何 scope。後台只要求 `openid` 和 `email` 兩個基本 scope。
6. 左側 **Audience**：發布狀態（Publishing status）預設是 **Testing**。二選一：
   - **建議**：維持 **Testing**，在同一頁的 **Test users** → **Add users** 加入 friedturtleee@gmail.com → **Save**。
   - 或按 **Publish app** 改成 **In production**。只用基本 scope，不需要送 Google 審核。如果 Google 要你補首頁或隱私權政策，改用上面的 Testing 就好。

   依照 Google 的說明，只要求 email 等基本資料的 app 有例外：Testing 狀態的登入不會 7 天後失效，不在 Test users 名單裡的帳號也能通過 Google 這一步。所以 Google 這邊不負責擋人，誰能進後台由 Worker 的 `ALLOWED_EMAILS` 決定。

### 步驟 2：建立 Google OAuth client

1. 一樣在 Google Auth Platform，左側 **Clients** → **Create client**。
2. **Application type**：**Web application**
3. **Name**：`friedturtleee admin`（只是給自己看的名稱）
4. **Authorized JavaScript origins**：留空。登入流程在伺服器端完成，用不到；加了 `https://admin.friedturtleee.me` 也沒關係。
5. **Authorized redirect URIs** → **Add URI**，貼上：

   ```
   https://admin.friedturtleee.me/auth/callback
   ```

   必須完全一樣：`https`、沒有 `www`、結尾沒有 `/`。
6. 按 **Create**。
7. 畫面會顯示 **Client ID**（`….apps.googleusercontent.com`）和 **Client secret**（通常是 `GOCSPX-` 開頭）。**Client secret 只會完整顯示這一次**，之後只看得到最後 4 個字元。先不要關掉這個視窗，或貼到記事本暫放（不要存檔），步驟 6 貼進 wrangler 之後就關掉。不要存進 repo 資料夾。弄丟了就在 **Clients** 點這個 client → **Add secret** 產生新的。
8. Google 的設定可能要 5 分鐘到幾小時才生效。步驟 7 測試時如果出現 `redirect_uri_mismatch`，先檢查網址，再等一下。

### 步驟 3：把 Client ID 填進 wrangler.jsonc

編輯 `admin/wrangler.jsonc` 的 `vars`，把 `REPLACE-ME.apps.googleusercontent.com` 換成步驟 2 的 Client ID：

```jsonc
"GOOGLE_CLIENT_ID": "123456789-abcdefg.apps.googleusercontent.com",
```

- 整串都要貼，包括結尾的 `.apps.googleusercontent.com`。
- `ALLOWED_EMAILS` 和 `ADMIN_ORIGIN` 已經填好，不用改。
- Client ID 不是機密，這個檔案會 commit（步驟 8）。**Client secret 不能寫進這個檔案。**

### 步驟 4：建立 GitHub fine-grained token

直接打開這個預先填好的連結（名稱、90 天到期、Contents 讀寫、Actions 唯讀）：

https://github.com/settings/personal-access-tokens/new?name=friedturtleee-admin&description=admin.friedturtleee.me&expires_in=90&contents=write&actions=read

或手動：GitHub 右上頭像 → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**。

| 欄位 | 值 |
| --- | --- |
| Token name | `friedturtleee-admin` |
| Expiration | 90 天（或自訂日期；不建議選不會到期） |
| Resource owner | `Friedturtleee` |
| Repository access | **Only select repositories** → `Friedturtleee/friedturtleee.github.io`（連結沒辦法預先選 repo，這一項一定要手動選） |
| Permissions（Repository） | **Contents: Read and write**、**Actions: Read-only**（**Metadata: Read-only** 會自動加上）。其他都不要給。 |

按 **Generate token**，複製 `github_pat_…`。token 只顯示這一次，在步驟 6 直接貼進 wrangler，不要存成檔案。把到期日記在行事曆上。

Actions 權限只是用來在後台顯示部署狀態；沒有它也能編輯內容，只是看不到狀態。

### 步驟 5：產生 SESSION_SECRET

在 PowerShell 執行（Windows PowerShell 5.1 和 PowerShell 7 都可以）：

```powershell
$b = New-Object byte[] 48; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

會印出一串 64 個字元的隨機字串（`SESSION_SECRET` 至少要 32 個字元），複製起來給步驟 6 用。它用來簽 session cookie 和 CSRF token。這裡用的是密碼學等級的亂數產生器；不要用 `Get-Random`，它不是密碼學等級的亂數。

### 步驟 6：安裝、設定三個機密、部署

```powershell
cd C:\Users\MAX\Desktop\friedturtleee.github.io\admin
npm.cmd install
npx.cmd wrangler login                              # 會開瀏覽器，按 Allow 授權
npx.cmd wrangler whoami                             # 確認是 friedturtleee.me 所在的帳號
npx.cmd wrangler secret put GOOGLE_CLIENT_SECRET    # 貼上步驟 2 的 Client secret
npx.cmd wrangler secret put SESSION_SECRET          # 貼上步驟 5 的字串
npx.cmd wrangler secret put GITHUB_TOKEN            # 貼上步驟 4 的 github_pat_…
npx.cmd wrangler deploy
```

- 第一次 `secret put` 時，wrangler 會說找不到 `friedturtleee-admin` 這個 Worker，問要不要建立。回答 `y`：它會先建一個空的 Worker 來放機密，之後 `deploy` 會換成真正的程式。
- 貼上機密時畫面不會顯示字元（在終端機按右鍵或 Ctrl+V），貼完按 Enter。貼錯了就再執行一次同一個 `secret put`，新的值會覆蓋舊的。
- `deploy` 之前可以用 `npx.cmd wrangler secret list` 確認三個名稱都在（只顯示名稱）。
- `deploy` 完成時應該會列出 `admin.friedturtleee.me (custom domain)`。Cloudflare 會自動建立 DNS 記錄和 HTTPS 憑證，第一次可能要等幾分鐘。
- `deploy` 如果說這個網址已經有 DNS 記錄：到 Cloudflare → friedturtleee.me → **DNS**，**只刪掉 `admin` 那一筆**，再 deploy 一次。不要動 `friedturtleee.me` 本身和 `www` 的記錄。

### 步驟 7：確認

1. 用無痕視窗打開 https://admin.friedturtleee.me ：會轉到 Google 選擇帳號，選 friedturtleee@gmail.com 後回到後台，側欄最下方顯示你的 email。Google 登入畫面上顯示的可能是網域而不是 App name，這是正常的（沒有送品牌審核）。
2. **把所有無痕視窗都關掉**（同一個瀏覽器的無痕視窗會共用登入狀態），再開一個新的無痕視窗打開後台，這次用**別的 Google 帳號**登入：應該看到「Sign-in failed」頁面，寫著「（那個帳號）沒有權限使用這個後台。請改用允許的 Google 帳號登入。」。如果是 Google 直接顯示「Error 403: access_denied」，也代表被擋下了，同樣算通過。
3. 側欄 Websites → friedturtleee.me 底下的 Awards、Projects、Blogs、Profile 都讀得到內容（Contents 權限正常），Deployments 有執行紀錄（Actions 權限正常）。
4. **確認同一次登入可以連續存檔好幾次**：新增一篇勾選「草稿」的文章 → 建立 → 改一下內文再存一次 → 刪除。三次都要成功；GitHub 上會多三個 `admin:` 開頭的 commit，草稿不會出現在網站上。如果第二次以後出現「登入狀態已更新」，見第 7 節。
5. 按側欄最下方的登出圖示：應該看到「Signed out」頁面。再打開 https://admin.friedturtleee.me 會重新轉到 Google。登出只登出後台，不會登出 Google 帳號。
6. Cloudflare → **Workers & Pages** → `friedturtleee-admin` → **Settings** → **Domains & Routes**：應該只有 `admin.friedturtleee.me`，workers.dev 和 Preview URLs 都是關閉的。

### 步驟 8：commit 設定

把 `wrangler.jsonc` 的修改（Client ID）推上 GitHub，例如在專案根目錄執行 `.\upload-to-github.cmd "設定後台 Google 登入"`。

注意：還沒設定第 8 節的「自動部署」之前，推到 GitHub **不會**更新 Worker，改了 `admin/` 的程式或 `wrangler.jsonc` 要自己執行一次 `npx.cmd wrangler deploy`。設定好之後就不用了。

## 4. 日常使用

打開 https://admin.friedturtleee.me （主網站上沒有連結，自己加書籤）。登入一次可以用 12 小時，時間到要重新登入（不會自動延長）；寫到一半到期也沒關係，沒存的內容會留在這台電腦的瀏覽器裡，登入回來可以接著改。側欄最下方是目前的帳號和登出按鈕。

左邊的側欄是所有功能，`Ctrl+K`（Mac 是 `⌘K`）可以搜尋任何頁面、獎項、專案、文章和動作（寫新文章、打開網站、切換深淺色、登出）。手機上側欄收在左上角的選單裡；電腦上按側欄右下角的圖示可以收合成一排圖示。介面預設是深色，不跟著系統；右上角可以換成淺色，這台電腦會記住。

- **Overview**：需要處理的事（部署失敗、草稿還沒發布、有改到一半的內容、GitHub token 快到期）、每個網站的狀態、最近的修改和執行紀錄。
- **Websites**：管理的網站清單。點一個網站看它的部署狀態、每種內容的筆數、最近的修改；側欄也會直接列出它的內容。
- **Deployments**：所有網站的 GitHub Actions 執行紀錄，可以只看失敗的或某一種工作，點一列打開 GitHub 上的 log。有工作在跑時會自動更新。
- **System**：GitHub token 到期日（剩 21 天內會在 Overview 提醒）、API 剩餘次數、這次登入什麼時候到期、機密有沒有設定（不會顯示內容）、這台電腦上沒存完的草稿。

個人網站的內容：

- **Awards（獎項）**、**Projects（專案）**：依日期由新到舊的表格，點一列就在原地展開編輯；項目多的時候上面可以篩選。改日期後會自動移到對的位置；**同日期有兩筆以上時，左邊會出現拖曳把手**，按住拖曳（或用鍵盤上下鍵、展開後的「上移／下移」）調整先後。日期寫 `YYYY-MM`，或只寫年份；`2026/5`、`2026年5月` 會自動整理成 `2026-05`。專案沒填日期的排在最後。
  - 獎項的「類型」選競程或專案，網站上競程是藍色、專案是紅色。
  - 專案的「資料夾名稱」是必填，也是網址 `/projects/名稱/`，對應 repo 的 `public/projects/名稱/`。存過之後再改名會先問你：檔案會一起搬過去，但舊網址會失效。
  - **檔案**：展開專案，把圖片、影片、給人下載的檔案拖進「檔案」（或按「加檔案」）。點檔名改名，右邊的圖示是當成縮圖、放進說明、刪除。網頁作品按「放網頁作品」選整個資料夾。檔案會先在背景傳好，按「儲存」時和文字一起變成一個 commit；沒儲存就離開，網站不會變。檔案怎麼顯示見 `GUIDE.md` 的「放專案」。
  - 一個檔案最大 50 MB。最上層不收 SVG 和網頁檔案（要放在網頁作品裡）。JPEG、PNG、MP4 裡的拍攝地點、手機型號會先拿掉，畫面不重新壓縮。
  - **互動模塊**：在表單裡加程式碼、導覽圖（在圖上點位置，拖曳或用方向鍵移動）、前後對照。
  - **匯入 zip**：先用「複製提示詞」把整理說明貼給其他專案的 AI，再把它做好的 `project-pack-<slug>.zip` 匯入（或拖進頁面）。文字、檔案、互動模塊會一次填好，看過再按「儲存」。
  - 刪除專案時資料夾會一起刪掉。沒有專案在用的資料夾會列在最下面，可以刪除。
  - 專案的 `GitHub` 和 `Link` 留空就不顯示那個按鈕。
- **Blogs（文章）**：「寫新文章」→ 左邊寫標題和內文，右邊是設定：檔名（就是網址 `/blog/檔名/`，只能小寫英文、數字和 `-`，建立後不能改）、日期、摘要、標籤、草稿。內文是 Markdown，支援數學公式：行內 `$O(n \log n)$`，自己一段的 `$$ … $$` 會置中；金額的錢字號寫成 `\$`。預覽和網站的排版一樣。按「建立文章」後會留在同一個畫面，可以接著寫。勾選「草稿」就不會出現在網站上；「更新日期」是選填，有大幅修改再填。刪除文章會直接從 GitHub 刪掉檔案（還能從 git 紀錄找回）。
- **Activity（解題紀錄）**：每個 judge 抓到幾題、最近一題是哪天。CSES 要登入才看得到，所以在這裡複製腳本、到 cses.fi 執行、再貼回結果；預覽會列出多了哪些題，確認後按「匯入」。之後的腳本只查新的題目。「立即更新」會打開 GitHub 上的 Update ratings，按 **Run workflow**（後台的 token 沒有執行工作的權限）。
- **Profile（個人資料）**：只會改畫面上的欄位，`profile.yaml` 裡的其他設定和註解保持不動。改了 Codeforces／AtCoder 帳號後，rating 會在下次自動更新（每 6 小時）時重抓，也可以到 GitHub → **Actions** → **Update ratings** → **Run workflow** 手動跑。

內文編輯區的快捷鍵（Mac 把 Ctrl 換成 ⌘），上方的工具列也有同樣的按鈕：

| 按鍵 | 作用 |
|---|---|
| Ctrl+B／Ctrl+I | 粗體／斜體，再按一次取消 |
| Ctrl+K | 連結；選了文字再直接貼上網址也會變成連結 |
| Ctrl+E | 行內程式碼；選了好幾行時變成程式碼區塊 |
| Enter | 在清單、引用裡自動接下一項，空的項目再按一次就結束；程式碼裡沿用上一行的縮排 |
| Tab／Shift+Tab | 只在程式碼區塊、清單、選了好幾行時縮排；其他地方照常跳到下一個欄位。在程式碼裡想離開時先按 Esc 再按 Tab |

文章插圖：上傳前會在瀏覽器裡縮到最長邊 1600px、轉成 WebP，並去掉照片裡的拍攝地點等資訊。放在 repo 的 `public/images/blog/`，檔名後面會加一段內容的雜湊，不會蓋掉別張。上傳本身不觸發部署，等內容存檔時一起上線。文章編輯區也可以直接貼上截圖（剪貼簿同時有文字時會當成一般貼上），圖片會插在游標或選取範圍的後面。自己寫圖片網址時，站內圖片要用 `/` 開頭的路徑（`/images/blog/x.webp`），其他網站的要用完整網址；相對路徑（`images/x.png`）會讓網站無法更新，存檔時會被擋下來；網址裡單獨的 `%` 也一樣，要寫成 `%25`。動態 GIF 會變成靜態圖，SVG 不能上傳（可以夾帶程式碼）。

存檔：

- 有修改時底部會出現存檔列。按「儲存」（或 Ctrl+S）＝ 一個 commit。改多筆獎項再存一次，就只有一個 commit。
- 內容差不多的項目（例如每年都有的比賽）：打開那一筆，按「複製」再改。專案的檔案也會一起複製。
- 下方可以寫這次改了什麼（選填），會變成 commit 說明，固定以 `admin:` 開頭。
- 存檔後網站約 1–2 分鐘更新。標題下方的部署狀態會跟著這一次存檔更新（等待部署 → 部署中 → 已部署／部署失敗），上線時右上角會通知（換到別的頁面也會），點它可以看 GitHub Actions 的詳細 log。
- 內容沒變就不會產生 commit。
- 有沒存的修改時，切換頁面或關分頁會先提醒你。沒存的內容也會暫存在這台電腦的瀏覽器（14 天），下次打開同一頁會問要不要接著改；存檔、按「捨棄」或登出就會刪掉。
- **改錯了要復原**：標題下方的「歷史版本」列出這個檔案最近 20 次修改，按「載入這個版本」把舊內容放回畫面，確認後再按儲存。專案會連檔案一起放回來（誤刪的圖、整個刪掉的專案都可以），之後才加的檔案會留著。

注意：

- 後台直接改 GitHub 上的 `master`，所以**本機的 repo 會落後**。在本機修改前先 `git pull`（`upload-to-github.cmd` 推送前也會自動合併）。不要同時在本機和後台改同一個檔案；真的衝突時 `upload-to-github.cmd` 會停下來說明，不會上傳。
- 文章 frontmatter 裡的註解，經過後台存檔後會消失。獎項、專案的 YAML 只有改到的那一筆會重寫（裡面的註解會消失），其他的照原樣。
- 文章清單用 GitHub GraphQL 一次讀完所有文章，篇數沒有限制；GraphQL 暫時不能用時會改成一篇一篇讀，只列出前 40 篇（免費方案每個請求的子請求數有限制），畫面上會註明。
- 草稿和 commit 說明在公開 repo 上看得到。

## 5. 本機開發與測試

```powershell
cd C:\Users\MAX\Desktop\friedturtleee.github.io\admin
npm.cmd install
Copy-Item .dev.vars.example .dev.vars
notepad .dev.vars          # 填 DEV_AUTH_EMAIL、SESSION_SECRET、GITHUB_TOKEN
npm.cmd run dev
```

然後打開 **http://localhost:8787**。

- `.dev.vars` 已在 `.gitignore`，不會被 commit。
- 本機不經過 Google 登入，直接用 `DEV_AUTH_EMAIL` 登入，側欄最下方會顯示「（本機開發）」，也沒有登出按鈕。本機不用設定 Google 的 Client ID 和 secret。三個條件都要成立：用 `npm.cmd run dev` 啟動（它會打開建置時常數 `__DEV__`，部署的版本一律是關閉的）、`.dev.vars` 有 `DEV_AUTH_EMAIL`、網址是 `localhost` 或 `127.0.0.1`。用其他主機名稱連進來的請求一律拒絕，這是為了防 DNS rebinding（別的網站讓你的瀏覽器打到你電腦上的 dev 伺服器）。
- **不要用 `--ip 0.0.0.0` 啟動 dev**：這會讓區網裡的其他裝置也連得到，而本機捷徑不需要登入。
- `public/` 的檔案改了重新整理就好；`src/` 改了 wrangler 會自動重新載入。

> ⚠ **`GITHUB_TOKEN` 填可以寫入網站 repo 的 token 時，本機按「儲存」會真的 commit 到 GitHub，網站也會跟著重新部署。**

建議的做法：

- **測試 repo 的 token**（建議放在 `.dev.vars`）：另外建一個測試用 repo（例如 `Friedturtleee/admin-sandbox`）和一個只給它 **Contents: Read and write** 的 fine-grained token。fine-grained token 一定能讀公開 repo，所以本機看得到網站的真實內容，但存檔到網站 repo 會被 GitHub 拒絕（「token 權限不足」）。要測試存檔時，暫時把 `sites.ts` 裡的 `repo` 改成測試 repo（不要 commit 這個修改）。
- **假 GitHub**（測試用的模擬伺服器，資料是 `test/fixtures` 的複本）：在另一個 PowerShell 視窗、`admin` 資料夾裡執行：

  ```powershell
  node --input-type=module -e "import('./test/mock-github.mjs').then(async ({ startMock, seedFromSite }) => { const m = await startMock({ token: 'dev', repo: 'Friedturtleee/friedturtleee.github.io', branch: 'master', seed: seedFromSite('test/fixtures') }); console.log('GITHUB_API_BASE=http://127.0.0.1:' + m.port); })"
  ```

  把印出來的那一行貼進 `.dev.vars`，並把 `GITHUB_TOKEN` 改成 `dev`，再重新 `npm.cmd run dev`。資料只存在記憶體，關掉就沒了；每次啟動的埠號都不一樣。`GITHUB_API_BASE` 只接受 `http://localhost` 或 `http://127.0.0.1` 開頭的網址，沒設時 token 只會送到 `https://api.github.com`。平常不用設它。`GOOGLE_TEST_BASE` 也一樣，只給 `npm test` 的假 Google 用，不用設。
- 用正式的 token 也可以，只是要記得每次存檔都是真的。

測試與型別檢查：

```powershell
npm.cmd test         # 384 個整合測試，不需要網路、不會碰到真的 repo 或 Google 帳號
npm.cmd run typecheck
```

測試會啟動假 GitHub＋假 Google，以及兩個本機 Worker：一個用本機開發登入，一個和正式版一樣（`__DEV__` 是 false）走完整的 Google 登入流程。`npm.cmd test` 結尾應該是 `384 通過，0 失敗`。兩個 Worker 的暫存資料分開放在 `.wrangler/test/`。電腦很忙、Worker 一分鐘內開不起來時會停在「48 通過，1 失敗」並印出原因，等電腦閒一點再跑。測試會用到 8791、8792、9331、9332 埠，請先關掉佔用這些埠的程式（包括另一個 `npm.cmd test`）。

## 6. 擴充：加網站、加功能

### 管理另一個網站

條件：網站內容是 GitHub repo 裡的 YAML／Markdown 檔，而且 push 後會自動部署。

1. 在 `src/modules/site-content/sites.ts` 的 `SITES` 加一筆：

   ```ts
   {
     id: 'notes',                              // 網址用的 id：#/m/site-content/notes
     name: '筆記網站',
     url: 'https://notes.friedturtleee.me',
     repo: { owner: 'Friedturtleee', name: 'notes', branch: 'main' },
     deployWorkflow: 'deploy.yml',             // 部署用的 workflow 檔名；部署狀態只顯示它
     collections: [
       {
         id: 'posts',
         label: '文章',                         // 說明文字與 commit 訊息用
         title: 'Posts',                       // 標題與側欄用
         type: 'markdown-folder',              // 一個資料夾裡的 .md 檔
         dir: 'src/content/posts',
         titleField: 'title',
         sortField: 'date',                    // 依這個欄位新到舊排序
         publicUrl: 'https://notes.friedturtleee.me/posts/{slug}/',
         fields: [
           { key: 'title', label: '標題', type: 'text', required: true },
           { key: 'date', label: '日期', type: 'date', required: true },
           { key: 'draft', label: '草稿', type: 'boolean', default: false },
         ],
       },
     ],
   },
   ```

   - 內容類型（`type`）：`yaml-list`（YAML 清單，要 `path`、`titleField`；可加 `summaryField`（標題下面的灰字）、`metaFields`（表格的其他欄位）、`sortField`（依日期排序，同日期可手動調整；沒設定就整份手動排序）、`files: { dir, publicPath }`（每一筆有自己的資料夾，資料夾名稱是 `slug` 欄位）、`packGuide`（整理成 zip 的說明檔））、`yaml-object`（YAML 物件，要 `path`；只改列出的欄位，巢狀欄位用 `links.github` 這種寫法）、`markdown-folder`（如上）、`solves`（解題紀錄：`auto` 只讀，`dir` 底下一個 judge 一個 JSON）。
   - 欄位類型：`text`、`textarea`、`url`、`image`（可上傳，類別要設定 `uploads: { dir, publicPath }` 或 `files`）、`modules`（互動模塊）、`email`、`month`（YYYY-MM 或 YYYY）、`date`（YYYY-MM-DD）、`select`（要 `options`）、`boolean`、`tags`。可加 `required`、`help`、`placeholder`、`max`、`default`、`wide`（表單上佔整列）。
   - 完整定義在 `src/modules/site-content/schema.ts`，個人網站的設定可以當範例。
2. 讓 token 也能存取那個 repo：GitHub → **Settings** → **Developer settings** → **Fine-grained tokens** → `friedturtleee-admin` → 編輯 **Repository access**，加入那個 repo（權限一樣是 Contents 讀寫、Actions 唯讀）。token 本身不用換。
3. `npm.cmd test`、`npm.cmd run typecheck`，再 `npx.cmd wrangler deploy`。

注意：

- 加好之後，側欄、Overview、Deployments、搜尋都會自動出現這個網站，不用改介面。
- 部署狀態顯示 `deployWorkflow` 指定的那個 workflow 的紀錄（沒設定的話是 repo 裡所有 workflow 最新的一筆）。用別的方式部署（例如 Cloudflare Pages 直接連 GitHub）的網站，會顯示「還沒有部署紀錄」。
- 檔名不符合「小寫英數與 `-`」的 Markdown 檔，不會出現在後台的文章清單。
- 文章編輯頁的檔名說明會依 `publicUrl` 顯示網址（沒設定的話顯示檔案路徑）。
- 測試會檢查個人網站有 4 個內容類別；改了個人網站的類別，要一起改 `test/run.mjs`。

### 新增功能模組

每個功能 = 伺服器端一個資料夾 `src/modules/<id>/` ＋ 介面一個檔案 `public/modules/<id>.js`。所有模組的 API 都在登入檢查之後；來源、Origin 與 CSRF 檢查由 `src/index.ts` 統一處理，介面的 `app.api()` 會自動帶上 CSRF token。

1. 伺服器端 `src/modules/hello/index.ts`：

   ```ts
   import type { AdminModule } from '../types';
   import { HttpError, json, readJson } from '../../http';

   export const hello: AdminModule = {
     id: 'hello', // API 在 /api/m/hello/...，介面在 #/m/hello
     name: 'Hello', // 側欄與標題，用英文
     icon: 'pulse', // 側欄圖示：public/ui.js 的 ICONS 其中一個，沒有合適的就在那裡加

     routes(r) {
       // GET /api/m/hello/ping
       r.get('/ping', ({ user }) => json({ ok: true, email: user.email }));

       // POST /api/m/hello/echo
       r.post('/echo', async ({ req }) => {
         const body = await readJson<{ text?: unknown }>(req);
         if (typeof body.text !== 'string' || body.text.length > 200) throw new HttpError(400, '請輸入 200 字以內的文字。');
         return json({ text: body.text });
       });
     },
   };
   ```

2. 在 `src/modules/index.ts` 註冊（陣列順序＝側欄與總覽的順序）：

   ```ts
   import { hello } from './hello';

   export const MODULES: AdminModule[] = [siteContent, deployments, system, hello];
   ```

3. 介面 `public/modules/hello.js`：

   ```js
   // app 的內容見 public/app.js 的 const app（api、toast、confirm、setDirty、navigate、setCrumbs…）
   import { h, pageHead, section, facts } from '../ui.js';

   export async function mount(el, app, route, alive) {
     app.setCrumbs([{ label: 'Hello' }]); // 頂列的目前位置，也是分頁標題
     const { email } = await app.api('GET', '/m/hello/ping');
     if (!alive()) return; // 等待期間已經換到別頁

     const input = h('input', { class: 'input', type: 'text', 'aria-label': '文字' });
     const send = async () => {
       try {
         const res = await app.api('POST', '/m/hello/echo', { text: input.value });
         app.toast(`伺服器回傳：${res.text}`, 'ok');
       } catch (err) {
         app.toast(err.message, 'error');
       }
     };
     const button = h('button', { class: 'btn is-primary', type: 'button', onclick: send }, '送出');
     el.replaceChildren(h('div', { class: 'page' }, pageHead('Hello', { actions: [button] }), facts([['已登入', email], ['文字', input]])));
   }
   ```

   其他都是選用，匯出了後台才會用（完整說明在 `public/app.js` 開頭）：

   | 匯出 | 出現在哪裡 |
   | --- | --- |
   | `nav(app)` | 側欄底下的項目 `[{ label, href, children }]`；筆數和狀態圓點用 `app.setNavInfo(href, { count, dot })` 補 |
   | `overview(app)` | Overview 的區塊（`ui.js` 的 `section()`） |
   | `attention(app)` | Overview 的「需要處理的事」 |
   | `search(app)`、`commands(app)` | Ctrl+K 搜尋面板的內容與動作 |

   `route` 是 `#/m/hello/` 後面的路徑（陣列），可以用來做子頁面。class 名稱以 `public/app.css` 為準。

原則：

- 伺服器端一定要檢查輸入，不能只靠介面。給使用者看的錯誤用 `HttpError(狀態碼, '中文訊息')`，不要放內部細節。
- 需要新的機密：加進 `src/env.ts` 的 `Env`，正式環境用 `npx.cmd wrangler secret put 名稱`，本機寫進 `.dev.vars`（範例寫進 `.dev.vars.example`，只放假值）。
- 免費方案每個請求最多 50 個子請求（例如 50 次 GitHub API 呼叫）、CPU 時間 10 ms。
- 在 `test/run.mjs` 加測試，然後 `npm.cmd test`、`npm.cmd run typecheck`、`npx.cmd wrangler deploy`。

## 7. 疑難排解

### 登入時的錯誤頁

登入失敗時會看到標題「Sign-in failed」的小頁面，下面有「重新登入」按鈕。

| 訊息 | 原因 | 怎麼辦 |
| --- | --- | --- |
| 「…沒有權限使用這個後台。請改用允許的 Google 帳號登入。」 | 登入的 Google 帳號不在 `ALLOWED_EMAILS` 裡 | 按「重新登入」，在 Google 的帳號選單選 friedturtleee@gmail.com。要讓別的帳號也能登入，見第 8 節「設定變更」 |
| 「登入流程已過期或無效，請重新登入。」 | 從轉到 Google 到回來超過 10 分鐘；同時在兩個分頁登入（後開始的會讓先開始的失效）；用「上一頁」回到舊的回呼網址；瀏覽器封鎖了 cookie | 按「重新登入」。一直出現的話，確認瀏覽器允許 admin.friedturtleee.me 的 cookie，或試試無痕視窗 |
| 「Google 登入被取消或沒有完成。」 | 在 Google 頁面按了取消，或 Google 回傳了錯誤 | 按「重新登入」 |
| 「向 Google 換取登入憑證失敗，請重新登入。」 | Google 拒絕了 Worker 換 token 的請求。常見原因：`GOOGLE_CLIENT_SECRET` 貼錯或已在 Google 停用；`wrangler.jsonc` 的 `GOOGLE_CLIENT_ID` 和那個 secret 不屬於同一個 client；在回呼頁面按了重新整理（同一個 code 不能用兩次） | 先按「重新登入」。還是失敗就執行 `npx.cmd wrangler tail`，再登入一次，看 log 裡 `Google token exchange failed` 後面的內容：`invalid_client` 是 Client ID 或 secret 不對（重新 `npx.cmd wrangler secret put GOOGLE_CLIENT_SECRET`，或改好 Client ID 後 deploy）；`invalid_grant` 是 code 過期或用過了，重新登入即可 |
| 「連不到 Google，請稍後再試。」 | Worker 連不到 Google | 等一下再試 |
| 「Google 沒有回傳登入憑證，請重新登入。」／「登入憑證驗證失敗，請重新登入。」 | Google 沒回傳 ID token，或 ID token 沒通過驗證（簽章、issuer、audience、到期、nonce） | 重新登入。一直出現的話用 `npx.cmd wrangler tail` 看原因 |
| 「這個 Google 帳號的 email 還沒有驗證。」 | Google 帳號的 email 沒驗證（Gmail 帳號不會發生） | 改用 friedturtleee@gmail.com |

設定不完整時，會看到標題「Setup incomplete」的頁面（500），訊息寫出少了哪個設定。一次只顯示第一個缺少的，補好一個再重新整理。

| 訊息 | 怎麼辦 |
| --- | --- |
| 「後台還沒設定 GOOGLE_CLIENT_ID（wrangler.jsonc）。」 | 照步驟 3 填好，再 `npx.cmd wrangler deploy` |
| 「後台還沒設定 GOOGLE_CLIENT_SECRET（wrangler secret put）。」 | `npx.cmd wrangler secret put GOOGLE_CLIENT_SECRET` |
| 「後台還沒設定 SESSION_SECRET，或長度太短（wrangler secret put）。」 | 照步驟 5 產生（至少 32 個字元），再 `npx.cmd wrangler secret put SESSION_SECRET` |
| 「後台還沒設定 ALLOWED_EMAILS。」 | `wrangler.jsonc` 的 `ALLOWED_EMAILS` 被清空了，填回去再 deploy |

`secret put` 會直接部署新版本，不用另外 deploy；改了 `wrangler.jsonc` 則要 deploy。

### 後台的錯誤訊息

| 訊息 | 原因 | 怎麼辦 |
| --- | --- | --- |
| 「登入已過期，請重新登入（沒存的內容會幫你留著）。」（401） | session 到期（登入 12 小時後）、在別的分頁按了登出、`SESSION_SECRET` 換過，或帳號被移出 `ALLOWED_EMAILS` | 按「重新登入」，登入後會回到同一頁，再按「接著改」 |
| 「登入狀態已更新，請重新整理頁面後再試一次。」（403） | CSRF token 綁在這一次登入上。頁面開著的時候在別的分頁重新登入過，這個頁面手上的 token 就失效了，之後的存檔都會出現這個訊息 | **重新整理頁面就會恢復**，再按「接著改」把沒存的內容接回來 |
| 「連不到伺服器，請檢查網路。」 | 網路斷了 | 網路恢復後再試；還是不行就重新整理 |
| 「請求來源不正確。」（403） | 請求不是從後台頁面本身發出的。直接在網址列打開 `/api/...` 的網址也會這樣（正常現象）；也可能是瀏覽器擴充功能改了標頭 | 從 https://admin.friedturtleee.me 的介面操作；試試無痕視窗 |
| 「這個檔案在你編輯時被別處改過了…」（409） | 你打開頁面之後，檔案在 GitHub 上被改過（本機 push、GitHub 網頁、另一個分頁的後台） | 按提示中的「重新載入」：會問要不要接著改你沒存完的內容。接回來再存會蓋掉別處的修改，不確定就先按「丟掉」再重新改 |
| 「已經有一篇叫 … 的文章」（409） | 新文章的檔名已經存在 | 換一個檔名 |
| 「內文的圖片網址「…」不能用，存檔後網站會無法更新。」（400） | 內文的圖片用了相對路徑，或網址裡有單獨的 `%` | 改成 `/` 開頭的路徑或完整網址，或按「插入圖片」上傳；`%` 要寫成 `%25` |
| 「「…」載入失敗，請檢查網路後重試。」 | 那個功能的程式沒有下載成功（網路不穩，或後台剛好在更新），其他功能照常 | 按「重試」 |
| 「…的 YAML 格式有錯，請先在 GitHub 上修正。」（422） | 有人手動改壞了 YAML 檔 | 在 GitHub 或本機修好語法再 push |
| 「後台還沒設定 GITHUB_TOKEN。」（500） | 機密沒設定 | `npx.cmd wrangler secret put GITHUB_TOKEN` |
| 「GITHUB_API_BASE 設定不正確。」（500） | 設了 `GITHUB_API_BASE`，但不是 `http://localhost`／`http://127.0.0.1` 開頭 | 刪掉這個設定（正式環境不需要它） |
| 「GitHub token 無效或已過期。」（502） | token 到期、被刪除或貼錯 | 見下面「更換 GitHub token」 |
| 「GitHub 拒絕了…：token 權限不足。」（502） | token 沒有那個 repo 的 Contents 讀寫權限 | 編輯 token：Repository access 要包含該 repo，Contents 要 Read and write |
| 「GitHub 找不到這個 repo 或分支…」（502） | token 沒被授權存取那個 repo，或 `sites.ts` 的 repo／branch 寫錯 | 檢查 token 的 Repository access 和 `sites.ts` |
| 「GitHub API 次數用完了，請稍後再試。」（503） | GitHub 每小時的 API 次數用完 | 等額度恢復（最多一小時） |
| 「看不到部署狀態（token 沒有 Actions 讀取權限）」 | token 沒有 Actions: Read-only | 編輯 token 加上 Actions: Read-only（不影響編輯功能） |
| 部署狀態顯示「部署失敗」 | GitHub Actions 建置失敗，常見是內容格式讓 Astro 建置出錯 | 點部署狀態看 log；修正內容後再存一次 |

要看 Worker 的 log（例如 GitHub 回傳的詳細錯誤、登入失敗的原因）：Cloudflare → **Workers & Pages** → `friedturtleee-admin` → **Logs**（保留 3 天），或執行 `npx.cmd wrangler tail` 看即時 log，再到後台重做一次。

### 更換 GitHub token（到期或外洩）

token 到期後，後台會顯示「GitHub token 無效或已過期。」，所有讀寫都會失敗。到期前換掉：

1. GitHub → **Settings** → **Developer settings** → **Fine-grained tokens** → `friedturtleee-admin`。頁面上有 **Regenerate token** 就用它（設定保留，設新的到期日）；沒有的話照步驟 4 建一個新的。
2. `npx.cmd wrangler secret put GITHUB_TOKEN`，貼上新 token。這個指令會立即部署新版本，不用另外 deploy。
3. 確認後台能讀到內容後，刪除舊的 token（Regenerate 的話舊值已經失效）。

外洩時：先在 GitHub 刪除那個 token，再照上面建新的。

### Google／Cloudflare 的錯誤頁

| 看到什麼 | 原因與處理 |
| --- | --- |
| Google「Error 400: redirect_uri_mismatch」 | OAuth client 的 Authorized redirect URI 不對。確認完全是 `https://admin.friedturtleee.me/auth/callback`（`https`、沒有 `www`、結尾沒有 `/`）。剛改完可能要等 5 分鐘到幾小時 |
| Google「The OAuth client was not found」或「Error 401: invalid_client」 | `wrangler.jsonc` 的 `GOOGLE_CLIENT_ID` 打錯，或那個 client 被刪了。改好後 `npx.cmd wrangler deploy` |
| Google「Error 403: access_denied」 | Google 專案在 Testing 狀態，而帳號不在 Test users：到 **Audience** → **Test users** 加入，或 **Publish app** |
| 剛部署後出現憑證錯誤 | HTTPS 憑證還在簽發，等幾分鐘 |
| 找不到網址（`DNS_PROBE_FINISHED_NXDOMAIN`） | Worker 還沒部署，或部署時沒建立 custom domain：重新 `npx.cmd wrangler deploy`，到 **Workers & Pages** → `friedturtleee-admin` → **Settings** → **Domains & Routes** 確認 |
| Cloudflare Error 1101 | Worker 程式丟出例外：`npx.cmd wrangler tail` 看錯誤 |
| Cloudflare Error 1102 | 超過免費方案的 CPU 時間（10 ms）或記憶體上限，通常是一次處理太多內容 |
| Cloudflare Error 1027 | 超過免費方案每日 10 萬次請求，隔天（UTC 午夜）恢復 |
| `wrangler deploy` 說網址已經有 DNS 記錄 | 到 DNS 只刪掉 `admin` 那一筆再 deploy |
| `wrangler` 要你選帳號、或說找不到帳號 | Cloudflare 登入了多個帳號：在 `wrangler.jsonc` 加 `"account_id": "<帳號 ID>"`（帳號 ID 不是機密，在 Cloudflare 首頁的帳號選單可以複製） |

### 本機開發

- PowerShell 說「已停用指令碼執行」：用 `npm.cmd`、`npx.cmd`。
- 打開本機後台出現「後台設定未完成」（或被轉到 Google）：沒有走本機捷徑。① 不是用 `npm.cmd run dev` 啟動（例如直接跑 `npx.cmd wrangler dev`，`__DEV__` 沒打開）；② `.dev.vars` 沒有 `DEV_AUTH_EMAIL`；③ 不是用 `http://localhost:8787` 或 `http://127.0.0.1:8787` 開啟。
- 本機出現「後台還沒設定 SESSION_SECRET。」：`.dev.vars` 少了 `SESSION_SECRET`，補上後重新 `npm.cmd run dev`。
- 本機存檔成功了，GitHub 上真的多了 commit：`.dev.vars` 裡是可以寫入網站 repo 的 token，見第 5 節的建議做法。

## 8. 維護

### 自動部署（推上 GitHub 就更新後台）

`.github/workflows/deploy-admin.yml`：`admin/` 有修改並推上 `master` 時，先跑型別檢查和全部測試，通過才部署到 Cloudflare。網站的顏色或字型改了也會觸發，因為後台用的是同一份。只需要設定一次：

1. **建立 Cloudflare 的金鑰**
   1. 打開 https://dash.cloudflare.com ，按 `Ctrl+K`，搜尋並打開 **Account API tokens**（也可以從左側 **Manage account** 進去）。
   2. **Create Token** → 名稱填 `github-deploy-admin`。
   3. **Permission policies** 的 **Custom** 下拉選單選 **Edit Cloudflare Workers**。
   4. 範圍只選自己的帳號，網域只選 `friedturtleee.me`。
   5. 建立後複製那串 token。只會顯示一次，**不要貼到聊天、文件或程式碼裡**。
2. **複製 Account ID**：在 Cloudflare 按 `Ctrl+K`，輸入 `Copy account ID`，按下去就複製好了。
3. **放進 GitHub**
   1. 打開 https://github.com/Friedturtleee/friedturtleee.github.io/settings/environments
   2. **New environment** → 名稱填 `admin`（一定要一樣）→ **Configure environment**。
   3. **Deployment branches and tags** 選 **Selected branches and tags**，加上 `master`：只有這個分支拿得到金鑰。
   4. **Environment secrets** → **Add environment secret**，加兩個：

      | Name | Value |
      | --- | --- |
      | `CLOUDFLARE_API_TOKEN` | 步驟 1 的 token |
      | `CLOUDFLARE_ACCOUNT_ID` | 步驟 2 的 Account ID |

4. **試跑**：GitHub → **Actions** → 左邊 **Deploy admin** → **Run workflow**。約 1–2 分鐘後變成綠色勾勾，後台就更新了。

說明：

- 還沒設定金鑰時，workflow 會跳過部署並留一個黃色提醒，不會變成紅燈。
- Google 和 GitHub 的機密（`GOOGLE_CLIENT_SECRET`、`SESSION_SECRET`、`GITHUB_TOKEN`）留在 Cloudflare，不用放到 GitHub；部署不會動到它們。
- 失敗時點進那次執行看是哪一步：**Test** 失敗代表程式有問題，線上的後台維持舊版；**Deploy to Cloudflare** 出現 `Authentication error [code: 10000]` 代表 token 權限或範圍不對，照步驟 1 重建一個再更新 secret。
- 自動部署之後，能推上 `master` 的人就能改後台的程式。所以 GitHub 帳號一定要開兩步驟驗證。想更保險，可以在 `admin` environment 勾 **Required reviewers** 並選自己：每次部署前要你按一次同意。
- 還是可以在自己電腦上執行 `npx.cmd wrangler deploy`，兩種方式不衝突。

### 機密

| 機密 | 放在哪 | 怎麼換 |
| --- | --- | --- |
| `GITHUB_TOKEN` | Worker 機密 | 到期前照第 7 節「更換 GitHub token」 |
| `GOOGLE_CLIENT_SECRET` | Worker 機密（Google 那邊只顯示最後 4 個字元） | Google Auth Platform → **Clients** → 點這個 client → **Add secret**，複製新的 secret → `npx.cmd wrangler secret put GOOGLE_CLIENT_SECRET` 貼上 → 用無痕視窗確認能登入 → 回到 Google 對舊的 secret 按 **Disable**，確定沒問題再刪除（刪除後不能復原）。一個 client 最多兩個 secret。已經登入的 session 不受影響 |
| `SESSION_SECRET` | Worker 機密 | 照步驟 5 產生新的 → `npx.cmd wrangler secret put SESSION_SECRET`。**所有登入（每個瀏覽器、每台裝置）立即失效**，要重新登入。懷疑 session cookie 外洩，或在別人的電腦登入後忘了登出時用 |

`npx.cmd wrangler secret list` 可以看設了哪些機密（只顯示名稱）。

### 設定變更

- 改 `wrangler.jsonc` 的設定請改檔案再部署（推上 GitHub，或 `npx.cmd wrangler deploy`），不要只在 Cloudflare 網頁上改（下次 deploy 會被檔案覆蓋）。
- 讓另一個 Google 帳號也能登入：在 `ALLOWED_EMAILS` 加上它（逗號分隔，例如 `"friedturtleee@gmail.com,other@gmail.com"`），再 deploy。登入時 Google 如果顯示「Error 403: access_denied」，再把它加進 **Audience** → **Test users**。從清單拿掉的帳號，已經登入的 session 也會立即失效。
- 後台網址改了：`wrangler.jsonc` 的 `ADMIN_ORIGIN`、`routes`，和 Google OAuth client 的 Authorized redirect URI（新網址＋`/auth/callback`）要一起改，再 deploy。
- Google OAuth client 刪掉重建：`GOOGLE_CLIENT_ID`（改 `wrangler.jsonc` 再 deploy）和 `GOOGLE_CLIENT_SECRET`（`secret put`）都要換成新的。
- 新版有問題時，`npx.cmd wrangler rollback` 可以回到上一個版本。內容改錯了，用「歷史版本」載入舊內容再存檔，或在 GitHub 上 revert 那個 commit。

### 更新套件

每隔幾個月：

```powershell
cd C:\Users\MAX\Desktop\friedturtleee.github.io\admin
npm.cmd outdated                      # 看哪些套件有新版
npm.cmd update                        # 更新到 package.json 允許的範圍
npm.cmd install --save-dev wrangler@latest @cloudflare/workers-types@latest
npm.cmd audit
npm.cmd run typecheck
npm.cmd test
npx.cmd wrangler deploy
```

主版號升級（例如 `jose`、`yaml`、`typescript`）先看套件的更新說明。要調整 `wrangler.jsonc` 的 `compatibility_date` 時，同樣先跑測試再部署。
