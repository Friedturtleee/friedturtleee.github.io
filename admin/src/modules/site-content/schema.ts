// Websites 的設定格式：每個網站 = 一個 GitHub repo ＋ 幾個可以編輯的內容集合
import type { RepoRef } from '../../lib/github';

export type FieldType =
  | 'text' // 單行文字
  | 'textarea' // 多行文字
  | 'url' // 網址（http/https）或站內路徑（/ 開頭）
  | 'image' // 圖片：網址或站內路徑；類別有設定 uploads 時可以直接上傳
  | 'email'
  | 'month' // YYYY-MM 或 YYYY
  | 'date' // YYYY-MM-DD
  | 'select' // 下拉選單（options）
  | 'boolean'
  | 'slug' // 網址與資料夾用的名稱：小寫英文、數字、-；同一份清單裡不能重複
  | 'tags' // 字串陣列
  | 'modules'; // 專案頁的互動模塊（modules.ts）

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
  /** 表單上佔整列（textarea、image 一定是整列） */
  wide?: boolean;
  /** 同一組的欄位合成一區（組的名稱）：只列有填的，其他的從選單新增，刪除就是清空 */
  group?: string;
  /** 新增項目時的預設值 */
  default?: unknown;
}

/** 圖片上傳的位置：檔案放在 repo 的 dir，網站上的網址是 publicPath＋檔名 */
export interface UploadTarget {
  dir: string;
  publicPath: string;
}

/** 清單的每一筆有自己的資料夾：dir/<slug>/，網站上是 publicPath＋slug＋/。檔案可以在後台上傳、改名、刪除（規則見 files.ts） */
export interface FolderTarget {
  dir: string;
  publicPath: string;
}

interface CollectionBase {
  id: string;
  /** 中文名稱（用在說明文字與 commit 訊息） */
  label: string;
  /** 畫面上的標題與導覽列文字（英文，和網站一致） */
  title: string;
  description?: string;
  fields: Field[];
  uploads?: UploadTarget;
}

/** YAML 檔，內容是一個清單（例如獎項、專案） */
export interface YamlListCollection extends CollectionBase {
  type: 'yaml-list';
  path: string;
  /** 清單上的一筆怎麼顯示：標題、（選用）說明、標題下面那一行 */
  titleField: string;
  summaryField?: string;
  metaFields?: string[];
  /** 日期欄位：清單依它由新到舊排序，同日期可以手動調整順序；沒設定就整份手動排序 */
  sortField?: string;
  files?: FolderTarget;
  /** 給 AI 看的整理說明（repo 裡的檔案）：後台可以複製，再匯入它整理出來的 zip */
  packGuide?: string;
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

/** 解題紀錄：auto 是網站自己抓的（只讀），dir 底下是使用者從別的網站匯出的，一個 judge 一個 JSON */
export interface SolvesCollection extends CollectionBase {
  type: 'solves';
  dir: string;
  auto: string;
  /** 重新抓一次的 workflow（後台沒有權限執行，只放連結） */
  updateWorkflow?: string;
  judges: {
    id: string;
    name: string;
    /** 要登入才看得到，只能自己匯出再匯入；script：public/ 裡的匯出腳本，page：在哪一頁執行，
     *  incremental：腳本會略過已經匯入的題目（一題一題查的才需要） */
    import?: { script: string; page: string; incremental?: boolean };
  }[];
}

export type Collection = YamlListCollection | YamlObjectCollection | MarkdownFolderCollection | SolvesCollection;
/** 整個類別就是一個 YAML 檔的 */
export type YamlCollection = YamlListCollection | YamlObjectCollection;

export interface SiteConfig {
  id: string;
  name: string;
  url: string;
  repo: RepoRef;
  /** 部署用的 workflow 檔名（例如 deploy.yml）；部署狀態只顯示它的紀錄 */
  deployWorkflow?: string;
  collections: Collection[];
}
