// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://friedturtleee.github.io',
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
