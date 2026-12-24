export interface SyncPropertyMap {
  title: string;
  slug: string;
  status: string;
  publishedAt: string;
  lastEditedAt?: string;
  customTime?: string;
  tags: string;
  language?: string;
  category?: string;
  summary?: string;
  cover?: string;
}

export interface SyncImageConfig {
  maxWidth: number;
  webpQuality: number;
  downloadExternalImages: boolean;
}

export interface SyncConfig {
  notionVersion: string;
  publishedStatus: string;
  properties: SyncPropertyMap;
  image: SyncImageConfig;
  concurrency: number;
}

export type SyncMode = 'incremental' | 'full';

export interface SyncOptions {
  mode: SyncMode;
  pageId?: string;
  dryRun: boolean;
  rootDir: string;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  /** Optional override for retry sleep duration (useful in tests). */
  sleepImpl?: (ms: number) => Promise<void>;
  /** Optional override for logger output. */
  logger?: SyncLogger;
  /** Optional Notion token override (otherwise read from process.env.NOTION_TOKEN). */
  notionToken?: string;
  /** Optional Data Source ID override. */
  dataSourceId?: string;
  /** Optional Database ID override (auto-resolved to data_sources[0].id). */
  databaseId?: string;
  /** Optional config override (otherwise read from notion.config.json). */
  config?: SyncConfig;
}

export interface SyncLogger {
  info: (message: string) => void;
  warn: (message: string) => void;
  error: (message: string) => void;
}

export interface NotionPageMeta {
  pageId: string;
  title: string;
  slug: string;
  status: string;
  publishedAt: string;
  lastEditedTime: string;
  updatedAt?: string;
  tags: string[];
  languages: string[];
  category?: string;
  summary?: string;
  coverUrl?: string;
  inTrash: boolean;
}

export interface ManifestPageEntry {
  pageId: string;
  slug: string;
  filePath: string;
  lastEditedTime: string;
  metaHash: string;
  assets: string[];
  isDemo?: boolean;
}

export interface SyncManifest {
  schemaVersion: 1;
  lastRunAt: string | null;
  dataSourceId?: string;
  pages: Record<string, ManifestPageEntry>;
}

export interface SlugConflict {
  slug: string;
  pageIds: string[];
}

export interface DiffPlan {
  toCreate: NotionPageMeta[];
  toUpdate: Array<{ meta: NotionPageMeta; previous: ManifestPageEntry }>;
  toDelete: ManifestPageEntry[];
  unchanged: ManifestPageEntry[];
  slugConflicts: SlugConflict[];
}

export interface PageMarkdownResult {
  markdown: string;
  truncated: boolean;
  unknownBlockIds: string[];
}

export interface ApiCounters {
  metadataQueries: number;
  pageRetrieves: number;
  markdownFetches: number;
  databaseResolves: number;
  retries: number;
  assetDownloads: number;
  assetCacheHits: number;
}

export interface SyncReport {
  mode: SyncMode;
  dryRun: boolean;
  singlePageId?: string;
  counters: ApiCounters;
  created: string[];
  updated: string[];
  deleted: string[];
  skipped: string[];
  failed: Array<{ pageId: string; slug: string; error: string }>;
  slugConflicts: SlugConflict[];
  warnings: string[];
  hasChanges: boolean;
}

export type LocalizedAsset =
  | {
      kind: 'local';
      /** Path relative to src/content/posts/<slug>.md (e.g. ../../assets/posts/foo/bar.webp). */
      relativePath: string;
      /** Path relative to assetsRootDir (e.g. foo/bar.webp). */
      assetRelKey: string;
      cacheHit: boolean;
    }
  | {
      kind: 'external';
      url: string;
    };
