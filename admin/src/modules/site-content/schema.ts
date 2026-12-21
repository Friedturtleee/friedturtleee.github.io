// 「網站內容」的設定格式：每個網站 = 一個 GitHub repo ＋ 幾個可以編輯的內容集合
import type { RepoRef } from '../../lib/github';

export type FieldType =
  | 'text' // 單行文字
  | 'textarea' // 多行文字
  | 'url' // 網址（http/https）或站內路徑（/ 開頭）
  | 'email'
  | 'month' // YYYY-MM 或 YYYY
  | 'date' // YYYY-MM-DD
  | 'select' // 下拉選單（options）
  | 'boolean'
  | 'tags'; // 字串陣列

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** 說明文字（顯示在欄位下方） */
  help?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  /** 文字長度上限（預設 text 200、textarea 20000） */
  max?: number;
  /** 新增項目時的預設值 */
  default?: unknown;
}

interface CollectionBase {
  id: string;
  label: string;
  description?: string;
  fields: Field[];
}

/** YAML 檔，內容是一個清單（例如獎項、專案） */
export interface YamlListCollection extends CollectionBase {
  type: 'yaml-list';
  path: string;
  /** 清單上顯示哪個欄位當標題、哪個當副標 */
  titleField: string;
  subtitleFields?: string[];
}

/** YAML 檔，內容是一個物件（例如個人資料）；只會改 fields 列出的欄位，其他欄位與註解保持不動 */
export interface YamlObjectCollection extends CollectionBase {
  type: 'yaml-object';
  path: string;
}

/** 資料夾裡的 Markdown 檔（例如部落格文章），frontmatter ＝ fields，內文另外編輯 */
export interface MarkdownFolderCollection extends CollectionBase {
  type: 'markdown-folder';
  dir: string;
  titleField: string;
  /** 排序用的欄位（新到舊） */
  sortField?: string;
  /** 網站上的文章網址，{slug} 會被替換 */
  publicUrl?: string;
}

export type Collection = YamlListCollection | YamlObjectCollection | MarkdownFolderCollection;

export interface SiteConfig {
  id: string;
  name: string;
  url: string;
  repo: RepoRef;
  /** 部署用的 workflow 檔名（例如 deploy.yml）；部署狀態只顯示它的紀錄 */
  deployWorkflow?: string;
  collections: Collection[];
}
