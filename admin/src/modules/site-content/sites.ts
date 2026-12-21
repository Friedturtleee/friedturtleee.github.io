// 後台管理的網站清單。之後要管理其他網站：在 SITES 加一筆（repo＋要編輯的檔案與欄位），
// 並讓 GITHUB_TOKEN 也能存取那個 repo（Contents 讀寫、Actions 唯讀）。
import type { SiteConfig } from './schema';

export const SITES: SiteConfig[] = [
  {
    id: 'personal',
    name: '個人網站',
    url: 'https://friedturtleee.me',
    repo: { owner: 'Friedturtleee', name: 'friedturtleee.github.io', branch: 'master' },
    deployWorkflow: 'deploy.yml',
    collections: [
      {
        id: 'awards',
        label: '獎項',
        type: 'yaml-list',
        path: 'src/data/awards.yaml',
        description: '網站會依日期自動排序；重點獎項建議只標 2–4 個。',
        titleField: 'title',
        subtitleFields: ['result', 'date'],
        fields: [
          { key: 'title', label: '比賽名稱', type: 'text', required: true },
          { key: 'result', label: '名次／獎項', type: 'text', required: true, placeholder: '例如：二等獎' },
          { key: 'date', label: '日期', type: 'month', required: true, help: 'YYYY-MM，或只寫年份 YYYY' },
          {
            key: 'level',
            label: '等級',
            type: 'select',
            required: true,
            default: 'national',
            options: [
              { value: 'international', label: '國際' },
              { value: 'national', label: '全國' },
              { value: 'regional', label: '區域' },
              { value: 'school', label: '校內' },
            ],
          },
          { key: 'highlight', label: '重點獎項', type: 'boolean', default: false, help: '標題放大、結果用強調色、進場時一道光掃過' },
          { key: 'link', label: '連結', type: 'url', help: '成績公告或證書頁面，可留空' },
        ],
      },
      {
        id: 'projects',
        label: '專案',
        type: 'yaml-list',
        path: 'src/data/projects.yaml',
        description: '依清單順序顯示。',
        titleField: 'name',
        subtitleFields: ['summary'],
        fields: [
          { key: 'name', label: '專案名稱', type: 'text', required: true },
          { key: 'summary', label: '一句話介紹', type: 'text', required: true },
          { key: 'description', label: '詳細說明', type: 'textarea', help: '空一行代表分段' },
          { key: 'tags', label: '使用技術', type: 'tags', help: '用逗號分隔，例如 React, TypeScript' },
          { key: 'github', label: 'GitHub', type: 'url' },
          { key: 'link', label: 'Link', type: 'url', help: '網站、Demo、影片…' },
          { key: 'image', label: '截圖', type: 'url', help: '放在 repo 的 public/projects/，寫成 /projects/檔名.png' },
        ],
      },
      {
        id: 'blog',
        label: '文章',
        type: 'markdown-folder',
        dir: 'src/content/blog',
        description: '檔名就是網址：/blog/檔名/。',
        titleField: 'title',
        sortField: 'date',
        publicUrl: 'https://friedturtleee.me/blog/{slug}/',
        fields: [
          { key: 'title', label: '標題', type: 'text', required: true },
          { key: 'date', label: '發布日期', type: 'date', required: true },
          { key: 'summary', label: '摘要', type: 'textarea', required: true, max: 500, help: '列表上顯示的一兩句話' },
          { key: 'tags', label: '標籤', type: 'tags', help: '用逗號分隔' },
          { key: 'draft', label: '草稿', type: 'boolean', default: false, help: '勾選後不會出現在網站上' },
        ],
      },
      {
        id: 'profile',
        label: '個人資料',
        type: 'yaml-object',
        path: 'src/data/profile.yaml',
        description: '只會改這裡列出的欄位，檔案裡的其他設定與註解保持不動。',
        fields: [
          { key: 'name', label: '顯示名稱', type: 'text', required: true, help: '開頭的「Hello, I\'m ___」' },
          { key: 'tagline', label: '一句話介紹', type: 'text', help: '搜尋引擎與分享預覽的描述' },
          { key: 'about', label: '關於', type: 'textarea', help: '空一行代表分段' },
          { key: 'links.github', label: 'GitHub 網址', type: 'url' },
          { key: 'links.email', label: 'Email', type: 'email', help: '留空就不顯示' },
          { key: 'handles.codeforces', label: 'Codeforces 帳號', type: 'text', help: '自動抓 rating 用' },
          { key: 'handles.atcoder', label: 'AtCoder 帳號', type: 'text' },
          { key: 'atcoderHeuristic', label: '一併抓 AtCoder Heuristic rating', type: 'boolean' },
        ],
      },
    ],
  },
];

export const findSite = (id: string) => SITES.find((s) => s.id === id);
