// @ts-check
import { defineConfig } from 'astro/config';
import fontSubset from './integrations/font-subset.mjs';

export default defineConfig({
  site: 'https://friedturtleee.me',
  // 建置時把字型裁成只含網站用到的字（見 integrations/font-subset.mjs）
  integrations: [fontSubset()],
  // CSS 直接內嵌在 HTML，不用另外下載（少了會阻擋畫面顯示的請求）
  build: { inlineStylesheets: 'always' },
  // 滑鼠移到站內連結上時先預載該頁，點下去幾乎立即切換
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  markdown: {
    shikiConfig: {
      // 程式碼區塊同時帶深色與淺色配色，依網站主題切換（見 global.css 的 .astro-code）
      themes: { dark: 'github-dark-default', light: 'github-light-high-contrast' },
      defaultColor: 'dark',
    },
  },
});
