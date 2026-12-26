// @ts-check
import { defineConfig } from 'astro/config';
import fontSubset from './integrations/font-subset.mjs';
import imageSize from './integrations/image-size.mjs';
import ogImage from './integrations/og-image.mjs';
import thumbs from './integrations/thumbs.mjs';
import pageScripts from './integrations/page-scripts.mjs';
import mathAssets, { markdownWithMath } from './integrations/math.mjs';

export default defineConfig({
  site: 'https://friedturtleee.me',
  // 建置時把字型裁成只含網站用到的字、縮小專案圖片、替圖片補上尺寸、準備公式的字型、產生分享預覽圖、列出要先載入的程式（見 integrations/）
  integrations: [fontSubset(), thumbs(), imageSize(), mathAssets(), ogImage(), pageScripts()],
  // CSS 直接內嵌在 HTML，不用另外下載（少了會阻擋畫面顯示的請求）
  build: { inlineStylesheets: 'always' },
  // 滑鼠移到站內連結上時先預載該頁，點下去幾乎立即切換
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  markdown: {
    // Astro 內建的處理器＋數學公式
    processor: markdownWithMath(),
    shikiConfig: {
      // 程式碼區塊同時帶深色與淺色配色，依網站主題切換（見 global.css 的 .astro-code）
      themes: { dark: 'github-dark-default', light: 'github-light-high-contrast' },
      defaultColor: 'dark',
    },
  },
});
